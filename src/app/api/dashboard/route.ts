import { NextResponse } from "next/server";
import { getSessionProfile, hasRole } from "@/lib/auth-server";
import { loadAnalyticsDataset } from "@/lib/analytics-loader";

export async function GET(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, ["ADMIN", "MANAGER_SALES", "MANAGER_MARKETING", "MARKETING", "SALES"])) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const year = searchParams.has("year") ? Number(searchParams.get("year")) : 0;
  const month = searchParams.has("month") ? Number(searchParams.get("month")) : 0;
  const regionalId = searchParams.get("regionalId") ? Number(searchParams.get("regionalId")) : null;
  const salesId = profile.role === "SALES" ? profile.sales_id : searchParams.get("salesId");
  const marketingId = profile.role === "MARKETING" ? profile.marketing_id : searchParams.get("marketingId");

  const current = await loadAnalyticsDataset({ year, month, regionalId, salesId, marketingId });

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
  });
}
