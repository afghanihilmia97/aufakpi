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
  recalculateInvoiceTotals,
} from "@/lib/ar-helpers";

const optStr = (max = 1000) =>
  z.preprocess((v) => (v === "" ? null : v), z.string().trim().max(max).nullable().optional());

const createPaymentSchema = z.object({
  invoice_id: z.string().uuid("Invoice wajib dipilih"),
  payment_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal bayar wajib YYYY-MM-DD"),
  amount: z.coerce.number().min(0, "Nominal tidak boleh negatif"),
  pph23_deducted: z.coerce.number().min(0).optional().default(0),
  payment_method: z.enum(["TRANSFER", "TUNAI", "GIRO", "VIRTUAL_ACCOUNT"]).optional().default("TRANSFER"),
  proof_url: optStr(1000),
  notes: optStr(1000),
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

  const [branchesRes, invoicesRes, paymentsRes] = await Promise.all([
    admin.from("tech_branches").select("id, code, name, is_active").eq("is_active", true).order("name", { ascending: true }),
    admin.from("ar_invoices").select("*").order("due_date", { ascending: true }).limit(5000),
    admin.from("ar_payments").select("*").order("payment_date", { ascending: false }).order("created_at", { ascending: false }).limit(5000),
  ]);

  if (paymentsRes.error) return NextResponse.json({ error: paymentsRes.error.message }, { status: 500 });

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

  const scopedInvoices = (invoicesRes.data || [])
    .filter((inv) => matchBranch(inv.branch_name))
    .map((inv) => ({ ...inv, ...computeInvoiceStatus(inv, todayIso) }));

  const invById = new Map(scopedInvoices.map((inv) => [inv.id, inv]));

  const payments = (paymentsRes.data || [])
    .filter((p) => invById.has(p.invoice_id))
    .map((p) => {
      const inv = invById.get(p.invoice_id)!;
      return {
        ...p,
        invoice_number: inv.invoice_number,
        client_name: inv.client_name,
        branch_name: inv.branch_name,
        invoice_total: inv.total_amount,
        invoice_status: inv.effective_status,
      };
    });

  const unpaidInvoices = scopedInvoices
    .filter((inv) => inv.remaining_amount > 0)
    .map((inv) => ({
      id: inv.id,
      invoice_number: inv.invoice_number,
      client_name: inv.client_name,
      branch_name: inv.branch_name,
      due_date: inv.due_date,
      total_amount: inv.total_amount,
      paid_amount: inv.paid_amount,
      pph23_amount: inv.pph23_amount,
      remaining_amount: inv.remaining_amount,
      effective_status: inv.effective_status,
    }));

  return NextResponse.json({
    viewer: {
      role: profile.role,
      full_name: profile.full_name,
      allowed_branches: scope.unrestricted ? null : scope.allowedBranchNames,
    },
    branches,
    payments,
    unpaidInvoices,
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

  const parsed = createPaymentSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Validasi pembayaran gagal." },
      { status: 400 }
    );
  }

  if (parsed.data.amount + parsed.data.pph23_deducted <= 0) {
    return NextResponse.json({ error: "Nominal transfer atau potongan PPh 23 harus lebih dari 0." }, { status: 400 });
  }

  const admin = getArAdminSupabase();
  const { data: invoice } = await admin
    .from("ar_invoices")
    .select("id, branch_name, invoice_number, client_name")
    .eq("id", parsed.data.invoice_id)
    .maybeSingle();

  if (!invoice) return NextResponse.json({ error: "Invoice tidak ditemukan." }, { status: 404 });

  const scope = await getArBranchScope(profile);
  if (!scope.unrestricted && !isArBranchAllowed(scope, invoice.branch_name)) {
    return NextResponse.json(
      { error: "Anda tidak memiliki izin mencatat pembayaran untuk cabang di luar wilayah Anda." },
      { status: 403 }
    );
  }

  const payload = {
    invoice_id: parsed.data.invoice_id,
    payment_date: parsed.data.payment_date,
    amount: Math.round(parsed.data.amount),
    pph23_deducted: Math.round(parsed.data.pph23_deducted),
    payment_method: parsed.data.payment_method,
    proof_url: parsed.data.proof_url || null,
    notes: parsed.data.notes || null,
    created_by: profile.id,
  };

  const { data, error } = await admin.from("ar_payments").insert(payload).select("*").single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const updatedInvoice = await recalculateInvoiceTotals(admin, parsed.data.invoice_id);

  await logAudit({
    actor: profile,
    action: "CREATE",
    entity_type: "ar_payments",
    entity_id: data.id,
    new_data: { ...payload, invoice_number: invoice.invoice_number, new_invoice_status: updatedInvoice?.status },
  });

  return NextResponse.json({ data, invoice: updatedInvoice }, { status: 201 });
}

export async function DELETE(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, AR_MANAGER_ROLES)) {
    return NextResponse.json({ error: "Hanya Admin atau Manager AR yang dapat menghapus pembayaran." }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  if (!id) return NextResponse.json({ error: "ID wajib diisi." }, { status: 400 });

  const admin = getArAdminSupabase();
  const { data: existing } = await admin.from("ar_payments").select("*").eq("id", id).maybeSingle();
  if (!existing) return NextResponse.json({ error: "Data pembayaran tidak ditemukan." }, { status: 404 });

  const { error } = await admin.from("ar_payments").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await recalculateInvoiceTotals(admin, existing.invoice_id);

  await logAudit({
    actor: profile,
    action: "DELETE",
    entity_type: "ar_payments",
    entity_id: id,
    old_data: existing,
  });

  return NextResponse.json({ deleted: true });
}
