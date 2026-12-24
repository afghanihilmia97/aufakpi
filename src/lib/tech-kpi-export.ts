import ExcelJS from "exceljs";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import {
  getKpiMonthName,
  type TechKpiRow,
  type TechKpiTargetConfig,
} from "@/lib/tech-kpi";

interface ExportKpiParams {
  month: number;
  year: number;
  branchLabel: string;
  targets: TechKpiTargetConfig;
  rows: TechKpiRow[];
  avgScore: number;
}

function fmtScore(n: number): string {
  return n.toFixed(1).replace(".", ",");
}

export async function exportTechKpiExcel(params: ExportKpiParams): Promise<void> {
  const { month, year, branchLabel, targets, rows, avgScore } = params;
  const monthName = getKpiMonthName(month);

  const wb = new ExcelJS.Workbook();
  wb.creator = "PT. AUFA JAYA INDONESIA";
  wb.created = new Date();

  const ws = wb.addWorksheet(`KPI Teknisi ${monthName}`.slice(0, 31), {
    pageSetup: {
      paperSize: 9,
      orientation: "landscape",
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
    },
  });

  const totalCols = 13;

  ws.mergeCells(1, 1, 1, totalCols);
  const c1 = ws.getCell(1, 1);
  c1.value = "PT. AUFA JAYA INDONESIA";
  c1.font = { name: "Calibri", size: 15, bold: true, color: { argb: "FFFFFFFF" } };
  c1.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F1C2E" } };
  c1.alignment = { horizontal: "center", vertical: "middle" };
  ws.getRow(1).height = 28;

  ws.mergeCells(2, 1, 2, totalCols);
  const c2 = ws.getCell(2, 1);
  c2.value = `LAPORAN KPI PERFORMA TEKNISI - ${monthName.toUpperCase()} ${year}`;
  c2.font = { name: "Calibri", size: 12, bold: true, color: { argb: "FF0F1C2E" } };
  c2.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE8F1FA" } };
  c2.alignment = { horizontal: "center", vertical: "middle" };
  ws.getRow(2).height = 22;

  ws.mergeCells(3, 1, 3, totalCols);
  const c3 = ws.getCell(3, 1);
  c3.value = `Cabang: ${branchLabel} | Target PM: ${targets.target_pm_monthly} (${targets.weight_pm}%) | Target Service: ${targets.target_service_monthly} (${targets.weight_service}%) | Service Call: ${targets.weight_service_call}% | Kehadiran: ${targets.weight_attendance}% | CR Berulang: ${targets.weight_repeat_cr}% | Rata-rata Tim: ${fmtScore(avgScore)}`;
  c3.font = { name: "Calibri", size: 9.5, italic: true, color: { argb: "FF334155" } };
  c3.alignment = { horizontal: "center", vertical: "middle" };
  ws.getRow(3).height = 18;

  ws.addRow([]);

  const headers = [
    "Rank",
    "Nama Teknisi",
    "Cabang",
    "Laporan PM",
    "Total Copy PM",
    "Laporan Service",
    "Service Call Selesai",
    "CR Berulang",
    "Skor CR Berulang",
    "Rata-rata Durasi",
    "Kehadiran Tepat Waktu",
    "Skor KPI",
    "Grade",
  ];

  const headerRow = ws.addRow(headers);
  headerRow.height = 24;
  headerRow.eachCell((cell) => {
    cell.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F1C2E" } };
    cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
    cell.border = {
      top: { style: "thin", color: { argb: "FFCBD5E1" } },
      bottom: { style: "thin", color: { argb: "FFCBD5E1" } },
      left: { style: "thin", color: { argb: "FFCBD5E1" } },
      right: { style: "thin", color: { argb: "FFCBD5E1" } },
    };
  });

  rows.forEach((r, idx) => {
    const excelRow = ws.addRow([
      r.rank,
      r.name,
      r.branch,
      `${r.actualPm} / ${r.targetPm}`,
      r.pmTotalCopy,
      `${r.actualService} / ${r.targetService}`,
      `${r.completedCalls} / ${r.totalCalls}`,
      r.repeatCrCount === 0 ? "0x (Tuntas)" : `${r.repeatCrCount}x Berulang`,
      r.scoreRepeatCr,
      r.avgDurationLabel,
      r.hasAttendanceData ? `${r.onTimeDays}/${r.attendanceDays} hr (${Math.round(r.scoreAttendance)}%)` : "-",
      r.totalScore,
      `${r.grade} (${r.gradeLabel})`,
    ]);
    excelRow.height = 20;

    excelRow.eachCell((cell, colNumber) => {
      cell.border = {
        top: { style: "thin", color: { argb: "FFE2E8F0" } },
        bottom: { style: "thin", color: { argb: "FFE2E8F0" } },
        left: { style: "thin", color: { argb: "FFE2E8F0" } },
        right: { style: "thin", color: { argb: "FFE2E8F0" } },
      };

      const isZebra = idx % 2 === 1;
      cell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: isZebra ? "FFF8FAFC" : "FFFFFFFF" },
      };
      cell.font = { name: "Calibri", size: 9.5, color: { argb: "FF0F1C2E" } };

      if (
        colNumber === 1 ||
        colNumber === 4 ||
        colNumber === 6 ||
        colNumber === 7 ||
        colNumber === 8 ||
        colNumber === 9 ||
        colNumber === 10 ||
        colNumber === 11
      ) {
        cell.alignment = { horizontal: "center", vertical: "middle" };
        if (colNumber === 8) {
          cell.font = {
            name: "Calibri",
            size: 9.5,
            bold: true,
            color: { argb: r.repeatCrCount === 0 ? "FF065F46" : "FF9F1239" },
          };
        }
        if (colNumber === 9) {
          cell.numFmt = "0.0";
        }
      } else if (colNumber === 5) {
        cell.alignment = { horizontal: "right", vertical: "middle" };
        cell.numFmt = "#,##0";
      } else if (colNumber === 12) {
        cell.alignment = { horizontal: "center", vertical: "middle" };
        cell.numFmt = "0.0";
        cell.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FF0F1C2E" } };
      } else if (colNumber === 13) {
        cell.alignment = { horizontal: "center", vertical: "middle" };
        const gradeColor =
          r.grade === "A"
            ? { bg: "FFD1FAE5", fg: "FF065F46" }
            : r.grade === "B"
              ? { bg: "FFE0F2FE", fg: "FF075985" }
              : r.grade === "C"
                ? { bg: "FFFEF3C7", fg: "FF92400E" }
                : { bg: "FFFFE4E6", fg: "FF9F1239" };
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: gradeColor.bg } };
        cell.font = { name: "Calibri", size: 9.5, bold: true, color: { argb: gradeColor.fg } };
      } else {
        cell.alignment = { horizontal: "left", vertical: "middle" };
      }
    });
  });

  const widths = [7, 26, 15, 14, 15, 16, 18, 15, 15, 16, 22, 11, 20];
  widths.forEach((w, i) => {
    ws.getColumn(i + 1).width = w;
  });

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  const safeBranch = branchLabel.replace(/[^a-zA-Z0-9]+/g, "-");
  a.download = `KPI-Teknisi-${safeBranch}-${year}-${String(month).padStart(2, "0")}.xlsx`;
  a.click();
  URL.revokeObjectURL(url);
}

