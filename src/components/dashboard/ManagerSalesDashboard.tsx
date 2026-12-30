"use client";

import React, { useEffect, useState } from "react";
import {
  Award,
  BarChart3,
  FileSpreadsheet,
  Package,
  Printer,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import {
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  RankingPerolehanTable,
  type RankingSalesRowData,
  type RegionalTotals,
} from "@/components/sales/RankingPerolehanTable";
import { TeamDailyKpiPanel } from "@/components/sales/TeamDailyKpiPanel";
import { formatIndoDecimal } from "@/lib/sales-ranking-utils";

interface RegSummary {
  regional_id: number;
  label: string;
  branches: string;
  unit: number;
  prev_unit: number;
  unit_growth_pct: number;
  poin: number;
  prev_poin: number;
  poin_growth_pct: number;
  prospek: number;
  prev_prospek: number;
  prospek_growth_pct: number;
}

interface ManagerSalesResponse {
  period: {
    year: number;
    month: number;
    month_title: string;
    curr_range_label: string;
    prev_range_label: string;
    updated_label: string;
  };
  regional_performance: {
    regional1: RegSummary;
    regional2: RegSummary;
  };
  closing_sources: Array<{ label: string; closings: number; units: number; share_pct: number }>;
  product_performance: {
    jual: { units: number; transactions: number; share_pct: number };
    sewa: { units: number; transactions: number; share_pct: number };
  };
  machine_type_performance: Array<{
    machine_type: string;
    sewa_unit: number;
    jual_unit: number;
    total_unit: number;
    share_pct: number;
  }>;
  tren_closing: Array<{
    slot: number;
    label: string;
    fresh_curr: number;
    carry_curr: number;
    fresh_prev: number;
    carry_prev: number;
    reg1_curr: number;
    reg2_curr: number;
    jual_curr: number;
    sewa_curr: number;
    total_curr: number;
    total_prev: number;
  }>;
  ranking_tables: {
    regional1: { rows: RankingSalesRowData[]; totals: RegionalTotals };
    regional2: { rows: RankingSalesRowData[]; totals: RegionalTotals };
    grand_total: RegionalTotals;
  };
  growth_rows: Array<{
    sales_id: string;
    sales_name: string;
    regional_name: string;
    curr_unit: number;
    curr_poin: number;
    mom_prev_unit: number;
    mom_prev_poin: number;
    mom_diff_unit: number;
    mom_growth_pct: number;
    yoy_prev_unit: number;
    yoy_prev_poin: number;
    yoy_diff_unit: number;
    yoy_growth_pct: number;
  }>;
}

const MONTH_OPTIONS = [
  { value: 0, label: "Semua Bulan" },
  { value: 1, label: "Januari" },
  { value: 2, label: "Februari" },
  { value: 3, label: "Maret" },
  { value: 4, label: "April" },
  { value: 5, label: "Mei" },
  { value: 6, label: "Juni" },
  { value: 7, label: "Juli" },
  { value: 8, label: "Agustus" },
  { value: 9, label: "September" },
  { value: 10, label: "Oktober" },
  { value: 11, label: "November" },
  { value: 12, label: "Desember" },
];

const SOURCE_COLORS = ["#0F1C2E", "#00A8E8", "#059669", "#6366F1", "#F59E0B", "#E11D48", "#64748B"];

function GrowthBadge({ pct }: { pct: number }) {
  if (pct > 0) {
    return (
      <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-bold tabular-nums">
        <TrendingUp className="w-3 h-3" aria-hidden="true" />+{pct}%
      </span>
    );
  }
  if (pct < 0) {
    return (
      <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200 text-[11px] font-bold tabular-nums">
        <TrendingDown className="w-3 h-3" aria-hidden="true" />
        {pct}%
      </span>
    );
  }
  return (
    <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200 text-[11px] font-semibold">
      0%
    </span>
  );
}

export function ManagerSalesDashboard() {
  const now = new Date();
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [year, setYear] = useState(now.getFullYear());
  const [regionalId, setRegionalId] = useState("");
  const [data, setData] = useState<ManagerSalesResponse | null>(null);
  const [loading, setLoading] = useState(true);

  // Tren Closing dropdown + interactive legend toggle
  const [trendView, setTrendView] = useState<
    "fresh_vs_carry" | "reg1_vs_reg2" | "curr_vs_prev" | "jual_vs_sewa"
  >("fresh_vs_carry");
  const [hiddenLines, setHiddenLines] = useState<Record<string, boolean>>({
    fresh_prev: true,
    carry_prev: true,
  });

  // Growth Sales mode
  const [growthMode, setGrowthMode] = useState<"mom" | "yoy">("mom");

  useEffect(() => {
    setLoading(true);
    const qs = new URLSearchParams({ year: String(year), month: String(month) });
    if (regionalId) qs.set("regionalId", regionalId);
    fetch(`/api/sales/manager-dashboard?${qs.toString()}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => setData(d))
      .finally(() => setLoading(false));
  }, [month, year, regionalId]);

  function toggleLine(key: string) {
    setHiddenLines((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  async function handleExportGrowthExcel() {
    if (!data) return;
    const ExcelJS = (await import("exceljs")).default;
    const wb = new ExcelJS.Workbook();
    wb.creator = "PT Aufa Jaya Indonesia";
    const ws = wb.addWorksheet("Growth Sales");

    const modeLabel = growthMode === "mom" ? "Bulanan (MoM)" : "Tahunan (YoY)";
    ws.mergeCells("A1:G1");
    const t = ws.getCell("A1");
    t.value = `GROWTH SALES ${modeLabel.toUpperCase()} - ${data.period.month_title}`;
    t.font = { name: "Calibri", size: 12, bold: true, color: { argb: "FFFFFFFF" } };
    t.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F1C2E" } };
    ws.getRow(1).height = 24;

    const h = ws.addRow([
      "Nama Sales",
      "Regional",
      "Periode Lalu (Unit)",
      "Periode Lalu (Poin)",
      "Periode Ini (Unit)",
      "Periode Ini (Poin)",
      "Growth (%)",
    ]);
    h.eachCell((c) => {
      c.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FFFFFFFF" } };
      c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F1C2E" } };
    });

    for (const r of data.growth_rows) {
      ws.addRow([
        r.sales_name,
        r.regional_name,
        growthMode === "mom" ? r.mom_prev_unit : r.yoy_prev_unit,
        growthMode === "mom" ? r.mom_prev_poin : r.yoy_prev_poin,
        r.curr_unit,
        r.curr_poin,
        `${growthMode === "mom" ? r.mom_growth_pct : r.yoy_growth_pct}%`,
      ]);
    }
    [22, 14, 18, 18, 18, 18, 14].forEach((w, i) => (ws.getColumn(i + 1).width = w));

    const buf = await wb.xlsx.writeBuffer();
    const blob = new Blob([buf], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `growth-sales-${growthMode}-${year}-${month}.xlsx`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const trendSeriesConfig =
    trendView === "fresh_vs_carry"
      ? [
          { key: "fresh_curr", label: "Fresh · periode aktif", color: "#059669" },
          { key: "carry_curr", label: "Carry Over · periode aktif", color: "#6366F1" },
          { key: "fresh_prev", label: "Fresh · pembanding", color: "#86EFAC" },
          { key: "carry_prev", label: "Carry Over · pembanding", color: "#C4B5FD" },
        ]
      : trendView === "reg1_vs_reg2"
        ? [
            { key: "reg1_curr", label: "Regional 1", color: "#00A8E8" },
            { key: "reg2_curr", label: "Regional 2", color: "#0F1C2E" },
          ]
        : trendView === "curr_vs_prev"
          ? [
              { key: "total_curr", label: "Total Unit · periode aktif", color: "#059669" },
              { key: "total_prev", label: "Total Unit · pembanding", color: "#94A3B8" },
            ]
          : [
              { key: "sewa_curr", label: "Produk Sewa", color: "#00A8E8" },
              { key: "jual_curr", label: "Produk Jual", color: "#059669" },
            ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#0F1C2E]">
            Dashboard Manager Sales
          </h1>
          <p className="text-sm text-slate-500">
            Monitoring Regional 1 &amp; 2, Sumber Closing, Tren Fresh vs Carry Over, Ranking Perolehan &amp; Growth Sales.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter Bulan"
            value={month}
            onChange={(e) => setMonth(Number(e.target.value))}
            className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm font-medium text-[#0F1C2E] cursor-pointer"
          >
            {MONTH_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter Tahun"
            value={year}
            onChange={(e) => setYear(Number(e.target.value))}
            className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm font-medium text-[#0F1C2E] cursor-pointer"
          >
            {[2024, 2025, 2026, 2027].map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter Regional"
            value={regionalId}
            onChange={(e) => setRegionalId(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm font-medium text-[#0F1C2E] cursor-pointer"
          >
            <option value="">Semua Regional</option>
            <option value="1">Regional 1 (JKT, TGR, BGR)</option>
            <option value="2">Regional 2 (8 Cabang)</option>
          </select>
        </div>
      </div>

      {loading || !data ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="h-36 rounded-2xl bg-slate-200 animate-pulse" />
            <div className="h-36 rounded-2xl bg-slate-200 animate-pulse" />
          </div>
          <div className="h-80 rounded-2xl bg-slate-200 animate-pulse" />
        </div>
      ) : (
        <>
          {/* 1. PERFORMANCE REGIONAL 1 & REGIONAL 2 */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {[data.regional_performance.regional1, data.regional_performance.regional2].map((reg) => (
              <div
                key={reg.regional_id}
                className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="text-base font-extrabold text-[#0F1C2E]">{reg.label}</h2>
                    <p className="text-[11px] text-slate-500">{reg.branches}</p>
                  </div>
                  <GrowthBadge pct={reg.unit_growth_pct} />
                </div>
                <div className="grid grid-cols-3 gap-3 pt-1">
                  <div className="rounded-xl bg-[#F5F7FA] p-3">
                    <div className="text-[11px] font-semibold text-slate-500">Closing Unit</div>
                    <div className="text-xl font-extrabold text-[#0F1C2E] tabular-nums mt-0.5">
                      {reg.unit}
                    </div>
                    <div className="text-[10px] text-slate-500">Lalu: {reg.prev_unit}</div>
                  </div>
                  <div className="rounded-xl bg-sky-50/70 p-3">
                    <div className="text-[11px] font-semibold text-sky-800">Total Poin</div>
                    <div className="text-xl font-extrabold text-sky-900 tabular-nums mt-0.5">
                      {formatIndoDecimal(reg.poin)}
                    </div>
                    <div className="text-[10px] text-sky-700">
                      {reg.poin_growth_pct >= 0 ? `+${reg.poin_growth_pct}%` : `${reg.poin_growth_pct}%`}
                    </div>
                  </div>
                  <div className="rounded-xl bg-emerald-50/70 p-3">
                    <div className="text-[11px] font-semibold text-emerald-800">Total Prospek</div>
                    <div className="text-xl font-extrabold text-emerald-900 tabular-nums mt-0.5">
                      {reg.prospek}
                    </div>
                    <div className="text-[10px] text-emerald-700">
                      {reg.prospek_growth_pct >= 0 ? `+${reg.prospek_growth_pct}%` : `${reg.prospek_growth_pct}%`}
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* 2. SUMBER CLOSING MESIN + 3. PERFORMANCE PRODUK & TIPE MESIN */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Sumber Closing Mesin */}
            <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-3">
              <h2 className="text-sm font-bold text-[#0F1C2E] flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-[#00A8E8]" aria-hidden="true" />
                Sumber Closing Mesin
              </h2>
              {data.closing_sources.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-400">Belum ada closing pada periode ini.</div>
              ) : (
                <>
                  <div className="h-44">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={data.closing_sources}
                          dataKey="units"
                          nameKey="label"
                          cx="50%"
                          cy="50%"
                          innerRadius={38}
                          outerRadius={62}
                          paddingAngle={3}
                        >
                          {data.closing_sources.map((s, idx) => (
                            <Cell key={s.label} fill={SOURCE_COLORS[idx % SOURCE_COLORS.length]} />
                          ))}
                        </Pie>
                        <Tooltip formatter={(v) => `${Number(v || 0)} unit`} />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                  <div className="space-y-1.5">
                    {data.closing_sources.map((s, idx) => (
                      <div key={s.label} className="flex items-center justify-between text-xs">
                        <span className="inline-flex items-center gap-2 text-slate-700 font-medium truncate">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: SOURCE_COLORS[idx % SOURCE_COLORS.length] }}
                          />
                          {s.label}
                        </span>
                        <span className="font-bold text-[#0F1C2E] tabular-nums shrink-0">
                          {s.units} unit ({s.share_pct}%)
                        </span>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>

            {/* Performance Produk (Jual vs Sewa) */}
            <div className="lg:col-span-3 bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
              <h2 className="text-sm font-bold text-[#0F1C2E] flex items-center gap-2">
                <Package className="w-4 h-4 text-[#00A8E8]" aria-hidden="true" />
                Produk (Jual vs Sewa)
              </h2>
              <div className="space-y-3">
                <div className="rounded-xl border border-sky-200 bg-sky-50/40 p-3.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-sky-900">SEWA</span>
                    <span className="text-xs font-extrabold text-[#00A8E8]">
                      {data.product_performance.sewa.share_pct}%
                    </span>
                  </div>
                  <div className="text-2xl font-extrabold text-[#0F1C2E] tabular-nums mt-1">
                    {data.product_performance.sewa.units} unit
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {data.product_performance.sewa.transactions} transaksi
                  </div>
                  <div className="w-full h-2 rounded-full bg-slate-200 mt-2 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#00A8E8]"
                      style={{ width: `${data.product_performance.sewa.share_pct}%` }}
                    />
                  </div>
                </div>

                <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-emerald-900">JUAL</span>
                    <span className="text-xs font-extrabold text-emerald-700">
                      {data.product_performance.jual.share_pct}%
                    </span>
                  </div>
                  <div className="text-2xl font-extrabold text-[#0F1C2E] tabular-nums mt-1">
                    {data.product_performance.jual.units} unit
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {data.product_performance.jual.transactions} transaksi
                  </div>
                  <div className="w-full h-2 rounded-full bg-slate-200 mt-2 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-emerald-600"
                      style={{ width: `${data.product_performance.jual.share_pct}%` }}
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Performance Tipe Mesin Terlaris */}
            <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-3">
              <h2 className="text-sm font-bold text-[#0F1C2E] flex items-center gap-2">
                <Printer className="w-4 h-4 text-[#00A8E8]" aria-hidden="true" />
                Performance Tipe Mesin Terlaris
              </h2>
              {data.machine_type_performance.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-400">Belum ada data tipe mesin.</div>
              ) : (
                <div className="space-y-2 max-h-[260px] overflow-y-auto pr-1">
                  {data.machine_type_performance.map((m, idx) => {
                    const maxU = data.machine_type_performance[0]?.total_unit || 1;
                    const barW = Math.max(8, Math.round((m.total_unit / maxU) * 100));
                    return (
                      <div key={m.machine_type} className="rounded-xl border border-slate-100 bg-[#F5F7FA] p-2.5">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-bold text-[#0F1C2E] truncate">
                            {idx + 1}. {m.machine_type}
                          </span>
                          <span className="font-extrabold text-[#0F1C2E] tabular-nums shrink-0">
                            {m.total_unit} unit ({m.share_pct}%)
                          </span>
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-slate-200 mt-1.5 overflow-hidden">
                          <div className="h-full rounded-full bg-[#0F1C2E]" style={{ width: `${barW}%` }} />
                        </div>
                        <div className="flex gap-3 text-[10px] text-slate-500 mt-1">
                          <span>Sewa: <strong className="text-sky-700">{m.sewa_unit}</strong></span>
                          <span>Jual: <strong className="text-emerald-700">{m.jual_unit}</strong></span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* 4. GRAFIK TREN CLOSING (SMOOTH LINE CHART + INTERACTIVE TOGGLE LEGEND) */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-extrabold text-[#0F1C2E]">Tren Closing</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  [{data.period.curr_range_label}] · pembanding [{data.period.prev_range_label}] · Fresh = incoming dalam periode masing-masing; Carry Over = incoming di luar periode. Sumbu waktu memakai tanggal closing.
                </p>
              </div>
              <select
                aria-label="Mode Tren Closing"
                value={trendView}
                onChange={(e) =>
                  setTrendView(
                    e.target.value as "fresh_vs_carry" | "reg1_vs_reg2" | "curr_vs_prev" | "jual_vs_sewa"
                  )
                }
                className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-[#0F1C2E] cursor-pointer"
              >
                <option value="fresh_vs_carry">Unit: Fresh vs Carry Over</option>
                <option value="reg1_vs_reg2">Unit: Regional 1 vs Regional 2</option>
                <option value="curr_vs_prev">Total Unit: Periode Aktif vs Pembanding</option>
                <option value="jual_vs_sewa">Produk: Jual vs Sewa</option>
              </select>
            </div>

            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={data.tren_closing} margin={{ top: 12, right: 18, left: -10, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="label" tick={{ fontSize: 10.5, fill: "#475569" }} />
                  <YAxis tick={{ fontSize: 10.5, fill: "#64748B" }} allowDecimals={false} />
                  <Tooltip
                    cursor={{ stroke: "#94A3B8", strokeDasharray: "4 4" }}
                    contentStyle={{ borderRadius: 12, fontSize: 12, borderColor: "#CBD5E1" }}
                  />
                  {trendSeriesConfig.map((s) =>
                    hiddenLines[s.key] ? null : (
                      <Line
                        key={s.key}
                        type="monotone"
                        dataKey={s.key}
                        name={s.label}
                        stroke={s.color}
                        strokeWidth={2.5}
                        dot={{ r: 4, fill: s.color, strokeWidth: 0 }}
                        activeDot={{ r: 6, fill: s.color }}
                      />
                    )
                  )}
                </LineChart>
              </ResponsiveContainer>
            </div>

            {/* Interactive Toggle Legend di Bawah Tengah */}
            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              {trendSeriesConfig.map((s) => {
                const isHidden = Boolean(hiddenLines[s.key]);
                return (
                  <button
                    key={s.key}
                    type="button"
                    onClick={() => toggleLine(s.key)}
                    className={`inline-flex items-center gap-2 px-3 py-1 rounded-full border text-xs font-semibold transition cursor-pointer ${
                      isHidden
                        ? "bg-slate-50 border-slate-200 text-slate-400 line-through opacity-60"
                        : "bg-white border-slate-300 text-[#0F1C2E] hover:bg-slate-50"
                    }`}
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: s.color }}
                    />
                    <span>{s.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 5. RANKING PEROLEHAN SEMENTARA (REGIONAL 1 & 2 + GRAND TOTAL + DRILL-DOWN) */}
          <RankingPerolehanTable
            monthTitle={data.period.month_title}
            updatedLabel={data.period.updated_label}
            regional1={data.ranking_tables.regional1}
            regional2={data.ranking_tables.regional2}
            grandTotal={data.ranking_tables.grand_total}
            showRegional1={!regionalId || regionalId === "1"}
            showRegional2={!regionalId || regionalId === "2"}
          />

          {/* 6. TABLE GROWTH SALES (MoM & YoY) */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-extrabold text-[#0F1C2E] flex items-center gap-2">
                  <Award className="w-4 h-4 text-[#00A8E8]" aria-hidden="true" />
                  Table Growth Sales
                </h2>
                <p className="text-xs text-slate-500">
                  Perbandingan pertumbuhan unit &amp; poin seluruh sales ({growthMode === "mom" ? "Bulan Ini vs Bulan Lalu" : "Tahun Ini vs Tahun Lalu"}).
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded-xl bg-slate-100 p-1 border border-slate-200">
                  <button
                    type="button"
                    onClick={() => setGrowthMode("mom")}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                      growthMode === "mom" ? "bg-[#0F1C2E] text-white" : "text-slate-600"
                    }`}
                  >
                    Bulanan (MoM)
                  </button>
                  <button
                    type="button"
                    onClick={() => setGrowthMode("yoy")}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                      growthMode === "yoy" ? "bg-[#0F1C2E] text-white" : "text-slate-600"
                    }`}
                  >
                    Tahunan (YoY)
                  </button>
                </div>
                <button
                  type="button"
                  onClick={handleExportGrowthExcel}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 cursor-pointer"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
                  Export Excel (.xlsx)
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-[#0F1C2E] text-white">
                  <tr>
                    <th className="p-2.5">Nama Sales</th>
                    <th className="p-2.5">Regional</th>
                    <th className="p-2.5 text-center">Periode Lalu (Unit / Poin)</th>
                    <th className="p-2.5 text-center">Periode Ini (Unit / Poin)</th>
                    <th className="p-2.5 text-center">Selisih Unit</th>
                    <th className="p-2.5 text-center">Growth %</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.growth_rows.map((r) => {
                    const prevUnit = growthMode === "mom" ? r.mom_prev_unit : r.yoy_prev_unit;
                    const prevPoin = growthMode === "mom" ? r.mom_prev_poin : r.yoy_prev_poin;
                    const diff = growthMode === "mom" ? r.mom_diff_unit : r.yoy_diff_unit;
                    const pct = growthMode === "mom" ? r.mom_growth_pct : r.yoy_growth_pct;
                    return (
                      <tr key={r.sales_id} className="hover:bg-slate-50">
                        <td className="p-2.5 font-bold text-[#0F1C2E]">{r.sales_name}</td>
                        <td className="p-2.5 text-slate-600">{r.regional_name}</td>
                        <td className="p-2.5 text-center tabular-nums">
                          {prevUnit} unit / {formatIndoDecimal(prevPoin)} pt
                        </td>
                        <td className="p-2.5 text-center font-bold text-[#0F1C2E] tabular-nums">
                          {r.curr_unit} unit / {formatIndoDecimal(r.curr_poin)} pt
                        </td>
                        <td
                          className={`p-2.5 text-center font-bold tabular-nums ${
                            diff > 0 ? "text-emerald-700" : diff < 0 ? "text-rose-700" : "text-slate-500"
                          }`}
                        >
                          {diff > 0 ? `+${diff}` : diff}
                        </td>
                        <td className="p-2.5 text-center">
                          <GrowthBadge pct={pct} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* 7. KEPATUHAN 7 KPI HARIAN TIM SALES (HARI INI) */}
          <TeamDailyKpiPanel regionalId={regionalId} />
        </>
      )}
    </div>
  );
}
