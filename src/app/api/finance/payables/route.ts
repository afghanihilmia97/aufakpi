import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionProfile, hasRole } from "@/lib/auth-server";
import {
  FIN_ALL_ROLES,
  FIN_MANAGER_ROLES,
  computePayableMetrics,
  getFinAdminSupabase,
  getTodayIsoFin,
  logFinAudit,
  recalculateAccountBalance,
} from "@/lib/finance-helpers";

const optStr = (max = 1000) =>
  z.preprocess((v) => (v === "" ? null : v), z.string().trim().max(max).nullable().optional());
const optUuid = z.preprocess((v) => (v === "" ? null : v), z.string().uuid().nullable().optional());

const createPayableSchema = z.object({
  bill_number: z.string().trim().min(2, "Nomor tagihan wajib diisi").max(100),
  vendor_name: z.string().trim().min(2, "Nama supplier/vendor wajib diisi").max(200),
  category: z.string().trim().min(2).max(100).default("SPAREPART_TONER"),
  branch_name: z.string().trim().min(2).max(120).default("Pusat"),
  bill_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal tagihan wajib YYYY-MM-DD"),
  due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal jatuh tempo wajib YYYY-MM-DD"),
  subtotal: z.coerce.number().min(0),
  include_ppn: z.boolean().optional().default(true),
  ppn_amount: z.coerce.number().min(0).optional(),
  faktur_pajak_masukan: optStr(120),
  proof_url: optStr(1000),
  notes: optStr(1500),
});

const payBillSchema = z.object({
  action: z.literal("PAY"),
  id: z.string().uuid("ID tagihan tidak valid"),
  account_id: optUuid,
  payment_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  pay_amount: z.coerce.number().min(1, "Nominal bayar harus > 0"),
  proof_url: optStr(1000),
  notes: optStr(1000),
});

