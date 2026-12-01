import { NextResponse } from "next/server";
import { getSessionProfile, hasRole, logAudit } from "@/lib/auth-server";
import { loadAnalyticsDataset } from "@/lib/analytics-loader";
import { generateRegionalExcelBuffer } from "@/lib/export";

export async function GET(request: Request) {
  const profile = await getSessionProfile();
  if (!hasRole(profile, ["ADMIN", "MANAGER_SALES", "MANAGER_MARKETING"])) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const now = new Date();
  const year = Number(searchParams.get("year") || now.getFullYear());
  const month = Number(searchParams.get("month") || now.getMonth() + 1);

  const dataset = await loadAnalyticsDataset({ year, month });
  const reg1 = dataset.salesPerformance.filter((r) => r.regional_id === 1);
  const reg2 = dataset.salesPerformance.filter((r) => r.regional_id === 2);

  const buffer = await generateRegionalExcelBuffer({
    title: "LAPORAN PERFORMA SALES & MARKETING",
    periodLabel: `${year}-${String(month).padStart(2, "0")}`,
    reg1,
    reg2,
  });

  await logAudit({
    actor: profile!,
    action: "EXPORT",
    entity_type: "report_excel",
    new_data: { year, month },
  });

  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="Laporan-Sales-${year}-${String(month).padStart(2, "0")}.xlsx"`,
    },
  });
}
