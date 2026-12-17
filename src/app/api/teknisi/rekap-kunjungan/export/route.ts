import { NextResponse } from "next/server";
import { getSessionProfile, hasRole, logAudit } from "@/lib/auth-server";
import { getTechBranchScope } from "@/lib/tech-branch-scope";
import { getMonthName, loadVisitRecapDataset } from "@/lib/tech-visit-recap";
import {
  generateVisitRecapExcelBuffer,
  generateVisitRecapPdfBuffer,
} from "@/lib/tech-visit-recap-export";
import type { UserRole } from "@/types/database";

const ALLOWED_ROLES: UserRole[] = ["ADMIN", "MANAGER_TEKNISI", "KEPALA_TEKNISI"];

export async function GET(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, ALLOWED_ROLES)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const format = (searchParams.get("format") || "excel").toLowerCase();
  const requestedBranch = (searchParams.get("branch") || "").trim();
  const now = new Date();
  const year = Number(searchParams.get("year") || now.getFullYear());
  const month = Number(searchParams.get("month") || now.getMonth() + 1);

  const scope = await getTechBranchScope(profile);
  const result = await loadVisitRecapDataset({
    scope,
    requestedBranch: requestedBranch || undefined,
    year,
    month,
  });

  if (result.forbidden || !result.dataset) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const dataset = result.dataset;
  const safeBranch = (dataset.selectedBranch || "Cabang").replace(/[^a-zA-Z0-9_-]/g, "_");
  const monthName = getMonthName(dataset.month);
  const fileBase = `Rekap-Kunjungan-Teknisi-${safeBranch}-${monthName}-${dataset.year}`;

  await logAudit({
    actor: profile,
    action: "EXPORT",
    entity_type: format === "pdf" ? "tech_visit_recap_pdf" : "tech_visit_recap_excel",
    new_data: { branch: dataset.selectedBranch, year: dataset.year, month: dataset.month },
  });

  if (format === "pdf") {
    const buffer = generateVisitRecapPdfBuffer(dataset);
    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${fileBase}.pdf"`,
      },
    });
  }

  const buffer = await generateVisitRecapExcelBuffer(dataset);
  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${fileBase}.xlsx"`,
    },
  });
}
