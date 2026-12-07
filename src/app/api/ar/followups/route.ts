import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionProfile, hasRole, logAudit } from "@/lib/auth-server";
import {
  AR_ALL_ROLES,
  AR_MANAGER_ROLES,
  computeInvoiceStatus,
  getArAdminSupabase,
  getArBranchScope,
  getTodayIso,
  isArBranchAllowed,
} from "@/lib/ar-helpers";

const optDate = z.preprocess(
  (v) => (v === "" ? null : v),
  z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal wajib YYYY-MM-DD").nullable().optional()
);

const createFollowupSchema = z.object({
  invoice_id: z.string().uuid("Invoice wajib dipilih"),
  followup_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  promise_date: optDate,
  note: z.string().trim().min(3, "Catatan follow-up minimal 3 karakter").max(2000),
  hold_service_flag: z.boolean().optional().default(false),
});

export async function GET(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, AR_ALL_ROLES)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const branchParam = (searchParams.get("branch") || "ALL").trim();

  const scope = await getArBranchScope(profile);
  const admin = getArAdminSupabase();
  const todayIso = getTodayIso();

  const [branchesRes, invoicesRes, contractsRes, logsRes, usersRes] = await Promise.all([
    admin.from("tech_branches").select("id, code, name, is_active").eq("is_active", true).order("name", { ascending: true }),
    admin.from("ar_invoices").select("*").order("due_date", { ascending: true }).limit(5000),
    admin.from("ar_contracts").select("id, client_name, pic_finance_name, pic_finance_phone").limit(5000),
    admin.from("ar_followup_logs").select("*").order("followup_date", { ascending: false }).order("created_at", { ascending: false }).limit(5000),
    admin.from("users").select("id, full_name").limit(1000),
  ]);

  if (invoicesRes.error) return NextResponse.json({ error: invoicesRes.error.message }, { status: 500 });

  const rawBranches = branchesRes.data || [];
  const branches = scope.unrestricted
    ? rawBranches
    : rawBranches.filter((b) => scope.allowedBranchIds.includes(b.id) || isArBranchAllowed(scope, b.name));

  const isFiltered = branchParam !== "ALL";
  const matchBranch = (b?: string | null) => {
    if (!scope.unrestricted && !isArBranchAllowed(scope, b)) return false;
    if (!isFiltered) return true;
    return (b || "").trim().toLowerCase() === branchParam.toLowerCase();
  };

  const userNameById = new Map((usersRes.data || []).map((u) => [u.id, u.full_name]));
  const contractById = new Map((contractsRes.data || []).map((c) => [c.id, c]));
  const contractByClient = new Map<string, { pic_finance_name?: string | null; pic_finance_phone?: string | null }>();
  for (const c of contractsRes.data || []) {
    if (c.client_name && c.pic_finance_phone) {
      contractByClient.set(c.client_name.trim().toLowerCase(), c);
    }
  }

  const logsByInvoice = new Map<string, Record<string, unknown>[]>();
  for (const l of logsRes.data || []) {
    const arr = logsByInvoice.get(l.invoice_id) || [];
    arr.push({
      ...l,
      created_by_name: l.created_by ? userNameById.get(l.created_by) || "Staff AR" : "Staff AR",
    });
    logsByInvoice.set(l.invoice_id, arr);
  }

  const overdueInvoices = (invoicesRes.data || [])
    .filter((inv) => matchBranch(inv.branch_name))
    .map((inv) => {
      const comp = computeInvoiceStatus(inv, todayIso);
      const c =
        (inv.contract_id ? contractById.get(inv.contract_id) : null) ||
        contractByClient.get(String(inv.client_name || "").trim().toLowerCase()) ||
        null;
      const logs = logsByInvoice.get(inv.id) || [];
      const latestLog = logs[0] || null;
      return {
        ...inv,
        ...comp,
        pic_finance_name: c?.pic_finance_name || null,
        pic_finance_phone: c?.pic_finance_phone || null,
        logs,
        latest_followup: latestLog,
        hold_service_recommended: Boolean(latestLog?.hold_service_flag),
      };
    })
    .filter((inv) => inv.remaining_amount > 0 && inv.days_overdue > 0)
    .sort((a, b) => b.days_overdue - a.days_overdue || b.remaining_amount - a.remaining_amount);

  return NextResponse.json({
    viewer: {
      role: profile.role,
      full_name: profile.full_name,
      allowed_branches: scope.unrestricted ? null : scope.allowedBranchNames,
    },
    branches,
    overdueInvoices,
  });
}

export async function POST(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, AR_ALL_ROLES)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Format JSON tidak valid." }, { status: 400 });
  }

  const parsed = createFollowupSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Validasi follow-up gagal." },
      { status: 400 }
    );
  }

  const admin = getArAdminSupabase();
  const { data: inv } = await admin
    .from("ar_invoices")
    .select("id, branch_name, invoice_number")
    .eq("id", parsed.data.invoice_id)
    .maybeSingle();
  if (!inv) return NextResponse.json({ error: "Invoice tidak ditemukan." }, { status: 404 });

  const scope = await getArBranchScope(profile);
  if (!scope.unrestricted && !isArBranchAllowed(scope, inv.branch_name)) {
    return NextResponse.json({ error: "Forbidden: cabang di luar wilayah Anda." }, { status: 403 });
  }

  const payload = {
    invoice_id: parsed.data.invoice_id,
    followup_date: parsed.data.followup_date || getTodayIso(),
    promise_date: parsed.data.promise_date || null,
    note: parsed.data.note,
    hold_service_flag: Boolean(parsed.data.hold_service_flag),
    created_by: profile.id,
  };

  const { data, error } = await admin.from("ar_followup_logs").insert(payload).select("*").single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await logAudit({
    actor: profile,
    action: "CREATE",
    entity_type: "ar_followup_logs",
    entity_id: data.id,
    new_data: { ...payload, invoice_number: inv.invoice_number },
  });

  return NextResponse.json({ data }, { status: 201 });
}

export async function DELETE(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, AR_MANAGER_ROLES)) {
    return NextResponse.json({ error: "Hanya Admin atau Manager AR yang dapat menghapus log follow-up." }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  if (!id) return NextResponse.json({ error: "ID wajib diisi." }, { status: 400 });

  const admin = getArAdminSupabase();
  const { error } = await admin.from("ar_followup_logs").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ deleted: true });
}
