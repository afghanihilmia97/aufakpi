"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  BarChart3,
  Calendar,
  CalendarDays,
  CalendarRange,
  FileSpreadsheet,
  Globe,
  Share2,
  TrendingDown,
  TrendingUp,
  X,
} from "lucide-react";
import {
  CartesianGrid,
  Cell,
  LabelList,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type {
  CallAnalyticsPayload,
  DrillDownCallRecord,
  TrendPoint,
} from "@/lib/call-source-utils";
import {
  exportCallAnalyticsExcel,
  exportDrillDownExcel,
} from "@/lib/dashboard-call-export";

interface CallAnalyticsSectionProps {
  analytics: CallAnalyticsPayload;
  regionalLabel: string;
}

const DONUT_COLORS = ["#00A8E8", "#0F1C2E", "#94A3B8"];

function DeltaBadge({ pct, suffix }: { pct: number; suffix: string }) {
  if (pct > 0) {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-bold">
        <TrendingUp className="w-3 h-3" aria-hidden="true" />+{pct}% {suffix}
      </span>
    );
  }
  if (pct < 0) {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200 text-[11px] font-bold">
        <TrendingDown className="w-3 h-3" aria-hidden="true" />
        {pct}% {suffix}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200 text-[11px] font-semibold">
      0% {suffix}
    </span>
  );
}

interface CustomTooltipPayload {
  payload?: TrendPoint;
}

function TrendTooltip({
  active,
  payload,
  label,
  mode,
  activeYear,
}: {
  active?: boolean;
  payload?: CustomTooltipPayload[];
  label?: string;
  mode: "daily" | "monthly" | "yearly";
  activeYear: number;
}) {
  if (!active || !payload || payload.length === 0 || !payload[0]?.payload) return null;
  const pt = payload[0].payload;
  const prevYear = activeYear - 1;
  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-lg p-3 text-xs space-y-1.5 min-w-[200px]">
      <div className="font-bold text-[#0F1C2E] border-b border-slate-100 pb-1">
        {mode === "monthly" ? `${label} (${activeYear} vs ${prevYear})` : pt.key || label}
      </div>

      <div className="space-y-0.5">
        {mode === "monthly" && (
          <div className="text-[10px] font-bold uppercase tracking-wider text-[#00A859]">
            Tahun {activeYear}
          </div>
        )}
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-500">Total Call:</span>
          <span className="font-extrabold text-[#0F1C2E] tabular-nums">{pt.total}</span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-sky-700">Prospek:</span>
          <span className="font-bold text-sky-800 tabular-nums">{pt.prospek}</span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-500">Non Prospek:</span>
          <span className="font-semibold text-slate-700 tabular-nums">{pt.non_prospek}</span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-emerald-700">Conversion Rate:</span>
          <span className="font-extrabold text-emerald-700 tabular-nums">{pt.conv_rate}%</span>
        </div>
      </div>

      {mode === "monthly" && pt.prev_total !== undefined && (
        <div className="space-y-0.5 pt-1.5 border-t border-slate-100">
          <div className="text-[10px] font-bold uppercase tracking-wider text-rose-600">
            Tahun {prevYear}
          </div>
          <div className="flex items-center justify-between gap-4">
            <span className="text-slate-500">Total Call:</span>
            <span className="font-bold text-rose-700 tabular-nums">{pt.prev_total}</span>
          </div>
          <div className="flex items-center justify-between gap-4">
            <span className="text-slate-500">Prospek / Non:</span>
            <span className="font-semibold text-slate-700 tabular-nums">
              {pt.prev_prospek ?? 0} / {pt.prev_non_prospek ?? 0}
            </span>
          </div>
          <div className="flex items-center justify-between gap-4">
            <span className="text-rose-600">Conversion Rate:</span>
            <span className="font-bold text-rose-700 tabular-nums">{pt.prev_conv_rate ?? 0}%</span>
          </div>
        </div>
      )}
    </div>
  );
}

interface CustomPointLabelProps {
  x?: number | string;
  y?: number | string;
  value?: number | string;
  index?: number;
  fill: string;
  bold?: boolean;
  isRate?: boolean;
  hideZero?: boolean;
  getDy?: (index: number) => number;
}

function PointValueLabel({
  x,
  y,
  value,
  index = 0,
  fill,
  bold = false,
  isRate = false,
  hideZero = false,
  getDy,
}: CustomPointLabelProps) {
  const nx = Number(x);
  const ny = Number(y);
  const numVal = Number(value ?? 0);
  if (!Number.isFinite(nx) || !Number.isFinite(ny)) return null;
  if (hideZero && numVal <= 0) return null;
  const dy = getDy ? getDy(index) : -12;
  const text = isRate ? `${Math.round(numVal)}%` : numVal.toLocaleString("id-ID");
  return (
    <text
      x={nx}
      y={ny + dy}
      fill={fill}
      fontSize={10.5}
      fontWeight={bold ? 700 : 600}
      textAnchor="middle"
    >
      {text}
    </text>
  );
}

