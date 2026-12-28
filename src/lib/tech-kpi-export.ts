import ExcelJS from "exceljs";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import {
  MONTH_OPTIONS,
  getKpiMonthName,
  type TechAnnualDetailResponse,
  type TechKpiGrade,
  type TechKpiRow,
  type TechKpiTargetConfig,
} from "@/lib/tech-kpi";

interface ExportKpiParams {
  month: number | "ALL";
  year: number;
  branchLabel: string;
  targets: TechKpiTargetConfig;
  rows: TechKpiRow[];
  avgScore: number;
}

function fmtScore(n: number): string {
  return n.toFixed(1).replace(".", ",");
}

function getGradeExcelColors(grade: TechKpiGrade): { bg: string; fg: string } {
  if (grade === "A") return { bg: "FFD1FAE5", fg: "FF065F46" };
  if (grade === "B") return { bg: "FFE0F2FE", fg: "FF075985" };
  if (grade === "C") return { bg: "FFFEF3C7", fg: "FF92400E" };
  return { bg: "FFFFE4E6", fg: "FF9F1239" };
}

function downloadBlob(buffer: ArrayBuffer, filename: string) {
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export async function exportTechKpiExcel(params: ExportKpiParams): Promise<void> {
  const { month, year, branchLabel, targets, rows, avgScore } = params;
  const isAnnual = month === "ALL";
  const periodTitle = isAnnual
    ? `TAHUN ${year} (JAN-DES)`
    : `${getKpiMonthName(month).toUpperCase()} ${year}`;

  const wb = new ExcelJS.Workbook();
  wb.creator = "PT. AUFA JAYA INDONESIA";
  wb.created = new Date();

  const sheet1Name = isAnnual
    ? `Ringkasan ${year}`
    : `KPI Teknisi ${getKpiMonthName(month)}`.slice(0, 31);
  const ws = wb.addWorksheet(sheet1Name, {
    pageSetup: {
      paperSize: 9,
      orientation: "landscape",
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
    },
  });

  const totalCols = 14;

  ws.mergeCells(1, 1, 1, totalCols);
  const c1 = ws.getCell(1, 1);
  c1.value = "PT. AUFA JAYA INDONESIA";
  c1.font = { name: "Calibri", size: 15, bold: true, color: { argb: "FFFFFFFF" } };
  c1.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F1C2E" } };
  c1.alignment = { horizontal: "center", vertical: "middle" };
  ws.getRow(1).height = 28;

  ws.mergeCells(2, 1, 2, totalCols);
  const c2 = ws.getCell(2, 1);
  c2.value = `LAPORAN KPI PERFORMA TEKNISI - ${periodTitle}`;
  c2.font = { name: "Calibri", size: 12, bold: true, color: { argb: "FF0F1C2E" } };
  c2.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE8F1FA" } };
  c2.alignment = { horizontal: "center", vertical: "middle" };
  ws.getRow(2).height = 22;

  ws.mergeCells(3, 1, 3, totalCols);
  const c3 = ws.getCell(3, 1);
  c3.value = `Cabang: ${branchLabel} | Target PM: ${targets.target_pm_monthly}/bln (${targets.weight_pm}%) | Target Service: ${targets.target_service_monthly}/bln (${targets.weight_service}%) | Copy Service: ${targets.weight_service_call}% | Kehadiran: ${targets.weight_attendance}% | CR Berulang: ${targets.weight_repeat_cr}% | Rata-rata Tim: ${fmtScore(avgScore)}`;
  c3.font = { name: "Calibri", size: 9.5, italic: true, color: { argb: "FF334155" } };
  c3.alignment = { horizontal: "center", vertical: "middle" };
  ws.getRow(3).height = 18;

  ws.addRow([]);

  const headers = [
    "Rank",
    "Nama Teknisi",
    "Cabang",
    isAnnual ? "Total PM (Thn)" : "Laporan PM",
    "Total Copy PM",
    isAnnual ? "Total Service (Thn)" : "Laporan Service",
    "Copy Service Selesai",
    "Tarik Mesin",
    "CR Berulang",
    "Skor CR Berulang",
    "Rata-rata Durasi",
    "Kehadiran Tepat Waktu",
    isAnnual ? "Rata-rata KPI" : "Skor KPI",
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
      r.withdrawalsCount,
      r.repeatCrCount === 0 ? "0x (Tuntas)" : `${r.repeatCrCount}x Berulang`,
      r.scoreRepeatCr,
      r.avgDurationLabel,
      r.hasAttendanceData
        ? `${r.onTimeDays}/${r.attendanceDays} hr (${Math.round(r.scoreAttendance)}%)`
        : "-",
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
        colNumber === 11 ||
        colNumber === 12
      ) {
        cell.alignment = { horizontal: "center", vertical: "middle" };
        if (colNumber === 9) {
          cell.font = {
            name: "Calibri",
            size: 9.5,
            bold: true,
            color: { argb: r.repeatCrCount === 0 ? "FF065F46" : "FF9F1239" },
          };
        }
        if (colNumber === 10) {
          cell.numFmt = "0.0";
        }
      } else if (colNumber === 5) {
        cell.alignment = { horizontal: "right", vertical: "middle" };
        cell.numFmt = "#,##0";
      } else if (colNumber === 13) {
        cell.alignment = { horizontal: "center", vertical: "middle" };
        cell.numFmt = "0.0";
        cell.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FF0F1C2E" } };
      } else if (colNumber === 14) {
        cell.alignment = { horizontal: "center", vertical: "middle" };
        const gc = getGradeExcelColors(r.grade);
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: gc.bg } };
        cell.font = { name: "Calibri", size: 9.5, bold: true, color: { argb: gc.fg } };
      } else {
        cell.alignment = { horizontal: "left", vertical: "middle" };
      }
    });
  });

  const widths = [7, 26, 15, 16, 15, 18, 18, 13, 15, 15, 16, 22, 13, 20];
  widths.forEach((w, i) => {
    ws.getColumn(i + 1).width = w;
  });

  // Sheet 2: Matriks 12 Bulan (khusus mode 1 Tahun Full)
  if (isAnnual) {
    const ws2 = wb.addWorksheet(`Matriks 12 Bulan ${year}`.slice(0, 31), {
      pageSetup: {
        paperSize: 9,
        orientation: "landscape",
        fitToPage: true,
        fitToWidth: 1,
        fitToHeight: 0,
      },
    });

    const mCols = 17; // Rank, Nama, Cabang, Jan..Des (12), Rata-rata, Grade
    ws2.mergeCells(1, 1, 1, mCols);
    const m1 = ws2.getCell(1, 1);
    m1.value = `PT. AUFA JAYA INDONESIA - MATRIKS SKOR KPI 12 BULAN (${year})`;
    m1.font = { name: "Calibri", size: 13, bold: true, color: { argb: "FFFFFFFF" } };
    m1.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F1C2E" } };
    m1.alignment = { horizontal: "center", vertical: "middle" };
    ws2.getRow(1).height = 26;

    ws2.addRow([]);

    const mHeader = ws2.addRow([
      "Rank",
      "Nama Teknisi",
      "Cabang",
      ...MONTH_OPTIONS.map((m) => m.short),
      "Rata-rata",
      "Grade",
    ]);
    mHeader.height = 22;
    mHeader.eachCell((cell) => {
      cell.font = { name: "Calibri", size: 9.5, bold: true, color: { argb: "FFFFFFFF" } };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F1C2E" } };
      cell.alignment = { horizontal: "center", vertical: "middle" };
    });

    rows.forEach((r) => {
      const mb = r.monthlyBreakdown || [];
      const monthVals = MONTH_OPTIONS.map((mo) => {
        const item = mb.find((x) => x.month === mo.value);
        return item && item.hasActivity ? item.score : "-";
      });
      const row = ws2.addRow([
        r.rank,
        r.name,
        r.branch,
        ...monthVals,
        r.totalScore,
        r.grade,
      ]);
      row.height = 19;
      row.eachCell((cell, colNumber) => {
        cell.border = {
          top: { style: "thin", color: { argb: "FFE2E8F0" } },
          bottom: { style: "thin", color: { argb: "FFE2E8F0" } },
          left: { style: "thin", color: { argb: "FFE2E8F0" } },
          right: { style: "thin", color: { argb: "FFE2E8F0" } },
        };
        cell.font = { name: "Calibri", size: 9, color: { argb: "FF0F1C2E" } };
        if (colNumber === 2 || colNumber === 3) {
          cell.alignment = { horizontal: "left", vertical: "middle" };
        } else {
          cell.alignment = { horizontal: "center", vertical: "middle" };
        }
        if (colNumber >= 4 && colNumber <= 15) {
          const item = mb[colNumber - 4];
          if (item && item.hasActivity) {
            const gc = getGradeExcelColors(item.grade);
            cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: gc.bg } };
            cell.font = { name: "Calibri", size: 9, bold: true, color: { argb: gc.fg } };
            cell.numFmt = "0.0";
          } else {
            cell.font = { name: "Calibri", size: 9, color: { argb: "FF94A3B8" } };
          }
        } else if (colNumber === 16) {
          cell.numFmt = "0.0";
          cell.font = { name: "Calibri", size: 9.5, bold: true, color: { argb: "FF0F1C2E" } };
        } else if (colNumber === 17) {
          const gc = getGradeExcelColors(r.grade);
          cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: gc.bg } };
          cell.font = { name: "Calibri", size: 9.5, bold: true, color: { argb: gc.fg } };
        }
      });
    });

    const mWidths = [6, 24, 14, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 11, 8];
    mWidths.forEach((w, i) => {
      ws2.getColumn(i + 1).width = w;
    });
  }

  const buffer = await wb.xlsx.writeBuffer();
  const safeBranch = branchLabel.replace(/[^a-zA-Z0-9]+/g, "-");
  const periodSuffix = isAnnual ? `${year}-FULL` : `${year}-${String(month).padStart(2, "0")}`;
  downloadBlob(buffer as ArrayBuffer, `KPI-Teknisi-${safeBranch}-${periodSuffix}.xlsx`);
}

