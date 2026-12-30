"use client";

import React, { useEffect, useState } from "react";
import { FileSpreadsheet, TrendingDown, TrendingUp, X } from "lucide-react";
import { formatIndoDecimal } from "@/lib/sales-ranking-utils";

export interface RankingClosingItem {
  id: string;
  transaction_date: string;
  customer_name: string;
  instansi: string;
  machine_type: string;
  category: string;
  jenis: string;
  unit: number;
  poin: number;
  source_label: string;
}

export interface RankingSalesRowData {
  rank: number;
  sales_id: string;
  sales_name: string;
  marketing_name: string;
  regional_id: number;
  regional_name: string;
  call_prospek: number;
  total_calls: number;
  total_unit: number;
  unit_pct: number;
  total_poin: number;
  poin_pct: number;
  jual_baru: number;
  jual_rekond: number;
  jual_ex_kantor: number;
  jual_pct: number;
  sewa_bw: number;
  sewa_bw_pct: number;
  sewa_colour: number;
  jual_highspeed: number;
  jual_highspeed_pct: number;
  total_sewa: number;
  total_jual: number;
  prev_total_calls: number;
  prev_call_prospek: number;
  prev_unit: number;
  prev_poin: number;
  prev_sewa: number;
  prev_jual: number;
  closings: RankingClosingItem[];
}

export interface RegionalTotals {
  call_prospek: number;
  total_unit: number;
  total_poin: number;
  jual_baru: number;
  jual_rekond: number;
  jual_ex_kantor: number;
  sewa_bw: number;
  sewa_colour: number;
  jual_highspeed: number;
}

interface RankingPerolehanTableProps {
  monthTitle: string;
  updatedLabel: string;
  regional1: { rows: RankingSalesRowData[]; totals: RegionalTotals };
  regional2: { rows: RankingSalesRowData[]; totals: RegionalTotals };
  grandTotal: RegionalTotals;
  showRegional1?: boolean;
  showRegional2?: boolean;
}

function zeroBlank(n: number): string {
  return n > 0 ? String(n) : "";
}

function buildAutoDiagnosis(r: RankingSalesRowData): string[] {
  const notes: string[] = [];
  const unitDiff = r.total_unit - r.prev_unit;
  const poinDiff = Number((r.total_poin - r.prev_poin).toFixed(2));
  const prospekDiff = r.call_prospek - r.prev_call_prospek;
  const currConv = r.total_calls > 0 ? (r.call_prospek / r.total_calls) * 100 : 0;
  const prevConv = r.prev_total_calls > 0 ? (r.prev_call_prospek / r.prev_total_calls) * 100 : 0;

  if (unitDiff > 0) {
    notes.push(`Unit closing NAIK +${unitDiff} unit dibanding periode lalu (${r.prev_unit} -> ${r.total_unit} unit).`);
  } else if (unitDiff < 0) {
    notes.push(`Unit closing TURUN ${unitDiff} unit dibanding periode lalu (${r.prev_unit} -> ${r.total_unit} unit).`);
  } else {
    notes.push(`Unit closing stabil di ${r.total_unit} unit dibanding periode lalu.`);
  }

  if (poinDiff !== 0) {
    notes.push(
      `Perolehan poin ${poinDiff > 0 ? "meningkat" : "menurun"} ${poinDiff > 0 ? "+" : ""}${formatIndoDecimal(poinDiff)} poin (${formatIndoDecimal(r.prev_poin)} -> ${formatIndoDecimal(r.total_poin)}).`
    );
  }

  if (prospekDiff < 0 && unitDiff <= 0) {
    notes.push(`Volume Call Prospek turun ${Math.abs(prospekDiff)} call (${r.prev_call_prospek} -> ${r.call_prospek}), memengaruhi pipeline closing.`);
  } else if (prospekDiff > 0 && unitDiff < 0) {
    notes.push(`Call Prospek naik +${prospekDiff} call namun closing menurun — perlu evaluasi kualitas follow-up / penawaran.`);
  } else if (currConv > prevConv + 5) {
    notes.push(`Efektivitas konversi call ke prospek membaik (${prevConv.toFixed(1)}% -> ${currConv.toFixed(1)}%).`);
  }

  const sewaDiff = r.total_sewa - r.prev_sewa;
  const jualDiff = r.total_jual - r.prev_jual;
  if (sewaDiff !== 0 || jualDiff !== 0) {
    notes.push(
      `Komposisi produk: Sewa ${r.total_sewa} unit (${sewaDiff >= 0 ? "+" : ""}${sewaDiff}), Jual ${r.total_jual} unit (${jualDiff >= 0 ? "+" : ""}${jualDiff}).`
    );
  }

  return notes;
}