export async function GET(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, FIN_ALL_ROLES)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const branchParam = (searchParams.get("branch") || "ALL").trim();
  const statusParam = (searchParams.get("status") || "ALL").trim();

  const admin = getFinAdminSupabase();
  const todayIso = getTodayIsoFin();

  const [branchesRes, accountsRes, payablesRes] = await Promise.all([
    admin.from("tech_branches").select("id, code, name").eq("is_active", true).order("name", { ascending: true }),
    admin.from("fin_accounts").select("id, name, account_type, branch_name, current_balance").eq("is_active", true).order("name", { ascending: true }),
    admin.from("fin_payables").select("*").order("due_date", { ascending: true }).limit(5000),
  ]);

  if (payablesRes.error) return NextResponse.json({ error: payablesRes.error.message }, { status: 500 });

  let rows = (payablesRes.data || []).map((b) => ({
    ...b,
    ...computePayableMetrics(b, todayIso),
  }));

  if (branchParam !== "ALL") {
    rows = rows.filter((b) => (b.branch_name || "").toLowerCase() === branchParam.toLowerCase());
  }
  if (statusParam !== "ALL") {
    rows = rows.filter((b) => b.effective_status === statusParam);
  }

  return NextResponse.json({
    viewer: { role: profile.role, full_name: profile.full_name },
    branches: branchesRes.data || [],
    accounts: accountsRes.data || [],
    data: rows,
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

  // Mode Pembayaran Tagihan AP -> catat transaksi OUT di fin_transactions & potong saldo rekening
  if (body.action === "PAY") {
    const parsed = payBillSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message || "Validasi pembayaran gagal." }, { status: 400 });
    }

    const { data: bill } = await admin.from("fin_payables").select("*").eq("id", parsed.data.id).maybeSingle();
    if (!bill) return NextResponse.json({ error: "Tagihan supplier tidak ditemukan." }, { status: 404 });

    const payAmt = Math.round(parsed.data.pay_amount);
    const nextPaid = Number(bill.paid_amount || 0) + payAmt;
    const total = Number(bill.total_amount || 0);
    const nextStatus = nextPaid >= total ? "LUNAS" : "PARSIAL";

    const { data: updatedBill, error: upErr } = await admin
      .from("fin_payables")
      .update({
        paid_amount: nextPaid,
        status: nextStatus,
        ...(parsed.data.proof_url ? { proof_url: parsed.data.proof_url } : {}),
      })
      .eq("id", bill.id)
      .select("*")
      .single();

    if (upErr) return NextResponse.json({ error: upErr.message }, { status: 500 });

    await admin.from("fin_transactions").insert({
      tx_date: parsed.data.payment_date,
      account_id: parsed.data.account_id || null,
      tx_type: "OUT",
      category: "SUPPLIER_AP",
      branch_name: bill.branch_name || "Pusat",
      description: `Bayar AP ${bill.vendor_name} (${bill.bill_number})${parsed.data.notes ? ` - ${parsed.data.notes}` : ""}`,
      amount: payAmt,
      proof_url: parsed.data.proof_url || null,
      reference_type: "fin_payables",
      reference_id: bill.id,
      created_by: profile.id,
      created_by_name: profile.full_name,
    });

    await recalculateAccountBalance(admin, parsed.data.account_id);
    await logFinAudit({
      admin,
      actor: profile,
      module: "HUTANG_AP",
      action: "PAY",
      recordId: bill.id,
      summary: `Membayar tagihan ${bill.vendor_name} (${bill.bill_number}) sebesar Rp ${payAmt.toLocaleString("id-ID")} -> Status ${nextStatus}`,
    });

    return NextResponse.json({ data: updatedBill });
  }

  // Mode Tambah Tagihan Supplier Baru
  const parsed = createPayableSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Validasi tagihan gagal." }, { status: 400 });
  }

  const subtotal = Math.round(parsed.data.subtotal);
  const ppnAmount =
    parsed.data.ppn_amount !== undefined
      ? Math.round(parsed.data.ppn_amount)
      : parsed.data.include_ppn
        ? Math.round(subtotal * 0.11)
        : 0;
  const totalAmount = subtotal + ppnAmount;

  const payload = {
    bill_number: parsed.data.bill_number,
    vendor_name: parsed.data.vendor_name,
    category: parsed.data.category,
    branch_name: parsed.data.branch_name,
    bill_date: parsed.data.bill_date,
    due_date: parsed.data.due_date,
    subtotal,
    ppn_amount: ppnAmount,
    total_amount: totalAmount,
    paid_amount: 0,
    faktur_pajak_masukan: parsed.data.faktur_pajak_masukan || null,
    status: "BELUM_BAYAR",
    proof_url: parsed.data.proof_url || null,
    notes: parsed.data.notes || null,
    created_by: profile.id,
  };

  const { data, error } = await admin.from("fin_payables").insert(payload).select("*").single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await logFinAudit({
    admin,
    actor: profile,
    module: "HUTANG_AP",
    action: "CREATE",
    recordId: data.id,
    summary: `Mencatat tagihan AP ${data.vendor_name} (${data.bill_number}) total Rp ${totalAmount.toLocaleString("id-ID")}`,
  });

  return NextResponse.json({ data }, { status: 201 });
}

export async function DELETE(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, FIN_MANAGER_ROLES)) {
    return NextResponse.json({ error: "Hanya Admin atau Manager Finance yang dapat menghapus tagihan AP." }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  if (!id) return NextResponse.json({ error: "ID wajib diisi." }, { status: 400 });

  const admin = getFinAdminSupabase();
  const { data: existing } = await admin.from("fin_payables").select("*").eq("id", id).maybeSingle();
  if (!existing) return NextResponse.json({ error: "Tagihan tidak ditemukan." }, { status: 404 });

  const { error } = await admin.from("fin_payables").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await logFinAudit({
    admin,
    actor: profile,
    module: "HUTANG_AP",
    action: "DELETE",
    recordId: id,
    summary: `Menghapus tagihan AP ${existing.vendor_name} (${existing.bill_number})`,
  });

  return NextResponse.json({ deleted: true });
}