function LineDotLegend({
  items,
}: {
  items: Array<{ label: string; color: string; bold?: boolean }>;
}) {
  return (
    <div className="flex flex-wrap items-center justify-center gap-5 pt-2 text-xs">
      {items.map((it) => (
        <span key={it.label} className="inline-flex items-center gap-2">
          <span className="relative inline-flex items-center w-6 h-3">
            <span
              className="w-full rounded-full"
              style={{ height: it.bold ? 2.5 : 1.5, backgroundColor: it.color }}
            />
            <span
              className="absolute left-1/2 -translate-x-1/2 rounded-full"
              style={{
                width: it.bold ? 8 : 6.5,
                height: it.bold ? 8 : 6.5,
                backgroundColor: it.color,
              }}
            />
          </span>
          <span className={it.bold ? "font-bold text-[#0F1C2E]" : "font-medium text-slate-600"}>
            {it.label}
          </span>
        </span>
      ))}
    </div>
  );
}

export function CallAnalyticsSection({
  analytics,
  regionalLabel,
}: CallAnalyticsSectionProps) {
  const [trendMode, setTrendMode] = useState<"daily" | "monthly" | "yearly">("monthly");
  const [metricMode, setMetricMode] = useState<"count" | "rate">("count");
  const [sourceScope, setSourceScope] = useState<"daily" | "monthly" | "yearly">("monthly");
  const [drillDown, setDrillDown] = useState<{
    title: string;
    subtitle: string;
    rows: DrillDownCallRecord[];
  } | null>(null);

  useEffect(() => {
    if (!drillDown) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDrillDown(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [drillDown]);

  const v = analytics.volumeKpis;
  const trendData = analytics.trends[trendMode];
  const activeBreakdown = analytics.sources[sourceScope];
  const activeRecords = analytics.records[sourceScope];

  const donutData = useMemo(
    () => [
      { name: "Website", value: activeBreakdown.channelTotals.website.total },
      { name: "Media Sosial", value: activeBreakdown.channelTotals.social.total },
      { name: "Lainnya / Direct", value: activeBreakdown.channelTotals.other.total },
    ],
    [activeBreakdown]
  );

  function openSourceDrillDown(
    title: string,
    predicate: (r: DrillDownCallRecord) => boolean
  ) {
    const matched = activeRecords.filter(predicate);
    setDrillDown({
      title,
      subtitle: `${activeBreakdown.scopeLabel} | ${regionalLabel}`,
      rows: matched,
    });
  }

  return (
    <div className="space-y-6">
      {/* SECTION A: RINGKASAN VOLUME CALL (HARIAN, BULANAN & TAHUNAN) */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold text-[#0F1C2E] flex items-center gap-2">
              <BarChart3 className="w-5 h-5 text-[#00A8E8]" aria-hidden="true" />
              <span>Ringkasan Volume Call (Harian, Bulanan &amp; Tahunan)</span>
            </h2>
            <p className="text-xs text-slate-500">
              Zona waktu WIB (Asia/Jakarta) | Cakupan: {regionalLabel}
            </p>
          </div>
        </div>

        {/* 3 KPI Cards Sejajar */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* Harian */}
          <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500">Call Hari Ini (Harian)</span>
              <div className="p-2 rounded-xl bg-sky-50 text-[#00A8E8]">
                <Calendar className="w-4 h-4" aria-hidden="true" />
              </div>
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <div className="text-2xl font-extrabold text-[#0F1C2E] tabular-nums">
                {v.daily.total.toLocaleString("id-ID")}
              </div>
              <DeltaBadge pct={v.daily.delta_pct} suffix="vs kemarin" />
            </div>
            <div className="text-xs text-slate-600 font-medium">
              Prospek: <strong className="text-sky-700">{v.daily.prospek}</strong> | Non Prospek:{" "}
              <strong className="text-slate-700">{v.daily.non_prospek}</strong>
            </div>
            <div className="text-[11px] text-slate-400">Tanggal WIB: {v.daily.date_label}</div>
          </div>

          {/* Bulanan */}
          <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500">Call Bulan Ini (Bulanan)</span>
              <div className="p-2 rounded-xl bg-indigo-50 text-indigo-700">
                <CalendarDays className="w-4 h-4" aria-hidden="true" />
              </div>
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <div className="text-2xl font-extrabold text-[#0F1C2E] tabular-nums">
                {v.monthly.total.toLocaleString("id-ID")}
              </div>
              <DeltaBadge pct={v.monthly.delta_pct} suffix="vs bln lalu" />
            </div>
            <div className="text-xs text-slate-600 font-medium">
              Prospek: <strong className="text-sky-700">{v.monthly.prospek}</strong> | Non Prospek:{" "}
              <strong className="text-slate-700">{v.monthly.non_prospek}</strong>
            </div>
            <div className="text-[11px] text-slate-400">Periode: {v.monthly.period_label}</div>
          </div>

          {/* Tahunan */}
          <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500">Call Tahun Ini (Tahunan)</span>
              <div className="p-2 rounded-xl bg-emerald-50 text-emerald-700">
                <CalendarRange className="w-4 h-4" aria-hidden="true" />
              </div>
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <div className="text-2xl font-extrabold text-[#0F1C2E] tabular-nums">
                {v.yearly.total.toLocaleString("id-ID")}
              </div>
              <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 text-[11px] font-bold">
                Rata-rata {v.yearly.avg_per_month}/bln
              </span>
            </div>
            <div className="text-xs text-slate-600 font-medium">
              Prospek: <strong className="text-sky-700">{v.yearly.prospek}</strong> | Non Prospek:{" "}
              <strong className="text-slate-700">{v.yearly.non_prospek}</strong>
            </div>
            <div className="text-[11px] text-slate-400">{v.yearly.year_label} (Jan - Des)</div>
          </div>
        </div>

        {/* Grafik Tren Call (Harian / Bulanan / Tahunan) - LineChart bertitik dengan label angka langsung */}
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h3 className="font-bold text-sm text-[#0F1C2E]">
                Grafik Tren Call (
                {trendMode === "daily"
                  ? `Harian - ${v.monthly.period_label}`
                  : trendMode === "monthly"
                    ? `Bulanan - ${analytics.activePeriod.activeYear} vs ${analytics.activePeriod.activeYear - 1}`
                    : "Tahunan (Semua Tahun)"}
                )
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {metricMode === "rate"
                  ? "Persentase pencapaian Prospek (% Conversion Rate) per periode."
                  : trendMode === "monthly"
                    ? `Perbandingan Year-over-Year jumlah call tahun ${analytics.activePeriod.activeYear} (hijau) vs ${analytics.activePeriod.activeYear - 1} (merah).`
                    : "Perbandingan Total Call, Prospek, dan Non Prospek beserta Conversion Rate."}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-xl bg-slate-100 p-1 border border-slate-200">
                {(
                  [
                    { id: "count", label: "Jumlah Call" },
                    { id: "rate", label: "% Prospek" },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setMetricMode(m.id)}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                      metricMode === m.id
                        ? "bg-[#00A8E8] text-white shadow-sm"
                        : "text-slate-600 hover:text-[#0F1C2E]"
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
              <div className="inline-flex rounded-xl bg-slate-100 p-1 border border-slate-200">
                {(
                  [
                    { id: "daily", label: "Harian" },
                    { id: "monthly", label: "Bulanan" },
                    { id: "yearly", label: "Tahunan" },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setTrendMode(tab.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                      trendMode === tab.id
                        ? "bg-[#0F1C2E] text-white shadow-sm"
                        : "text-slate-600 hover:text-[#0F1C2E]"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="h-80 w-full bg-[#FCFDFE] rounded-xl border border-slate-100 px-2 pt-2 pb-1">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={trendData} margin={{ top: 28, right: 24, left: 8, bottom: 12 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 10.5, fill: "#475569", fontWeight: 600 }}
                  axisLine={{ stroke: "#CBD5E1" }}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fontSize: 10.5, fill: "#64748B" }}
                  axisLine={false}
                  tickLine={false}
                  allowDecimals={false}
                  tickFormatter={(val) => (metricMode === "rate" ? `${val}%` : String(val))}
                  domain={metricMode === "rate" ? [0, "auto"] : [0, "auto"]}
                />
                <Tooltip
                  cursor={{ stroke: "#94A3B8", strokeDasharray: "4 4", strokeWidth: 1 }}
                  content={
                    <TrendTooltip
                      mode={trendMode}
                      activeYear={analytics.activePeriod.activeYear}
                    />
                  }
                />

                {trendMode === "monthly" ? (
                  <>
                    <Line
                      type="linear"
                      dataKey={metricMode === "rate" ? "prev_conv_rate" : "prev_total"}
                      name={String(analytics.activePeriod.activeYear - 1)}
                      stroke="#E11D48"
                      strokeWidth={1.5}
                      dot={{ r: 3.5, fill: "#E11D48", strokeWidth: 0 }}
                      activeDot={{ r: 5.5, fill: "#E11D48" }}
                      isAnimationActive={false}
                    >
                      <LabelList
                        dataKey={metricMode === "rate" ? "prev_conv_rate" : "prev_total"}
                        content={(props) => (
                          <PointValueLabel
                            {...props}
                            fill="#E11D48"
                            isRate={metricMode === "rate"}
                            getDy={(idx) => {
                              const row = trendData[idx];
                              if (!row) return 18;
                              const currV = metricMode === "rate" ? row.conv_rate : row.total;
                              const prevV =
                                metricMode === "rate"
                                  ? (row.prev_conv_rate ?? 0)
                                  : (row.prev_total ?? 0);
                              return currV >= prevV ? 18 : -12;
                            }}
                          />
                        )}
                      />
                    </Line>
                    <Line
                      type="linear"
                      dataKey={metricMode === "rate" ? "conv_rate" : "total"}
                      name={String(analytics.activePeriod.activeYear)}
                      stroke="#00A859"
                      strokeWidth={2.5}
                      dot={{ r: 4.5, fill: "#00A859", strokeWidth: 0 }}
                      activeDot={{ r: 6.5, fill: "#00A859" }}
                      isAnimationActive={false}
                    >
                      <LabelList
                        dataKey={metricMode === "rate" ? "conv_rate" : "total"}
                        content={(props) => (
                          <PointValueLabel
                            {...props}
                            fill="#00A859"
                            bold
                            isRate={metricMode === "rate"}
                            getDy={(idx) => {
                              const row = trendData[idx];
                              if (!row) return -12;
                              const currV = metricMode === "rate" ? row.conv_rate : row.total;
                              const prevV =
                                metricMode === "rate"
                                  ? (row.prev_conv_rate ?? 0)
                                  : (row.prev_total ?? 0);
                              return currV >= prevV ? -12 : 18;
                            }}
                          />
                        )}
                      />
                    </Line>
                  </>
                ) : trendMode === "daily" ? (
                  metricMode === "rate" ? (
                    <Line
                      type="linear"
                      dataKey="conv_rate"
                      name="% Prospek"
                      stroke="#00A859"
                      strokeWidth={2.5}
                      dot={{ r: 4, fill: "#00A859", strokeWidth: 0 }}
                      activeDot={{ r: 6, fill: "#00A859" }}
                      isAnimationActive={false}
                    >
                      <LabelList
                        dataKey="conv_rate"
                        content={(props) => (
                          <PointValueLabel
                            {...props}
                            fill="#00A859"
                            bold
                            isRate
                            hideZero
                            getDy={() => -12}
                          />
                        )}
                      />
                    </Line>
                  ) : (
                    <>
                      <Line
                        type="linear"
                        dataKey="prospek"
                        name="Prospek"
                        stroke="#00A8E8"
                        strokeWidth={2}
                        dot={{ r: 3.5, fill: "#00A8E8", strokeWidth: 0 }}
                        activeDot={{ r: 5.5, fill: "#00A8E8" }}
                        isAnimationActive={false}
                      >
                        <LabelList
                          dataKey="prospek"
                          content={(props) => (
                            <PointValueLabel
                              {...props}
                              fill="#00A8E8"
                              hideZero
                              getDy={() => 18}
                            />
                          )}
                        />
                      </Line>
                      <Line
                        type="linear"
                        dataKey="total"
                        name="Total Call"
                        stroke="#00A859"
                        strokeWidth={2.5}
                        dot={{ r: 4, fill: "#00A859", strokeWidth: 0 }}
                        activeDot={{ r: 6, fill: "#00A859" }}
                        isAnimationActive={false}
                      >
                        <LabelList
                          dataKey="total"
                          content={(props) => (
                            <PointValueLabel
                              {...props}
                              fill="#00A859"
                              bold
                              hideZero
                              getDy={() => -12}
                            />
                          )}
                        />
                      </Line>
                    </>
                  )
                ) : metricMode === "rate" ? (
                  <Line
                    type="linear"
                    dataKey="conv_rate"
                    name="% Prospek"
                    stroke="#00A859"
                    strokeWidth={2.5}
                    dot={{ r: 4.5, fill: "#00A859", strokeWidth: 0 }}
                    activeDot={{ r: 6.5, fill: "#00A859" }}
                    isAnimationActive={false}
                  >
                    <LabelList
                      dataKey="conv_rate"
                      content={(props) => (
                        <PointValueLabel
                          {...props}
                          fill="#00A859"
                          bold
                          isRate
                          getDy={() => -12}
                        />
                      )}
                    />
                  </Line>
                ) : (
                  <>
                    <Line
                      type="linear"
                      dataKey="non_prospek"
                      name="Non Prospek"
                      stroke="#E11D48"
                      strokeWidth={1.5}
                      dot={{ r: 3.5, fill: "#E11D48", strokeWidth: 0 }}
                      activeDot={{ r: 5.5, fill: "#E11D48" }}
                      isAnimationActive={false}
                    >
                      <LabelList
                        dataKey="non_prospek"
                        content={(props) => (
                          <PointValueLabel
                            {...props}
                            fill="#E11D48"
                            getDy={(idx) => {
                              const row = trendData[idx];
                              if (!row) return 18;
                              return row.non_prospek > row.prospek ? -12 : 18;
                            }}
                          />
                        )}
                      />
                    </Line>
                    <Line
                      type="linear"
                      dataKey="prospek"
                      name="Prospek"
                      stroke="#00A8E8"
                      strokeWidth={2}
                      dot={{ r: 4, fill: "#00A8E8", strokeWidth: 0 }}
                      activeDot={{ r: 6, fill: "#00A8E8" }}
                      isAnimationActive={false}
                    >
                      <LabelList
                        dataKey="prospek"
                        content={(props) => (
                          <PointValueLabel
                            {...props}
                            fill="#00A8E8"
                            bold
                            getDy={(idx) => {
                              const row = trendData[idx];
                              if (!row) return -12;
                              return row.prospek >= row.non_prospek ? -12 : 18;
                            }}
                          />
                        )}
                      />
                    </Line>
                    <Line
                      type="linear"
                      dataKey="total"
                      name="Total Call"
                      stroke="#00A859"
                      strokeWidth={2.5}
                      dot={{ r: 4.5, fill: "#00A859", strokeWidth: 0 }}
                      activeDot={{ r: 6.5, fill: "#00A859" }}
                      isAnimationActive={false}
                    >
                      <LabelList
                        dataKey="total"
                        content={(props) => (
                          <PointValueLabel
                            {...props}
                            fill="#00A859"
                            bold
                            getDy={() => -12}
                          />
                        )}
                      />
                    </Line>
                  </>
                )}
              </LineChart>
            </ResponsiveContainer>
          </div>

          {/* Legend Rapi di Bawah Tengah (Garis + Titik Bulat) */}
          <LineDotLegend
            items={
              trendMode === "monthly"
                ? [
                    { label: String(analytics.activePeriod.activeYear), color: "#00A859", bold: true },
                    { label: String(analytics.activePeriod.activeYear - 1), color: "#E11D48" },
                  ]
                : trendMode === "daily"
                  ? metricMode === "rate"
                    ? [{ label: "% Prospek", color: "#00A859", bold: true }]
                    : [
                        { label: "Total Call", color: "#00A859", bold: true },
                        { label: "Prospek", color: "#00A8E8" },
                      ]
                  : metricMode === "rate"
                    ? [{ label: "% Prospek", color: "#00A859", bold: true }]
                    : [
                        { label: "Total Call", color: "#00A859", bold: true },
                        { label: "Prospek", color: "#00A8E8", bold: true },
                        { label: "Non Prospek", color: "#E11D48" },
                      ]
            }
          />
        </div>
      </div>

      {/* SECTION B: ANALITIK SUMBER CALL - WEBSITE & MEDIA SOSIAL */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <h2 className="text-lg font-bold text-[#0F1C2E] flex items-center gap-2">
              <Globe className="w-5 h-5 text-[#00A8E8]" aria-hidden="true" />
              <span>Analitik Sumber Call: Website &amp; Media Sosial</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Periode aktif: <strong>{activeBreakdown.scopeLabel}</strong> ({activeBreakdown.totalCalls.toLocaleString("id-ID")} total call) | Klik baris untuk lihat detail leads.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-xl bg-slate-100 p-1 border border-slate-200">
              {(
                [
                  { id: "daily", label: "Harian (Hari Ini)" },
                  { id: "monthly", label: "Bulanan (Filter Aktif)" },
                  { id: "yearly", label: "Tahunan (Filter Aktif)" },
                ] as const
              ).map((sc) => (
                <button
                  key={sc.id}
                  type="button"
                  onClick={() => setSourceScope(sc.id)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                    sourceScope === sc.id
                      ? "bg-[#0F1C2E] text-white shadow-sm"
                      : "text-slate-600 hover:text-[#0F1C2E]"
                  }`}
                >
                  {sc.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() =>
                exportCallAnalyticsExcel({
                  analytics,
                  scope: sourceScope,
                  regionalLabel,
                })
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
              Export Excel (.xlsx)
            </button>
          </div>
        </div>

        {/* Ringkasan Proporsi Channel + Donut Chart */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
          <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="rounded-xl border border-sky-200 bg-sky-50/40 p-4">
              <div className="text-[11px] font-semibold text-sky-800">Total Call Website</div>
              <div className="flex items-baseline justify-between mt-1">
                <span className="text-2xl font-extrabold text-[#0F1C2E] tabular-nums">
                  {activeBreakdown.channelTotals.website.total.toLocaleString("id-ID")}
                </span>
                <span className="text-xs font-bold text-[#00A8E8]">
                  {activeBreakdown.channelTotals.website.share_pct}%
                </span>
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                {activeBreakdown.websites.length} website aktif menghasilkan call
              </div>
            </div>

            <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-4">
              <div className="text-[11px] font-semibold text-indigo-800">Total Call Media Sosial</div>
              <div className="flex items-baseline justify-between mt-1">
                <span className="text-2xl font-extrabold text-[#0F1C2E] tabular-nums">
                  {activeBreakdown.channelTotals.social.total.toLocaleString("id-ID")}
                </span>
                <span className="text-xs font-bold text-indigo-700">
                  {activeBreakdown.channelTotals.social.share_pct}%
                </span>
              </div>
              <div className="text-[11px] text-slate-600 mt-1">
                Meta: <strong>{activeBreakdown.social.metaTotal}</strong> | TikTok:{" "}
                <strong>{activeBreakdown.social.tiktokTotal}</strong>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-[#F5F7FA] p-4">
              <div className="text-[11px] font-semibold text-slate-600">Channel Lainnya / Direct</div>
              <div className="flex items-baseline justify-between mt-1">
                <span className="text-2xl font-extrabold text-[#0F1C2E] tabular-nums">
                  {activeBreakdown.channelTotals.other.total.toLocaleString("id-ID")}
                </span>
                <span className="text-xs font-bold text-slate-600">
                  {activeBreakdown.channelTotals.other.share_pct}%
                </span>
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                GMB, Google Ads, WA Direct, Referral, dll.
              </div>
            </div>
          </div>

          <div className="lg:col-span-4 h-40">
            {activeBreakdown.totalCalls > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={donutData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={38}
                    outerRadius={60}
                    paddingAngle={3}
                  >
                    {donutData.map((entry, idx) => (
                      <Cell key={entry.name} fill={DONUT_COLORS[idx % DONUT_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(val) => `${Number(val || 0).toLocaleString("id-ID")} call`} />
                  <Legend wrapperStyle={{ fontSize: 10 }} />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-xl">
                Belum ada data call pada periode ini
              </div>
            )}
          </div>
        </div>

        {/* Layout 2 Kolom: Website vs Media Sosial */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Panel Kiri: Sumber Call per Website */}
          <div className="rounded-2xl border border-slate-200 bg-[#F5F7FA]/60 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#0F1C2E] flex items-center gap-1.5">
                <Globe className="w-4 h-4 text-[#00A8E8]" aria-hidden="true" />
                <span>Sumber Call per Website</span>
              </h3>
              <span className="text-[11px] font-semibold text-slate-500">
                {activeBreakdown.websites.length} sumber
              </span>
            </div>

            {activeBreakdown.websites.length === 0 ? (
              <div className="bg-white rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500">
                Belum ada call dari sumber Website pada periode <strong>{activeBreakdown.scopeLabel}</strong>.
              </div>
            ) : (
              <div className="space-y-2 max-h-[380px] overflow-y-auto pr-1">
                {activeBreakdown.websites.map((w) => {
                  const maxWeb = activeBreakdown.websites[0]?.total || 1;
                  const barPct = Math.max(6, Math.round((w.total / maxWeb) * 100));
                  return (
                    <button
                      key={w.label}
                      type="button"
                      onClick={() =>
                        openSourceDrillDown(
                          `Website: ${w.label}`,
                          (r) => r.channel === "Website" && r.source_label === w.label
                        )
                      }
                      className="w-full text-left bg-white rounded-xl border border-slate-200 p-3 hover:border-[#00A8E8] hover:bg-sky-50/40 transition cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-xs text-[#0F1C2E] truncate">{w.label}</span>
                        <span className="text-xs font-extrabold text-[#0F1C2E] tabular-nums shrink-0">
                          {w.total} call{" "}
                          <span className="text-[11px] font-semibold text-[#00A8E8]">
                            ({w.share_pct}%)
                          </span>
                        </span>
                      </div>
                      <div className="w-full h-2 rounded-full bg-slate-100 mt-2 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#00A8E8]"
                          style={{ width: `${barPct}%` }}
                        />
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-600 mt-1.5">
                        <span>
                          Prospek: <strong className="text-sky-700">{w.prospek}</strong>
                        </span>
                        <span>
                          Non Prospek: <strong>{w.non_prospek}</strong>
                        </span>
                        <span>
                          Closing: <strong className="text-emerald-700">{w.closing_unit} unit</strong>
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Panel Kanan: Sumber Call Media Sosial (Meta, TikTok & Lainnya) */}
          <div className="rounded-2xl border border-slate-200 bg-[#F5F7FA]/60 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#0F1C2E] flex items-center gap-1.5">
                <Share2 className="w-4 h-4 text-indigo-600" aria-hidden="true" />
                <span>Sumber Call Media Sosial (Meta, TikTok &amp; Lainnya)</span>
              </h3>
            </div>

            {/* 2 Kartu Highlight: Meta & TikTok */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() =>
                  openSourceDrillDown(
                    "Media Sosial: Meta (FB, IG & Meta Ads)",
                    (r) => r.channel === "Media Sosial" && r.social_group === "Meta"
                  )
                }
                className="text-left bg-white rounded-xl border border-indigo-200 p-3.5 hover:border-[#00A8E8] hover:bg-indigo-50/30 transition cursor-pointer"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-indigo-900">Total Call Meta</span>
                  <span className="px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800 text-[10px] font-bold">
                    FB &amp; IG
                  </span>
                </div>
                <div className="text-xl font-extrabold text-[#0F1C2E] mt-1 tabular-nums">
                  {activeBreakdown.social.metaTotal.toLocaleString("id-ID")}{" "}
                  <span className="text-xs font-semibold text-slate-500">call</span>
                </div>
                <div className="text-[11px] text-slate-600 mt-1 space-x-2">
                  <span>FB: <strong>{activeBreakdown.social.metaBreakdown.facebook}</strong></span>
                  <span>IG: <strong>{activeBreakdown.social.metaBreakdown.instagram}</strong></span>
                  <span>Meta Ads: <strong>{activeBreakdown.social.metaBreakdown.metaAds}</strong></span>
                </div>
              </button>

              <button
                type="button"
                onClick={() =>
                  openSourceDrillDown(
                    "Media Sosial: TikTok (Organik & Ads)",
                    (r) => r.channel === "Media Sosial" && r.social_group === "TikTok"
                  )
                }
                className="text-left bg-white rounded-xl border border-slate-300 p-3.5 hover:border-[#00A8E8] hover:bg-slate-50 transition cursor-pointer"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#0F1C2E]">Total Call TikTok</span>
                  <span className="px-2 py-0.5 rounded-full bg-slate-900 text-white text-[10px] font-bold">
                    TikTok
                  </span>
                </div>
                <div className="text-xl font-extrabold text-[#0F1C2E] mt-1 tabular-nums">
                  {activeBreakdown.social.tiktokTotal.toLocaleString("id-ID")}{" "}
                  <span className="text-xs font-semibold text-slate-500">call</span>
                </div>
                <div className="text-[11px] text-slate-600 mt-1 space-x-2">
                  <span>Organik: <strong>{activeBreakdown.social.tiktokBreakdown.organic}</strong></span>
                  <span>TikTok Ads: <strong>{activeBreakdown.social.tiktokBreakdown.ads}</strong></span>
                </div>
              </button>
            </div>

            {/* Daftar Rincian per Platform Sosmed */}
            {activeBreakdown.social.platforms.length === 0 ? (
              <div className="bg-white rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500">
                Belum ada call dari Media Sosial pada periode <strong>{activeBreakdown.scopeLabel}</strong>.
              </div>
            ) : (
              <div className="space-y-2 max-h-[250px] overflow-y-auto pr-1">
                {activeBreakdown.social.platforms.map((p) => {
                  const maxSoc = activeBreakdown.social.platforms[0]?.total || 1;
                  const barPct = Math.max(6, Math.round((p.total / maxSoc) * 100));
                  return (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() =>
                        openSourceDrillDown(
                          `Media Sosial: ${p.label}`,
                          (r) => r.channel === "Media Sosial" && r.source_label === p.label
                        )
                      }
                      className="w-full text-left bg-white rounded-xl border border-slate-200 p-3 hover:border-[#00A8E8] hover:bg-sky-50/40 transition cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-xs text-[#0F1C2E]">{p.label}</span>
                        <span className="text-xs font-extrabold text-[#0F1C2E] tabular-nums">
                          {p.total} call{" "}
                          <span className="text-[11px] font-semibold text-indigo-700">
                            ({p.share_pct}%)
                          </span>
                        </span>
                      </div>
                      <div className="w-full h-2 rounded-full bg-slate-100 mt-1.5 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#0F1C2E]"
                          style={{ width: `${barPct}%` }}
                        />
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-600 mt-1.5">
                        <span>
                          Prospek: <strong className="text-sky-700">{p.prospek}</strong>
                        </span>
                        <span>
                          Non Prospek: <strong>{p.non_prospek}</strong>
                        </span>
                        <span>
                          Closing: <strong className="text-emerald-700">{p.closing_unit} unit</strong>
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* SECTION C: MODAL DETAIL SUMBER CALL (DRILL-DOWN) */}
      {drillDown && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
          onClick={() => setDrillDown(null)}
          role="dialog"
          aria-modal="true"
          aria-label="Detail Sumber Call"
        >
          <div
            className="bg-white rounded-2xl max-w-5xl w-full shadow-2xl border border-slate-200 overflow-hidden max-h-[90vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-[#0F1C2E] text-white px-5 py-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-extrabold">{drillDown.title}</h3>
                <p className="text-xs text-slate-300 mt-0.5">
                  {drillDown.subtitle} | {drillDown.rows.length.toLocaleString("id-ID")} data call
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={drillDown.rows.length === 0}
                  onClick={() =>
                    exportDrillDownExcel({
                      sourceTitle: drillDown.title,
                      scopeLabel: activeBreakdown.scopeLabel,
                      rows: drillDown.rows,
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
                  Export Excel (.xlsx)
                </button>
                <button
                  type="button"
                  onClick={() => setDrillDown(null)}
                  aria-label="Tutup modal detail sumber call"
                  className="p-1.5 rounded-lg hover:bg-white/10 text-slate-300 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="p-4 overflow-y-auto flex-1 bg-[#F5F7FA]">
              {drillDown.rows.length === 0 ? (
                <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-xs text-slate-500">
                  Tidak ada data call untuk sumber ini pada periode terpilih.
                </div>
              ) : (
                <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-[#0F1C2E] text-white">
                      <tr>
                        <th className="p-2.5 whitespace-nowrap">Tanggal</th>
                        <th className="p-2.5">Klien / Perusahaan</th>
                        <th className="p-2.5 whitespace-nowrap">Sales PIC</th>
                        <th className="p-2.5 whitespace-nowrap">Regional</th>
                        <th className="p-2.5 whitespace-nowrap">Status</th>
                        <th className="p-2.5 text-center whitespace-nowrap">Unit Closing</th>
                        <th className="p-2.5">Keterangan</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {drillDown.rows.slice(0, 300).map((r) => (
                        <tr key={r.id} className="hover:bg-slate-50 align-top">
                          <td className="p-2.5 font-semibold text-[#0F1C2E] whitespace-nowrap tabular-nums">
                            {r.tanggal_masuk}
                          </td>
                          <td className="p-2.5">
                            <div className="font-bold text-[#0F1C2E]">{r.nama}</div>
                            <div className="text-[11px] text-slate-500">{r.instansi}</div>
                          </td>
                          <td className="p-2.5 font-semibold text-slate-700 whitespace-nowrap">
                            {r.sales_name}
                          </td>
                          <td className="p-2.5 text-slate-600 whitespace-nowrap">
                            {r.regional_name}
                          </td>
                          <td className="p-2.5 whitespace-nowrap">
                            <span
                              className={`px-2 py-0.5 rounded-full border text-[11px] font-bold ${
                                r.prospektif === "Prospek"
                                  ? "bg-sky-100 text-sky-900 border-sky-200"
                                  : "bg-slate-100 text-slate-700 border-slate-300"
                              }`}
                            >
                              {r.prospektif}
                            </span>
                          </td>
                          <td className="p-2.5 text-center font-bold text-emerald-700 tabular-nums">
                            {r.closing_unit > 0 ? r.closing_unit : "-"}
                          </td>
                          <td className="p-2.5 text-slate-600 max-w-[240px] whitespace-normal">
                            {r.keterangan}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {drillDown.rows.length > 300 && (
                    <div className="px-3 py-2 bg-slate-50 border-t border-slate-200 text-[11px] text-slate-500">
                      Menampilkan 300 baris terbaru dari {drillDown.rows.length.toLocaleString("id-ID")} data. Gunakan tombol Export Excel untuk mengunduh seluruh baris.
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