export function RankingPerolehanTable({
  monthTitle,
  updatedLabel,
  regional1,
  regional2,
  grandTotal,
  showRegional1 = true,
  showRegional2 = true,
}: RankingPerolehanTableProps) {
  const [selectedSales, setSelectedSales] = useState<RankingSalesRowData | null>(null);

  useEffect(() => {
    if (!selectedSales) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSelectedSales(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selectedSales]);

  async function handleExportExcel() {
    const ExcelJS = (await import("exceljs")).default;
    const wb = new ExcelJS.Workbook();
    wb.creator = "PT Aufa Jaya Indonesia";
    wb.created = new Date();
    const ws = wb.addWorksheet("Ranking Perolehan");

    ws.mergeCells("A1:Q1");
    const t = ws.getCell("A1");
    t.value = `RANKING PEROLEHAN SEMENTARA BULAN ${monthTitle} (Update: ${updatedLabel})`;
    t.font = { name: "Calibri", size: 12, bold: true, color: { argb: "FFFFFFFF" } };
    t.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F1C2E" } };
    t.alignment = { horizontal: "center", vertical: "middle" };
    ws.getRow(1).height = 26;

    const addRegionalBlock = (label: string, rows: RankingSalesRowData[], totals: RegionalTotals) => {
      const rTitle = ws.addRow([label, "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", `Update: ${updatedLabel}`]);
      rTitle.font = { name: "Calibri", size: 11, bold: true, color: { argb: "FF0F1C2E" } };
      const hdr = ws.addRow([
        "RANK",
        "Sales",
        "Marketing",
        "CALL PROSPEK",
        "UNIT",
        "%",
        "POINT",
        "%",
        "Jual Baru",
        "Jual Rekond",
        "Ex Kantor",
        "%",
        "SEWA BW",
        "%",
        "SEWA Colour",
        "JUAL Highspeed",
        "%",
      ]);
      hdr.eachCell((c) => {
        c.font = { name: "Calibri", size: 9.5, bold: true, color: { argb: "FF0F1C2E" } };
        c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFBFDBFE" } };
        c.alignment = { horizontal: "center", vertical: "middle" };
      });
      for (const r of rows) {
        ws.addRow([
          r.rank,
          r.sales_name,
          r.marketing_name,
          r.call_prospek,
          r.total_unit,
          `${r.unit_pct}%`,
          r.total_poin,
          `${r.poin_pct}%`,
          r.jual_baru || "",
          r.jual_rekond || "",
          r.jual_ex_kantor || "",
          r.jual_pct ? `${r.jual_pct}%` : "",
          r.sewa_bw || "",
          r.sewa_bw_pct ? `${r.sewa_bw_pct}%` : "",
          r.sewa_colour || "",
          r.jual_highspeed || "",
          r.jual_highspeed_pct ? `${r.jual_highspeed_pct}%` : "",
        ]);
      }
      const tot = ws.addRow([
        "",
        "TOTAL",
        "",
        totals.call_prospek,
        totals.total_unit,
        "100%",
        totals.total_poin,
        "100%",
        totals.jual_baru || "",
        totals.jual_rekond || "",
        totals.jual_ex_kantor || "",
        "100%",
        totals.sewa_bw || "",
        "100%",
        totals.sewa_colour || "",
        totals.jual_highspeed || "",
        "100%",
      ]);
      tot.eachCell((c) => {
        c.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FF0F1C2E" } };
        c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE2E8F0" } };
      });
      ws.addRow([]);
    };

    if (showRegional1) addRegionalBlock("REGIONAL 1", regional1.rows, regional1.totals);
    if (showRegional2) addRegionalBlock("REGIONAL 2", regional2.rows, regional2.totals);

    if (showRegional1 && showRegional2) {
      const gt = ws.addRow([
        "",
        "GRAND TOTAL",
        "",
        grandTotal.call_prospek,
        grandTotal.total_unit,
        "100%",
        grandTotal.total_poin,
        "100%",
        grandTotal.jual_baru || "",
        grandTotal.jual_rekond || "",
        grandTotal.jual_ex_kantor || "",
        "100%",
        grandTotal.sewa_bw || "",
        "100%",
        grandTotal.sewa_colour || "",
        grandTotal.jual_highspeed || "",
        "100%",
      ]);
      gt.eachCell((c) => {
        c.font = { name: "Calibri", size: 10.5, bold: true, color: { argb: "FFFFFFFF" } };
        c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F1C2E" } };
      });
    }

    [7, 20, 16, 13, 8, 7, 9, 7, 9, 10, 10, 7, 10, 7, 12, 13, 7].forEach((w, i) => {
      ws.getColumn(i + 1).width = w;
    });

    const buf = await wb.xlsx.writeBuffer();
    const blob = new Blob([buf], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    const safe = monthTitle.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    a.download = `ranking-perolehan-sementara-${safe}.xlsx`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const renderRegionalTable = (
    title: string,
    rows: RankingSalesRowData[],
    totals: RegionalTotals
  ) => (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <h3 className="text-sm font-extrabold text-[#0F1C2E] tracking-wide">{title}</h3>
        <span className="text-xs font-semibold text-slate-500">Update : {updatedLabel}</span>
      </div>
      <div className="overflow-x-auto rounded-xl border border-slate-300">
        <table className="w-full text-[11px] border-collapse">
          <thead>
            <tr className="bg-[#93C5FD] text-[#0F1C2E] font-extrabold text-center">
              <th rowSpan={2} className="border border-slate-300 px-2 py-2 w-10">
                RANK
              </th>
              <th colSpan={2} className="border border-slate-300 px-2 py-1.5">
                NAMA
              </th>
              <th rowSpan={2} className="border border-slate-300 px-2 py-2">
                CALL<br />PROSPEK
              </th>
              <th rowSpan={2} className="border border-slate-300 px-2 py-2">
                UNIT
              </th>
              <th rowSpan={2} className="border border-slate-300 px-1.5 py-2">
                %
              </th>
              <th rowSpan={2} className="border border-slate-300 px-2 py-2">
                POINT
              </th>
              <th rowSpan={2} className="border border-slate-300 px-1.5 py-2">
                %
              </th>
              <th colSpan={3} className="border border-slate-300 px-2 py-1.5">
                Jual
              </th>
              <th rowSpan={2} className="border border-slate-300 px-1.5 py-2">
                %
              </th>
              <th rowSpan={2} className="border border-slate-300 px-2 py-2">
                SEWA<br />BW
              </th>
              <th rowSpan={2} className="border border-slate-300 px-1.5 py-2">
                %
              </th>
              <th rowSpan={2} className="border border-slate-300 px-2 py-2 text-[#DC2626]">
                SEWA<br />Colour
              </th>
              <th rowSpan={2} className="border border-slate-300 px-2 py-2">
                JUAL<br />Highspeed
              </th>
              <th rowSpan={2} className="border border-slate-300 px-1.5 py-2 text-[#DC2626]">
                %
              </th>
            </tr>
            <tr className="bg-[#BFDBFE] text-[#0F1C2E] font-bold text-center">
              <th className="border border-slate-300 px-2.5 py-1.5 text-left">Sales</th>
              <th className="border border-slate-300 px-2.5 py-1.5 text-left">Marketing</th>
              <th className="border border-slate-300 px-2 py-1.5">Baru</th>
              <th className="border border-slate-300 px-2 py-1.5">Rekond</th>
              <th className="border border-slate-300 px-2 py-1.5">Ex Kantor</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={17} className="p-5 text-center text-slate-500">
                  Belum ada data sales pada {title}.
                </td>
              </tr>
            ) : (
              rows.map((r) => (
                <tr
                  key={r.sales_id}
                  onClick={() => setSelectedSales(r)}
                  className="cursor-pointer hover:bg-sky-50/70 transition-colors text-center"
                >
                  <td className="border border-slate-200 px-2 py-1.5 font-extrabold text-[#0F1C2E] tabular-nums">
                    {r.rank}
                  </td>
                  <td className="border border-slate-200 px-2.5 py-1.5 text-left font-bold text-[#0F1C2E] whitespace-nowrap">
                    {r.sales_name}
                  </td>
                  <td className="border border-slate-200 px-2.5 py-1.5 text-left text-slate-600 whitespace-nowrap">
                    {r.marketing_name}
                  </td>
                  <td className="border border-slate-200 px-2 py-1.5 bg-[#86EFAC] font-extrabold text-[#0F1C2E] tabular-nums">
                    {r.call_prospek}
                  </td>
                  <td className="border border-slate-200 px-2 py-1.5 font-extrabold text-[#0F1C2E] tabular-nums">
                    {r.total_unit}
                  </td>
                  <td className="border border-slate-200 px-1.5 py-1.5 text-slate-600 tabular-nums">
                    {r.unit_pct}%
                  </td>
                  <td className="border border-slate-200 px-2 py-1.5 font-extrabold text-sky-900 tabular-nums">
                    {formatIndoDecimal(r.total_poin)}
                  </td>
                  <td className="border border-slate-200 px-1.5 py-1.5 text-slate-600 tabular-nums">
                    {r.poin_pct}%
                  </td>
                  <td className="border border-slate-200 px-2 py-1.5 font-semibold tabular-nums">
                    {zeroBlank(r.jual_baru)}
                  </td>
                  <td className="border border-slate-200 px-2 py-1.5 font-semibold tabular-nums">
                    {zeroBlank(r.jual_rekond)}
                  </td>
                  <td className="border border-slate-200 px-2 py-1.5 font-semibold tabular-nums">
                    {zeroBlank(r.jual_ex_kantor)}
                  </td>
                  <td className="border border-slate-200 px-1.5 py-1.5 text-slate-600 tabular-nums">
                    {r.jual_pct > 0 ? `${r.jual_pct}%` : ""}
                  </td>
                  <td className="border border-slate-200 px-2 py-1.5 font-semibold tabular-nums">
                    {zeroBlank(r.sewa_bw)}
                  </td>
                  <td className="border border-slate-200 px-1.5 py-1.5 text-slate-600 tabular-nums">
                    {r.sewa_bw_pct > 0 ? `${r.sewa_bw_pct}%` : ""}
                  </td>
                  <td className="border border-slate-200 px-2 py-1.5 font-extrabold text-[#DC2626] tabular-nums">
                    {zeroBlank(r.sewa_colour)}
                  </td>
                  <td className="border border-slate-200 px-2 py-1.5 font-semibold tabular-nums">
                    {zeroBlank(r.jual_highspeed)}
                  </td>
                  <td className="border border-slate-200 px-1.5 py-1.5 font-bold text-[#DC2626] tabular-nums">
                    {r.jual_highspeed_pct > 0 ? `${r.jual_highspeed_pct}%` : ""}
                  </td>
                </tr>
              ))
            )}
          </tbody>
          <tfoot>
            <tr className="bg-slate-100 font-extrabold text-[#0F1C2E] text-center">
              <td colSpan={3} className="border border-slate-300 px-2 py-2">
                TOTAL {title}
              </td>
              <td className="border border-slate-300 px-2 py-2 bg-[#86EFAC]/70 tabular-nums">
                {totals.call_prospek}
              </td>
              <td className="border border-slate-300 px-2 py-2 tabular-nums">{totals.total_unit}</td>
              <td className="border border-slate-300 px-1.5 py-2">100%</td>
              <td className="border border-slate-300 px-2 py-2 tabular-nums">
                {formatIndoDecimal(totals.total_poin)}
              </td>
              <td className="border border-slate-300 px-1.5 py-2">100%</td>
              <td className="border border-slate-300 px-2 py-2 tabular-nums">
                {zeroBlank(totals.jual_baru)}
              </td>
              <td className="border border-slate-300 px-2 py-2 tabular-nums">
                {zeroBlank(totals.jual_rekond)}
              </td>
              <td className="border border-slate-300 px-2 py-2 tabular-nums">
                {zeroBlank(totals.jual_ex_kantor)}
              </td>
              <td className="border border-slate-300 px-1.5 py-2">100%</td>
              <td className="border border-slate-300 px-2 py-2 tabular-nums">
                {zeroBlank(totals.sewa_bw)}
              </td>
              <td className="border border-slate-300 px-1.5 py-2">100%</td>
              <td className="border border-slate-300 px-2 py-2 text-[#DC2626] tabular-nums">
                {zeroBlank(totals.sewa_colour)}
              </td>
              <td className="border border-slate-300 px-2 py-2 tabular-nums">
                {zeroBlank(totals.jual_highspeed)}
              </td>
              <td className="border border-slate-300 px-1.5 py-2 text-[#DC2626]">100%</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
        <div>
          <h2 className="text-base font-extrabold text-[#0F1C2E] tracking-wide">
            RANKING PEROLEHAN SEMENTARA BULAN {monthTitle}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Klik baris Sales untuk membuka analisis penyebab performa naik/turun &amp; daftar closing.
          </p>
        </div>
        <button
          type="button"
          onClick={handleExportExcel}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 cursor-pointer"
        >
          <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
          Export Excel (.xlsx)
        </button>
      </div>

      {showRegional1 && renderRegionalTable("REGIONAL 1", regional1.rows, regional1.totals)}
      {showRegional2 && renderRegionalTable("REGIONAL 2", regional2.rows, regional2.totals)}

      {showRegional1 && showRegional2 && (
        <div className="overflow-x-auto rounded-xl border border-[#0F1C2E]">
          <table className="w-full text-[11px] border-collapse">
            <tbody>
              <tr className="bg-[#0F1C2E] text-white font-extrabold text-center">
                <td className="px-3 py-2.5 text-left whitespace-nowrap">GRAND TOTAL (REGIONAL 1 + 2)</td>
                <td className="px-2.5 py-2.5 whitespace-nowrap">
                  Call Prospek: <span className="text-[#86EFAC]">{grandTotal.call_prospek}</span>
                </td>
                <td className="px-2.5 py-2.5 whitespace-nowrap">
                  Unit: <span className="text-[#00A8E8]">{grandTotal.total_unit}</span>
                </td>
                <td className="px-2.5 py-2.5 whitespace-nowrap">
                  Point: <span className="text-amber-300">{formatIndoDecimal(grandTotal.total_poin)}</span>
                </td>
                <td className="px-2.5 py-2.5 whitespace-nowrap">
                  Jual: {grandTotal.jual_baru + grandTotal.jual_rekond + grandTotal.jual_ex_kantor + grandTotal.jual_highspeed}
                </td>
                <td className="px-2.5 py-2.5 whitespace-nowrap">
                  Sewa BW: {grandTotal.sewa_bw}
                </td>
                <td className="px-2.5 py-2.5 whitespace-nowrap text-rose-300">
                  Sewa Colour: {grandTotal.sewa_colour}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      )}

      {/* Modal Drill-Down Activity Sales */}
      {selectedSales && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
          onClick={() => setSelectedSales(null)}
          role="dialog"
          aria-modal="true"
          aria-label="Analisis Aktivitas Sales"
        >
          <div
            className="bg-white rounded-2xl max-w-4xl w-full shadow-2xl border border-slate-200 overflow-hidden max-h-[90vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-[#0F1C2E] text-white px-5 py-4 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-extrabold">
                  Drill-Down Aktivitas Sales: {selectedSales.sales_name}
                </h3>
                <p className="text-xs text-slate-300 mt-0.5">
                  Rank #{selectedSales.rank} ({selectedSales.regional_name}) | PIC Marketing: {selectedSales.marketing_name} | {monthTitle}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedSales(null)}
                aria-label="Tutup modal drill-down"
                className="p-1.5 rounded-lg hover:bg-white/10 text-slate-300 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto bg-[#F5F7FA] space-y-4 flex-1">
              {/* KPI Perbandingan Bulan Ini vs Bulan Lalu */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                {[
                  {
                    label: "Total Call",
                    curr: selectedSales.total_calls,
                    prev: selectedSales.prev_total_calls,
                  },
                  {
                    label: "Call Prospek",
                    curr: selectedSales.call_prospek,
                    prev: selectedSales.prev_call_prospek,
                  },
                  {
                    label: "Unit Closing",
                    curr: selectedSales.total_unit,
                    prev: selectedSales.prev_unit,
                  },
                  {
                    label: "Total Poin",
                    curr: selectedSales.total_poin,
                    prev: selectedSales.prev_poin,
                    dec: true,
                  },
                  {
                    label: "Sewa / Jual",
                    currText: `${selectedSales.total_sewa} / ${selectedSales.total_jual}`,
                    prevText: `Lalu: ${selectedSales.prev_sewa} / ${selectedSales.prev_jual}`,
                  },
                ].map((k) => {
                  const diff = k.curr !== undefined && k.prev !== undefined ? k.curr - k.prev : 0;
                  return (
                    <div key={k.label} className="bg-white rounded-xl border border-slate-200 p-3">
                      <div className="text-[11px] font-semibold text-slate-500">{k.label}</div>
                      <div className="text-lg font-extrabold text-[#0F1C2E] tabular-nums mt-0.5">
                        {k.currText
                          ? k.currText
                          : k.dec
                            ? formatIndoDecimal(k.curr || 0)
                            : k.curr}
                      </div>
                      <div className="text-[10px] mt-0.5 flex items-center gap-1">
                        {k.prevText ? (
                          <span className="text-slate-500">{k.prevText}</span>
                        ) : diff > 0 ? (
                          <span className="text-emerald-700 font-bold inline-flex items-center gap-0.5">
                            <TrendingUp className="w-3 h-3" aria-hidden="true" />+
                            {k.dec ? formatIndoDecimal(diff) : diff} vs lalu
                          </span>
                        ) : diff < 0 ? (
                          <span className="text-rose-700 font-bold inline-flex items-center gap-0.5">
                            <TrendingDown className="w-3 h-3" aria-hidden="true" />
                            {k.dec ? formatIndoDecimal(diff) : diff} vs lalu
                          </span>
                        ) : (
                          <span className="text-slate-500">Sama vs lalu</span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Ringkasan Otomatis Penyebab Naik/Turun */}
              <div className="bg-white rounded-xl border border-sky-200 p-4 space-y-1.5">
                <div className="text-xs font-bold text-[#0F1C2E]">
                  Analisis Otomatis Penyebab Performa Naik / Turun
                </div>
                <ul className="list-disc pl-4 space-y-1 text-xs text-slate-700">
                  {buildAutoDiagnosis(selectedSales).map((line, i) => (
                    <li key={i}>{line}</li>
                  ))}
                </ul>
              </div>

              {/* Daftar Closing Periode Aktif */}
              <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 text-xs font-bold text-[#0F1C2E]">
                  Daftar Closing Periode Aktif ({selectedSales.closings.length} transaksi)
                </div>
                {selectedSales.closings.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-500">
                    Belum ada transaksi closing pada periode ini.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-[#0F1C2E] text-white">
                        <tr>
                          <th className="p-2.5">Tanggal</th>
                          <th className="p-2.5">Klien / Instansi</th>
                          <th className="p-2.5">Tipe Mesin</th>
                          <th className="p-2.5">Kategori</th>
                          <th className="p-2.5 text-center">Unit</th>
                          <th className="p-2.5 text-center">Poin</th>
                          <th className="p-2.5">Sumber</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {selectedSales.closings.map((c) => (
                          <tr key={c.id} className="hover:bg-slate-50">
                            <td className="p-2.5 font-semibold tabular-nums whitespace-nowrap">{c.transaction_date}</td>
                            <td className="p-2.5">
                              <div className="font-bold text-[#0F1C2E]">{c.customer_name}</div>
                              <div className="text-[11px] text-slate-500">{c.instansi}</div>
                            </td>
                            <td className="p-2.5">{c.machine_type}</td>
                            <td className="p-2.5 font-semibold">{c.category}</td>
                            <td className="p-2.5 text-center font-bold tabular-nums">{c.unit}</td>
                            <td className="p-2.5 text-center font-bold text-sky-800 tabular-nums">
                              {formatIndoDecimal(c.poin)}
                            </td>
                            <td className="p-2.5 text-slate-600">{c.source_label}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
