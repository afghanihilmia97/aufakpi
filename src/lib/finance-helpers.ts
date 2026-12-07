import { createClient } from "@supabase/supabase-js";
import type { UserProfile, UserRole } from "@/types/database";

export const FIN_ALL_ROLES: UserRole[] = ["ADMIN", "MANAGER_FINANCE", "STAFF_FINANCE"];
export const FIN_MANAGER_ROLES: UserRole[] = ["ADMIN", "MANAGER_FINANCE"];

export const FIN_TX_CATEGORIES = [
  "CASH_IN_AR",
  "SUPPLIER_AP",
  "PAYROLL_INSENTIF",
  "CLAIM_OPS",
  "PETTY_CASH",
  "IKLAN_OPS",
  "LAINNYA",
] as const;

export const FIN_CATEGORY_LABELS: Record<string, string> = {
  CASH_IN_AR: "Cash-In AR",
  SUPPLIER_AP: "Hutang Supplier (AP)",
  PAYROLL_INSENTIF: "Payroll & Insentif",
  CLAIM_OPS: "Claim Operasional",
  PETTY_CASH: "Kas Kecil / Operasional",
  IKLAN_OPS: "Iklan & Marketing",
  LAINNYA: "Lainnya",
};

export function getFinAdminSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );
}

export function formatRupiahFin(value: unknown): string {
  const num = Number(value || 0);
  if (Number.isNaN(num)) return "Rp 0";
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(num);
}

export function getTodayIsoFin(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

export async function logFinAudit(params: {
  admin: ReturnType<typeof getFinAdminSupabase>;
  actor: UserProfile;
  module: string;
  action: string;
  recordId?: string | null;
  summary: string;
}) {
  try {
    await params.admin.from("fin_audit_logs").insert({
      module: params.module,
      action: params.action,
      record_id: params.recordId || null,
      summary: params.summary,
      actor_id: params.actor.id,
      actor_name: params.actor.full_name,
    });
  } catch {
    // Jangan gagalkan operasi utama jika audit log gagal ditulis
  }
}

export async function recalculateAccountBalance(
  admin: ReturnType<typeof getFinAdminSupabase>,
  accountId: string | null | undefined
) {
  if (!accountId) return;
  const [{ data: acc }, { data: txs }] = await Promise.all([
    admin.from("fin_accounts").select("id, opening_balance").eq("id", accountId).maybeSingle(),
    admin.from("fin_transactions").select("tx_type, amount").eq("account_id", accountId),
  ]);
  if (!acc) return;
  let balance = Number(acc.opening_balance || 0);
  for (const t of txs || []) {
    const amt = Number(t.amount || 0);
    if (t.tx_type === "IN") balance += amt;
    else if (t.tx_type === "OUT") balance -= amt;
  }
  await admin.from("fin_accounts").update({ current_balance: balance }).eq("id", accountId);
}

export function computePayableMetrics(
  bill: { total_amount?: number | null; paid_amount?: number | null; due_date?: string | null; status?: string | null },
  todayIso = getTodayIsoFin()
) {
  const total = Math.max(0, Number(bill.total_amount || 0));
  const paid = Math.max(0, Number(bill.paid_amount || 0));
  const remaining = Math.max(0, total - paid);
  if (total > 0 && remaining === 0) {
    return { remaining_amount: 0, effective_status: "LUNAS" as const };
  }
  if (bill.due_date && bill.due_date < todayIso && remaining > 0) {
    return { remaining_amount: remaining, effective_status: "JATUH_TEMPO" as const };
  }
  if (paid > 0 && remaining > 0) {
    return { remaining_amount: remaining, effective_status: "PARSIAL" as const };
  }
  return { remaining_amount: remaining, effective_status: "BELUM_BAYAR" as const };
}
