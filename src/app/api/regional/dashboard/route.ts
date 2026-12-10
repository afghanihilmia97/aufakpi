import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getSessionProfile, hasRole } from "@/lib/auth-server";
import { extractYearAndMonth, matchesAnyYearMonth, matchesYearMonth } from "@/lib/month-filter";
import { getRegionalByBranch } from "@/lib/regional-branches";

function getAdminSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );
}

function resolveBranchRegional(b: { name?: string | null; code?: string | null; regional?: string | null }): "Regional 1" | "Regional 2" {
  return getRegionalByBranch(b.name, b.code, b.regional);
}

async function safeQuery<T>(promise: PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  try {
    const res = await promise;
    if (res.error || !res.data) return [];
    return res.data;
  } catch {
    return [];
  }
}

export async function GET(req: NextRequest) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, ["ADMIN", "REGIONAL_1", "REGIONAL_2"])) {
    return NextResponse.json({ error: "Forbidden — khusus Admin atau Akun Regional" }, { status: 403 });
  }

  const sp = req.nextUrl.searchParams;
  const regRaw = (sp.get("regional") || sp.get("reg") || "Regional 1").trim();

  // KUNCI KETAT DI SERVER: akun REGIONAL_1 selalu dipaksa ke Regional 1, REGIONAL_2 selalu ke Regional 2
  const isReg2 =
    profile.role === "REGIONAL_1"
      ? false
      : profile.role === "REGIONAL_2"
        ? true
        : regRaw === "2" || regRaw.toLowerCase() === "regional 2";
  const regionalLabel: "Regional 1" | "Regional 2" = isReg2 ? "Regional 2" : "Regional 1";
  const regionalId = isReg2 ? 2 : 1;

  const yearParam = (sp.get("year") || "").trim();
  const monthParam = (sp.get("month") || "").trim();

  const admin = getAdminSupabase();

  const fetchAllMachines = async () => {
    const rows: { id: string; category: string; branch_name: string; start_date?: string | null; created_at?: string | null }[] = [];
    for (let from = 0; from < 10000; from += 1000) {
      const { data, error } = await admin
        .from("tech_rental_machines")
        .select("id, category, branch_name, start_date, created_at")
        .range(from, from + 999);
      if (error || !data || data.length === 0) break;
      rows.push(...data);
      if (data.length < 1000) break;
    }
    return rows;
  };

  const [
    branchesRaw,
    salesRaw,
    marketingsRaw,
    techsRaw,
    usersRaw,
    userBranchesRaw,
    arInvoicesRaw,
    arPaymentsRaw,
    finTxRaw,
    claimsRaw,
    googleAdsRaw,
    withdrawalsRaw,
    serviceCallsRaw,
    serviceReportsRaw,
    pmReportsRaw,
    pipelinesRaw,
    closingsRaw,
    allMachines,
    hrdEmployeesRaw,
  ] = await Promise.all([
    safeQuery<{ id: string; code: string; name: string; pic?: string | null; address?: string | null; regional?: string | null; is_active?: boolean }>(
      admin.from("tech_branches").select("id, code, name, pic, address, regional, is_active").order("name", { ascending: true })
    ),
    safeQuery<{ id: string; sales_code?: string | null; name: string; regional_id: number; is_active: boolean }>(
      admin.from("sales").select("id, sales_code, name, regional_id, is_active").limit(1000)
    ),
    safeQuery<{ id: string; user_id?: string | null; name: string; regional_id?: number | null; is_active: boolean }>(
      admin.from("marketing").select("id, user_id, name, regional_id, is_active").limit(1000)
    ),
    safeQuery<{ id: string; user_id?: string | null; name: string; is_active: boolean; branch_id?: string | null }>(
      admin.from("tech_technicians").select("id, user_id, name, is_active, branch_id").limit(2000)
    ),
    safeQuery<{ id: string; full_name: string; role: string; is_active: boolean }>(
      admin.from("users").select("id, full_name, role, is_active").limit(2000)
    ),
    safeQuery<{ user_id: string; branch_id: string }>(
      admin.from("tech_user_branches").select("user_id, branch_id").limit(5000)
    ),
    safeQuery<{ id: string; branch_name: string; billing_period?: string | null; issue_date?: string | null; due_date?: string | null; total_amount: number; paid_amount?: number; status?: string | null; created_at?: string }>(
      admin.from("ar_invoices").select("id, branch_name, billing_period, issue_date, due_date, total_amount, paid_amount, status, created_at").limit(5000)
    ),
    safeQuery<{ id: string; invoice_id: string; payment_date: string; amount: number }>(
      admin.from("ar_payments").select("id, invoice_id, payment_date, amount").limit(5000)
    ),
    safeQuery<{ id: string; tx_date: string; tx_type: string; branch_name?: string | null; amount: number }>(
      admin.from("fin_transactions").select("id, tx_date, tx_type, branch_name, amount").eq("tx_type", "OUT").limit(5000)
    ),
    safeQuery<{ id: string; branch_name?: string | null; claim_date?: string | null; amount: number; status?: string | null; created_at?: string }>(
      admin.from("tech_operational_claims").select("id, branch_name, claim_date, amount, status, created_at").limit(5000)
    ),
    safeQuery<{ id: string; ad_date: string; sales_id?: string | null; marketing_user_id?: string | null; clicks: number; cost: number; cpc: number }>(
      admin.from("marketing_google_ads").select("id, ad_date, sales_id, marketing_user_id, clicks, cost, cpc").limit(5000)
    ),
    safeQuery<{ id: string; sn?: string | null; machine_type?: string | null; client_pt?: string | null; branch_name: string; withdrawal_date?: string | null; reason?: string | null; created_at?: string }>(
      admin.from("tech_machine_withdrawals").select("id, sn, machine_type, client_pt, branch_name, withdrawal_date, reason, created_at").order("withdrawal_date", { ascending: false }).limit(5000)
    ),
    safeQuery<{ id: string; tanggal?: string | null; branch_name?: string | null; status?: string | null; created_at?: string }>(
      admin.from("tech_service_calls").select("id, tanggal, branch_name, status, created_at").limit(5000)
    ),
    safeQuery<{ id: string; branch_name?: string | null; report_date?: string | null; created_at?: string }>(
      admin.from("tech_service_reports").select("id, branch_name, report_date, created_at").limit(5000)
    ),
    safeQuery<{ id: string; tanggal?: string | null; branch_name?: string | null; created_at?: string }>(
      admin.from("tech_pm_reports").select("id, tanggal, branch_name, created_at").limit(5000)
    ),
    safeQuery<{ id: string; sales_id: string; tanggal_masuk?: string | null; sumber_lead?: string | null; prospektif?: string | null; nurturing?: string | null; closing_unit?: number | null; created_at?: string }>(
      admin.from("sales_pipeline").select("id, sales_id, tanggal_masuk, sumber_lead, prospektif, nurturing, closing_unit, created_at").limit(10000)
    ),
    safeQuery<{ id: string; sales_id: string; transaction_date: string; category: string; unit_count: number; pipeline_id?: string | null; notes?: string | null; created_at?: string }>(
      admin.from("sales_transactions").select("id, sales_id, transaction_date, category, unit_count, pipeline_id, notes, created_at").limit(10000)
    ),
    fetchAllMachines(),
    safeQuery<{ id: string; full_name: string; division: string; position?: string | null; branch_name: string; phone?: string | null; status: string }>(
      admin.from("hrd_employees").select("id, full_name, division, position, branch_name, phone, status").limit(3000)
    ),
  ]);

  // Regional branches
  const regionalBranches = branchesRaw.filter((b) => resolveBranchRegional(b) === regionalLabel);
  const regionalBranchIds = new Set(regionalBranches.map((b) => b.id));
  const branchNameById = new Map(regionalBranches.map((b) => [b.id, b.name]));
  const regionalBranchNames = new Set(regionalBranches.map((b) => String(b.name || "").trim().toLowerCase()));

  const isRegionalBranch = (bName?: string | null) =>
    regionalBranchNames.has(String(bName || "").trim().toLowerCase());

  // Regional sales & marketing
  const regionalSales = salesRaw.filter((s) => Number(s.regional_id) === regionalId);
  const regionalSalesIds = new Set(regionalSales.map((s) => s.id));
  const regionalMarketings = marketingsRaw.filter((m) => Number(m.regional_id) === regionalId);
  const regionalMarketingUserIds = new Set(
    regionalMarketings.map((m) => m.user_id).filter(Boolean) as string[]
  );

  // Available years
  const availableYearsSet = new Set<string>();
  for (const m of allMachines) {
    const y = extractYearAndMonth(m.start_date).year || extractYearAndMonth(m.created_at).year;
    if (y) availableYearsSet.add(y);
  }
  for (const c of closingsRaw) {
    const y = extractYearAndMonth(c.transaction_date).year;
    if (y) availableYearsSet.add(y);
  }
  const availableYears = Array.from(availableYearsSet).sort((a, b) => Number(b) - Number(a));

  // 1. Keuangan: Omset, Cash-In, Pengeluaran, Laba Rugi, Piutang Macet
  const todayIso = new Date().toISOString().slice(0, 10);
  const filteredInvoices = arInvoicesRaw.filter(
    (inv) =>
      isRegionalBranch(inv.branch_name) &&
      matchesAnyYearMonth(
        inv as unknown as Record<string, unknown>,
        ["billing_period", "issue_date", "created_at"],
        yearParam,
        monthParam
      )
  );
  const omsetInvoice = filteredInvoices.reduce((s, r) => s + Number(r.total_amount || 0), 0);

  const invoiceBranchById = new Map(
    arInvoicesRaw.map((i) => [i.id, String(i.branch_name || "").trim().toLowerCase()])
  );
  const regionalPayments = arPaymentsRaw.filter((p) => {
    const bKey = invoiceBranchById.get(p.invoice_id);
    if (!bKey || !regionalBranchNames.has(bKey)) return false;
    return matchesYearMonth(p.payment_date, yearParam, monthParam);
  });
  const cashInAr = regionalPayments.reduce((s, r) => s + Number(r.amount || 0), 0);
  const omset = omsetInvoice > 0 ? omsetInvoice : cashInAr;

  const filteredFinOut = finTxRaw.filter(
    (t) => isRegionalBranch(t.branch_name) && matchesYearMonth(t.tx_date, yearParam, monthParam)
  );
  const pengeluaranFin = filteredFinOut.reduce((s, t) => s + Number(t.amount || 0), 0);

  const filteredClaims = claimsRaw.filter(
    (c) =>
      isRegionalBranch(c.branch_name) &&
      String(c.status || "").toLowerCase() !== "rejected" &&
      matchesYearMonth(c.claim_date || c.created_at, yearParam, monthParam)
  );
  const pengeluaranClaim = filteredClaims.reduce((s, c) => s + Number(c.amount || 0), 0);

  const regionalAds = googleAdsRaw.filter((a) => {
    const belongs =
      (a.sales_id && regionalSalesIds.has(a.sales_id)) ||
      (a.marketing_user_id && regionalMarketingUserIds.has(a.marketing_user_id));
    if (!belongs) return false;
    return matchesYearMonth(a.ad_date, yearParam, monthParam);
  });
  const pengeluaranAds = regionalAds.reduce((s, a) => s + Number(a.cost || 0), 0);
  const totalPengeluaran = pengeluaranFin + pengeluaranClaim + pengeluaranAds;
  const labaRugi = omset - totalPengeluaran;
  const marginPersen = omset > 0 ? Math.round((labaRugi / omset) * 1000) / 10 : 0;

  // Piutang Macet (unpaid & due_date < today)
  const overdueInvoices = filteredInvoices.filter((inv) => {
    const remaining = Math.max(0, Number(inv.total_amount || 0) - Number(inv.paid_amount || 0));
    const st = String(inv.status || "").toUpperCase();
    return remaining > 0 && st !== "LUNAS" && inv.due_date && inv.due_date < todayIso;
  });
  const piutangMacet = overdueInvoices.reduce(
    (s, inv) => s + Math.max(0, Number(inv.total_amount || 0) - Number(inv.paid_amount || 0)),
    0
  );
  const piutangMacetCount = overdueInvoices.length;

  // Finance breakdown per branch
  const financeByBranch = regionalBranches.map((b) => {
    const bKey = b.name.trim().toLowerCase();
    const bInv = filteredInvoices.filter((i) => String(i.branch_name || "").trim().toLowerCase() === bKey);
    const bOmset = bInv.reduce((s, i) => s + Number(i.total_amount || 0), 0);
    const bCashIn = regionalPayments
      .filter((p) => invoiceBranchById.get(p.invoice_id) === bKey)
      .reduce((s, p) => s + Number(p.amount || 0), 0);
    const bFinOut = filteredFinOut
      .filter((t) => String(t.branch_name || "").trim().toLowerCase() === bKey)
      .reduce((s, t) => s + Number(t.amount || 0), 0);
    const bClaim = filteredClaims
      .filter((c) => String(c.branch_name || "").trim().toLowerCase() === bKey)
      .reduce((s, c) => s + Number(c.amount || 0), 0);
    const bExp = bFinOut + bClaim;
    const bRev = bOmset > 0 ? bOmset : bCashIn;
    const bNet = bRev - bExp;
    const bMargin = bRev > 0 ? Math.round((bNet / bRev) * 1000) / 10 : 0;
    const bOverdue = overdueInvoices.filter((i) => String(i.branch_name || "").trim().toLowerCase() === bKey);
    const bBadDebt = bOverdue.reduce(
      (s, i) => s + Math.max(0, Number(i.total_amount || 0) - Number(i.paid_amount || 0)),
      0
    );
    return {
      branch: b.name,
      code: b.code,
      omset: bRev,
      cashIn: bCashIn,
      pengeluaranFin: bFinOut,
      pengeluaranClaim: bClaim,
      totalPengeluaran: bExp,
      labaRugi: bNet,
      marginPersen: bMargin,
      piutangMacet: bBadDebt,
      piutangMacetCount: bOverdue.length,
    };
  });

  // 2. Sales & Marketing: Leads, CPC, Conversion, Closing & Per-Sales Performance
  const pipelineById = new Map(pipelinesRaw.map((p) => [p.id, p]));
  const regionalPipelines = pipelinesRaw.filter(
    (p) =>
      regionalSalesIds.has(p.sales_id) &&
      matchesYearMonth(p.tanggal_masuk || p.created_at, yearParam, monthParam)
  );
  const isProspek = (p: { prospektif?: string | null }) => {
    const v = String(p.prospektif || "").trim().toLowerCase();
    return v.includes("prospek") && !v.includes("non") && !v.includes("tidak");
  };
  const allLeads = regionalPipelines.length;
  const prospek = regionalPipelines.filter(isProspek).length;
  const nonProspek = Math.max(0, allLeads - prospek);

  const totalAdsClicks = regionalAds.reduce((s, a) => s + Number(a.clicks || 0), 0);
  const avgCpcFallback =
    regionalAds.length > 0
      ? Math.round(regionalAds.reduce((s, a) => s + Number(a.cpc || 0), 0) / regionalAds.length)
      : 0;
  const cpcAllIklan = totalAdsClicks > 0 ? Math.round(pengeluaranAds / totalAdsClicks) : avgCpcFallback;

  const regionalClosings = closingsRaw.filter(
    (c) =>
      regionalSalesIds.has(c.sales_id) &&
      matchesYearMonth(c.transaction_date || c.created_at, yearParam, monthParam)
  );

  let closingSewa = 0;
  let closingJual = 0;
  let closingDatabase = 0;
  let closingSosmed = 0;
  let repeatOrder = 0;

  for (const c of regionalClosings) {
    const units = Math.max(1, Number(c.unit_count || 1));
    const cat = String(c.category || "").toUpperCase();
    if (cat.startsWith("SEWA")) closingSewa += units;
    else closingJual += units;

    const linkedPipe = c.pipeline_id ? pipelineById.get(c.pipeline_id) : undefined;
    const combinedText = `${cat} ${c.notes || ""} ${linkedPipe?.sumber_lead || ""}`.toLowerCase();
    if (/database|\bdb\b/.test(combinedText)) closingDatabase += units;
    if (/sosmed|media\s*sosial|meta|tiktok|instagram|facebook|\big\b|\bfb\b/.test(combinedText)) {
      closingSosmed += units;
    }
    if (/repeat\s*order|\bro\b|repeat/.test(combinedText)) repeatOrder += units;
  }

  const allClosing = closingSewa + closingJual;
  const prospekRate = allLeads > 0 ? Math.round((prospek / allLeads) * 1000) / 10 : 0;
  const closingRate = prospek > 0 ? Math.round((allClosing / prospek) * 1000) / 10 : 0;

  const salesPerformance = regionalSales
    .map((s) => {
      const sPipes = regionalPipelines.filter((p) => p.sales_id === s.id);
      const sLeads = sPipes.length;
      const sProspek = sPipes.filter(isProspek).length;
      const sClosings = regionalClosings.filter((c) => c.sales_id === s.id);
      let sSewa = 0;
      let sJual = 0;
      for (const c of sClosings) {
        const u = Math.max(1, Number(c.unit_count || 1));
        if (String(c.category || "").toUpperCase().startsWith("SEWA")) sSewa += u;
        else sJual += u;
      }
      const sTotal = sSewa + sJual;
      return {
        id: s.id,
        name: s.name,
        salesCode: s.sales_code || "-",
        is_active: s.is_active !== false,
        allLeads: sLeads,
        prospek: sProspek,
        nonProspek: Math.max(0, sLeads - sProspek),
        closingSewa: sSewa,
        closingJual: sJual,
        totalClosing: sTotal,
        prospekRate: sLeads > 0 ? Math.round((sProspek / sLeads) * 1000) / 10 : 0,
        closingRate: sProspek > 0 ? Math.round((sTotal / sProspek) * 1000) / 10 : 0,
      };
    })
    .sort((a, b) => b.totalClosing - a.totalClosing || b.allLeads - a.allLeads);

  // 3. Armada & Teknisi
  const filteredWithdrawals = withdrawalsRaw.filter(
    (w) =>
      isRegionalBranch(w.branch_name) &&
      matchesYearMonth(w.withdrawal_date || w.created_at, yearParam, monthParam)
  );
  const tarikMesin = filteredWithdrawals.length;

  const filteredCalls = serviceCallsRaw.filter(
    (c) => isRegionalBranch(c.branch_name) && matchesYearMonth(c.tanggal || c.created_at, yearParam, monthParam)
  );
  const openServiceCalls = filteredCalls.filter(
    (c) => !["selesai", "done", "closed"].includes(String(c.status || "").trim().toLowerCase())
  ).length;
  const filteredServiceReports = serviceReportsRaw.filter(
    (r) => isRegionalBranch(r.branch_name) && matchesYearMonth(r.report_date || r.created_at, yearParam, monthParam)
  );
  const filteredPmReports = pmReportsRaw.filter(
    (p) => isRegionalBranch(p.branch_name) && matchesYearMonth(p.tanggal || p.created_at, yearParam, monthParam)
  );

  const branchMap = new Map<string, { branch: string; code: string; total: number; bw: number; color: number }>();
  for (const b of regionalBranches) {
    branchMap.set(b.name.trim().toLowerCase(), {
      branch: b.name,
      code: b.code,
      total: 0,
      bw: 0,
      color: 0,
    });
  }

  let totalMesinSewa = 0;
  let totalBw = 0;
  let totalColor = 0;
  for (const m of allMachines) {
    if (!isRegionalBranch(m.branch_name)) continue;
    if (!matchesAnyYearMonth(m as unknown as Record<string, unknown>, ["start_date", "created_at"], yearParam, monthParam)) {
      continue;
    }
    const key = String(m.branch_name || "").trim().toLowerCase();
    const entry = branchMap.get(key);
    if (!entry) continue;
    entry.total += 1;
    totalMesinSewa += 1;
    if (m.category === "Sewa Color") {
      entry.color += 1;
      totalColor += 1;
    } else {
      entry.bw += 1;
      totalBw += 1;
    }
  }
  const branchMachines = Array.from(branchMap.values()).sort((a, b) => b.total - a.total);

  const armadaByBranch = regionalBranches.map((b) => {
    const bKey = b.name.trim().toLowerCase();
    const bm = branchMap.get(bKey);
    const bCalls = filteredCalls.filter((c) => String(c.branch_name || "").trim().toLowerCase() === bKey);
    const bOpen = bCalls.filter(
      (c) => !["selesai", "done", "closed"].includes(String(c.status || "").trim().toLowerCase())
    ).length;
    return {
      branch: b.name,
      code: b.code,
      totalMesin: bm?.total || 0,
      bw: bm?.bw || 0,
      color: bm?.color || 0,
      tarikMesin: filteredWithdrawals.filter((w) => String(w.branch_name || "").trim().toLowerCase() === bKey).length,
      serviceCalls: bCalls.length,
      openServiceCalls: bOpen,
      laporanService: filteredServiceReports.filter((r) => String(r.branch_name || "").trim().toLowerCase() === bKey).length,
      laporanPm: filteredPmReports.filter((p) => String(p.branch_name || "").trim().toLowerCase() === bKey).length,
    };
  });

  const recentWithdrawals = filteredWithdrawals.slice(0, 200).map((w) => ({
    id: w.id,
    withdrawal_date: w.withdrawal_date || String(w.created_at || "").slice(0, 10),
    sn: w.sn || "-",
    machine_type: w.machine_type || "-",
    client_pt: w.client_pt || "-",
    branch_name: w.branch_name,
    reason: w.reason || "-",
  }));

  // 4. Cabang & Karyawan (gabungan Teknisi, Sales, Marketing, dan user cabang AR/Kepala Teknisi)
  const employees: {
    id: string;
    name: string;
    roleLabel: string;
    division: string;
    branch_name: string;
    is_active: boolean;
  }[] = [];

  const seenUserIds = new Set<string>();

  for (const t of techsRaw) {
    if (!t.branch_id || !regionalBranchIds.has(t.branch_id)) continue;
    if (t.user_id) seenUserIds.add(t.user_id);
    employees.push({
      id: `tech-${t.id}`,
      name: t.name,
      roleLabel: "Teknisi",
      division: "Teknisi",
      branch_name: branchNameById.get(t.branch_id) || "-",
      is_active: t.is_active !== false,
    });
  }

  for (const s of regionalSales) {
    employees.push({
      id: `sales-${s.id}`,
      name: s.name,
      roleLabel: "Sales",
      division: "Sales",
      branch_name: regionalLabel,
      is_active: s.is_active !== false,
    });
  }

  for (const m of regionalMarketings) {
    if (m.user_id) seenUserIds.add(m.user_id);
    employees.push({
      id: `mkt-${m.id}`,
      name: m.name,
      roleLabel: "Marketing",
      division: "Marketing",
      branch_name: regionalLabel,
      is_active: m.is_active !== false,
    });
  }

  // Tambah akun user AR / Kepala Teknisi yang terhubung ke cabang di regional ini via tech_user_branches
  const userById = new Map(usersRaw.map((u) => [u.id, u]));
  const userBranchesMap = new Map<string, string[]>();
  for (const ub of userBranchesRaw) {
    if (!regionalBranchIds.has(ub.branch_id)) continue;
    const bName = branchNameById.get(ub.branch_id);
    if (!bName) continue;
    const list = userBranchesMap.get(ub.user_id) || [];
    if (!list.includes(bName)) list.push(bName);
    userBranchesMap.set(ub.user_id, list);
  }
  for (const [uid, bNames] of Array.from(userBranchesMap.entries())) {
    if (seenUserIds.has(uid)) continue;
    const u = userById.get(uid);
    if (!u) continue;
    const div = u.role.includes("AR") ? "AR" : u.role.includes("FINANCE") ? "Finance" : "Teknisi";
    employees.push({
      id: `usr-${u.id}`,
      name: u.full_name,
      roleLabel: u.role.replace(/_/g, " "),
      division: div,
      branch_name: bNames.join(", "),
      is_active: u.is_active !== false,
    });
  }

  // Tambah karyawan dari hrd_employees di cabang wilayah regional ini
  const seenNames = new Set(employees.map((e) => e.name.trim().toLowerCase()));
  for (const he of hrdEmployeesRaw) {
    if (!isRegionalBranch(he.branch_name)) continue;
    const key = String(he.full_name || "").trim().toLowerCase();
    if (!key || seenNames.has(key)) continue;
    seenNames.add(key);
    employees.push({
      id: `hrd-${he.id}`,
      name: he.full_name,
      roleLabel: he.position || he.division || "Staff",
      division: he.division || "Umum",
      branch_name: he.branch_name,
      is_active: he.status === "AKTIF",
    });
  }

  const activeBranches = regionalBranches.filter((b) => b.is_active !== false).length;
  const activeTechs = techsRaw.filter((t) => t.is_active && t.branch_id && regionalBranchIds.has(t.branch_id)).length;
  const activeSales = regionalSales.filter((s) => s.is_active !== false).length;
  const activeMarketings = regionalMarketings.filter((m) => m.is_active !== false).length;
  const activeOtherStaff = employees.filter(
    (e) => e.is_active && (e.id.startsWith("usr-") || e.id.startsWith("hrd-"))
  ).length;
  const totalKaryawan = activeTechs + activeSales + activeMarketings + activeOtherStaff;

  const branchSummary = regionalBranches.map((b) => {
    const bKey = b.name.trim().toLowerCase();
    const bm = branchMap.get(bKey);
    const bEmpCount = employees.filter(
      (e) => e.is_active && e.branch_name.toLowerCase().includes(bKey)
    ).length;
    return {
      id: b.id,
      code: b.code,
      name: b.name,
      pic: b.pic || "-",
      address: b.address || "",
      is_active: b.is_active !== false,
      totalMesin: bm?.total || 0,
      bw: bm?.bw || 0,
      color: bm?.color || 0,
      totalKaryawan: bEmpCount,
    };
  });

  return NextResponse.json({
    regional: regionalLabel,
    regionalId,
    viewerRole: profile.role,
    canSwitchRegional: profile.role === "ADMIN",
    availableYears,
    branches: regionalBranches.map((b) => ({ id: b.id, code: b.code, name: b.name })),
    kpi: {
      omset,
      cashInAr,
      totalPengeluaran,
      pengeluaranFin,
      pengeluaranClaim,
      pengeluaranAds,
      labaRugi,
      marginPersen,
      piutangMacet,
      piutangMacetCount,
      totalKaryawan,
      activeTechs,
      activeSales,
      activeMarketings,
      activeOtherStaff,
      activeBranches,
      totalBranches: regionalBranches.length,
      tarikMesin,
      openServiceCalls,
      totalServiceCalls: filteredCalls.length,
      laporanService: filteredServiceReports.length,
      laporanPm: filteredPmReports.length,
      allLeads,
      prospek,
      nonProspek,
      cpcAllIklan,
      totalAdsClicks,
      prospekRate,
      closingRate,
      allClosing,
      closingSewa,
      closingJual,
      closingDatabase,
      closingSosmed,
      repeatOrder,
      totalMesinSewa,
      totalBw,
      totalColor,
    },
    branchMachines,
    financeByBranch,
    salesPerformance,
    armadaByBranch,
    recentWithdrawals,
    branchSummary,
    employees,
  });
}
