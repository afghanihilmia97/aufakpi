import { NextResponse } from "next/server";
import { getSessionProfile, hasRole } from "@/lib/auth-server";
import {
  FIN_ALL_ROLES,
  FIN_CATEGORY_LABELS,
  computePayableMetrics,
  getFinAdminSupabase,
  getTodayIsoFin,
} from "@/lib/finance-helpers";

function getCurrentYm(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

function getLast6Months(endYm: string): { ym: string; label: string }[] {
  const match = endYm.match(/^(\d{4})-(\d{2})$/);
  const baseYear = match ? Number(match[1]) : new Date().getFullYear();
  const baseMonth = match ? Number(match[2]) : new Date().getMonth() + 1;
  const names = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
  const list: { ym: string; label: string }[] = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(baseYear, baseMonth - 1 - i, 1);
    list.push({
      ym: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`,
      label: `${names[d.getMonth()]} ${String(d.getFullYear()).slice(-2)}`,
    });
  }
  return list;
}

const EXPENSE_COLORS: Record<string, string> = {
  SUPPLIER_AP: "#0B1F3A",
  PAYROLL_INSENTIF: "#0284C7",
  CLAIM_OPS: "#F59E0B",
  PETTY_CASH: "#10B981",
  IKLAN_OPS: "#8B5CF6",
  LAINNYA: "#64748B",
};

export async function GET(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, FIN_ALL_ROLES)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const branchParam = (searchParams.get("branch") || "ALL").trim();
  const rawPeriod = (searchParams.get("period") || getCurrentYm()).trim();
  const period = /^\d{4}-\d{2}$/.test(rawPeriod) ? rawPeriod : getCurrentYm();

  const admin = getFinAdminSupabase();
  const todayIso = getTodayIsoFin();

  const [branchesRes, accountsRes, txsRes, arPayRes, arInvRes, payablesRes, claimsRes] = await Promise.all([
    admin.from("tech_branches").select("id, code, name, is_active").eq("is_active", true).order("name", { ascending: true }),
    admin.from("fin_accounts").select("*").eq("is_active", true).order("name", { ascending: true }),
    admin.from("fin_transactions").select("*").order("tx_date", { ascending: false }).limit(10000),
    admin.from("ar_payments").select("id, invoice_id, payment_date, amount").limit(10000),
    admin.from("ar_invoices").select("id, branch_name").limit(10000),
    admin.from("fin_payables").select("*").order("due_date", { ascending: true }).limit(5000),
    admin
      .from("tech_operational_claims")
      .select("id, technician_name, branch_name, claim_type, claim_date, amount, status")
      .in("status", ["Pending", "Approved"])
      .order("claim_date", { ascending: false })
      .limit(500),
  ]);

  if (accountsRes.error) return NextResponse.json({ error: accountsRes.error.message }, { status: 500 });

  const isFiltered = branchParam !== "ALL";
  const matchBranch = (b?: string | null) =>
    !isFiltered || (b || "").trim().toLowerCase() === branchParam.toLowerCase();

  const accounts = (accountsRes.data || []).filter((a) => matchBranch(a.branch_name));
  const totalBalance = accounts.reduce((acc, a) => acc + Number(a.current_balance || 0), 0);

  const invBranchById = new Map((arInvRes.data || []).map((i) => [i.id, i.branch_name || "Pusat"]));
  const arPayments = (arPayRes.data || [])
    .map((p) => ({ ...p, branch_name: invBranchById.get(p.invoice_id) || "Pusat" }))
    .filter((p) => matchBranch(p.branch_name));

  const txs = (txsRes.data || []).filter((t) => matchBranch(t.branch_name));

  // Cash-In periode terpilih: total ar_payments + fin_transactions IN (hindari double-count jika reference_type = 'ar_payments')
  const periodArIn = arPayments
    .filter((p) => String(p.payment_date || "").slice(0, 7) === period)
    .reduce((acc, p) => acc + Number(p.amount || 0), 0);
  const periodManualIn = txs
    .filter((t) => t.tx_type === "IN" && t.reference_type !== "ar_payments" && String(t.tx_date || "").slice(0, 7) === period)
    .reduce((acc, t) => acc + Number(t.amount || 0), 0);
  const totalCashIn = periodArIn + periodManualIn;

  const periodOutTxs = txs.filter((t) => t.tx_type === "OUT" && String(t.tx_date || "").slice(0, 7) === period);
  const totalCashOut = periodOutTxs.reduce((acc, t) => acc + Number(t.amount || 0), 0);
  const netCashflow = totalCashIn - totalCashOut;

  // Bar Chart 6 Bulan: Cash-In vs Cash-Out
  const months6 = getLast6Months(period);
  const monthlyCashflow = months6.map(({ ym, label }) => {
    const arIn = arPayments
      .filter((p) => String(p.payment_date || "").slice(0, 7) === ym)
      .reduce((acc, p) => acc + Number(p.amount || 0), 0);
    const finIn = txs
      .filter((t) => t.tx_type === "IN" && t.reference_type !== "ar_payments" && String(t.tx_date || "").slice(0, 7) === ym)
      .reduce((acc, t) => acc + Number(t.amount || 0), 0);
    const finOut = txs
      .filter((t) => t.tx_type === "OUT" && String(t.tx_date || "").slice(0, 7) === ym)
      .reduce((acc, t) => acc + Number(t.amount || 0), 0);
    return { month: ym, label, cashIn: arIn + finIn, cashOut: finOut };
  });

  // Donut Chart: Komposisi Pengeluaran (periode terpilih)
  const expenseMap = new Map<string, number>();
  for (const t of periodOutTxs) {
    const cat = t.category || "LAINNYA";
    expenseMap.set(cat, (expenseMap.get(cat) || 0) + Number(t.amount || 0));
  }
  const expenseComposition = Array.from(expenseMap.entries())
    .map(([key, value]) => ({
      key,
      name: FIN_CATEGORY_LABELS[key] || key,
      value,
      color: EXPENSE_COLORS[key] || "#64748B",
    }))
    .sort((a, b) => b.value - a.value);

  // Antrean Pencairan (Claim Operasional belum Paid + Tagihan AP belum Lunas)
  const pendingClaims = (claimsRes.data || [])
    .filter((c) => matchBranch(c.branch_name))
    .slice(0, 15)
    .map((c) => ({
      id: c.id,
      type: "CLAIM" as const,
      title: `${c.technician_name} (${c.claim_type})`,
      branch_name: c.branch_name,
      date: c.claim_date,
      amount: Number(c.amount || 0),
      status: c.status,
    }));

  const pendingPayables = (payablesRes.data || [])
    .filter((p) => matchBranch(p.branch_name))
    .map((p) => ({ ...p, ...computePayableMetrics(p, todayIso) }))
    .filter((p) => p.remaining_amount > 0)
    .slice(0, 15)
    .map((p) => ({
      id: p.id,
      type: "AP" as const,
      title: `${p.vendor_name} (${p.bill_number})`,
      branch_name: p.branch_name,
      date: p.due_date,
      amount: p.remaining_amount,
      status: p.effective_status,
    }));

  return NextResponse.json({
    period,
    branches: branchesRes.data || [],
    accounts: accountsRes.data || [],
    kpi: {
      totalBalance,
      accountsCount: accounts.length,
      totalCashIn,
      periodArIn,
      periodManualIn,
      totalCashOut,
      netCashflow,
    },
    monthlyCashflow,
    expenseComposition,
    disbursementQueue: [...pendingClaims, ...pendingPayables].slice(0, 20),
  });
}
