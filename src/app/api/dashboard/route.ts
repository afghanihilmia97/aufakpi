import { NextResponse } from "next/server";
import { createServerSupabase } from "@/lib/supabase/server";
import { getSessionProfile, hasRole } from "@/lib/auth-server";
import { loadAnalyticsDataset } from "@/lib/analytics-loader";
import { isAllowedForMarketing } from "@/lib/marketing-access";
import { computeCallAnalytics, type RawPipelineCall } from "@/lib/call-source-utils";

export const dynamic = "force-dynamic";

async function fetchAllPipelineForCalls(params: {
  regionalId?: number | null;
  salesId?: string | null;
  marketingId?: string | null;
}): Promise<RawPipelineCall[]> {
  const supabase = await createServerSupabase();

  const [salesRes, mktRes, msRes] = await Promise.all([
    supabase
      .from("sales")
      .select("id, name, regional_id, marketing_id, regional:regional_id(name)")
      .eq("is_active", true),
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

  const salesMap = new Map<string, { name: string; regional_id: number; regional_name: string; marketing_id: string | null }>();
  for (const s of (salesRes.data || []) as Array<Record<string, unknown>>) {
    const id = String(s.id || "");
    if (!id) continue;
    const regObj = s.regional as { name?: string } | null;
    const regId = Number(s.regional_id || 0);
    salesMap.set(id, {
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

  return result;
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

  const [current, rawCallRows] = await Promise.all([
    loadAnalyticsDataset({ year, month, regionalId, salesId, marketingId }),
    fetchAllPipelineForCalls({ regionalId, salesId, marketingId }),
  ]);

  const callAnalytics = computeCallAnalytics({
    allRows: rawCallRows,
    filterYear: year,
    filterMonth: month,
  });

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
    const prevYear = month === 1 ? year - 1 : year;
    const previous = await loadAnalyticsDataset({ year: prevYear, month: prevMonth, regionalId, salesId, marketingId });
    prevSummary = sum(previous.salesPerformance);
    prevSalesPerformance = previous.salesPerformance;
  }

  return NextResponse.json({
    role: profile.role,
    period: { year, month },
    summary: {
      ...currSummary,
      pencapaian_target: currSummary.total_target > 0
        ? Number(((currSummary.total_point / currSummary.total_target) * 100).toFixed(1))
        : 0,
    },
    previous_summary: prevSummary,
    previous_sales_performance: prevSalesPerformance,
    sales_performance: current.salesPerformance,
    marketing_performance: current.marketingPerformance,
    call_analytics: callAnalytics,
  });
}
