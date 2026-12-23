import { NextResponse } from "next/server";
import { getSessionProfile, hasRole } from "@/lib/auth-server";
import {
  AR_ALL_ROLES,
  computeInvoiceStatus,
  diffDays,
  getArAdminSupabase,
  getArBranchScope,
  getTodayIso,
  isArBranchAllowed,
} from "@/lib/ar-helpers";

function getCurrentYm(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

function getElapsedDaysInPeriod(periodYm: string): number {
  const match = periodYm.match(/^(\d{4})-(\d{2})$/);
  const now = new Date();
  const y = match ? Number(match[1]) : now.getFullYear();
  const m = match ? Number(match[2]) : now.getMonth() + 1;
  const daysInMonth = new Date(y, m, 0).getDate();
  if (y === now.getFullYear() && m === now.getMonth() + 1) {
    return Math.max(1, now.getDate());
  }
  return Math.max(1, daysInMonth);
}

function getLast6Months(endYm: string): { ym: string; label: string }[] {
  const match = endYm.match(/^(\d{4})-(\d{2})$/);
  const baseYear = match ? Number(match[1]) : new Date().getFullYear();
  const baseMonth = match ? Number(match[2]) : new Date().getMonth() + 1;
  const monthNames = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
  const list: { ym: string; label: string }[] = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(baseYear, baseMonth - 1 - i, 1);
    const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const label = `${monthNames[d.getMonth()]} ${String(d.getFullYear()).slice(-2)}`;
    list.push({ ym, label });
  }
  return list;
}

