import ExcelJS from "exceljs";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import {
  normalizeCategory,
  normalizePriority,
  normalizeStatus,
  type MarketingRequestItem,
} from "@/lib/marketing-requests";

function parseExcelDateToIso(val: unknown): string | null {
  if (val === null || val === undefined || val === "") return null;
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    const y = val.getFullYear();
    const m = String(val.getMonth() + 1).padStart(2, "0");
    const d = String(val.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }
  if (typeof val === "number" && Number.isFinite(val) && val > 20000 && val < 80000) {
    const utcMs = Math.round((val - 25569) * 86400 * 1000);
    const dt = new Date(utcMs);
    if (!Number.isNaN(dt.getTime())) {
      const y = dt.getUTCFullYear();
      const m = String(dt.getUTCMonth() + 1).padStart(2, "0");
      const d = String(dt.getUTCDate()).padStart(2, "0");
      return `${y}-${m}-${d}`;
    }
  }
  const s = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const dmy = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (dmy) {
    const dd = dmy[1].padStart(2, "0");
    const mm = dmy[2].padStart(2, "0");
    return `${dmy[3]}-${mm}-${dd}`;
  }
  return null;
}

function extractCellText(cellValue: ExcelJS.CellValue): string {
  if (cellValue === null || cellValue === undefined) return "";
  if (typeof cellValue === "string") return cellValue.trim();
  if (typeof cellValue === "number" || typeof cellValue === "boolean") return String(cellValue);
  if (cellValue instanceof Date) return parseExcelDateToIso(cellValue) || "";
  if (typeof cellValue === "object") {
    if ("hyperlink" in cellValue && cellValue.hyperlink) {
      return String(cellValue.hyperlink).trim();
    }
    if ("text" in cellValue && cellValue.text) {
      return String(cellValue.text).trim();
    }
    if ("richText" in cellValue && Array.isArray(cellValue.richText)) {
      return cellValue.richText.map((r) => r.text || "").join("").trim();
    }
    if ("result" in cellValue && cellValue.result !== undefined) {
      return extractCellText(cellValue.result as ExcelJS.CellValue);
    }
  }
  return "";
}

export interface ParsedImportRequestRow {
  request_date: string | null;
  pic_sales_name: string;
  website_url: string;
  category: string;
  detail_request: string;
  priority: string;
  evidence_link: string | null;
  status: string;
  pic_marketing_name: string | null;
  target_date: string | null;
  completed_date: string | null;
  marketing_action_result: string | null;
  sales_verification: string | null;
}