export function exportTechKpiPdf(params: ExportKpiParams): void {
  const { month, year, branchLabel, targets, rows, avgScore } = params;
  const isAnnual = month === "ALL";
  const periodLabel = isAnnual ? `Tahun ${year} (Jan-Des)` : `${getKpiMonthName(month)} ${year}`;

  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();

  doc.setFillColor(15, 28, 46);
  doc.rect(0, 0, pageWidth, 24, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.text("PT. AUFA JAYA INDONESIA", 14, 10);
  doc.setFontSize(10);
  doc.setFont("helvetica", "normal");
  doc.text(
    `Laporan KPI Performa Teknisi | Periode ${periodLabel} | Cabang: ${branchLabel}`,
    14,
    17
  );

  doc.setFontSize(9);
  doc.text(`Rata-rata Skor Tim: ${fmtScore(avgScore)} / 100`, pageWidth - 14, 10, {
    align: "right",
  });
  doc.text(
    `Bobot: PM ${targets.weight_pm}% | Service ${targets.weight_service}% | Copy Service ${targets.weight_service_call}% | Hadir ${targets.weight_attendance}% | CR Ulang ${targets.weight_repeat_cr}%`,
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
        "Copy Service",
        "Tarik",
        "CR Berulang",
        "Skor CR",
        "Durasi",
        "Kehadiran",
        isAnnual ? "Rata-rata" : "Skor KPI",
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
      `${r.withdrawalsCount} unit`,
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
      fontSize: 7.8,
      cellPadding: 2,
      textColor: [15, 28, 46],
    },
    headStyles: {
      fillColor: [15, 28, 46],
      textColor: [255, 255, 255],
      fontStyle: "bold",
      halign: "center",
    },
    columnStyles: {
      0: { halign: "center", cellWidth: 10 },
      1: { cellWidth: 36 },
      2: { cellWidth: 21 },
      3: { halign: "center", cellWidth: 17 },
      4: { halign: "center", cellWidth: 17 },
      5: { halign: "center", cellWidth: 15 },
      6: { halign: "center", cellWidth: 15 },
      7: { halign: "center", cellWidth: 22 },
      8: { halign: "center", cellWidth: 15 },
      9: { halign: "center", cellWidth: 19 },
      10: { halign: "center", cellWidth: 26 },
      11: { halign: "center", fontStyle: "bold", cellWidth: 17 },
      12: { halign: "center", cellWidth: 26 },
    },
    alternateRowStyles: {
      fillColor: [245, 247, 250],
    },
  });

  if (isAnnual && rows.length > 0) {
    doc.addPage("a4", "landscape");
    doc.setFillColor(15, 28, 46);
    doc.rect(0, 0, pageWidth, 18, "F");
    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(12);
    doc.text(`MATRIKS SKOR KPI 12 BULAN (JAN-DES ${year}) - ${branchLabel.toUpperCase()}`, 14, 11.5);

    autoTable(doc, {
      startY: 23,
      head: [
        [
          "Rank",
          "Nama Teknisi",
          "Cabang",
          ...MONTH_OPTIONS.map((m) => m.short),
          "Rata2",
          "Grd",
        ],
      ],
      body: rows.map((r) => {
        const mb = r.monthlyBreakdown || [];
        return [
          String(r.rank),
          r.name,
          r.branch,
          ...MONTH_OPTIONS.map((mo) => {
            const item = mb.find((x) => x.month === mo.value);
            return item && item.hasActivity ? fmtScore(item.score) : "-";
          }),
          fmtScore(r.totalScore),
          r.grade,
        ];
      }),
      styles: {
        fontSize: 7.5,
        cellPadding: 1.8,
        halign: "center",
        textColor: [15, 28, 46],
      },
      headStyles: {
        fillColor: [15, 28, 46],
        textColor: [255, 255, 255],
        fontStyle: "bold",
      },
      columnStyles: {
        1: { halign: "left", cellWidth: 36 },
        2: { halign: "left", cellWidth: 22 },
      },
      alternateRowStyles: {
        fillColor: [245, 247, 250],
      },
    });
  }

  const safeBranch = branchLabel.replace(/[^a-zA-Z0-9]+/g, "-");
  const periodSuffix = isAnnual ? `${year}-FULL` : `${year}-${String(month).padStart(2, "0")}`;
  doc.save(`KPI-Teknisi-${safeBranch}-${periodSuffix}.pdf`);
}