export async function GET(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, AR_ALL_ROLES)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const summaryOnly = searchParams.get("summaryOnly") === "1";
  const branchParam = (searchParams.get("branch") || "ALL").trim();
  const rawPeriod = (searchParams.get("period") || getCurrentYm()).trim();
  const period = /^\d{4}-\d{2}$/.test(rawPeriod) ? rawPeriod : getCurrentYm();

  const scope = await getArBranchScope(profile);
  const admin = getArAdminSupabase();
  const todayIso = getTodayIso();

  const [branchesRes, invoicesRes, paymentsRes, contractsRes] = await Promise.all([
    summaryOnly
      ? Promise.resolve({ data: [] as { id: string; code: string; name: string; is_active: boolean }[], error: null })
      : admin.from("tech_branches").select("id, code, name, is_active").eq("is_active", true).order("name", { ascending: true }),
    summaryOnly
      ? admin
          .from("ar_invoices")
          .select("id, branch_name, total_amount, paid_amount, pph23_amount, due_date, status")
          .order("due_date", { ascending: true })
          .limit(10000)
      : admin
          .from("ar_invoices")
          .select(
            "id, invoice_number, contract_id, client_name, branch_name, category, billing_period, issue_date, due_date, subtotal, ppn_amount, total_amount, paid_amount, pph23_amount, faktur_pajak_no, status, paid_at"
          )
          .order("due_date", { ascending: true })
          .limit(10000),
    summaryOnly
      ? Promise.resolve({ data: [], error: null })
      : admin.from("ar_payments").select("id, invoice_id, payment_date, amount, pph23_deducted").limit(10000),
    summaryOnly
      ? Promise.resolve({ data: [], error: null })
      : admin.from("ar_contracts").select("id, client_name, pic_finance_name, pic_finance_phone").limit(5000),
  ]);

  if (invoicesRes.error) {
    // Jika tabel AR belum dimigrasi, kembalikan payload kosong yang aman agar sidebar badge tidak error
    if (summaryOnly) {
      return NextResponse.json({ badDebtCount: 0, tableMissing: true });
    }
    return NextResponse.json({ error: invoicesRes.error.message }, { status: 500 });
  }

  const rawBranches = branchesRes.data || [];
  const branches = scope.unrestricted
    ? rawBranches
    : rawBranches.filter((b) => scope.allowedBranchIds.includes(b.id) || isArBranchAllowed(scope, b.name));

  const isBranchFiltered = branchParam !== "ALL";
  const matchBranch = (branchName?: string | null) => {
    if (!scope.unrestricted && !isArBranchAllowed(scope, branchName)) return false;
    if (!isBranchFiltered) return true;
    return (branchName || "").trim().toLowerCase() === branchParam.toLowerCase();
  };

  interface ArInvoiceRow {
    id: string;
    invoice_number?: string | null;
    contract_id?: string | null;
    client_name?: string | null;
    branch_name?: string | null;
    category?: string | null;
    billing_period?: string | null;
    issue_date?: string | null;
    due_date?: string | null;
    subtotal?: number | null;
    ppn_amount?: number | null;
    total_amount?: number | null;
    paid_amount?: number | null;
    pph23_amount?: number | null;
    faktur_pajak_no?: string | null;
    status?: string | null;
    paid_at?: string | null;
  }

  const scopedInvoices = ((invoicesRes.data || []) as unknown as ArInvoiceRow[])
    .filter((inv) => matchBranch(inv.branch_name))
    .map((inv) => ({
      ...inv,
      ...computeInvoiceStatus(inv, todayIso),
    }));

  const badDebtInvoices = scopedInvoices.filter((inv) => inv.remaining_amount > 0 && inv.days_overdue > 60);

  if (summaryOnly) {
    return NextResponse.json(
      { badDebtCount: badDebtInvoices.length },
      { headers: { "Cache-Control": "private, max-age=60, stale-while-revalidate=120" } }
    );
  }

  const contractPhoneById = new Map<string, { name: string | null; phone: string | null }>();
  const contractPhoneByClient = new Map<string, { name: string | null; phone: string | null }>();
  for (const c of contractsRes.data || []) {
    const info = { name: c.pic_finance_name || null, phone: c.pic_finance_phone || null };
    contractPhoneById.set(c.id, info);
    if (c.client_name && info.phone) {
      contractPhoneByClient.set(c.client_name.trim().toLowerCase(), info);
    }
  }

  const invoiceById = new Map(scopedInvoices.map((inv) => [inv.id, inv]));
  const scopedPayments = (paymentsRes.data || []).filter((p) => invoiceById.has(p.invoice_id));

  // KPI 1: Tagihan Rata-Rata Harian & Cash-In Harian (Periode terpilih)
  const elapsedDays = getElapsedDaysInPeriod(period);
  const periodInvoices = scopedInvoices.filter(
    (inv) =>
      String(inv.billing_period || "").slice(0, 7) === period ||
      String(inv.issue_date || "").slice(0, 7) === period
  );
  const periodInvoiceTotal = periodInvoices.reduce((acc, inv) => acc + Number(inv.total_amount || 0), 0);
  const periodPayments = scopedPayments.filter((p) => String(p.payment_date || "").slice(0, 7) === period);
  const periodCashInTotal = periodPayments.reduce((acc, p) => acc + Number(p.amount || 0), 0);
  const dailyBillingAvg = Math.round(periodInvoiceTotal / elapsedDays);
  const dailyCashInAvg = Math.round(periodCashInTotal / elapsedDays);

  // KPI 2: Ketepatan Pembayaran
  const paidInvoices = scopedInvoices.filter((inv) => inv.effective_status === "LUNAS");
  let onTimeCount = 0;
  let totalLateDays = 0;
  let lateCount = 0;
  for (const inv of paidInvoices) {
    const paidAt = inv.paid_at || inv.due_date;
    const late = inv.due_date && paidAt ? diffDays(inv.due_date, paidAt) : 0;
    if (late <= 0) {
      onTimeCount++;
    } else {
      lateCount++;
      totalLateDays += late;
    }
  }
  const onTimeRate = paidInvoices.length > 0 ? Math.round((onTimeCount / paidInvoices.length) * 100) : 0;
  const avgLateDays = lateCount > 0 ? Math.round(totalLateDays / lateCount) : 0;

  // KPI 3: Total Piutang Aktif
  const unpaidInvoices = scopedInvoices.filter((inv) => inv.remaining_amount > 0);
  const activeReceivables = unpaidInvoices.reduce((acc, inv) => acc + inv.remaining_amount, 0);

  // KPI 4: Piutang Macet (>60 Hari)
  const badDebtAmount = badDebtInvoices.reduce((acc, inv) => acc + inv.remaining_amount, 0);
  const badDebtClientsSet = new Set(badDebtInvoices.map((inv) => String(inv.client_name || "").trim().toLowerCase()));
  const badDebtRatio = activeReceivables > 0 ? Math.round((badDebtAmount / activeReceivables) * 1000) / 10 : 0;

  // Grafik 1: Tagihan vs Pembayaran Masuk (6 bulan terakhir)
  const months6 = getLast6Months(period);
  const monthlyComparison = months6.map(({ ym, label }) => {
    const billed = scopedInvoices
      .filter((inv) => String(inv.issue_date || "").slice(0, 7) === ym)
      .reduce((acc, inv) => acc + Number(inv.total_amount || 0), 0);
    const collected = scopedPayments
      .filter((p) => String(p.payment_date || "").slice(0, 7) === ym)
      .reduce((acc, p) => acc + Number(p.amount || 0), 0);
    return { month: ym, label, billed, collected };
  });

  // Grafik 2: Aging Piutang (0-30 Lancar, 31-60 Waspada, >60 Macet)
  let bucket0_30 = 0;
  let bucket0_30Count = 0;
  let bucket31_60 = 0;
  let bucket31_60Count = 0;
  let bucket60Plus = 0;
  let bucket60PlusCount = 0;

  for (const inv of unpaidInvoices) {
    if (inv.days_overdue > 60) {
      bucket60Plus += inv.remaining_amount;
      bucket60PlusCount++;
    } else if (inv.days_overdue > 30) {
      bucket31_60 += inv.remaining_amount;
      bucket31_60Count++;
    } else {
      bucket0_30 += inv.remaining_amount;
      bucket0_30Count++;
    }
  }

  const agingDistribution = [
    { name: "0-30 Hari (Lancar)", value: bucket0_30, count: bucket0_30Count, color: "#10B981" },
    { name: "31-60 Hari (Waspada)", value: bucket31_60, count: bucket31_60Count, color: "#F59E0B" },
    { name: ">60 Hari (Macet)", value: bucket60Plus, count: bucket60PlusCount, color: "#EF4444" },
  ];

  // Tabel Prioritas Penagihan Piutang Macet / Terlambat
  const priorityOverdue = unpaidInvoices
    .filter((inv) => inv.days_overdue > 0)
    .sort((a, b) => b.days_overdue - a.days_overdue || b.remaining_amount - a.remaining_amount)
    .slice(0, 15)
    .map((inv) => {
      const pic =
        (inv.contract_id ? contractPhoneById.get(inv.contract_id) : null) ||
        contractPhoneByClient.get(String(inv.client_name || "").trim().toLowerCase()) ||
        null;
      return {
        id: inv.id,
        invoice_number: inv.invoice_number,
        client_name: inv.client_name,
        branch_name: inv.branch_name,
        due_date: inv.due_date,
        total_amount: inv.total_amount,
        remaining_amount: inv.remaining_amount,
        days_overdue: inv.days_overdue,
        pic_finance_name: pic?.name || null,
        pic_finance_phone: pic?.phone || null,
      };
    });

  return NextResponse.json({
    viewer: {
      role: profile.role,
      full_name: profile.full_name,
      allowed_branches: scope.unrestricted ? null : scope.allowedBranchNames,
    },
    period,
    branches,
    badDebtCount: badDebtInvoices.length,
    kpi: {
      dailyBillingAvg,
      dailyCashInAvg,
      periodInvoiceTotal,
      periodCashInTotal,
      elapsedDays,
      onTimeRate,
      onTimeCount,
      totalPaidInvoices: paidInvoices.length,
      avgLateDays,
      activeReceivables,
      activeInvoicesCount: unpaidInvoices.length,
      badDebtAmount,
      badDebtClientsCount: badDebtClientsSet.size,
      badDebtInvoicesCount: badDebtInvoices.length,
      badDebtRatio,
    },
    monthlyComparison,
    agingDistribution,
    priorityOverdue,
  });
}
