import { NextResponse } from "next/server";
import { getSessionProfile, hasRole } from "@/lib/auth-server";
import { FIN_ALL_ROLES, FIN_CATEGORY_LABELS, getFinAdminSupabase } from "@/lib/finance-helpers";

function getCurrentYm(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export async function GET(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, FIN_ALL_ROLES)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const rawPeriod = (searchParams.get("period") || getCurrentYm()).trim();
  const period = /^\d{4}-\d{2}$/.test(rawPeriod) ? rawPeriod : getCurrentYm();

  const [y, m] = period.split("-").map(Number);
  const startDate = `${period}-01`;
  const nextMonth = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10);

  const admin = getFinAdminSupabase();

  const [branchesRes, txsRes, arPayRes, arInvRes, adsRes, auditRes] = await Promise.all([
    admin.from("tech_branches").select("id, code, name").eq("is_active", true).order("name", { ascending: true }),
    admin
      .from("fin_transactions")
      .select("*")
      .gte("tx_date", startDate)
      .lt("tx_date", nextMonth)
      .limit(5000),
    admin
      .from("ar_payments")
      .select("id, invoice_id, payment_date, amount")
      .gte("payment_date", startDate)
      .lt("payment_date", nextMonth)
      .limit(5000),
    admin.from("ar_invoices").select("id, branch_name").limit(10000),
    admin
      .from("marketing_google_ads")
      .select("id, ad_date, cost")
      .gte("ad_date", startDate)
      .lt("ad_date", nextMonth)
      .limit(2000),
    admin
      .from("fin_audit_logs")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(200),
  ]);

  const invBranchById = new Map((arInvRes.data || []).map((i) => [i.id, i.branch_name || "Pusat"]));

  // 1. Cashflow summary per category
  const arTotalIn = (arPayRes.data || []).reduce((acc, p) => acc + Number(p.amount || 0), 0);
  const inByCat = new Map<string, number>();
  const outByCat = new Map<string, number>();
  if (arTotalIn > 0) inByCat.set("CASH_IN_AR", arTotalIn);

  for (const t of txsRes.data || []) {
    const amt = Number(t.amount || 0);
    if (t.tx_type === "IN" && t.reference_type !== "ar_payments") {
      inByCat.set(t.category, (inByCat.get(t.category) || 0) + amt);
    } else if (t.tx_type === "OUT") {
      outByCat.set(t.category, (outByCat.get(t.category) || 0) + amt);
    }
  }

  const googleAdsCost = (adsRes.data || []).reduce((acc, a) => acc + Number(a.cost || 0), 0);

  const cashflowIn = Array.from(inByCat.entries()).map(([key, amount]) => ({
    key,
    label: FIN_CATEGORY_LABELS[key] || key,
    amount,
  }));
  const cashflowOut = Array.from(outByCat.entries()).map(([key, amount]) => ({
    key,
    label: FIN_CATEGORY_LABELS[key] || key,
    amount,
  }));

  // 2. Laba Rugi Sederhana per Cabang
  type BranchPnl = {
    branch_name: string;
    revenue_ar: number;
    other_in: number;
    ap_expense: number;
    payroll_expense: number;
    claim_expense: number;
    other_expense: number;
    net_profit: number;
  };
  const pnlMap = new Map<string, BranchPnl>();
  const ensureBranch = (name: string) => {
    const key = name || "Pusat";
    if (!pnlMap.has(key)) {
      pnlMap.set(key, {
        branch_name: key,
        revenue_ar: 0,
        other_in: 0,
        ap_expense: 0,
        payroll_expense: 0,
        claim_expense: 0,
        other_expense: 0,
        net_profit: 0,
      });
    }
    return pnlMap.get(key)!;
  };

  for (const b of branchesRes.data || []) ensureBranch(b.name);
  ensureBranch("Pusat");

  for (const p of arPayRes.data || []) {
    const bn = invBranchById.get(p.invoice_id) || "Pusat";
    ensureBranch(bn).revenue_ar += Number(p.amount || 0);
  }
  for (const t of txsRes.data || []) {
    const row = ensureBranch(t.branch_name || "Pusat");
    const amt = Number(t.amount || 0);
    if (t.tx_type === "IN" && t.reference_type !== "ar_payments") {
      row.other_in += amt;
    } else if (t.tx_type === "OUT") {
      if (t.category === "SUPPLIER_AP") row.ap_expense += amt;
      else if (t.category === "PAYROLL_INSENTIF") row.payroll_expense += amt;
      else if (t.category === "CLAIM_OPS") row.claim_expense += amt;
      else row.other_expense += amt;
    }
  }

  const branchPnl = Array.from(pnlMap.values()).map((r) => ({
    ...r,
    net_profit: r.revenue_ar + r.other_in - (r.ap_expense + r.payroll_expense + r.claim_expense + r.other_expense),
  }));

  return NextResponse.json({
    period,
    cashflowIn,
    cashflowOut,
    totalIn: cashflowIn.reduce((a, b) => a + b.amount, 0),
    totalOut: cashflowOut.reduce((a, b) => a + b.amount, 0),
    googleAdsCostRef: googleAdsCost,
    branchPnl,
    auditLogs: auditRes.data || [],
  });
}