export async function parseMarketingRequestsExcel(
  file: File
): Promise<{ rows: ParsedImportRequestRow[]; sheetName: string }> {
  const buf = await file.arrayBuffer();
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf);

  const ws =
    wb.worksheets.find((w) => w.name.trim().toLowerCase() === "request list") ||
    wb.worksheets[0];

  if (!ws) {
    throw new Error("Worksheet tidak ditemukan pada file Excel.");
  }

  // Cari baris header berdasarkan kolom "Detail Temuan / Request" atau "Website / URL"
  let headerRowIdx = -1;
  const colMap: Record<string, number> = {};

  for (let r = 1; r <= Math.min(20, ws.rowCount); r++) {
    const row = ws.getRow(r);
    const tempMap: Record<string, number> = {};
    row.eachCell((cell, colNumber) => {
      const norm = extractCellText(cell.value).toLowerCase().replace(/\s+/g, " ");
      if (!norm) return;
      if (norm === "tanggal" || norm.startsWith("tanggal request")) tempMap.request_date = colNumber;
      else if (norm.includes("pic sales")) tempMap.pic_sales_name = colNumber;
      else if (norm.includes("website") || norm === "url") tempMap.website_url = colNumber;
      else if (norm.includes("kategori")) tempMap.category = colNumber;
      else if (norm.includes("detail temuan") || norm.includes("detail request"))
        tempMap.detail_request = colNumber;
      else if (norm.includes("prioritas")) tempMap.priority = colNumber;
      else if (norm.includes("bukti")) tempMap.evidence_link = colNumber;
      else if (norm === "status") tempMap.status = colNumber;
      else if (norm.includes("pic marketing")) tempMap.pic_marketing_name = colNumber;
      else if (norm.includes("target selesai")) tempMap.target_date = colNumber;
      else if (norm.includes("tanggal selesai")) tempMap.completed_date = colNumber;
      else if (norm.includes("hasil tindakan")) tempMap.marketing_action_result = colNumber;
      else if (norm.includes("verifikasi sales")) tempMap.sales_verification = colNumber;
    });

    if (tempMap.detail_request && (tempMap.website_url || tempMap.category)) {
      headerRowIdx = r;
      Object.assign(colMap, tempMap);
      break;
    }
  }

  if (headerRowIdx === -1) {
    throw new Error(
      'Header tabel tidak dikenali. Pastikan file memiliki sheet "Request List" dengan kolom Tanggal, PIC Sales, Website / URL, Kategori, Detail Temuan / Request.'
    );
  }

  const parsedRows: ParsedImportRequestRow[] = [];

  for (let r = headerRowIdx + 1; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    const detail = colMap.detail_request
      ? extractCellText(row.getCell(colMap.detail_request).value)
      : "";
    if (!detail) continue; // Lewati baris kosong tanpa Detail Temuan

    const rawDate = colMap.request_date ? row.getCell(colMap.request_date).value : null;
    const rawTarget = colMap.target_date ? row.getCell(colMap.target_date).value : null;
    const rawCompleted = colMap.completed_date ? row.getCell(colMap.completed_date).value : null;

    parsedRows.push({
      request_date: parseExcelDateToIso(rawDate),
      pic_sales_name: colMap.pic_sales_name
        ? extractCellText(row.getCell(colMap.pic_sales_name).value) || "Sales"
        : "Sales",
      website_url: colMap.website_url
        ? extractCellText(row.getCell(colMap.website_url).value) || "-"
        : "-",
      category: normalizeCategory(
        colMap.category ? extractCellText(row.getCell(colMap.category).value) : "Other"
      ),
      detail_request: detail,
      priority: normalizePriority(
        colMap.priority ? extractCellText(row.getCell(colMap.priority).value) : "Medium"
      ),
      evidence_link: colMap.evidence_link
        ? extractCellText(row.getCell(colMap.evidence_link).value) || null
        : null,
      status: normalizeStatus(
        colMap.status ? extractCellText(row.getCell(colMap.status).value) : "Open"
      ),
      pic_marketing_name: colMap.pic_marketing_name
        ? extractCellText(row.getCell(colMap.pic_marketing_name).value) || null
        : null,
      target_date: parseExcelDateToIso(rawTarget),
      completed_date: parseExcelDateToIso(rawCompleted),
      marketing_action_result: colMap.marketing_action_result
        ? extractCellText(row.getCell(colMap.marketing_action_result).value) || null
        : null,
      sales_verification: colMap.sales_verification
        ? extractCellText(row.getCell(colMap.sales_verification).value) || null
        : null,
    });
  }

  return { rows: parsedRows, sheetName: ws.name };
}

