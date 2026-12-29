import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { createServerSupabase } from "@/lib/supabase/server";
import { getSessionProfile, hasRole } from "@/lib/auth-server";
import { loadAnalyticsDataset } from "@/lib/analytics-loader";
import { isAllowedForMarketing } from "@/lib/marketing-access";
import {
  classifyCallSource,
  computeCallAnalytics,
  getWibDateInfo,
  type RawPipelineCall,
} from "@/lib/call-source-utils";

export const dynamic = "force-dynamic";

const TARGET_EDIT_ROLES = new Set(["ADMIN", "MANAGER_MARKETING", "MANAGER_SALES"]);
const SHORT_MONTHS_TITLE = [
  "",
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Ags",
  "Sep",
  "Okt",
  "Nov",
  "Des",
];

function getServiceDb() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false } });
}

interface SalesMeta {
  id: string;
  name: string;
  regional_id: number;
  regional_name: string;
  marketing_id: string | null;
}

async function fetchAllPipelineForCalls(params: {
  regionalId?: number | null;
  salesId?: string | null;
  marketingId?: string | null;
}): Promise<{ rows: RawPipelineCall[]; activeSalesList: SalesMeta[] }> {
  const supabase = await createServerSupabase();

  const [salesRes, mktRes, msRes] = await Promise.all([
    supabase
      .from("sales")
      .select("id, name, regional_id, marketing_id, regional:regional_id(name)")
      .eq("is_active", true)
      .order("name", { ascending: true }),
    params.marketingId
      ? supabase
          .from("marketing")
          .select("id, is_acoid_manager, lead_sources")
          .eq("id", params.marketingId)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    params.marketingId
      ? supabase
          .from("marketing_sales")
          .select("sales_id")
          .eq("marketing_id", params.marketingId)
      : Promise.resolve({ data: null }),
  ]);

  const salesMap = new Map<string, SalesMeta>();
  for (const s of (salesRes.data || []) as Array<Record<string, unknown>>) {
    const id = String(s.id || "");
    if (!id) continue;
    const regObj = s.regional as { name?: string } | null;
    const regId = Number(s.regional_id || 0);
    salesMap.set(id, {
      id,
      name: String(s.name || "-"),
      regional_id: regId,
      regional_name: regObj?.name || (regId ? `Regional ${regId}` : "-"),
      marketing_id: s.marketing_id ? String(s.marketing_id) : null,
    });
  }

  let allowedSalesIds: Set<string> | null = null;
  if (params.salesId) {
    allowedSalesIds = new Set([params.salesId]);
  } else if (params.regionalId) {
    allowedSalesIds = new Set(
      Array.from(salesMap.entries())
        .filter(([, meta]) => meta.regional_id === params.regionalId)
        .map(([id]) => id)
    );
  }

  if (params.marketingId) {
    const mktSalesSet = new Set<string>();
    for (const row of (msRes.data || []) as Array<{ sales_id?: string }>) {
      if (row.sales_id) mktSalesSet.add(row.sales_id);
    }
    for (const [sid, meta] of salesMap.entries()) {
      if (meta.marketing_id === params.marketingId) mktSalesSet.add(sid);
    }
    if (allowedSalesIds) {
      allowedSalesIds = new Set(Array.from(allowedSalesIds).filter((id) => mktSalesSet.has(id)));
    } else {
      allowedSalesIds = mktSalesSet;
    }
  }

  const activeSalesList = Array.from(salesMap.values()).filter(
    (s) => !allowedSalesIds || allowedSalesIds.has(s.id)
  );

  const mktData = mktRes.data as { is_acoid_manager?: boolean; lead_sources?: string[] } | null;
  const mktIsAcoid = Boolean(mktData?.is_acoid_manager);
  const mktLeadSources = Array.isArray(mktData?.lead_sources) ? mktData.lead_sources : [];

  const allRaw: Array<Record<string, unknown>> = [];
  const PAGE = 1000;
  for (let from = 0; from < 20000; from += PAGE) {
    let q = supabase
      .from("sales_pipeline")
      .select("id, sales_id, tanggal_masuk, nama, instansi, sumber_lead, account_name, prospektif, nurturing, closing_unit, pain_poin")
      .eq("is_dummy", false)
      .range(from, from + PAGE - 1);

    if (params.salesId) q = q.eq("sales_id", params.salesId);

    const { data, error } = await q;
    if (error || !data || data.length === 0) break;
    allRaw.push(...(data as Array<Record<string, unknown>>));
    if (data.length < PAGE) break;
  }

  const result: RawPipelineCall[] = [];
  for (const row of allRaw) {
    const sid = String(row.sales_id || "");
    if (allowedSalesIds && !allowedSalesIds.has(sid)) continue;
    if (params.marketingId) {
      if (!isAllowedForMarketing(row.sumber_lead ? String(row.sumber_lead) : null, mktIsAcoid, mktLeadSources)) {
        continue;
      }
    }
    const meta = salesMap.get(sid);
    result.push({
      id: String(row.id || ""),
      sales_id: sid,
      sales_name: meta?.name || "-",
      regional_name: meta?.regional_name || "-",
      tanggal_masuk: String(row.tanggal_masuk || "").slice(0, 10),
      nama: String(row.nama || "-"),
      instansi: String(row.instansi || "-"),
      sumber_lead: row.sumber_lead ? String(row.sumber_lead) : null,
      account_name: row.account_name ? String(row.account_name) : null,
      prospektif: row.prospektif ? String(row.prospektif) : null,
      nurturing: row.nurturing ? String(row.nurturing) : null,
      closing_unit: Number(row.closing_unit || 0),
      pain_poin: row.pain_poin ? String(row.pain_poin) : null,
    });
  }

  return { rows: result, activeSalesList };
}

