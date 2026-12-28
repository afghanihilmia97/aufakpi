import ExcelJS from "exceljs";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import {
  AI_STATUS_MAP,
  type SeoGeoSummary,
  type SeoGeoTarget,
} from "@/lib/seo-geo";

function fmtDate(iso?: string | null): string {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function fmtChange(cur: number | null, prev: number | null): string {
  if (cur === null || prev === null) return "-";
  const delta = prev - cur; // positif = naik peringkat
  if (delta === 0) return "Tetap";
  return delta > 0 ? `+${delta} (Naik)` : `${delta} (Turun)`;
}

export async function exportSeoGeoExcel(
  targets: SeoGeoTarget[],
  summary: SeoGeoSummary
): Promise<void> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "PT. AUFA JAYA INDONESIA";
  wb.created = new Date();

  const ws = wb.addWorksheet("SEO & GEO Monitor", {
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
  c1.value = "PT. AUFA JAYA INDONESIA - SEO & GEO MONITOR";
  c1.font = { name: "Calibri", size: 14, bold: true, color: { argb: "FFFFFFFF" } };
  c1.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F1C2E" } };
  c1.alignment = { horizontal: "center", vertical: "middle" };
  ws.getRow(1).height = 26;

  ws.mergeCells(2, 1, 2, totalCols);
  const c2 = ws.getCell(2, 1);
  c2.value = `Hal. 1 Google: ${summary.googlePage1Count}/${summary.totalTargets} (${summary.googlePage1Pct}%) | AI Visibility: ${summary.aiVisibleCount}/${summary.totalTargets} (${summary.aiVisiblePct}%) | Link Dikutip AI: ${summary.aiCitationCount} | Daerah Aktif: ${summary.totalRegions}`;
  c2.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FF0F1C2E" } };
  c2.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE8F1FA" } };
  c2.alignment = { horizontal: "center", vertical: "middle" };
  ws.getRow(2).height = 20;

  ws.addRow([]);

  const hRow = ws.addRow([
    "No",
    "Keyword",
    "Daerah / Cabang",
    "Kategori",
    "Posisi Google",
    "Perubahan",
    "Google AI",
    "Gemini",
    "ChatGPT",
    "Perplexity",
    "Link Dikutip AI",
    "Target URL",
    "Kompetitor",
    "Terakhir Dicek",
  ]);
  hRow.height = 22;
  hRow.eachCell((cell) => {
    cell.font = { name: "Calibri", size: 9.5, bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F1C2E" } };
    cell.alignment = { horizontal: "center", vertical: "middle" };
  });

  targets.forEach((t, idx) => {
    const r = ws.addRow([
      idx + 1,
      t.keyword,
      t.region_name,
      t.category,
      t.google_position !== null ? `#${t.google_position}` : "-",
      fmtChange(t.google_position, t.prev_google_position),
      AI_STATUS_MAP[t.ai_google_overview]?.label || t.ai_google_overview,
      AI_STATUS_MAP[t.ai_gemini]?.label || t.ai_gemini,
      AI_STATUS_MAP[t.ai_chatgpt]?.label || t.ai_chatgpt,
      AI_STATUS_MAP[t.ai_perplexity]?.label || t.ai_perplexity,
      t.ai_citation_link ? "Ya" : "Belum",
      t.target_url || "-",
      t.competitors || "-",
      fmtDate(t.last_checked_at),
    ]);
    r.height = 19;
    r.eachCell((cell, col) => {
      cell.font = { name: "Calibri", size: 9, color: { argb: "FF0F1C2E" } };
      cell.border = {
        top: { style: "thin", color: { argb: "FFE2E8F0" } },
        bottom: { style: "thin", color: { argb: "FFE2E8F0" } },
        left: { style: "thin", color: { argb: "FFE2E8F0" } },
        right: { style: "thin", color: { argb: "FFE2E8F0" } },
      };
      if (col === 2 || col === 12 || col === 13) {
        cell.alignment = { horizontal: "left", vertical: "middle", wrapText: true };
      } else {
        cell.alignment = { horizontal: "center", vertical: "middle" };
      }
      if (col === 5 && t.google_position !== null && t.google_position <= 10) {
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFD1FAE5" } };
        cell.font = { name: "Calibri", size: 9, bold: true, color: { argb: "FF065F46" } };
      }
    });
  });

  [6, 32, 15, 11, 13, 13, 13, 13, 13, 13, 14, 34, 24, 15].forEach((w, i) => {
    ws.getColumn(i + 1).width = w;
  });

  const buf = await wb.xlsx.writeBuffer();
  const blob = new Blob([buf], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  const today = new Date().toISOString().slice(0, 10);
  a.download = `SEO-GEO-Monitor-${today}.xlsx`;
  a.click();
  URL.revokeObjectURL(url);
}

export function exportSeoGeoPdf(
  targets: SeoGeoTarget[],
  summary: SeoGeoSummary
): void {
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();

  doc.setFillColor(15, 28, 46);
  doc.rect(0, 0, pageWidth, 24, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.text("PT. AUFA JAYA INDONESIA - SEO & GEO MONITOR", 14, 10);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.text(
    `Hal. 1 Google: ${summary.googlePage1Count}/${summary.totalTargets} (${summary.googlePage1Pct}%) | AI Rekomendasi: ${summary.aiVisibleCount}/${summary.totalTargets} (${summary.aiVisiblePct}%) | Link Dikutip AI: ${summary.aiCitationCount}`,
    14,
    17.5
  );

  autoTable(doc, {
    startY: 29,
    head: [
      [
        "No",
        "Keyword",
        "Daerah",
        "Kat.",
        "Google",
        "Google AI",
        "Gemini",
        "ChatGPT",
        "Perplexity",
        "Link AI",
        "Terakhir Dicek",
      ],
    ],
    body: targets.map((t, idx) => [
      String(idx + 1),
      t.keyword,
      t.region_name,
      t.category,
      t.google_position !== null ? `#${t.google_position}` : "-",
      AI_STATUS_MAP[t.ai_google_overview]?.shortLabel || "-",
      AI_STATUS_MAP[t.ai_gemini]?.shortLabel || "-",
      AI_STATUS_MAP[t.ai_chatgpt]?.shortLabel || "-",
      AI_STATUS_MAP[t.ai_perplexity]?.shortLabel || "-",
      t.ai_citation_link ? "Ya" : "Belum",
      fmtDate(t.last_checked_at),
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
      0: { halign: "center", cellWidth: 9 },
      1: { cellWidth: 62 },
      2: { cellWidth: 24 },
      3: { halign: "center", cellWidth: 16 },
      4: { halign: "center", cellWidth: 16 },
      5: { halign: "center", cellWidth: 20 },
      6: { halign: "center", cellWidth: 20 },
      7: { halign: "center", cellWidth: 20 },
      8: { halign: "center", cellWidth: 22 },
      9: { halign: "center", cellWidth: 16 },
      10: { halign: "center", cellWidth: 24 },
    },
    alternateRowStyles: {
      fillColor: [245, 247, 250],
    },
  });

  const today = new Date().toISOString().slice(0, 10);
  doc.save(`SEO-GEO-Monitor-${today}.pdf`);
}
