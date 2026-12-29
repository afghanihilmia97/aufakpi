"use client";

import type {
  CallAnalyticsPayload,
  DrillDownCallRecord,
  SourceScopeBreakdown,
} from "@/lib/call-source-utils";

export async function exportCallAnalyticsExcel(params: {
  analytics: CallAnalyticsPayload;
  scope: "daily" | "monthly" | "yearly";
  regionalLabel: string;
}): Promise<void> {
  const { analytics, scope, regionalLabel } = params;
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = "PT Aufa Jaya Indonesia";
  wb.created = new Date();

  const breakdown: SourceScopeBreakdown = analytics.sources[scope];
  const records: DrillDownCallRecord[] = analytics.records[scope];

  // Sheet 1: Ringkasan Volume Call
  const wsVol = wb.addWorksheet("Volume Call");
  wsVol.mergeCells("A1:F1");
  const t1 = wsVol.getCell("A1");
  t1.value = `PT. AUFA JAYA INDONESIA - REKAP VOLUME CALL (${breakdown.scopeLabel.toUpperCase()}) | ${regionalLabel}`;
  t1.font = { name: "Calibri", size: 12, bold: true, color: { argb: "FFFFFFFF" } };
  t1.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F1C2E" } };
  t1.alignment = { horizontal: "left", vertical: "middle" };
  wsVol.getRow(1).height = 26;

  const kpiHeader = wsVol.addRow(["Periode", "Label", "Total Call", "Prospek", "Non Prospek", "Keterangan"]);
  kpiHeader.eachCell((c) => {
    c.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FFFFFFFF" } };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F1C2E" } };
    c.alignment = { horizontal: "center", vertical: "middle" };
  });

  const v = analytics.volumeKpis;
  wsVol.addRow([
    "Harian",
    v.daily.date_label,
    v.daily.total,
    v.daily.prospek,
    v.daily.non_prospek,
    `${v.daily.delta_pct >= 0 ? "+" : ""}${v.daily.delta_pct}% vs kemarin`,
  ]);
  wsVol.addRow([
    "Bulanan",
    v.monthly.period_label,
    v.monthly.total,
    v.monthly.prospek,
    v.monthly.non_prospek,
    `${v.monthly.delta_pct >= 0 ? "+" : ""}${v.monthly.delta_pct}% vs bulan lalu`,
  ]);
  wsVol.addRow([
    "Tahunan",
    v.yearly.year_label,
    v.yearly.total,
    v.yearly.prospek,
    v.yearly.non_prospek,
    `Rata-rata ${v.yearly.avg_per_month} call/bulan`,
  ]);

  wsVol.addRow([]);
  const trHeader = wsVol.addRow(["Tren Bulanan", "Periode", "Total Call", "Prospek", "Non Prospek", "Conversion Rate (%)"]);
  trHeader.eachCell((c) => {
    c.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FFFFFFFF" } };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F1C2E" } };
  });
  for (const pt of analytics.trends.monthly) {
    wsVol.addRow([pt.label, pt.key, pt.total, pt.prospek, pt.non_prospek, `${pt.conv_rate}%`]);
  }
  [16, 22, 14, 14, 14, 28].forEach((w, i) => (wsVol.getColumn(i + 1).width = w));

  // Sheet 2: Sumber Website
  const wsWeb = wb.addWorksheet("Sumber Website");
  const webH = wsWeb.addRow(["No", "Website / Domain", "Total Call", "Prospek", "Non Prospek", "Closing (Unit)", "Kontribusi (%)"]);
  webH.eachCell((c) => {
    c.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FFFFFFFF" } };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F1C2E" } };
  });
  breakdown.websites.forEach((w, idx) => {
    wsWeb.addRow([idx + 1, w.label, w.total, w.prospek, w.non_prospek, w.closing_unit, `${w.share_pct}%`]);
  });
  [6, 32, 14, 14, 14, 16, 16].forEach((w, i) => (wsWeb.getColumn(i + 1).width = w));

  // Sheet 3: Sumber Media Sosial
  const wsSoc = wb.addWorksheet("Sumber Media Sosial");
  const socH = wsSoc.addRow(["No", "Platform", "Grup", "Total Call", "Prospek", "Non Prospek", "Closing (Unit)", "Kontribusi (%)"]);
  socH.eachCell((c) => {
    c.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FFFFFFFF" } };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F1C2E" } };
  });
  breakdown.social.platforms.forEach((p, idx) => {
    wsSoc.addRow([idx + 1, p.label, p.socialGroup || "-", p.total, p.prospek, p.non_prospek, p.closing_unit, `${p.share_pct}%`]);
  });
  [6, 24, 16, 14, 14, 14, 16, 16].forEach((w, i) => (wsSoc.getColumn(i + 1).width = w));

  // Sheet 4: Detail Daftar Call
  const wsDet = wb.addWorksheet("Detail Call");
  const detH = wsDet.addRow(["No", "Tanggal", "Nama Klien", "Perusahaan / Instansi", "Sales PIC", "Regional", "Channel", "Sumber", "Status", "Unit Closing", "Keterangan"]);
  detH.eachCell((c) => {
    c.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FFFFFFFF" } };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F1C2E" } };
  });
  records.forEach((r, idx) => {
    wsDet.addRow([
      idx + 1,
      r.tanggal_masuk,
      r.nama,
      r.instansi,
      r.sales_name,
      r.regional_name,
      r.channel,
      r.source_label,
      r.prospektif,
      r.closing_unit,
      r.keterangan,
    ]);
  });
  [6, 13, 22, 26, 20, 14, 16, 24, 14, 14, 34].forEach((w, i) => (wsDet.getColumn(i + 1).width = w));

  const buf = await wb.xlsx.writeBuffer();
  const blob = new Blob([buf], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  const safeScope = breakdown.scopeLabel.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  a.download = `rekap-sumber-call-${safeScope}.xlsx`;
  a.click();
  URL.revokeObjectURL(url);
}