export async function GET(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (
    !hasRole(profile, [
      "ADMIN",
      "MANAGER_SALES",
      "MANAGER_MARKETING",
      "MARKETING",
      "SALES",
      "REGIONAL_1",
      "REGIONAL_2",
      "SEKRETARIS_OWNER",
    ])
  ) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const year = searchParams.has("year") ? Number(searchParams.get("year")) : 0;
  const month = searchParams.has("month") ? Number(searchParams.get("month")) : 0;
  let regionalId = searchParams.get("regionalId") ? Number(searchParams.get("regionalId")) : null;
  if (profile.role === "REGIONAL_1") regionalId = 1;
  if (profile.role === "REGIONAL_2") regionalId = 2;

  const salesId = profile.role === "SALES" ? profile.sales_id : searchParams.get("salesId");
  const marketingId = profile.role === "MARKETING" ? profile.marketing_id : searchParams.get("marketingId");

  const { currentYear, currentMonth } = getWibDateInfo();
  const activeYear = year > 0 ? year : currentYear;
  const activeMonth = month >= 1 && month <= 12 ? month : 0; // 0 = semua bulan tahun aktif
  const targetLookupMonth = activeMonth > 0 ? activeMonth : currentMonth;
  const prevYear = activeYear - 1;

  const adminDb = getServiceDb() || (await createServerSupabase());

  const [current, callBundle, targetsRes] = await Promise.all([
    loadAnalyticsDataset({ year, month, regionalId, salesId, marketingId }),
    fetchAllPipelineForCalls({ regionalId, salesId, marketingId }),
    adminDb
      .from("marketing_sales_targets")
      .select("sales_id, sales_name, year, month, target_google_ads")
      .in("year", [activeYear, prevYear]),
  ]);

  const { rows: rawCallRows, activeSalesList } = callBundle;

  const callAnalytics = computeCallAnalytics({
    allRows: rawCallRows,
    filterYear: year,
    filterMonth: month,
  });

  // --- Digital Prospek Analytics (Google Ads / Website, Meta Ads, TikTok + Targets) ---
  const allowedSalesNamesLower = new Set(activeSalesList.map((s) => s.name.trim().toLowerCase()));
  const targetRows = ((targetsRes.data || []) as Array<{
    sales_id?: string | null;
    sales_name: string;
    year: number;
    month: number;
    target_google_ads: number;
  }>).filter((t) => allowedSalesNamesLower.has(String(t.sales_name || "").trim().toLowerCase()));

  // Target map untuk periode terpilih (per sales)
  const salesTargetMap = new Map<string, number>();
  // Target bulanan untuk tren YoY (key: "YYYY-MM")
  const monthlyTargetMap = new Map<string, number>();

  for (const t of targetRows) {
    const keyYm = `${t.year}-${String(t.month).padStart(2, "0")}`;
    const val = Math.max(0, Number(t.target_google_ads || 0));
    monthlyTargetMap.set(keyYm, (monthlyTargetMap.get(keyYm) || 0) + val);

    if (t.year === activeYear && (activeMonth === 0 || t.month === activeMonth)) {
      const sKey = String(t.sales_name || "").trim().toLowerCase();
      salesTargetMap.set(sKey, (salesTargetMap.get(sKey) || 0) + val);
    }
  }

  // Hitung aktual per sales & tren 12 bulan YoY
  const salesActualMap = new Map<string, { googleAds: number; metaAds: number; tiktok: number }>();
  for (const s of activeSalesList) {
    salesActualMap.set(s.name.trim().toLowerCase(), { googleAds: 0, metaAds: 0, tiktok: 0 });
  }

  const trendBuckets = new Map<
    string,
    { googleAds: number; totalCalls: number; prospekCalls: number }
  >();

  const periodPrefix =
    activeMonth > 0
      ? `${activeYear}-${String(activeMonth).padStart(2, "0")}`
      : `${activeYear}-`;

  for (const r of rawCallRows) {
    const dt = String(r.tanggal_masuk || "").slice(0, 10);
    if (dt.length < 7) continue;
    const ym = dt.slice(0, 7);
    const yr = Number(dt.slice(0, 4));
    const cls = classifyCallSource(r.sumber_lead, r.account_name);
    const isGoogleAdsOrWeb = cls.sourceLabel === "Google Ads" || cls.channel === "Website";
    const isMeta = cls.channel === "Media Sosial" && cls.socialGroup === "Meta";
    const isTiktok = cls.channel === "Media Sosial" && cls.socialGroup === "TikTok";
    const isProspek = String(r.prospektif || "").trim().toLowerCase() === "prospek";

    if (yr === activeYear || yr === prevYear) {
      const b = trendBuckets.get(ym) || { googleAds: 0, totalCalls: 0, prospekCalls: 0 };
      b.totalCalls += 1;
      if (isProspek) b.prospekCalls += 1;
      if (isGoogleAdsOrWeb) b.googleAds += 1;
      trendBuckets.set(ym, b);
    }

    if (dt.startsWith(periodPrefix)) {
      const sKey = String(r.sales_name || "").trim().toLowerCase();
      const cur = salesActualMap.get(sKey) || { googleAds: 0, metaAds: 0, tiktok: 0 };
      if (isGoogleAdsOrWeb) cur.googleAds += 1;
      if (isMeta) cur.metaAds += 1;
      if (isTiktok) cur.tiktok += 1;
      salesActualMap.set(sKey, cur);
    }
  }

  const salesRows = activeSalesList.map((s) => {
    const sKey = s.name.trim().toLowerCase();
    const target = salesTargetMap.get(sKey) || 0;
    const act = salesActualMap.get(sKey) || { googleAds: 0, metaAds: 0, tiktok: 0 };
    return {
      sales_id: s.id,
      sales_name: s.name,
      regional_name: s.regional_name,
      target_google_ads: target,
      actual_google_ads: act.googleAds,
      meta_ads: act.metaAds,
      tiktok: act.tiktok,
    };
  });

  const totalTargetGoogleAds = salesRows.reduce((a, b) => a + b.target_google_ads, 0);
  const totalActualGoogleAds = salesRows.reduce((a, b) => a + b.actual_google_ads, 0);
  const totalMetaAds = salesRows.reduce((a, b) => a + b.meta_ads, 0);
  const totalTiktok = salesRows.reduce((a, b) => a + b.tiktok, 0);
  const googleAdsAchievementPct =
    totalTargetGoogleAds > 0
      ? Math.round((totalActualGoogleAds / totalTargetGoogleAds) * 100)
      : totalActualGoogleAds > 0
        ? 100
        : 0;

  const monthlyTrend = Array.from({ length: 12 }, (_, idx) => {
    const m = idx + 1;
    const mm = String(m).padStart(2, "0");
    const currKey = `${activeYear}-${mm}`;
    const prevKey = `${prevYear}-${mm}`;
    const cb = trendBuckets.get(currKey) || { googleAds: 0, totalCalls: 0, prospekCalls: 0 };
    const pb = trendBuckets.get(prevKey) || { googleAds: 0, totalCalls: 0, prospekCalls: 0 };
    const currTarget = monthlyTargetMap.get(currKey) || 0;
    const prevTarget = monthlyTargetMap.get(prevKey) || 0;

    const currPct =
      currTarget > 0
        ? Math.round((cb.googleAds / currTarget) * 100)
        : cb.totalCalls > 0
          ? Math.round((cb.googleAds / cb.totalCalls) * 100)
          : 0;
    const prevPct =
      prevTarget > 0
        ? Math.round((pb.googleAds / prevTarget) * 100)
        : pb.totalCalls > 0
          ? Math.round((pb.googleAds / pb.totalCalls) * 100)
          : 0;

    return {
      month: m,
      label: SHORT_MONTHS_TITLE[m],
      curr_actual: cb.googleAds,
      curr_target: currTarget,
      curr_pct: currPct,
      prev_actual: pb.googleAds,
      prev_target: prevTarget,
      prev_pct: prevPct,
    };
  });

  const digitalProspek = {
    active_year: activeYear,
    prev_year: prevYear,
    active_month: activeMonth,
    target_edit_month: targetLookupMonth,
    can_edit_targets: TARGET_EDIT_ROLES.has(profile.role),
    totals: {
      target_google_ads: totalTargetGoogleAds,
      actual_google_ads: totalActualGoogleAds,
      achievement_pct: googleAdsAchievementPct,
      meta_ads: totalMetaAds,
      tiktok: totalTiktok,
    },
    monthly_trend: monthlyTrend,
    sales_rows: salesRows,
  };

  // --- Summary Eksisting ---
  const sum = (rows: typeof current.salesPerformance) => ({
    total_call_prospek: rows.reduce((a, b) => a + b.call_prospek, 0),
    total_call_non_prospek: rows.reduce((a, b) => a + b.call_non_prospek, 0),
    total_unit: rows.reduce((a, b) => a + b.unit, 0),
    total_point: Number(rows.reduce((a, b) => a + b.point, 0).toFixed(2)),
    total_transactions: rows.reduce((a, b) => a + b.total_transactions, 0),
    total_target: rows.reduce((a, b) => a + b.target_point, 0),
    active_sales: rows.length,
  });

  const currSummary = sum(current.salesPerformance);

  let prevSummary = {
    total_call_prospek: 0,
    total_call_non_prospek: 0,
    total_unit: 0,
    total_point: 0,
    total_transactions: 0,
    total_target: 0,
    active_sales: current.salesPerformance.length,
  };

  let prevSalesPerformance: typeof current.salesPerformance = [];

  if (year > 0 && month >= 1 && month <= 12) {
    const prevMonth = month === 1 ? 12 : month - 1;
    const prevYearNum = month === 1 ? year - 1 : year;
    const previous = await loadAnalyticsDataset({
      year: prevYearNum,
      month: prevMonth,
      regionalId,
      salesId,
      marketingId,
    });
    prevSummary = sum(previous.salesPerformance);
    prevSalesPerformance = previous.salesPerformance;
  }

  return NextResponse.json({
    role: profile.role,
    period: { year, month },
    summary: {
      ...currSummary,
      pencapaian_target:
        currSummary.total_target > 0
          ? Number(((currSummary.total_point / currSummary.total_target) * 100).toFixed(1))
          : 0,
    },
    previous_summary: prevSummary,
    previous_sales_performance: prevSalesPerformance,
    sales_performance: current.salesPerformance,
    marketing_performance: current.marketingPerformance,
    call_analytics: callAnalytics,
    digital_prospek: digitalProspek,
  });
}
