import { createServerSupabase } from "@/lib/supabase/server";
import { calculateMarketingPerformance, calculateSalesPerformance } from "@/lib/calculations";
import { isAllowedForMarketing } from "@/lib/marketing-access";
import type {
  DailyActivity,
  Marketing,
  MonthlyTarget,
  PointSetting,
  SalesPerson,
  SalesPipeline,
  SalesTransaction,
} from "@/types/database";

async function fetchPaginated<T>(
  buildQuery: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>
): Promise<T[]> {
  const all: T[] = [];
  const PAGE = 1000;
  let from = 0;
  while (from < 20000) {
    const { data, error } = await buildQuery(from, from + PAGE - 1);
    if (error || !data || data.length === 0) break;
    all.push(...data);
    if (data.length < PAGE) break;
    from += PAGE;
  }
  return all;
}

type SlimPipeline = Pick<
  SalesPipeline,
  "id" | "sales_id" | "tanggal_masuk" | "sumber_lead" | "prospektif" | "nurturing" | "closing_category" | "closing_unit" | "nama" | "instansi" | "proof_url"
>;

export async function loadAnalyticsDataset(params: {
  year: number;
  month: number;
  regionalId?: number | null;
  salesId?: string | null;
  marketingId?: string | null;
}) {
  const supabase = await createServerSupabase();

  // year === 0 -> Semua Periode; month === 0 -> Semua Bulan dalam tahun tsb; month 1..12 -> 1 bulan spesifik
  let start: string | null = null;
  let end: string | null = null;
  if (params.year > 0) {
    if (params.month >= 1 && params.month <= 12) {
      start = `${params.year}-${String(params.month).padStart(2, "0")}-01`;
      const endDateObj = new Date(params.year, params.month, 0);
      end = `${params.year}-${String(params.month).padStart(2, "0")}-${String(endDateObj.getDate()).padStart(2, "0")}`;
    } else {
      start = `${params.year}-01-01`;
      end = `${params.year}-12-31`;
    }
  }

  const targetYear = params.year > 0 ? params.year : new Date().getFullYear();
  const targetMonth = params.month >= 1 && params.month <= 12 ? params.month : new Date().getMonth() + 1;

  // Pilih hanya kolom ringan yang dibutuhkan kalkulasi (hemat 85%+ bandwidth DB karena tidak menarik teks pain_poin)
  const [salesRes, mktRes, msRes, activities, transactions, pipelines, targetRes, pointRes] = await Promise.all([
    supabase.from("sales").select("id, sales_code, name, username, regional_id, marketing_id, default_monthly_target, is_active, regional:regional_id(name), marketing:marketing_id(name)").eq("is_active", true),
    supabase.from("marketing").select("id, code, name, regional_id, is_active, is_acoid_manager, lead_sources").eq("is_active", true),
    supabase.from("marketing_sales").select("marketing_id, sales_id"),
    fetchPaginated<DailyActivity>((from, to) => {
      let q = supabase.from("daily_activities").select("id, sales_id, activity_date, call_prospek, call_non_prospek").range(from, to);
      if (params.salesId) q = q.eq("sales_id", params.salesId);
      if (start && end) q = q.gte("activity_date", start).lte("activity_date", end);
      return q as PromiseLike<{ data: DailyActivity[] | null; error: unknown }>;
    }),
    fetchPaginated<SalesTransaction>((from, to) => {
      let q = supabase.from("sales_transactions").select("id, sales_id, pipeline_id, transaction_date, category, unit_count").range(from, to);
      if (params.salesId) q = q.eq("sales_id", params.salesId);
      if (start && end) q = q.gte("transaction_date", start).lte("transaction_date", end);
      return q as PromiseLike<{ data: SalesTransaction[] | null; error: unknown }>;
    }),
    fetchPaginated<SlimPipeline>((from, to) => {
      let q = supabase
        .from("sales_pipeline")
        .select("id, sales_id, tanggal_masuk, sumber_lead, prospektif, nurturing, closing_category, closing_unit, nama, instansi, proof_url")
        .range(from, to);
      if (params.salesId) q = q.eq("sales_id", params.salesId);
      if (start && end) q = q.gte("tanggal_masuk", start).lte("tanggal_masuk", end);
      return q as PromiseLike<{ data: SlimPipeline[] | null; error: unknown }>;
    }),
    supabase.from("monthly_targets").select("id, sales_id, year, month, target_point").eq("year", targetYear).eq("month", targetMonth),
    supabase.from("point_settings").select("*"),
  ]);

  const marketingSalesMap = new Map<string, Set<string>>();
  for (const row of msRes.data || []) {
    if (!row.marketing_id || !row.sales_id) continue;
    if (!marketingSalesMap.has(row.marketing_id)) marketingSalesMap.set(row.marketing_id, new Set());
    marketingSalesMap.get(row.marketing_id)!.add(row.sales_id);
  }
  for (const s of salesRes.data || []) {
    const mid = (s as { marketing_id?: string | null }).marketing_id;
    const sid = (s as { id?: string }).id;
    if (mid && sid) {
      if (!marketingSalesMap.has(mid)) marketingSalesMap.set(mid, new Set());
      marketingSalesMap.get(mid)!.add(sid);
    }
  }

  let salesList: SalesPerson[] = (salesRes.data || []).map((s: Record<string, unknown>) => ({
    ...(s as unknown as SalesPerson),
    regional_name: (s.regional as { name?: string } | null)?.name ?? `Regional ${s.regional_id}`,
    marketing_name: (s.marketing as { name?: string } | null)?.name ?? "-",
  }));

  if (params.regionalId) salesList = salesList.filter((s) => s.regional_id === params.regionalId);
  if (params.salesId) salesList = salesList.filter((s) => s.id === params.salesId);

  const marketingList = (mktRes.data || []) as Marketing[];
  let activePipelines = pipelines;
  let activeTransactions = transactions;
  let activeActivities = activities;

  if (params.marketingId) {
    const allowedForMkt = marketingSalesMap.get(params.marketingId) || new Set<string>();
    salesList = salesList.filter((s) => allowedForMkt.has(s.id) || s.marketing_id === params.marketingId);

    const activeMkt = marketingList.find((m) => m.id === params.marketingId);
    const mktIsAcoid = Boolean(activeMkt?.is_acoid_manager);
    const mktLeadSources = Array.isArray(activeMkt?.lead_sources) ? activeMkt.lead_sources : [];
    const isRegularMkt = !mktIsAcoid && mktLeadSources.length === 0;

    const allowedPipeIds = new Set<string>();
    const excludedPipeIds = new Set<string>();
    activePipelines = pipelines.filter((p) => {
      const ok = isAllowedForMarketing(p.sumber_lead, mktIsAcoid, mktLeadSources);
      if (ok) allowedPipeIds.add(p.id);
      else excludedPipeIds.add(p.id);
      return ok;
    });

    if (isRegularMkt) {
      activeTransactions = transactions.filter((tx) => !(tx.pipeline_id && excludedPipeIds.has(tx.pipeline_id)));
    } else {
      activeActivities = [];
      activeTransactions = transactions.filter((tx) => Boolean(tx.pipeline_id && allowedPipeIds.has(tx.pipeline_id)));
    }
  }

  const syntheticActivities: DailyActivity[] = activePipelines.map((p) => ({
    id: `pip-act-${p.id}`,
    sales_id: p.sales_id,
    activity_date: p.tanggal_masuk,
    call_prospek: p.prospektif === "Prospek" ? 1 : 0,
    call_non_prospek: p.prospektif === "Non Prospek" ? 1 : 0,
    notes: "",
    created_at: p.tanggal_masuk,
  }));

  // Pipeline Closing yang sudah tersinkron ke Closing Mesin dihitung dari sales_transactions saja (hindari hitung ganda).
  // Diambil tanpa filter tanggal agar tetap terdeteksi walau tanggal closing diubah ke bulan lain.
  const linkedRows = await fetchPaginated<{ pipeline_id: string | null }>((from, to) => {
    let q = supabase.from("sales_transactions").select("pipeline_id").not("pipeline_id", "is", null).range(from, to);
    if (params.salesId) q = q.eq("sales_id", params.salesId);
    return q as PromiseLike<{ data: { pipeline_id: string | null }[] | null; error: unknown }>;
  });
  const syncedPipelineIds = new Set(linkedRows.map((r) => r.pipeline_id).filter(Boolean) as string[]);

  const syntheticTransactions: SalesTransaction[] = activePipelines
    .filter((p) => p.nurturing === "Closing" && p.closing_category && Number(p.closing_unit || 0) > 0 && !syncedPipelineIds.has(p.id))
    .map((p) => ({
      id: `pip-tx-${p.id}`,
      sales_id: p.sales_id,
      transaction_date: p.tanggal_masuk,
      category: p.closing_category!,
      unit_count: Number(p.closing_unit || 1),
      notes: `${p.nama} (${p.instansi})`,
      proof_url: p.proof_url ?? null,
      created_at: p.tanggal_masuk,
    }));

  const combinedActivities = [...activeActivities, ...syntheticActivities];
  const combinedTransactions = [...activeTransactions, ...syntheticTransactions];

  const salesPerformance = calculateSalesPerformance({
    salesList,
    activities: combinedActivities,
    transactions: combinedTransactions,
    targets: (targetRes.data || []) as MonthlyTarget[],
    pointSettings: (pointRes.data || []) as PointSetting[],
  });

  const marketingPerformance = calculateMarketingPerformance(
    marketingList,
    salesPerformance,
    {
      marketingSalesMap,
      activities,
      pipelines,
      transactions,
      syncedPipelineIds,
      pointSettings: (pointRes.data || []) as PointSetting[],
    }
  );

  return {
    salesPerformance,
    marketingPerformance,
    pointSettings: (pointRes.data || []) as PointSetting[],
  };
}
