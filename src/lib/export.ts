import ExcelJS from "exceljs";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import type { SalesPerformanceRow } from "@/types/database";

const REPORT_HEADERS = [
  "Rank",
  "Nama Sales",
  "Marketing",
  "Call Prospek",
  "Unit",
  "% Unit",
  "Point",
  "% Point",
  "Jual Baru",
  "Jual Rekondisi",
  "Ex Kantor",
  "% Jual",
  "Sewa BW",
  "% Sewa BW",
  "Sewa Colour",
  "Jual Highspeed",
  "% Pencapaian",
];

function rowToArray(r: SalesPerformanceRow) {
  return [
    r.rank,
    r.sales_name,
    r.marketing_name,
    r.call_prospek,
    r.unit,
    `${r.persentase_unit}%`,
    r.point,
    `${r.persentase_point}%`,
    r.jual_baru,
    r.jual_rekondisi,
    r.ex_kantor,
    `${r.persentase_jual}%`,
    r.sewa_bw,
    `${r.persentase_sewa_bw}%`,
    r.sewa_colour,
    r.jual_highspeed,
    `${r.persentase_pencapaian}%`,
  ];
}

function summarizeRows(label: string, rows: SalesPerformanceRow[]) {
  const sum = (fn: (r: SalesPerformanceRow) => number) => rows.reduce((acc, r) => acc + fn(r), 0);
  const unit = sum((r) => r.unit);
  const point = Number(sum((r) => r.point).toFixed(2));
  const jual = sum((r) => r.jual_baru + r.jual_rekondisi + r.ex_kantor);
  const sewaBw = sum((r) => r.sewa_bw);
  const target = sum((r) => r.target_point);

  return [
    "",
    label,
    "",
    sum((r) => r.call_prospek),
    unit,
    "100%",
    point,
    "100%",
    sum((r) => r.jual_baru),
    sum((r) => r.jual_rekondisi),
    sum((r) => r.ex_kantor),
    unit > 0 ? `${((jual / unit) * 100).toFixed(1)}%` : "0%",
    sewaBw,
    unit > 0 ? `${((sewaBw / unit) * 100).toFixed(1)}%` : "0%",
    sum((r) => r.sewa_colour),
    sum((r) => r.jual_highspeed),
    target > 0 ? `${((point / target) * 100).toFixed(1)}%` : "0%",
  ];
}

export async function generateRegionalExcelBuffer(params: {
  title: string;
  periodLabel: string;
  reg1: SalesPerformanceRow[];
  reg2: SalesPerformanceRow[];
}): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Aufa Jaya Management System";
  const ws = wb.addWorksheet("Laporan Regional");

  ws.mergeCells("A1:Q1");
  ws.getCell("A1").value = `${params.title} — ${params.periodLabel}`;
  ws.getCell("A1").font = { name: "Calibri", size: 14, bold: true, color: { argb: "FFFFFFFF" } };
  ws.getCell("A1").fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0B1F3A" } };
  ws.getCell("A1").alignment = { horizontal: "center", vertical: "middle" };
  ws.getRow(1).height = 28;

  const appendSection = (sectionTitle: string, rows: SalesPerformanceRow[]) => {
    const titleRow = ws.addRow([sectionTitle]);
    titleRow.font = { bold: true, color: { argb: "FF0B1F3A" } };
    const headerRow = ws.addRow(REPORT_HEADERS);
    headerRow.eachCell((cell) => {
      cell.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 10 };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1C3F70" } };
      cell.alignment = { horizontal: "center", vertical: "middle" };
    });
    rows.forEach((r) => ws.addRow(rowToArray(r)));
    const totalRow = ws.addRow(summarizeRows(`TOTAL ${sectionTitle}`, rows));
    totalRow.eachCell((cell) => {
      cell.font = { bold: true };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE8F1FA" } };
    });
    ws.addRow([]);
  };

  appendSection("REGIONAL 1 (7 SALES)", params.reg1);
  appendSection("REGIONAL 2 (12 SALES)", params.reg2);

  const grandRow = ws.addRow(summarizeRows("GRAND TOTAL SELURUH REGIONAL", [...params.reg1, ...params.reg2]));
  grandRow.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0B1F3A" } };
  });

  ws.columns.forEach((col) => {
    col.width = 14;
  });

  const arrayBuf = await wb.xlsx.writeBuffer();
  return Buffer.from(arrayBuf);
}

export function generateRegionalPdfBuffer(params: {
  title: string;
  periodLabel: string;
  reg1: SalesPerformanceRow[];
  reg2: SalesPerformanceRow[];
}): Buffer {
  const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
  doc.setFontSize(14);
  doc.setTextColor(11, 31, 58);
  doc.text(`${params.title} — ${params.periodLabel}`, 32, 34);

  autoTable(doc, {
    startY: 48,
    head: [REPORT_HEADERS],
    body: [
      ...params.reg1.map(rowToArray),
      summarizeRows("TOTAL REGIONAL 1", params.reg1),
      ...params.reg2.map(rowToArray),
      summarizeRows("TOTAL REGIONAL 2", params.reg2),
      summarizeRows("GRAND TOTAL", [...params.reg1, ...params.reg2]),
    ],
    styles: { fontSize: 7.5, cellPadding: 3 },
    headStyles: { fillColor: [11, 31, 58], textColor: 255 },
  });

  return Buffer.from(doc.output("arraybuffer"));
}