export async function exportDrillDownExcel(params: {
  sourceTitle: string;
  scopeLabel: string;
  rows: DrillDownCallRecord[];
}): Promise<void> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = "PT Aufa Jaya Indonesia";
  wb.created = new Date();
  const ws = wb.addWorksheet("Detail Sumber Call");

  ws.mergeCells("A1:I1");
  const titleCell = ws.getCell("A1");
  titleCell.value = `DETAIL CALL SUMBER: ${params.sourceTitle.toUpperCase()} (${params.scopeLabel.toUpperCase()})`;
  titleCell.font = { name: "Calibri", size: 12, bold: true, color: { argb: "FFFFFFFF" } };
  titleCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F1C2E" } };
  titleCell.alignment = { horizontal: "left", vertical: "middle" };
  ws.getRow(1).height = 24;

  const hRow = ws.addRow(["No", "Tanggal", "Nama Klien", "Perusahaan / Instansi", "Sales PIC", "Regional", "Status", "Unit Closing", "Keterangan"]);
  hRow.eachCell((c) => {
    c.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FFFFFFFF" } };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F1C2E" } };
  });

  params.rows.forEach((r, idx) => {
    ws.addRow([
      idx + 1,
      r.tanggal_masuk,
      r.nama,
      r.instansi,
      r.sales_name,
      r.regional_name,
      r.prospektif,
      r.closing_unit,
      r.keterangan,
    ]);
  });

  [6, 13, 22, 26, 20, 14, 14, 14, 36].forEach((w, i) => (ws.getColumn(i + 1).width = w));

  const buf = await wb.xlsx.writeBuffer();
  const blob = new Blob([buf], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  const safeName = params.sourceTitle.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  a.download = `detail-call-${safeName}.xlsx`;
  a.click();
  URL.revokeObjectURL(url);
}

export interface DigitalProspekExportInput {
  active_year: number;
  prev_year: number;
  active_month: number;
  periodLabel: string;
  regionalLabel: string;
  totals: {
    target_google_ads: number;
    actual_google_ads: number;
    achievement_pct: number;
    meta_ads: number;
    tiktok: number;
  };
  monthly_trend: Array<{
    label: string;
    curr_actual: number;
    curr_target: number;
    curr_pct: number;
    prev_actual: number;
    prev_target: number;
    prev_pct: number;
  }>;
  sales_rows: Array<{
    sales_name: string;
    regional_name: string;
    target_google_ads: number;
    actual_google_ads: number;
    meta_ads: number;
    tiktok: number;
  }>;
}

