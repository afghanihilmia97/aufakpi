"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { PhoneCall, PhoneOff, Package, Star, TrendingUp } from "lucide-react";
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, Legend } from "recharts";
import { getCached, setCached } from "@/lib/client-cache";
import type { SalesPerformanceRow } from "@/types/database";
import type { CallAnalyticsPayload } from "@/lib/call-source-utils";
import { SalesDisciplinePanel } from "@/components/sales/SalesDisciplinePanel";
import { CallAnalyticsSection } from "@/components/dashboard/CallAnalyticsSection";

interface SummaryBlock {
  total_call_prospek: number;
  total_call_non_prospek: number;
  total_unit: number;
  total_point: number;
  total_transactions: number;
  active_sales: number;
  pencapaian_target?: number;
}

interface DashboardResponse {
  role: string;
  summary: SummaryBlock;
  previous_summary?: SummaryBlock;
  sales_performance: SalesPerformanceRow[];
  previous_sales_performance?: SalesPerformanceRow[];
  call_analytics?: CallAnalyticsPayload;
}

function formatMoMDelta(curr: number, prev: number): { text: string; tone: "up" | "down" | "flat" } {
  if (prev === 0 && curr === 0) return { text: "0% vs bulan lalu", tone: "flat" };
  if (prev === 0 && curr > 0) return { text: "+100% vs bulan lalu", tone: "up" };
  const pct = Number((((curr - prev) / prev) * 100).toFixed(1));
  if (pct > 0) return { text: `+${pct}% vs bulan lalu`, tone: "up" };
  if (pct < 0) return { text: `${pct}% vs bulan lalu`, tone: "down" };
  return { text: "0% vs bulan lalu", tone: "flat" };
}

