"use client";

import React, { useEffect, useMemo, useState } from "react";
import { CheckCircle2, Settings2, TrendingUp, Users, X } from "lucide-react";
import {
  Area,
  CartesianGrid,
  ComposedChart,
  LabelList,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { DrillDownCallRecord } from "@/lib/call-source-utils";

export interface DigitalProspekSalesRow {
  sales_id: string;
  sales_name: string;
  regional_name: string;
  target_google_ads: number;
  actual_google_ads: number;
  meta_ads: number;
  tiktok: number;
}

export interface DigitalProspekTrendRow {
  month: number;
  label: string;
  curr_actual: number;
  curr_target: number;
  curr_pct: number;
  prev_actual: number;
  prev_target: number;
  prev_pct: number;
}

export interface DigitalProspekPayload {
  active_year: number;
  prev_year: number;
  active_month: number;
  target_edit_month: number;
  can_edit_targets: boolean;
  totals: {
    target_google_ads: number;
    actual_google_ads: number;
    achievement_pct: number;
    meta_ads: number;
    tiktok: number;
  };
  monthly_trend: DigitalProspekTrendRow[];
  sales_rows: DigitalProspekSalesRow[];
}

const MONTH_FULL_ID = [
  "",
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];

function GoogleAdsIcon() {
  return (
    <svg viewBox="0 0 24 24" className="w-5 h-5 shrink-0" aria-hidden="true">
      <path d="M3.6 17.5L10.3 5.9a2.2 2.2 0 013.8 2.2L7.4 19.7a2.2 2.2 0 01-3.8-2.2z" fill="#FBBC04" />
      <path d="M20.4 17.5L13.7 5.9a2.2 2.2 0 10-3.8 2.2l6.7 11.6a2.2 2.2 0 003.8-2.2z" fill="#4285F4" />
      <circle cx="5.5" cy="18.6" r="2.2" fill="#34A853" />
    </svg>
  );
}

function MetaIcon() {
  return (
    <svg viewBox="0 0 24 24" className="w-5 h-5 shrink-0" aria-hidden="true">
      <path
        d="M6.6 6.5c-2.6 0-4.6 2.8-4.6 6.1 0 2.7 1.4 4.9 3.6 4.9 1.8 0 3.2-1.4 4.9-4.2l1.5-2.5 1.5 2.5c1.7 2.8 3.1 4.2 4.9 4.2 2.2 0 3.6-2.2 3.6-4.9 0-3.3-2-6.1-4.6-6.1-1.9 0-3.4 1.3-5.4 4.6-2-3.3-3.5-4.6-5.4-4.6zm0 2.2c1.1 0 2.2 1.1 3.7 3.7l-.9 1.5c-1.3 2.1-2.2 2.9-3.1 2.9-1.1 0-1.9-1.2-1.9-2.8 0-2.4 1-5.3 2.2-5.3zm10.8 0c1.2 0 2.2 2.9 2.2 5.3 0 1.6-.8 2.8-1.9 2.8-.9 0-1.8-.8-3.1-2.9l-.9-1.5c1.5-2.6 2.6-3.7 3.7-3.7z"
        fill="#0081FB"
      />
    </svg>
  );
}

function TikTokIcon() {
  return (
    <svg viewBox="0 0 24 24" className="w-5 h-5 shrink-0" aria-hidden="true">
      <path
        d="M16.6 5.8c.9 1 2.1 1.6 3.4 1.7v3a6.5 6.5 0 01-3.4-1.1v5.7a5.4 5.4 0 11-4.7-5.3v3a2.4 2.4 0 101.7 2.3V3h3v2.8z"
        fill="#0F1C2E"
      />
    </svg>
  );
}

function DonutRing({ pct }: { pct: number }) {
  const clamped = Math.max(0, Math.min(100, pct));
  const size = 88;
  const strokeWidth = 9;
  const r = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * r;
  const offset = circumference - (clamped / 100) * circumference;

  return (
    <div className="relative inline-flex items-center justify-center shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden="true">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="#E5E7EB"
          strokeWidth={strokeWidth}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="#881337"
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
        />
      </svg>
      <span className="absolute text-base font-extrabold text-[#881337] tabular-nums">
        {pct}%
      </span>
    </div>
  );
}

function YoYTooltip({
  active,
  payload,
  activeYear,
  prevYear,
}: {
  active?: boolean;
  payload?: Array<{ payload?: DigitalProspekTrendRow }>;
  activeYear: number;
  prevYear: number;
}) {
  if (!active || !payload || !payload[0]?.payload) return null;
  const row = payload[0].payload;
  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-lg p-3 text-xs space-y-1.5 min-w-[200px]">
      <div className="font-bold text-[#0F1C2E] border-b border-slate-100 pb-1">
        Bulan {row.label}
      </div>
      <div className="space-y-0.5">
        <div className="text-[10px] font-bold uppercase text-[#DC2626]">Tahun {activeYear}</div>
        <div className="flex justify-between gap-4">
          <span className="text-slate-500">Aktual / Target:</span>
          <span className="font-bold text-[#0F1C2E] tabular-nums">
            {row.curr_actual} / {row.curr_target > 0 ? row.curr_target : "-"}
          </span>
        </div>
        <div className="flex justify-between gap-4">
          <span className="text-slate-500">Pencapaian:</span>
          <span className="font-extrabold text-[#DC2626] tabular-nums">{row.curr_pct}%</span>
        </div>
      </div>
      <div className="space-y-0.5 pt-1 border-t border-slate-100">
        <div className="text-[10px] font-bold uppercase text-[#16A34A]">Tahun {prevYear}</div>
        <div className="flex justify-between gap-4">
          <span className="text-slate-500">Aktual / Target:</span>
          <span className="font-bold text-slate-700 tabular-nums">
            {row.prev_actual} / {row.prev_target > 0 ? row.prev_target : "-"}
          </span>
        </div>
        <div className="flex justify-between gap-4">
          <span className="text-slate-500">Pencapaian:</span>
          <span className="font-bold text-[#16A34A] tabular-nums">{row.prev_pct}%</span>
        </div>
      </div>
    </div>
  );
}