export async function exportMarketingRequestsExcel(
  rows: MarketingRequestItem[]
): Promise<void> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "PT. AUFA JAYA INDONESIA";
  wb.created = new Date();

  const ws = wb.addWorksheet("Request List", {
    pageSetup: {
      paperSize: 9,
      orientation: "landscape",
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
    },
  });

  const headers = [
    "No",
    "Tanggal",
    "PIC Sales",
    "Website / URL",
    "Kategori",
    "Detail Temuan / Request",
    "Prioritas",
    "Bukti Screenshot / Link",
    "Status",
    "PIC Marketing",
    "Target Selesai",
    "Tanggal Selesai",
    "Hasil Tindakan Marketing",
    "Verifikasi Sales",
  ];

  ws.mergeCells(1, 1, 1, headers.length);
  const titleCell = ws.getCell(1, 1);
  titleCell.value = "PT. AUFA JAYA INDONESIA - WEB & MARKETING REQUEST TRACKER";
  titleCell.font = { name: "Calibri", size: 14, bold: true, color: { argb: "FFFFFFFF" } };
  titleCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F1C2E" } };
  titleCell.alignment = { horizontal: "center", vertical: "middle" };
  ws.getRow(1).height = 26;

  ws.addRow([]);

  const hRow = ws.addRow(headers);
  hRow.height = 24;
  hRow.eachCell((cell) => {
    cell.font = { name: "Calibri", size: 9.5, bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F1C2E" } };
    cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
  });

  rows.forEach((r, idx) => {
    const bukti = [r.evidence_link, r.evidence_screenshot_url].filter(Boolean).join(" | ") || "-";
    const excelRow = ws.addRow([
      idx + 1,
      r.request_date,
      r.pic_sales_name,
      r.website_url,
      r.category,
      r.detail_request,
      r.priority,
      bukti,
      r.status,
      r.pic_marketing_name || "-",
      r.target_date || "-",
      r.completed_date || "-",
      r.marketing_action_result || "-",
      r.sales_verification || "-",
    ]);
    excelRow.eachCell((cell, col) => {
      cell.font = { name: "Calibri", size: 9, color: { argb: "FF0F1C2E" } };
      cell.border = {
        top: { style: "thin", color: { argb: "FFE2E8F0" } },
        bottom: { style: "thin", color: { argb: "FFE2E8F0" } },
        left: { style: "thin", color: { argb: "FFE2E8F0" } },
        right: { style: "thin", color: { argb: "FFE2E8F0" } },
      };
      if (col === 1 || col === 2 || col === 7 || col === 9 || col === 11 || col === 12) {
        cell.alignment = { horizontal: "center", vertical: "top" };
      } else {
        cell.alignment = { horizontal: "left", vertical: "top", wrapText: true };
      }
    });
  });

  [6, 13, 18, 24, 18, 36, 12, 26, 16, 18, 13, 13, 30, 22].forEach((w, i) => {
    ws.getColumn(i + 1).width = w;
  });

  const buf = await wb.xlsx.writeBuffer();
  const blob = new Blob([buf], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `Request-Marketing-${new Date().toISOString().slice(0, 10)}.xlsx`;
  a.click();
  URL.revokeObjectURL(url);
}

export function exportMarketingRequestsPdf(rows: MarketingRequestItem[]): void {
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();

  doc.setFillColor(15, 28, 46);
  doc.rect(0, 0, pageWidth, 22, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.text("PT. AUFA JAYA INDONESIA - REQUEST MARKETING TRACKER", 14, 10);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.text(
    `Total: ${rows.length} Request | Dicetak: ${new Date().toLocaleDateString("id-ID")}`,
    14,
    16.5
  );

  autoTable(doc, {
    startY: 27,
    head: [
      [
        "No",
        "Tanggal",
        "PIC Sales",
        "Website / URL",
        "Kategori",
        "Detail Temuan / Request",
        "Prioritas",
        "Status",
        "PIC Mkt",
        "Target",
        "Selesai",
        "Hasil & Verifikasi",
      ],
    ],
    body: rows.map((r, idx) => [
      String(idx + 1),
      r.request_date,
      r.pic_sales_name,
      r.website_url,
      r.category,
      r.detail_request,
      r.priority,
      r.status,
      r.pic_marketing_name || "-",
      r.target_date || "-",
      r.completed_date || "-",
      [r.marketing_action_result, r.sales_verification ? `Verif: ${r.sales_verification}` : null]
        .filter(Boolean)
        .join(" | ") || "-",
    ]),
    styles: { fontSize: 7.2, cellPadding: 1.8, textColor: [15, 28, 46] },
    headStyles: {
      fillColor: [15, 28, 46],
      textColor: [255, 255, 255],
      fontStyle: "bold",
      halign: "center",
    },
    columnStyles: {
      0: { halign: "center", cellWidth: 8 },
      1: { halign: "center", cellWidth: 18 },
      2: { cellWidth: 20 },
      3: { cellWidth: 26 },
      4: { cellWidth: 20 },
      5: { cellWidth: 46 },
      6: { halign: "center", cellWidth: 15 },
      7: { halign: "center", cellWidth: 19 },
      8: { cellWidth: 18 },
      9: { halign: "center", cellWidth: 17 },
      10: { halign: "center", cellWidth: 17 },
      11: { cellWidth: 40 },
    },
    alternateRowStyles: { fillColor: [245, 247, 250] },
  });

  doc.save(`Request-Marketing-${new Date().toISOString().slice(0, 10)}.pdf`);
}