export async function exportTechAnnualReportExcel(
  detail: TechAnnualDetailResponse
): Promise<void> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "PT. AUFA JAYA INDONESIA";
  wb.created = new Date();

  const ws = wb.addWorksheet(`Rapor ${detail.year}`, {
    pageSetup: { paperSize: 9, orientation: "landscape", fitToPage: true, fitToWidth: 1 },
  });

  const cols = 9;
  ws.mergeCells(1, 1, 1, cols);
  const c1 = ws.getCell(1, 1);
  c1.value = "PT. AUFA JAYA INDONESIA - RAPOR KPI TEKNISI 1 TAHUN";
  c1.font = { name: "Calibri", size: 14, bold: true, color: { argb: "FFFFFFFF" } };
  c1.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F1C2E" } };
  c1.alignment = { horizontal: "center", vertical: "middle" };
  ws.getRow(1).height = 26;

  ws.mergeCells(2, 1, 2, cols);
  const c2 = ws.getCell(2, 1);
  c2.value = `Teknisi: ${detail.name} | Cabang: ${detail.branch} | Tahun: ${detail.year} | Rata-rata Skor: ${fmtScore(detail.avgScore)} (${detail.annualGrade} - ${detail.annualGradeLabel})`;
  c2.font = { name: "Calibri", size: 10.5, bold: true, color: { argb: "FF0F1C2E" } };
  c2.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE8F1FA" } };
  c2.alignment = { horizontal: "center", vertical: "middle" };
  ws.getRow(2).height = 21;

  ws.addRow([]);

  const hRow = ws.addRow([
    "Bulan",
    `PM (Target ${detail.appliedTarget.target_pm_monthly})`,
    `Service (Target ${detail.appliedTarget.target_service_monthly})`,
    "Copy Service",
    "Tarik Mesin",
    "CR Berulang",
    "Kehadiran",
    "Skor KPI",
    "Grade",
  ]);
  hRow.height = 22;
  hRow.eachCell((cell) => {
    cell.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F1C2E" } };
    cell.alignment = { horizontal: "center", vertical: "middle" };
  });

  for (const m of detail.monthlyBreakdown) {
    const r = ws.addRow([
      getKpiMonthName(m.month),
      m.pm,
      m.service,
      `${m.serviceCallDone} / ${m.serviceCallTotal}`,
      m.withdrawals,
      m.repeatCr === 0 ? "0x" : `${m.repeatCr}x`,
      m.hasAttendanceData ? `${m.onTimeDays}/${m.attendanceDays} hr (${Math.round(m.attendanceRate)}%)` : "-",
      m.hasActivity ? m.score : "-",
      m.hasActivity ? `${m.grade} (${m.gradeLabel})` : "-",
    ]);
    r.height = 19;
    r.eachCell((cell, col) => {
      cell.alignment = { horizontal: col === 1 ? "left" : "center", vertical: "middle" };
      cell.border = {
        top: { style: "thin", color: { argb: "FFE2E8F0" } },
        bottom: { style: "thin", color: { argb: "FFE2E8F0" } },
        left: { style: "thin", color: { argb: "FFE2E8F0" } },
        right: { style: "thin", color: { argb: "FFE2E8F0" } },
      };
      if (col === 8 && m.hasActivity) cell.numFmt = "0.0";
      if (col === 9 && m.hasActivity) {
        const gc = getGradeExcelColors(m.grade);
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: gc.bg } };
        cell.font = { name: "Calibri", size: 9.5, bold: true, color: { argb: gc.fg } };
      }
    });
  }

  const totRow = ws.addRow([
    `Total / Rata-rata (${detail.activeMonthsCount} bln aktif)`,
    detail.totals.pm,
    detail.totals.service,
    `${detail.totals.serviceCallDone} / ${detail.totals.serviceCallTotal}`,
    detail.totals.withdrawals,
    `${detail.totals.repeatCr}x`,
    detail.totals.attendanceDays > 0
      ? `${detail.totals.onTimeDays}/${detail.totals.attendanceDays} hr`
      : "-",
    detail.avgScore,
    `${detail.annualGrade} (${detail.annualGradeLabel})`,
  ]);
  totRow.height = 22;
  totRow.eachCell((cell, col) => {
    cell.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FF0F1C2E" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE8F1FA" } };
    cell.alignment = { horizontal: col === 1 ? "left" : "center", vertical: "middle" };
    if (col === 8) cell.numFmt = "0.0";
  });

  [24, 18, 20, 16, 14, 14, 22, 13, 22].forEach((w, i) => {
    ws.getColumn(i + 1).width = w;
  });

  const buffer = await wb.xlsx.writeBuffer();
  const safeName = detail.name.replace(/[^a-zA-Z0-9]+/g, "-");
  downloadBlob(buffer as ArrayBuffer, `Rapor-KPI-${safeName}-${detail.year}.xlsx`);
}