export function exportTechKpiPdf(params: ExportKpiParams): void {
  const { month, year, branchLabel, targets, rows, avgScore } = params;
  const monthName = getKpiMonthName(month);

  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();

  // Header Banner
  doc.setFillColor(15, 28, 46);
  doc.rect(0, 0, pageWidth, 24, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.text("PT. AUFA JAYA INDONESIA", 14, 10);
  doc.setFontSize(10);
  doc.setFont("helvetica", "normal");
  doc.text(
    `Laporan KPI Performa Teknisi | Periode ${monthName} ${year} | Cabang: ${branchLabel}`,
    14,
    17
  );

  doc.setFontSize(9);
  doc.text(`Rata-rata Skor Tim: ${fmtScore(avgScore)} / 100`, pageWidth - 14, 10, {
    align: "right",
  });
  doc.text(
    `Bobot: PM ${targets.weight_pm}% | Service ${targets.weight_service}% | Call ${targets.weight_service_call}% | Hadir ${targets.weight_attendance}% | CR Ulang ${targets.weight_repeat_cr}%`,
    pageWidth - 14,
    17,
    { align: "right" }
  );

  autoTable(doc, {
    startY: 29,
    head: [
      [
        "Rank",
        "Nama Teknisi",
        "Cabang",
        "PM",
        "Service",
        "Call",
        "CR Berulang",
        "Skor CR",
        "Durasi",
        "Kehadiran",
        "Skor KPI",
        "Grade",
      ],
    ],
    body: rows.map((r) => [
      String(r.rank),
      r.name,
      r.branch,
      `${r.actualPm}/${r.targetPm}`,
      `${r.actualService}/${r.targetService}`,
      `${r.completedCalls}/${r.totalCalls}`,
      r.repeatCrCount === 0 ? "0x (Tuntas)" : `${r.repeatCrCount}x Berulang`,
      fmtScore(r.scoreRepeatCr),
      r.avgDurationLabel,
      r.hasAttendanceData
        ? `${r.onTimeDays}/${r.attendanceDays} hr (${Math.round(r.scoreAttendance)}%)`
        : "-",
      fmtScore(r.totalScore),
      `${r.grade} - ${r.gradeLabel}`,
    ]),
    styles: {
      fontSize: 8,
      cellPadding: 2.2,
      textColor: [15, 28, 46],
    },
    headStyles: {
      fillColor: [15, 28, 46],
      textColor: [255, 255, 255],
      fontStyle: "bold",
      halign: "center",
    },
    columnStyles: {
      0: { halign: "center", cellWidth: 11 },
      1: { cellWidth: 40 },
      2: { cellWidth: 23 },
      3: { halign: "center", cellWidth: 18 },
      4: { halign: "center", cellWidth: 18 },
      5: { halign: "center", cellWidth: 16 },
      6: { halign: "center", cellWidth: 24 },
      7: { halign: "center", cellWidth: 16 },
      8: { halign: "center", cellWidth: 21 },
      9: { halign: "center", cellWidth: 28 },
      10: { halign: "center", fontStyle: "bold", cellWidth: 18 },
      11: { halign: "center", cellWidth: 28 },
    },
    alternateRowStyles: {
      fillColor: [245, 247, 250],
    },
  });

  const safeBranch = branchLabel.replace(/[^a-zA-Z0-9]+/g, "-");
  doc.save(`KPI-Teknisi-${safeBranch}-${year}-${String(month).padStart(2, "0")}.pdf`);
}