function PointLabel({
  x,
  y,
  value,
  index = 0,
  fill,
  isPct,
  maxY = 0,
  getDy,
}: {
  x?: number | string;
  y?: number | string;
  value?: number | string;
  index?: number;
  fill: string;
  isPct: boolean;
  maxY?: number;
  getDy: (idx: number) => number;
}) {
  if (value === null || value === undefined || value === "" || value === "0%") return null;
  const nx = Number(x);
  const ny = Number(y);
  const num = Number(value);
  if (!Number.isFinite(nx) || !Number.isFinite(ny) || !Number.isFinite(num) || num <= 0) {
    return null;
  }
  const rawDy = getDy(index);
  const dy = maxY > 0 && num <= maxY * 0.05 && rawDy > 0 ? -10 : rawDy;
  return (
    <text
      x={nx}
      y={ny + dy}
      fill={fill}
      fontSize={10}
      fontWeight={700}
      textAnchor="middle"
    >
      {isPct ? `${num}%` : num}
    </text>
  );
}

interface DigitalProspekSectionProps {
  data: DigitalProspekPayload;
  periodRecords: DrillDownCallRecord[];
  periodLabel: string;
  onTargetsUpdated: () => void;
}

export function DigitalProspekSection({
  data,
  periodRecords,
  periodLabel,
  onTargetsUpdated,
}: DigitalProspekSectionProps) {
  const [chartUnit, setChartUnit] = useState<"pct" | "count">("pct");
  const [targetModalOpen, setTargetModalOpen] = useState(false);
  const [targetDrafts, setTargetDrafts] = useState<Record<string, string>>({});
  const [targetMonth, setTargetMonth] = useState<number>(data.target_edit_month || new Date().getMonth() + 1);
  const [savingTargets, setSavingTargets] = useState(false);
  const [targetMsg, setTargetMsg] = useState("");
  const [selectedSalesName, setSelectedSalesName] = useState<string | null>(null);

  useEffect(() => {
    setTargetMonth(data.target_edit_month || new Date().getMonth() + 1);
  }, [data.target_edit_month]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (targetModalOpen) setTargetModalOpen(false);
        else if (selectedSalesName) setSelectedSalesName(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [targetModalOpen, selectedSalesName]);

  async function openTargetModal() {
    setTargetMsg("");
    const m = data.active_month > 0 ? data.active_month : data.target_edit_month;
    setTargetMonth(m);
    const initial: Record<string, string> = {};
    for (const s of data.sales_rows) {
      initial[s.sales_name] = String(s.target_google_ads || 0);
    }
    setTargetDrafts(initial);
    setTargetModalOpen(true);

    // Ambil nilai target bulan spesifik agar akurat jika sedang di mode Semua Bulan
    try {
      const res = await fetch(`/api/marketing/sales-targets?year=${data.active_year}&month=${m}`, {
        cache: "no-store",
      });
      if (res.ok) {
        const json = await res.json();
        const freshMap = new Map<string, number>();
        for (const r of (json.data || []) as Array<{ sales_name: string; target_google_ads: number }>) {
          freshMap.set(String(r.sales_name).trim().toLowerCase(), Number(r.target_google_ads || 0));
        }
        const synced: Record<string, string> = {};
        for (const s of data.sales_rows) {
          const val = freshMap.get(s.sales_name.trim().toLowerCase());
          synced[s.sales_name] = String(val !== undefined ? val : 0);
        }
        setTargetDrafts(synced);
      }
    } catch {
      // keep initial
    }
  }

  async function handleMonthChangeInModal(nextMonth: number) {
    setTargetMonth(nextMonth);
    try {
      const res = await fetch(
        `/api/marketing/sales-targets?year=${data.active_year}&month=${nextMonth}`,
        { cache: "no-store" }
      );
      if (res.ok) {
        const json = await res.json();
        const freshMap = new Map<string, number>();
        for (const r of (json.data || []) as Array<{ sales_name: string; target_google_ads: number }>) {
          freshMap.set(String(r.sales_name).trim().toLowerCase(), Number(r.target_google_ads || 0));
        }
        const synced: Record<string, string> = {};
        for (const s of data.sales_rows) {
          synced[s.sales_name] = String(freshMap.get(s.sales_name.trim().toLowerCase()) ?? 0);
        }
        setTargetDrafts(synced);
      }
    } catch {
      // ignore
    }
  }

  async function handleSaveTargets() {
    setSavingTargets(true);
    setTargetMsg("");
    try {
      const payload = {
        year: data.active_year,
        month: targetMonth,
        targets: data.sales_rows.map((s) => ({
          sales_id: s.sales_id,
          sales_name: s.sales_name,
          target_google_ads: Math.max(0, Math.round(Number(targetDrafts[s.sales_name] || 0) || 0)),
        })),
      };
      const res = await fetch("/api/marketing/sales-targets", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) {
        setTargetMsg(json.error || "Gagal menyimpan target.");
        return;
      }
      setTargetModalOpen(false);
      onTargetsUpdated();
    } catch {
      setTargetMsg("Kesalahan jaringan saat menyimpan target.");
    } finally {
      setSavingTargets(false);
    }
  }

  const selectedSalesLeads = useMemo(() => {
    if (!selectedSalesName) return [];
    const targetLower = selectedSalesName.trim().toLowerCase();
    return periodRecords.filter(
      (r) => String(r.sales_name || "").trim().toLowerCase() === targetLower
    );
  }, [selectedSalesName, periodRecords]);

  const { totals, monthly_trend, sales_rows, active_year, prev_year } = data;

  const maxTrendY = useMemo(() => {
    let m = 0;
    for (const row of monthly_trend) {
      const a = chartUnit === "pct" ? row.curr_pct : row.curr_actual;
      const b = chartUnit === "pct" ? row.prev_pct : row.prev_actual;
      if (a > m) m = a;
      if (b > m) m = b;
    }
    return m;
  }, [monthly_trend, chartUnit]);

  return (
    <div className="space-y-5">
      {/* BARIS ATAS: 3 HERO KPI CARD (Grid 4 Kolom: Card 1 span 2, Card 2 span 1, Card 3 span 1) */}
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
        {/* Card 1: Aktual Google Ads + Donut Ring + Pencapaian Google Ads */}
        <div className="lg:col-span-2 bg-[#FFF5F6] rounded-2xl border border-rose-200/80 border-l-4 border-l-[#881337] p-5 shadow-sm flex flex-wrap sm:flex-nowrap items-center justify-between gap-4">
          <div className="space-y-1 min-w-[130px]">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-600">
              <GoogleAdsIcon />
              <span>Aktual Google Ads</span>
            </div>
            <div className="text-3xl font-extrabold text-[#881337] tabular-nums leading-tight">
              {totals.actual_google_ads.toLocaleString("id-ID")}
            </div>
            <div className="text-[11px] text-slate-500">Periode: {periodLabel}</div>
          </div>

          <DonutRing pct={totals.achievement_pct} />

          <div className="space-y-1 text-left sm:text-right min-w-[130px]">
            <div className="text-xs font-semibold text-slate-600">Pencapaian Google Ads</div>
            <div className="text-3xl font-extrabold text-[#881337] tabular-nums leading-tight">
              {totals.achievement_pct}%
            </div>
            <div className="text-xs font-semibold text-slate-600 tabular-nums">
              ({totals.actual_google_ads.toLocaleString("id-ID")} /{" "}
              {totals.target_google_ads.toLocaleString("id-ID")})
            </div>
          </div>
        </div>

        {/* Card 2: Meta Ads */}
        <div className="lg:col-span-1 bg-white rounded-2xl border border-slate-200/90 border-l-4 border-l-[#14532D] p-5 shadow-sm flex flex-col justify-between">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-600">
            <MetaIcon />
            <span>Meta Ads</span>
          </div>
          <div className="text-3xl font-extrabold text-[#14532D] tabular-nums mt-2">
            {totals.meta_ads.toLocaleString("id-ID")}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">Facebook, Instagram &amp; Meta Ads</div>
        </div>

        {/* Card 3: TikTok */}
        <div className="lg:col-span-1 bg-white rounded-2xl border border-slate-200/90 border-l-4 border-l-[#14532D] p-5 shadow-sm flex flex-col justify-between">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-600">
            <TikTokIcon />
            <span>TikTok</span>
          </div>
          <div className="text-3xl font-extrabold text-[#14532D] tabular-nums mt-2">
            {totals.tiktok.toLocaleString("id-ID")}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">TikTok Organik &amp; TikTok Ads</div>
        </div>
      </div>

      {/* BARIS UTAMA: GRID 2 KOLOM SEJAJAR (lg:grid-cols-12, 6 kiri + 6 kanan) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Panel Kiri: Tren Pencapaian Prospek Google Ads */}
        <div className="lg:col-span-6 bg-white rounded-2xl border border-slate-200/90 shadow-sm overflow-hidden">
          <div className="bg-[#0B4619] text-white px-4 py-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <TrendingUp className="w-4 h-4 text-white shrink-0" aria-hidden="true" />
              <h2 className="text-sm font-bold truncate">Tren Pencapaian Prospek Google Ads</h2>
            </div>
            <div className="inline-flex rounded-lg bg-white/15 p-0.5 text-[11px] font-bold shrink-0">
              <button
                type="button"
                onClick={() => setChartUnit("pct")}
                className={`px-2 py-0.5 rounded-md transition cursor-pointer ${
                  chartUnit === "pct" ? "bg-white text-[#0B4619]" : "text-white/85 hover:text-white"
                }`}
              >
                %
              </button>
              <button
                type="button"
                onClick={() => setChartUnit("count")}
                className={`px-2 py-0.5 rounded-md transition cursor-pointer ${
                  chartUnit === "count" ? "bg-white text-[#0B4619]" : "text-white/85 hover:text-white"
                }`}
              >
                Angka
              </button>
            </div>
          </div>

          <div className="p-4">
            <div className="h-[340px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart
                  data={monthly_trend}
                  margin={{ top: 28, right: 20, left: 4, bottom: 8 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 10.5, fill: "#475569", fontWeight: 600 }}
                    axisLine={{ stroke: "#CBD5E1" }}
                    tickLine={false}
                    tickMargin={12}
                  />
                  <YAxis
                    tick={{ fontSize: 10.5, fill: "#64748B" }}
                    axisLine={false}
                    tickLine={false}
                    allowDecimals={false}
                    tickFormatter={(v) => (chartUnit === "pct" ? `${v}%` : String(v))}
                    domain={[0, "auto"]}
                  />
                  <Tooltip
                    cursor={{ stroke: "#94A3B8", strokeDasharray: "4 4", strokeWidth: 1 }}
                    content={<YoYTooltip activeYear={active_year} prevYear={prev_year} />}
                  />
                  <Line
                    type="linear"
                    dataKey={chartUnit === "pct" ? "prev_pct" : "prev_actual"}
                    name={String(prev_year)}
                    stroke="#16A34A"
                    strokeWidth={2}
                    dot={{ r: 3.5, fill: "#16A34A", strokeWidth: 0 }}
                    activeDot={{ r: 5.5, fill: "#16A34A" }}
                    isAnimationActive={false}
                  >
                    <LabelList
                      dataKey={chartUnit === "pct" ? "prev_pct" : "prev_actual"}
                      content={(props) => (
                        <PointLabel
                          {...props}
                          fill="#16A34A"
                          isPct={chartUnit === "pct"}
                          maxY={maxTrendY}
                          getDy={(idx) => {
                            const row = monthly_trend[idx];
                            if (!row) return 18;
                            const cv = chartUnit === "pct" ? row.curr_pct : row.curr_actual;
                            const pv = chartUnit === "pct" ? row.prev_pct : row.prev_actual;
                            return cv >= pv ? 18 : -12;
                          }}
                        />
                      )}
                    />
                  </Line>
                  <Area
                    type="linear"
                    dataKey={chartUnit === "pct" ? "curr_pct" : "curr_actual"}
                    name={String(active_year)}
                    stroke="#DC2626"
                    strokeWidth={2.5}
                    fill="#DC2626"
                    fillOpacity={0.08}
                    dot={{ r: 4, fill: "#DC2626", strokeWidth: 0 }}
                    activeDot={{ r: 6, fill: "#DC2626" }}
                    isAnimationActive={false}
                  >
                    <LabelList
                      dataKey={chartUnit === "pct" ? "curr_pct" : "curr_actual"}
                      content={(props) => (
                        <PointLabel
                          {...props}
                          fill="#DC2626"
                          isPct={chartUnit === "pct"}
                          maxY={maxTrendY}
                          getDy={(idx) => {
                            const row = monthly_trend[idx];
                            if (!row) return -12;
                            const cv = chartUnit === "pct" ? row.curr_pct : row.curr_actual;
                            const pv = chartUnit === "pct" ? row.prev_pct : row.prev_actual;
                            return cv >= pv ? -12 : 18;
                          }}
                        />
                      )}
                    />
                  </Area>
                </ComposedChart>
              </ResponsiveContainer>
            </div>

            {/* Legend Kapsul di Bawah Tengah */}
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-rose-50 border border-rose-200 text-xs font-bold text-[#DC2626]">
                <span className="w-2.5 h-2.5 rounded-full bg-[#DC2626]" />
                Tahun {active_year}
              </span>
              <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-xs font-bold text-[#16A34A]">
                <span className="w-2.5 h-2.5 rounded-full bg-[#16A34A]" />
                Tahun {prev_year}
              </span>
            </div>
          </div>
        </div>

        {/* Panel Kanan: Performa Prospek per Sales */}
        <div className="lg:col-span-6 bg-white rounded-2xl border border-slate-200/90 shadow-sm overflow-hidden">
          <div className="bg-[#881337] text-white px-4 py-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Users className="w-4 h-4 text-white shrink-0" aria-hidden="true" />
              <h2 className="text-sm font-bold truncate">Performa Prospek per Sales</h2>
            </div>
            {data.can_edit_targets && (
              <button
                type="button"
                onClick={openTargetModal}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-white text-xs font-semibold border border-white/25 transition cursor-pointer shrink-0"
              >
                <Settings2 className="w-3.5 h-3.5" aria-hidden="true" />
                Atur Target
              </button>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-[#0B4619] text-white font-bold">
                  <th className="px-2.5 py-2.5 text-center border-r border-white/15 w-10">No</th>
                  <th className="px-3 py-2.5 text-left border-r border-white/15">Nama</th>
                  <th className="px-2.5 py-2.5 text-center border-r border-white/15">Target Google Ads</th>
                  <th className="px-2.5 py-2.5 text-center border-r border-white/15">Aktual Google Ads</th>
                  <th className="px-2.5 py-2.5 text-center border-r border-white/15">Meta Ads</th>
                  <th className="px-2.5 py-2.5 text-center">TikTok</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {sales_rows.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-6 text-center text-slate-500">
                      Belum ada data sales aktif pada filter ini.
                    </td>
                  </tr>
                ) : (
                  sales_rows.map((s, idx) => {
                    const actualCellClass =
                      s.target_google_ads > 0
                        ? s.actual_google_ads >= s.target_google_ads
                          ? "bg-[#BBF7D0] text-[#0F1C2E] font-extrabold"
                          : "bg-[#FECDD3] text-[#0F1C2E] font-bold"
                        : "bg-white text-[#0F1C2E] font-semibold";
                    return (
                      <tr
                        key={s.sales_id}
                        onClick={() => setSelectedSalesName(s.sales_name)}
                        className="cursor-pointer hover:bg-sky-50/60 transition-colors"
                      >
                        <td className="px-2.5 py-2 text-center text-slate-500 border-r border-slate-100 tabular-nums">
                          {idx + 1}
                        </td>
                        <td className="px-3 py-2 font-semibold text-[#0F1C2E] border-r border-slate-100 whitespace-nowrap">
                          {s.sales_name}
                        </td>
                        <td className="px-2.5 py-2 text-center text-slate-700 font-semibold border-r border-slate-100 tabular-nums">
                          {s.target_google_ads}
                        </td>
                        <td className={`px-2.5 py-2 text-center border-r border-slate-100 tabular-nums ${actualCellClass}`}>
                          {s.actual_google_ads}
                        </td>
                        <td className="px-2.5 py-2 text-center text-slate-700 font-semibold border-r border-slate-100 tabular-nums">
                          {s.meta_ads > 0 ? s.meta_ads : "—"}
                        </td>
                        <td className="px-2.5 py-2 text-center text-slate-700 font-semibold tabular-nums">
                          {s.tiktok > 0 ? s.tiktok : "—"}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-slate-300 text-xs">
                  <td colSpan={2} className="px-3 py-2.5 bg-[#0B4619] text-white font-extrabold text-center">
                    Total
                  </td>
                  <td className="px-2.5 py-2.5 bg-[#DCFCE7] text-[#0F1C2E] font-extrabold text-center tabular-nums">
                    {totals.target_google_ads.toLocaleString("id-ID")}
                  </td>
                  <td className="px-2.5 py-2.5 bg-[#881337] text-white font-extrabold text-center tabular-nums">
                    {totals.actual_google_ads.toLocaleString("id-ID")}
                  </td>
                  <td className="px-2.5 py-2.5 bg-[#0B4619] text-white font-extrabold text-center tabular-nums">
                    {totals.meta_ads.toLocaleString("id-ID")}
                  </td>
                  <td className="px-2.5 py-2.5 bg-[#0B4619] text-white font-extrabold text-center tabular-nums">
                    {totals.tiktok.toLocaleString("id-ID")}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
          <div className="px-3.5 py-2 bg-slate-50 border-t border-slate-100 text-[11px] text-slate-500 flex flex-wrap items-center justify-between gap-2">
            <span>Klik baris sales untuk melihat daftar prospek periode aktif.</span>
            <span className="inline-flex items-center gap-2">
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded bg-[#BBF7D0] border border-emerald-300" /> Tercapai
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded bg-[#FECDD3] border border-rose-300" /> Di bawah target
              </span>
            </span>
          </div>
        </div>
      </div>

      {/* Modal Atur Target Google Ads per Sales */}
      {targetModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setTargetModalOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Atur Target Google Ads per Sales"
        >
          <div
            className="bg-white rounded-2xl max-w-xl w-full shadow-2xl border border-slate-200 overflow-hidden max-h-[90vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-[#881337] text-white px-5 py-4 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold">Atur Target Google Ads per Sales</h3>
                <p className="text-xs text-rose-100 mt-0.5">
                  Tahun {active_year} | Simpan target bulanan per sales
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTargetModalOpen(false)}
                aria-label="Tutup modal target"
                className="p-1.5 rounded-lg hover:bg-white/10 text-white cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto bg-[#F5F7FA] space-y-3 flex-1">
              <div className="bg-white rounded-xl border border-slate-200 p-3 flex items-center justify-between gap-3">
                <span className="text-xs font-bold text-[#0F1C2E]">Pilih Bulan Target:</span>
                <select
                  value={targetMonth}
                  onChange={(e) => handleMonthChangeInModal(Number(e.target.value))}
                  className="px-3 py-1.5 rounded-lg border text-xs font-semibold bg-white cursor-pointer"
                >
                  {MONTH_FULL_ID.slice(1).map((mName, i) => (
                    <option key={mName} value={i + 1}>
                      {mName} {active_year}
                    </option>
                  ))}
                </select>
              </div>

              {targetMsg && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
                  {targetMsg}
                </div>
              )}

              <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100">
                {sales_rows.map((s) => (
                  <div key={s.sales_id} className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                    <div>
                      <div className="text-xs font-bold text-[#0F1C2E]">{s.sales_name}</div>
                      <div className="text-[11px] text-slate-500">{s.regional_name}</div>
                    </div>
                    <input
                      type="number"
                      min={0}
                      value={targetDrafts[s.sales_name] ?? "0"}
                      onChange={(e) =>
                        setTargetDrafts((prev) => ({
                          ...prev,
                          [s.sales_name]: e.target.value,
                        }))
                      }
                      className="w-24 px-2.5 py-1.5 rounded-lg border text-xs font-bold text-right tabular-nums bg-white"
                    />
                  </div>
                ))}
              </div>
            </div>

            <div className="px-5 py-3.5 bg-white border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={savingTargets}
                onClick={() => setTargetModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={savingTargets}
                onClick={handleSaveTargets}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B4619] text-white text-xs font-semibold hover:bg-[#093814] disabled:opacity-50 cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                {savingTargets ? "Menyimpan..." : "Simpan Target"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Detail Prospek per Sales */}
      {selectedSalesName && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
          onClick={() => setSelectedSalesName(null)}
          role="dialog"
          aria-modal="true"
          aria-label="Detail Prospek Sales"
        >
          <div
            className="bg-white rounded-2xl max-w-4xl w-full shadow-2xl border border-slate-200 overflow-hidden max-h-[88vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-[#0F1C2E] text-white px-5 py-4 flex items-center justify-between">
              <div>
                <h3 className="text-base font-extrabold">
                  Detail Prospek Sales: {selectedSalesName}
                </h3>
                <p className="text-xs text-slate-300 mt-0.5">
                  Periode: {periodLabel} | {selectedSalesLeads.length} total call tercatat
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedSalesName(null)}
                aria-label="Tutup detail sales"
                className="p-1.5 rounded-lg hover:bg-white/10 text-slate-300 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto bg-[#F5F7FA] flex-1">
              {selectedSalesLeads.length === 0 ? (
                <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-xs text-slate-500">
                  Belum ada data prospek untuk sales ini pada periode {periodLabel}.
                </div>
              ) : (
                <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-[#0B4619] text-white">
                      <tr>
                        <th className="p-2.5 whitespace-nowrap">Tanggal</th>
                        <th className="p-2.5">Klien / Instansi</th>
                        <th className="p-2.5 whitespace-nowrap">Channel</th>
                        <th className="p-2.5 whitespace-nowrap">Sumber</th>
                        <th className="p-2.5 whitespace-nowrap">Status</th>
                        <th className="p-2.5 text-center whitespace-nowrap">Unit</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {selectedSalesLeads.slice(0, 200).map((r) => (
                        <tr key={r.id} className="hover:bg-slate-50 align-top">
                          <td className="p-2.5 font-semibold text-[#0F1C2E] whitespace-nowrap tabular-nums">
                            {r.tanggal_masuk}
                          </td>
                          <td className="p-2.5">
                            <div className="font-bold text-[#0F1C2E]">{r.nama}</div>
                            <div className="text-[11px] text-slate-500">{r.instansi}</div>
                          </td>
                          <td className="p-2.5 whitespace-nowrap font-semibold text-slate-700">
                            {r.channel}
                          </td>
                          <td className="p-2.5 whitespace-nowrap text-slate-600">
                            {r.source_label}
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
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
