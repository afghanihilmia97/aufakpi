import { createClient } from "@supabase/supabase-js";
import type { UserProfile, UserRole } from "@/types/database";

export const AR_ALL_ROLES: UserRole[] = ["ADMIN", "MANAGER_AR", "STAFF_AR"];
export const AR_MANAGER_ROLES: UserRole[] = ["ADMIN", "MANAGER_AR"];

export interface ArBranchScope {
  unrestricted: boolean;
  allowedBranchIds: string[];
  allowedBranchNames: string[];
}

export function getArAdminSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );
}

/**
 * Mengambil cakupan wilayah cabang untuk user Divisi AR:
 * - ADMIN & MANAGER_AR: unrestricted (semua cabang)
 * - STAFF_AR: hanya cabang yang terdaftar di tech_user_branches (jika kosong -> array kosong [])
 */
export async function getArBranchScope(profile: UserProfile): Promise<ArBranchScope> {
  if (profile.role === "ADMIN" || profile.role === "MANAGER_AR") {
    return { unrestricted: true, allowedBranchIds: [], allowedBranchNames: [] };
  }

  const admin = getArAdminSupabase();
  const branchIdSet = new Set<string>();
  const branchNameSet = new Set<string>();

  const { data: ubRows, error } = await admin
    .from("tech_user_branches")
    .select("branch_id, branch:branch_id(id, name)")
    .eq("user_id", profile.id);

  if (!error && Array.isArray(ubRows)) {
    for (const row of ubRows) {
      if (row.branch_id) branchIdSet.add(row.branch_id);
      const rel = row.branch as unknown as { id?: string; name?: string } | { id?: string; name?: string }[] | null;
      const bObj = Array.isArray(rel) ? rel[0] : rel;
      if (bObj?.name) branchNameSet.add(bObj.name.trim());
    }
  }

  if (branchIdSet.size > 0 && branchNameSet.size === 0) {
    const { data: matched } = await admin
      .from("tech_branches")
      .select("id, name")
      .in("id", Array.from(branchIdSet));
    for (const b of matched || []) {
      if (b.name) branchNameSet.add(b.name.trim());
    }
  }

  return {
    unrestricted: false,
    allowedBranchIds: Array.from(branchIdSet),
    allowedBranchNames: Array.from(branchNameSet),
  };
}

export function isArBranchAllowed(scope: ArBranchScope, branchName?: string | null): boolean {
  if (scope.unrestricted) return true;
  if (!branchName) return false;
  const target = branchName.trim().toLowerCase();
  return scope.allowedBranchNames.some((n) => n.toLowerCase() === target);
}

export function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function diffDays(fromIso: string, toIso: string): number {
  const a = new Date(`${fromIso.slice(0, 10)}T00:00:00Z`).getTime();
  const b = new Date(`${toIso.slice(0, 10)}T00:00:00Z`).getTime();
  if (Number.isNaN(a) || Number.isNaN(b)) return 0;
  return Math.floor((b - a) / 86400000);
}

export interface InvoiceComputed {
  remaining_amount: number;
  days_overdue: number;
  effective_status: "DRAFT" | "TERKIRIM" | "PARSIAL" | "LUNAS" | "JATUH_TEMPO";
}

export function computeInvoiceStatus(
  inv: {
    total_amount?: number | null;
    paid_amount?: number | null;
    pph23_amount?: number | null;
    due_date?: string | null;
    status?: string | null;
  },
  todayIso = getTodayIso()
): InvoiceComputed {
  const total = Math.max(0, Number(inv.total_amount || 0));
  const settled = Math.max(0, Number(inv.paid_amount || 0)) + Math.max(0, Number(inv.pph23_amount || 0));
  const remaining = Math.max(0, total - settled);

  if (total > 0 && remaining === 0) {
    return { remaining_amount: 0, days_overdue: 0, effective_status: "LUNAS" };
  }

  const rawStatus = String(inv.status || "TERKIRIM").toUpperCase();
  if (rawStatus === "DRAFT" && settled === 0) {
    return { remaining_amount: remaining, days_overdue: 0, effective_status: "DRAFT" };
  }

  const overdue = inv.due_date ? Math.max(0, diffDays(inv.due_date, todayIso)) : 0;
  if (overdue > 0 && remaining > 0) {
    return { remaining_amount: remaining, days_overdue: overdue, effective_status: "JATUH_TEMPO" };
  }

  if (settled > 0 && remaining > 0) {
    return { remaining_amount: remaining, days_overdue: 0, effective_status: "PARSIAL" };
  }

  return { remaining_amount: remaining, days_overdue: 0, effective_status: "TERKIRIM" };
}