export async function exportDigitalProspekExcel(input: DigitalProspekExportInput): Promise<void> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = "PT Aufa Jaya Indonesia";
  wb.created = new Date();

  // Sheet 1: Ringkasan Channel
  const ws1 = wb.addWorksheet("Ringkasan Channel");
  ws1.mergeCells("A1:D1");
  const t1 = ws1.getCell("A1");
  t1.value = `PT. AUFA JAYA INDONESIA - DASHBOARD PROSPEK DIGITAL (${input.periodLabel.toUpperCase()} | ${input.regionalLabel})`;
  t1.font = { name: "Calibri", size: 12, bold: true, color: { argb: "FFFFFFFF" } };
  t1.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF881337" } };
  t1.alignment = { horizontal: "left", vertical: "middle" };
  ws1.getRow(1).height = 26;

  const h1 = ws1.addRow(["Channel", "Target", "Aktual", "Pencapaian (%)"]);
  h1.eachCell((c) => {
    c.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FFFFFFFF" } };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0B4619" } };
    c.alignment = { horizontal: "center", vertical: "middle" };
  });
  ws1.addRow([
    "Google Ads (incl. Website)",
    input.totals.target_google_ads,
    input.totals.actual_google_ads,
    `${input.totals.achievement_pct}%`,
  ]);
  ws1.addRow(["Meta Ads (FB & IG)", "-", input.totals.meta_ads, "-"]);
  ws1.addRow(["TikTok", "-", input.totals.tiktok, "-"]);
  [28, 16, 16, 18].forEach((w, i) => (ws1.getColumn(i + 1).width = w));

  // Sheet 2: Performa per Sales
  const ws2 = wb.addWorksheet("Performa per Sales");
  const h2 = ws2.addRow(["No", "Nama Sales", "Regional", "Target Google Ads", "Aktual Google Ads", "Meta Ads", "TikTok"]);
  h2.eachCell((c) => {
    c.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FFFFFFFF" } };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0B4619" } };
    c.alignment = { horizontal: "center", vertical: "middle" };
  });
  input.sales_rows.forEach((r, idx) => {
    ws2.addRow([
      idx + 1,
      r.sales_name,
      r.regional_name,
      r.target_google_ads,
      r.actual_google_ads,
      r.meta_ads,
      r.tiktok,
    ]);
  });
  const totRow = ws2.addRow([
    "",
    "TOTAL",
    "",
    input.totals.target_google_ads,
    input.totals.actual_google_ads,
    input.totals.meta_ads,
    input.totals.tiktok,
  ]);
  totRow.eachCell((c) => {
    c.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FFFFFFFF" } };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF881337" } };
  });
  [6, 24, 16, 18, 18, 14, 14].forEach((w, i) => (ws2.getColumn(i + 1).width = w));

  // Sheet 3: Tren Bulanan YoY
  const ws3 = wb.addWorksheet("Tren Bulanan YoY");
  const h3 = ws3.addRow([
    "Bulan",
    `Aktual ${input.active_year}`,
    `Target ${input.active_year}`,
    `Pencapaian ${input.active_year} (%)`,
    `Aktual ${input.prev_year}`,
    `Target ${input.prev_year}`,
    `Pencapaian ${input.prev_year} (%)`,
  ]);
  h3.eachCell((c) => {
    c.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FFFFFFFF" } };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0B4619" } };
    c.alignment = { horizontal: "center", vertical: "middle" };
  });
  for (const m of input.monthly_trend) {
    ws3.addRow([
      m.label,
      m.curr_actual,
      m.curr_target,
      `${m.curr_pct}%`,
      m.prev_actual,
      m.prev_target,
      `${m.prev_pct}%`,
    ]);
  }
  [12, 16, 16, 20, 16, 16, 20].forEach((w, i) => (ws3.getColumn(i + 1).width = w));

  const buf = await wb.xlsx.writeBuffer();
  const blob = new Blob([buf], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  const safePeriod = input.periodLabel.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  a.download = `dashboard-prospek-digital-${safePeriod}.xlsx`;
  a.click();
  URL.revokeObjectURL(url);
}
