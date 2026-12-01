"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { PhoneCall, PhoneOff, Package, Star, TrendingUp } from "lucide-react";
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid } from "recharts";
import { getCached, setCached } from "@/lib/client-cache";
import type { SalesPerformanceRow } from "@/types/database";

interface DashboardResponse {
  role: string;
  summary: {
    total_call_prospek: number;
    total_call_non_prospek: number;
    total_unit: number;
    total_point: number;
    total_transactions: number;
    active_sales: number;
    pencapaian_target: number;
  };
  sales_performance: SalesPerformanceRow[];
}

export default function DashboardPage() {
  const [month, setMonth] = useState(0);
  const [year, setYear] = useState(0);
  const [regionalId, setRegionalId] = useState("");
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
  const totalPipeline = (s?.total_call_prospek ?? 0) + (s?.total_call_non_prospek ?? 0);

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
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <StatCard title="Total Call Prospek" value={s?.total_call_prospek ?? 0} icon={<PhoneCall className="w-5 h-5 text-sky-600" />} />
            <StatCard title="Total Call Non Prospek" value={s?.total_call_non_prospek ?? 0} icon={<PhoneOff className="w-5 h-5 text-slate-600" />} />
            <Link href="/closing-mesin" prefetch={true} className="block hover:opacity-95 transition">
              <StatCard title="Total Unit" value={s?.total_unit ?? 0} icon={<Package className="w-5 h-5 text-emerald-600" />} sub="Lihat detail Closing Mesin →" />
            </Link>
            <StatCard title="Total Point" value={s?.total_point ?? 0} icon={<Star className="w-5 h-5 text-amber-500" />} sub={`Pencapaian: ${s?.pencapaian_target ?? 0}%`} />
          </div>

          <div className="bg-white rounded-2xl border border-slate-200/80 p-5">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-semibold text-[#0B1F3A] flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-sky-600" /> Grafik Performa Point Sales
              </h2>
              <span className="text-xs text-slate-500">Sales Aktif: {s?.active_sales ?? 0} | Transaksi: {s?.total_transactions ?? 0}</span>
            </div>
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data?.sales_performance || []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="sales_name" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="point" name="Total Point" fill="#0B1F3A" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function StatCard({ title, value, icon, sub }: { title: string; value: number; icon: React.ReactNode; sub?: string }) {
  return (
    <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm">
      <div className="flex items-center justify-between mb-2">
        <span className="text-xs font-medium text-slate-500">{title}</span>
        <div className="p-2 rounded-xl bg-[#F4F8FC]">{icon}</div>
      </div>
      <div className="text-2xl font-bold text-[#0B1F3A]">{value.toLocaleString("id-ID")}</div>
      {sub && <p className="text-xs text-emerald-600 mt-1 font-medium">{sub}</p>}
    </div>
  );
}