/**
 * Menghitung ulang paid_amount, pph23_amount, status, dan paid_at pada ar_invoices
 * setiap kali ada penambahan/penghapusan pembayaran pada ar_payments.
 */
export async function recalculateInvoiceTotals(
  admin: ReturnType<typeof getArAdminSupabase>,
  invoiceId: string
) {
  const [{ data: inv }, { data: payments }] = await Promise.all([
    admin.from("ar_invoices").select("id, total_amount, due_date, status").eq("id", invoiceId).maybeSingle(),
    admin.from("ar_payments").select("amount, pph23_deducted, payment_date").eq("invoice_id", invoiceId),
  ]);

  if (!inv) return null;

  let paidSum = 0;
  let pphSum = 0;
  let latestPayDate: string | null = null;

  for (const p of payments || []) {
    paidSum += Number(p.amount || 0);
    pphSum += Number(p.pph23_deducted || 0);
    if (p.payment_date && (!latestPayDate || p.payment_date > latestPayDate)) {
      latestPayDate = p.payment_date;
    }
  }

  const total = Math.max(0, Number(inv.total_amount || 0));
  const remaining = Math.max(0, total - paidSum - pphSum);
  const todayIso = getTodayIso();
  const overdue = inv.due_date ? Math.max(0, diffDays(inv.due_date, todayIso)) : 0;

  let nextStatus: string = "TERKIRIM";
  let nextPaidAt: string | null = null;
  if (total > 0 && remaining === 0) {
    nextStatus = "LUNAS";
    nextPaidAt = latestPayDate || todayIso;
  } else if (paidSum + pphSum > 0) {
    nextStatus = overdue > 0 ? "JATUH_TEMPO" : "PARSIAL";
  } else if (overdue > 0) {
    nextStatus = "JATUH_TEMPO";
  } else {
    nextStatus = inv.status === "DRAFT" ? "DRAFT" : "TERKIRIM";
  }

  const { data: updated } = await admin
    .from("ar_invoices")
    .update({
      paid_amount: paidSum,
      pph23_amount: pphSum,
      status: nextStatus,
      paid_at: nextPaidAt,
    })
    .eq("id", invoiceId)
    .select("*")
    .single();

  return updated;
}

export function formatRupiahAr(value: unknown): string {
  const num = Number(value || 0);
  if (Number.isNaN(num)) return "Rp 0";
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(num);
}

export function normalizeWaPhone(raw?: string | null): string {
  const digits = String(raw || "").replace(/[^\d]/g, "");
  if (!digits) return "";
  if (digits.startsWith("62")) return digits;
  if (digits.startsWith("0")) return `62${digits.slice(1)}`;
  if (digits.startsWith("8")) return `62${digits}`;
  return digits;
}

export function buildArReminderWaUrl(params: {
  phone?: string | null;
  clientName: string;
  invoiceNumber: string;
  remainingAmount: number;
  dueDate: string;
  daysOverdue: number;
}): string {
  const normalized = normalizeWaPhone(params.phone);
  const nominal = formatRupiahAr(params.remainingAmount);
  const text = [
    `Halo Bapak/Ibu Finance ${params.clientName},`,
    "",
    `Perkenalkan kami dari tim Finance / Account Receivable *PT Aufa Jaya Indonesia*.`,
    `Menginformasikan terkait tagihan invoice *${params.invoiceNumber}* dengan sisa nominal *${nominal}* (jatuh tempo ${params.dueDate}${params.daysOverdue > 0 ? `, lewat ${params.daysOverdue} hari` : ""}).`,
    "",
    `Mohon konfirmasi jadwal pembayarannya, atau mohon kirimkan bukti transfer apabila sudah dilakukan pelunasan. Terima kasih atas kerja samanya.`,
  ].join("\n");
  const encoded = encodeURIComponent(text);
  return normalized ? `https://wa.me/${normalized}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}
