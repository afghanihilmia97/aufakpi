import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getSessionProfile, hasRole } from "@/lib/auth-server";
import { extractYearAndMonth, matchesAnyYearMonth, matchesYearMonth } from "@/lib/month-filter";

const DEFAULT_REGIONAL_1 = new Set(["jakarta", "bekasi", "cikarang", "tangerang", "bogor", "bandung"]);
const DEFAULT_REGIONAL_2 = new Set(["cirebon", "purwakarta", "purwokerto", "semarang", "solo", "surabaya"]);

function getAdminSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );
}

function resolveBranchRegional(b: { name?: string | null; regional?: string | null }): "Regional 1" | "Regional 2" {
  const raw = String(b.regional || "").trim();
  if (raw === "Regional 1" || raw === "Regional 2") return raw;
  const n = String(b.name || "").trim().toLowerCase();
  if (DEFAULT_REGIONAL_2.has(n)) return "Regional 2";
  if (DEFAULT_REGIONAL_1.has(n)) return "Regional 1";
  return "Regional 1";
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
    arInvoicesRaw,
    arPaymentsRaw,
    finTxRaw,
    claimsRaw,
    googleAdsRaw,
    withdrawalsRaw,
    pipelinesRaw,
    closingsRaw,
    allMachines,
  ] = await Promise.all([
    safeQuery<{ id: string; code: string; name: string; regional?: string | null; is_active?: boolean }>(
      admin.from("tech_branches").select("id, code, name, regional, is_active").order("name", { ascending: true })
    ),
    safeQuery<{ id: string; name: string; regional_id: number; is_active: boolean }>(
      admin.from("sales").select("id, name, regional_id, is_active").limit(1000)
    ),
    safeQuery<{ id: string; user_id?: string | null; name: string; regional_id?: number | null; is_active: boolean }>(
      admin.from("marketing").select("id, user_id, name, regional_id, is_active").limit(1000)
    ),
    safeQuery<{ id: string; name: string; is_active: boolean; branch_id?: string | null }>(
      admin.from("tech_technicians").select("id, name, is_active, branch_id").limit(2000)
    ),
    safeQuery<{ id: string; branch_name: string; billing_period?: string | null; issue_date?: string | null; total_amount: number; created_at?: string }>(
      admin.from("ar_invoices").select("id, branch_name, billing_period, issue_date, total_amount, created_at").limit(5000)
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
    safeQuery<{ id: string; branch_name: string; withdrawal_date?: string | null; created_at?: string }>(
      admin.from("tech_machine_withdrawals").select("id, branch_name, withdrawal_date, created_at").limit(5000)
    ),
    safeQuery<{ id: string; sales_id: string; tanggal_masuk?: string | null; sumber_lead?: string | null; prospektif?: string | null; nurturing?: string | null; closing_unit?: number | null; created_at?: string }>(
      admin.from("sales_pipeline").select("id, sales_id, tanggal_masuk, sumber_lead, prospektif, nurturing, closing_unit, created_at").limit(10000)
    ),
    safeQuery<{ id: string; sales_id: string; transaction_date: string; category: string; unit_count: number; pipeline_id?: string | null; notes?: string | null; created_at?: string }>(
      admin.from("sales_transactions").select("id, sales_id, transaction_date, category, unit_count, pipeline_id, notes, created_at").limit(10000)
    ),
    fetchAllMachines(),
  ]);

  // Regional branches
  const regionalBranches = branchesRaw.filter((b) => resolveBranchRegional(b) === regionalLabel);
  const regionalBranchIds = new Set(regionalBranches.map((b) => b.id));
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

  // Available years across machines & closings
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

  // 1. Omset (AR Invoices on regional branches & period)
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

  const regionalInvoiceIds = new Set(
    arInvoicesRaw.filter((i) => isRegionalBranch(i.branch_name)).map((i) => i.id)
  );
  const cashInAr = arPaymentsRaw
    .filter((p) => regionalInvoiceIds.has(p.invoice_id) && matchesYearMonth(p.payment_date, yearParam, monthParam))
    .reduce((s, r) => s + Number(r.amount || 0), 0);

  const omset = omsetInvoice > 0 ? omsetInvoice : cashInAr;

  // 2. Laba Rugi (Omset - Pengeluaran Fin OUT - Claim Ops - Biaya Iklan Google Ads)
  const pengeluaranFin = finTxRaw
    .filter((t) => isRegionalBranch(t.branch_name) && matchesYearMonth(t.tx_date, yearParam, monthParam))
    .reduce((s, t) => s + Number(t.amount || 0), 0);

  const pengeluaranClaim = claimsRaw
    .filter(
      (c) =>
        isRegionalBranch(c.branch_name) &&
        String(c.status || "").toLowerCase() !== "rejected" &&
        matchesYearMonth(c.claim_date || c.created_at, yearParam, monthParam)
    )
    .reduce((s, c) => s + Number(c.amount || 0), 0);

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

  // 3. Jumlah Karyawan & Cabang
  const activeBranches = regionalBranches.filter((b) => b.is_active !== false).length;
  const activeTechs = techsRaw.filter((t) => t.is_active && t.branch_id && regionalBranchIds.has(t.branch_id)).length;
  const activeSales = regionalSales.filter((s) => s.is_active !== false).length;
  const activeMarketings = regionalMarketings.filter((m) => m.is_active !== false).length;
  const totalKaryawan = activeTechs + activeSales + activeMarketings;

  // 4. Jumlah Tarik Mesin
  const tarikMesin = withdrawalsRaw.filter(
    (w) =>
      isRegionalBranch(w.branch_name) &&
      matchesYearMonth(w.withdrawal_date || w.created_at, yearParam, monthParam)
  ).length;

  // 5. Pencapaian Total All Leads (sales_pipeline)
  const pipelineById = new Map(pipelinesRaw.map((p) => [p.id, p]));
  const regionalPipelines = pipelinesRaw.filter(
    (p) =>
      regionalSalesIds.has(p.sales_id) &&
      matchesYearMonth(p.tanggal_masuk || p.created_at, yearParam, monthParam)
  );
  const allLeads = regionalPipelines.length;
  const prospek = regionalPipelines.filter((p) => {
    const v = String(p.prospektif || "").trim().toLowerCase();
    return v.includes("prospek") && !v.includes("non") && !v.includes("tidak");
  }).length;
  const nonProspek = Math.max(0, allLeads - prospek);

  // 6. CPC All Iklan
  const totalAdsClicks = regionalAds.reduce((s, a) => s + Number(a.clicks || 0), 0);
  const avgCpcFallback =
    regionalAds.length > 0
      ? Math.round(regionalAds.reduce((s, a) => s + Number(a.cpc || 0), 0) / regionalAds.length)
      : 0;
  const cpcAllIklan = totalAdsClicks > 0 ? Math.round(pengeluaranAds / totalAdsClicks) : avgCpcFallback;

  // 8, 9, 10, 11. Closing Mesin (Sewa & Jual, Database, Sosmed, Repeat Order)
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
    if (cat.startsWith("SEWA")) {
      closingSewa += units;
    } else {
      closingJual += units;
    }

    const linkedPipe = c.pipeline_id ? pipelineById.get(c.pipeline_id) : undefined;
    const combinedText = `${cat} ${c.notes || ""} ${linkedPipe?.sumber_lead || ""}`.toLowerCase();

    if (/database|\bdb\b/.test(combinedText)) closingDatabase += units;
    if (/sosmed|media\s*sosial|meta|tiktok|instagram|facebook|\big\b|\bfb\b/.test(combinedText)) {
      closingSosmed += units;
    }
    if (/repeat\s*order|\bro\b|repeat/.test(combinedText)) repeatOrder += units;
  }

  const allClosing = closingSewa + closingJual;

  // 7. Rasio Konversi
  const prospekRate = allLeads > 0 ? Math.round((prospek / allLeads) * 1000) / 10 : 0;
  const closingRate = prospek > 0 ? Math.round((allClosing / prospek) * 1000) / 10 : 0;

  // 12. Jumlah Mesin Sewa per Cabang (ikuti filter Tahun & Bulan pada start_date / created_at)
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
      totalKaryawan,
      activeTechs,
      activeSales,
      activeMarketings,
      activeBranches,
      totalBranches: regionalBranches.length,
      tarikMesin,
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
  });
}