export function exportTechAnnualReportPdf(detail: TechAnnualDetailResponse): void {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();

  doc.setFillColor(15, 28, 46);
  doc.rect(0, 0, pageWidth, 28, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.text("PT. AUFA JAYA INDONESIA", 14, 10);
  doc.setFontSize(10);
  doc.setFont("helvetica", "normal");
  doc.text(`Rapor KPI Performa Teknisi Tahun ${detail.year} (Jan-Des)`, 14, 16.5);
  doc.text(
    `Teknisi: ${detail.name} | Cabang: ${detail.branch} | Rata-rata: ${fmtScore(detail.avgScore)} (Grade ${detail.annualGrade})`,
    14,
    23
  );

  autoTable(doc, {
    startY: 34,
    head: [
      [
        "Bulan",
        "PM",
        "Service",
        "Copy Service",
        "Tarik",
        "CR Ulang",
        "Kehadiran",
        "Skor KPI",
        "Grade",
      ],
    ],
    body: [
      ...detail.monthlyBreakdown.map((m) => [
        getKpiMonthName(m.month),
        String(m.pm),
        String(m.service),
        `${m.serviceCallDone}/${m.serviceCallTotal}`,
        String(m.withdrawals),
        `${m.repeatCr}x`,
        m.hasAttendanceData
          ? `${m.onTimeDays}/${m.attendanceDays} (${Math.round(m.attendanceRate)}%)`
          : "-",
        m.hasActivity ? fmtScore(m.score) : "-",
        m.hasActivity ? `${m.grade} - ${m.gradeLabel}` : "-",
      ]),
      [
        `Total / Rata-rata (${detail.activeMonthsCount} bln)`,
        String(detail.totals.pm),
        String(detail.totals.service),
        `${detail.totals.serviceCallDone}/${detail.totals.serviceCallTotal}`,
        String(detail.totals.withdrawals),
        `${detail.totals.repeatCr}x`,
        detail.totals.attendanceDays > 0
          ? `${detail.totals.onTimeDays}/${detail.totals.attendanceDays} hr`
          : "-",
        fmtScore(detail.avgScore),
        `${detail.annualGrade} - ${detail.annualGradeLabel}`,
      ],
    ],
    styles: {
      fontSize: 8.5,
      cellPadding: 2.5,
      halign: "center",
      textColor: [15, 28, 46],
    },
    headStyles: {
      fillColor: [15, 28, 46],
      textColor: [255, 255, 255],
      fontStyle: "bold",
    },
    columnStyles: {
      0: { halign: "left", cellWidth: 34 },
    },
    didParseCell: (hookData) => {
      if (hookData.section === "body" && hookData.row.index === 12) {
        hookData.cell.styles.fontStyle = "bold";
        hookData.cell.styles.fillColor = [232, 241, 250];
      }
    },
  });

  const safeName = detail.name.replace(/[^a-zA-Z0-9]+/g, "-");
  doc.save(`Rapor-KPI-${safeName}-${detail.year}.pdf`);
}
