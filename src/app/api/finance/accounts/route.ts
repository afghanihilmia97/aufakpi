import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionProfile, hasRole, logAudit } from "@/lib/auth-server";
import {
  FIN_ALL_ROLES,
  FIN_MANAGER_ROLES,
  FIN_TX_CATEGORIES,
  getFinAdminSupabase,
  logFinAudit,
  recalculateAccountBalance,
} from "@/lib/finance-helpers";

const optStr = (max = 1000) =>
  z.preprocess((v) => (v === "" ? null : v), z.string().trim().max(max).nullable().optional());
const optUuid = z.preprocess((v) => (v === "" ? null : v), z.string().uuid().nullable().optional());

const createAccountSchema = z.object({
  entity: z.literal("ACCOUNT"),
  name: z.string().trim().min(2, "Nama rekening/kas wajib diisi").max(160),
  account_type: z.enum(["BANK", "KAS"]).default("BANK"),
  account_number: optStr(80),
  branch_name: z.string().trim().min(2).max(120).default("Pusat"),
  opening_balance: z.coerce.number().default(0),
});

const createTxSchema = z.object({
  entity: z.literal("TRANSACTION"),
  tx_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal wajib YYYY-MM-DD"),
  account_id: optUuid,
  tx_type: z.enum(["IN", "OUT"]),
  category: z.enum(FIN_TX_CATEGORIES).default("PETTY_CASH"),
  branch_name: z.string().trim().min(2).max(120).default("Pusat"),
  description: z.string().trim().min(2, "Deskripsi wajib diisi").max(500),
  amount: z.coerce.number().min(1, "Nominal harus lebih dari 0"),
  proof_url: optStr(1000),
});

export async function GET(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, FIN_ALL_ROLES)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const accountId = (searchParams.get("accountId") || "ALL").trim();
  const branchParam = (searchParams.get("branch") || "ALL").trim();
  const period = (searchParams.get("period") || "").trim();

  const admin = getFinAdminSupabase();
  let txQuery = admin
    .from("fin_transactions")
    .select("*")
    .order("tx_date", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(5000);

  if (accountId !== "ALL") txQuery = txQuery.eq("account_id", accountId);
  if (branchParam !== "ALL") txQuery = txQuery.eq("branch_name", branchParam);
  if (/^\d{4}-\d{2}$/.test(period)) {
    const [y, m] = period.split("-").map(Number);
    const nextMonth = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10);
    txQuery = txQuery.gte("tx_date", `${period}-01`).lt("tx_date", nextMonth);
  }

  const [branchesRes, accountsRes, txsRes] = await Promise.all([
    admin.from("tech_branches").select("id, code, name").eq("is_active", true).order("name", { ascending: true }),
    admin.from("fin_accounts").select("*").order("account_type", { ascending: true }).order("name", { ascending: true }),
    txQuery,
  ]);

  if (accountsRes.error) return NextResponse.json({ error: accountsRes.error.message }, { status: 500 });
  if (txsRes.error) return NextResponse.json({ error: txsRes.error.message }, { status: 500 });

  const accNameById = new Map((accountsRes.data || []).map((a) => [a.id, a.name]));
  const transactions = (txsRes.data || []).map((t) => ({
    ...t,
    account_name: t.account_id ? accNameById.get(t.account_id) || "-" : "-",
  }));

  return NextResponse.json({
    viewer: { role: profile.role, full_name: profile.full_name },
    branches: branchesRes.data || [],
    accounts: accountsRes.data || [],
    transactions,
  });
}

export async function POST(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, FIN_ALL_ROLES)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Format JSON tidak valid." }, { status: 400 });
  }

  const admin = getFinAdminSupabase();

  if (body.entity === "ACCOUNT") {
    const parsed = createAccountSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message || "Validasi rekening gagal." }, { status: 400 });
    }
    const opening = Math.round(parsed.data.opening_balance);
    const payload = {
      name: parsed.data.name,
      account_type: parsed.data.account_type,
      account_number: parsed.data.account_number || null,
      branch_name: parsed.data.branch_name,
      opening_balance: opening,
      current_balance: opening,
      is_active: true,
    };
    const { data, error } = await admin.from("fin_accounts").insert(payload).select("*").single();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    await logFinAudit({
      admin,
      actor: profile,
      module: "KAS_BANK",
      action: "CREATE_ACCOUNT",
      recordId: data.id,
      summary: `Menambah rekening/kas ${data.name} (${data.branch_name}) saldo awal Rp ${opening.toLocaleString("id-ID")}`,
    });
    await logAudit({ actor: profile, action: "CREATE", entity_type: "fin_accounts", entity_id: data.id, new_data: payload });
    return NextResponse.json({ data }, { status: 201 });
  }

  const parsed = createTxSchema.safeParse({ ...body, entity: "TRANSACTION" });
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Validasi transaksi gagal." }, { status: 400 });
  }

  const amount = Math.round(parsed.data.amount);
  const payload = {
    tx_date: parsed.data.tx_date,
    account_id: parsed.data.account_id || null,
    tx_type: parsed.data.tx_type,
    category: parsed.data.category,
    branch_name: parsed.data.branch_name,
    description: parsed.data.description,
    amount,
    proof_url: parsed.data.proof_url || null,
    created_by: profile.id,
    created_by_name: profile.full_name,
  };

  const { data, error } = await admin.from("fin_transactions").insert(payload).select("*").single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await recalculateAccountBalance(admin, payload.account_id);
  await logFinAudit({
    admin,
    actor: profile,
    module: "KAS_BANK",
    action: `TX_${payload.tx_type}`,
    recordId: data.id,
    summary: `Transaksi ${payload.tx_type} (${payload.category}) Rp ${amount.toLocaleString("id-ID")} - ${payload.description}`,
  });

  return NextResponse.json({ data }, { status: 201 });
}

export async function DELETE(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, FIN_MANAGER_ROLES)) {
    return NextResponse.json({ error: "Hanya Admin atau Manager Finance yang dapat menghapus data." }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  const entity = searchParams.get("entity") || "TRANSACTION";
  if (!id) return NextResponse.json({ error: "ID wajib diisi." }, { status: 400 });

  const admin = getFinAdminSupabase();
  if (entity === "ACCOUNT") {
    const { data: existing } = await admin.from("fin_accounts").select("*").eq("id", id).maybeSingle();
    if (!existing) return NextResponse.json({ error: "Rekening tidak ditemukan." }, { status: 404 });
    const { error } = await admin.from("fin_accounts").delete().eq("id", id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    await logFinAudit({
      admin,
      actor: profile,
      module: "KAS_BANK",
      action: "DELETE_ACCOUNT",
      recordId: id,
      summary: `Menghapus rekening/kas ${existing.name}`,
    });
    return NextResponse.json({ deleted: true });
  }

  const { data: existing } = await admin.from("fin_transactions").select("*").eq("id", id).maybeSingle();
  if (!existing) return NextResponse.json({ error: "Transaksi tidak ditemukan." }, { status: 404 });

  const { error } = await admin.from("fin_transactions").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await recalculateAccountBalance(admin, existing.account_id);
  await logFinAudit({
    admin,
    actor: profile,
    module: "KAS_BANK",
    action: "DELETE_TX",
    recordId: id,
    summary: `Menghapus transaksi ${existing.tx_type} Rp ${Number(existing.amount || 0).toLocaleString("id-ID")} - ${existing.description}`,
  });

  return NextResponse.json({ deleted: true });
}