export default function DashboardPage() {
  const [month, setMonth] = useState(0);
  const [year, setYear] = useState(0);
  const [regionalId, setRegionalId] = useState("");
  const [chartTab, setChartTab] = useState<"all_vs_prospek" | "mom">("all_vs_prospek");
  const cacheKey = `dashboard:${month}:${year}:${regionalId}`;
  const [data, setData] = useState<DashboardResponse | null>(() => getCached<DashboardResponse>(cacheKey));
  const [loading, setLoading] = useState(() => !getCached<DashboardResponse>(cacheKey));

  useEffect(() => {
    const cached = getCached<DashboardResponse>(cacheKey);
    if (cached) {
      setData(cached);
      setLoading(false);
    } else {
      setLoading(true);
    }
    const qs = new URLSearchParams({ month: String(month), year: String(year) });
    if (regionalId) qs.set("regionalId", regionalId);
    fetch(`/api/dashboard?${qs.toString()}`)
      .then((r) => r.json())
      .then((d) => {
        setCached(cacheKey, d);
        setData(d);
      })
      .finally(() => setLoading(false));
  }, [month, year, regionalId, cacheKey]);

  const s = data?.summary;
  const prev = data?.previous_summary;
  const isSpecificMonth = year > 0 && month >= 1 && month <= 12;
  const totalPipeline = (s?.total_call_prospek ?? 0) + (s?.total_call_non_prospek ?? 0);

  const prospekDelta = isSpecificMonth
    ? formatMoMDelta(s?.total_call_prospek ?? 0, prev?.total_call_prospek ?? 0)
    : null;
  const nonProspekDelta = isSpecificMonth
    ? formatMoMDelta(s?.total_call_non_prospek ?? 0, prev?.total_call_non_prospek ?? 0)
    : null;

  const allVsProspekData = useMemo(
    () =>
      (data?.sales_performance || []).map((r) => ({
        sales_name: r.sales_name,
        all_call: Number(r.call_prospek || 0) + Number(r.call_non_prospek || 0),
        call_prospek: Number(r.call_prospek || 0),
      })),
    [data?.sales_performance]
  );

  const momData = useMemo(() => {
    const prevMap = new Map(
      (data?.previous_sales_performance || []).map((p) => [p.sales_id, Number(p.call_prospek || 0)])
    );
    return (data?.sales_performance || []).map((r) => ({
      sales_name: r.sales_name,
      prev_call_prospek: prevMap.get(r.sales_id) ?? 0,
      curr_call_prospek: Number(r.call_prospek || 0),
    }));
  }, [data?.sales_performance, data?.previous_sales_performance]);

  function handleSelectMoMTab() {
    setChartTab("mom");
    if (month === 0 || year === 0) {
      const now = new Date();
      setMonth(now.getMonth() + 1);
      setYear(now.getFullYear());
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#0B1F3A]">
            {data?.role === "SALES" ? "Dashboard Personal Sales" : "Dashboard Monitoring Sales & Marketing"}
          </h1>
          <p className="text-sm text-slate-500">
            Data real-time sinkron langsung dengan Pipeline Sales ({totalPipeline.toLocaleString("id-ID")} total prospek/non-prospek)
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <select
            value={month}
            onChange={(e) => {
              const m = Number(e.target.value);
              setMonth(m);
              if (m > 0 && year === 0) setYear(new Date().getFullYear());
            }}
            className="px-3 py-2 rounded-xl border bg-white text-sm"
          >
            <option value={0}>Semua Bulan</option>
            {Array.from({ length: 12 }, (_, i) => (
              <option key={i + 1} value={i + 1}>Bulan {i + 1}</option>
            ))}
          </select>
          <select
            value={year}
            onChange={(e) => {
              const y = Number(e.target.value);
              setYear(y);
              if (y === 0) setMonth(0);
            }}
            className="px-3 py-2 rounded-xl border bg-white text-sm"
          >
            <option value={0}>Semua Tahun</option>
            {[2024, 2025, 2026, 2027].map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
          {data?.role !== "SALES" && (
            <select value={regionalId} onChange={(e) => setRegionalId(e.target.value)} className="px-3 py-2 rounded-xl border bg-white text-sm">
              <option value="">Semua Regional</option>
              <option value="1">Regional 1 (7 Sales)</option>
              <option value="2">Regional 2 (12 Sales)</option>
            </select>
          )}
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => <div key={i} className="h-28 rounded-2xl bg-slate-200 animate-pulse" />)}
        </div>
      ) : (
        <>
          <SalesDisciplinePanel />

          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <StatCard
              title="Total Call Prospek"
              value={s?.total_call_prospek ?? 0}
              icon={<PhoneCall className="w-5 h-5 text-sky-600" />}
              sub={prospekDelta?.text}
              subTone={prospekDelta?.tone}
            />
            <StatCard
              title="Total Call Non Prospek"
              value={s?.total_call_non_prospek ?? 0}
              icon={<PhoneOff className="w-5 h-5 text-slate-600" />}
              sub={nonProspekDelta?.text}
              subTone={nonProspekDelta?.tone}
            />
            <Link href="/closing-mesin" prefetch={true} className="block hover:opacity-95 transition">
              <StatCard title="Total Unit" value={s?.total_unit ?? 0} icon={<Package className="w-5 h-5 text-emerald-600" />} sub="Lihat detail Closing Mesin →" />
            </Link>
            <StatCard title="Total Point" value={s?.total_point ?? 0} icon={<Star className="w-5 h-5 text-amber-500" />} sub={`Pencapaian: ${s?.pencapaian_target ?? 0}%`} />
          </div>

          <div className="bg-white rounded-2xl border border-slate-200/80 p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div>
                <h2 className="font-semibold text-[#0B1F3A] flex items-center gap-2">
                  <TrendingUp className="w-4 h-4 text-sky-600" aria-hidden="true" />
                  {chartTab === "all_vs_prospek"
                    ? "Grafik All Call vs Prospek per Sales"
                    : "Perbandingan Call Prospek Bulan Ini vs Bulan Lalu"}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Sales Aktif: {s?.active_sales ?? 0} | Transaksi: {s?.total_transactions ?? 0}
                </p>
              </div>

              <div role="tablist" aria-label="Mode grafik dashboard" className="inline-flex rounded-xl bg-slate-100 p-1 border border-slate-200">
                <button
                  type="button"
                  role="tab"
                  aria-selected={chartTab === "all_vs_prospek"}
                  onClick={() => setChartTab("all_vs_prospek")}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    chartTab === "all_vs_prospek"
                      ? "bg-[#0B1F3A] text-white shadow-sm"
                      : "text-slate-600 hover:text-[#0B1F3A]"
                  }`}
                >
                  All Call vs Prospek
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={chartTab === "mom"}
                  onClick={handleSelectMoMTab}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    chartTab === "mom"
                      ? "bg-[#0B1F3A] text-white shadow-sm"
                      : "text-slate-600 hover:text-[#0B1F3A]"
                  }`}
                >
                  Bulan Ini vs Bulan Lalu
                </button>
              </div>
            </div>

            <div className="h-80">
              <ResponsiveContainer width="100%" height="100%">
                {chartTab === "all_vs_prospek" ? (
                  <BarChart data={allVsProspekData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="sales_name" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar dataKey="all_call" name="All Call" fill="#0B1F3A" radius={[6, 6, 0, 0]} />
                    <Bar dataKey="call_prospek" name="Call Prospek" fill="#0284C7" radius={[6, 6, 0, 0]} />
                  </BarChart>
                ) : (
                  <BarChart data={momData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="sales_name" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar dataKey="prev_call_prospek" name="Call Prospek Bulan Lalu" fill="#94A3B8" radius={[6, 6, 0, 0]} />
                    <Bar dataKey="curr_call_prospek" name="Call Prospek Bulan Ini" fill="#0284C7" radius={[6, 6, 0, 0]} />
                  </BarChart>
                )}
              </ResponsiveContainer>
            </div>
          </div>
          {data?.call_analytics && (
            <CallAnalyticsSection
              analytics={data.call_analytics}
              regionalLabel={
                regionalId === "1"
                  ? "Regional 1"
                  : regionalId === "2"
                    ? "Regional 2"
                    : "Semua Regional"
              }
            />
          )}
        </>
      )}
    </div>
  );
}

function StatCard({
  title,
  value,
  icon,
  sub,
  subTone = "up",
}: {
  title: string;
  value: number;
  icon: React.ReactNode;
  sub?: string;
  subTone?: "up" | "down" | "flat";
}) {
  const subColor =
    subTone === "down"
      ? "text-rose-600"
      : subTone === "flat"
        ? "text-slate-500"
        : "text-emerald-600";

  return (
    <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm">
      <div className="flex items-center justify-between mb-2">
        <span className="text-xs font-medium text-slate-500">{title}</span>
        <div className="p-2 rounded-xl bg-[#F4F8FC]">{icon}</div>
      </div>
      <div className="text-2xl font-bold text-[#0B1F3A]">{value.toLocaleString("id-ID")}</div>
      {sub && <p className={`text-xs ${subColor} mt-1 font-medium`}>{sub}</p>}
    </div>
  );
}
