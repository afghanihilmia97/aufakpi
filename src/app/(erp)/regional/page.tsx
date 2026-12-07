"use client";

import React, { Suspense } from "react";
import Link from "next/link";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from "recharts";
import {
  TrendingUp,
  Wallet,
  Users,
  Truck,
  Target,
  Award,
  Database,
  Share2,
  Repeat,
  Printer,
  ArrowUpRight,
} from "lucide-react";
import { formatPeriodSuffix, formatYearMonthLabel } from "@/components/teknisi/MonthPeriodFilter";
import { RegionalHeader, formatRupiahRegional } from "@/components/regional/RegionalHeader";
import { useRegionalDashboard } from "@/hooks/useRegionalDashboard";

function RegionalSummaryContent() {
  const {
    setRegional,
    activeRegional,
    canSwitch,
    year,
    setYear,
    month,
    setMonth,
    data,
    loading,
    error,
    loadData,
  } = useRegionalDashboard();

  const kpi = data?.kpi;
  const periodLabel = formatYearMonthLabel(year, month);
  const regQuery = canSwitch ? (activeRegional === "Regional 2" ? "?reg=2" : "?reg=1") : "";

  function handleExportCsv() {
    if (!data) return;
    const k = data.kpi;
    const lines = [
      ["Metrik", "Nilai", "Keterangan"].join(","),
      ["Regional", data.regional, `Periode: ${periodLabel}`].join(","),
      ["Omset", k.omset, `Cash-In AR: ${k.cashInAr}`].join(","),
      ["Laba Rugi (Net Profit)", k.labaRugi, `Margin Bersih: ${k.marginPersen}%`].join(","),
      ["All Closing", k.allClosing, `Sewa: ${k.closingSewa} | Jual: ${k.closingJual}`].join(","),
      ["Total Mesin Sewa", k.totalMesinSewa, `BW: ${k.totalBw} | Color: ${k.totalColor}`].join(","),
      ["Total All Leads", k.allLeads, `Prospek: ${k.prospek} | Prospek Rate: ${k.prospekRate}% | Closing Rate: ${k.closingRate}%`].join(","),
      ["Karyawan & Cabang", k.totalKaryawan, `Cabang Aktif: ${k.activeBranches}`].join(","),
      ["Closing Database", k.closingDatabase, "Unit"].join(","),
      ["Closing Sosmed", k.closingSosmed, "Unit"].join(","),
      ["Repeat Order", k.repeatOrder, "Unit"].join(","),
      ["Tarik Mesin", k.tarikMesin, "Unit"].join(","),
    ];
    const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ringkasan-${activeRegional.toLowerCase().replace(/\s+/g, "-")}-${formatPeriodSuffix(year, month)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      <RegionalHeader
        title={`Dashboard ${activeRegional}`}
        subtitle={`Ringkasan eksekutif lintas divisi wilayah ${activeRegional} (${periodLabel}).`}
        activeRegional={activeRegional}
        canSwitch={canSwitch}
        onSwitchRegional={setRegional}
        year={year}
        month={month}
        onYearChange={setYear}
        onMonthChange={setMonth}
        availableYears={data?.availableYears || []}
        onRefresh={loadData}
        onExportCsv={handleExportCsv}
        loading={loading}
        canExport={Boolean(data)}
      />

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm font-medium">
          {error}
        </div>
      )}

      {/* 6 Kartu KPI Eksekutif Utama (3x2 Simetris, Klik langsung ke Halaman Detail) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <Link
          href={`/regional/keuangan${regQuery}`}
          className="group bg-white rounded-2xl border border-slate-200 hover:border-sky-300 p-5 shadow-sm transition-colors"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase">Omset</span>
            <div className="w-9 h-9 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center">
              <Wallet className="w-5 h-5" aria-hidden="true" />
            </div>
          </div>
          <p className="text-2xl font-extrabold text-[#0B1F3A] mt-2.5 tabular-nums">
            {loading ? "..." : formatRupiahRegional(kpi?.omset ?? 0)}
          </p>
          <div className="flex items-center justify-between text-xs text-slate-500 mt-1.5">
            <span className="tabular-nums">Cash-In AR: {formatRupiahRegional(kpi?.cashInAr ?? 0)}</span>
            <span className="inline-flex items-center gap-0.5 text-sky-700 font-semibold group-hover:underline">
              Detail <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
            </span>
          </div>
        </Link>

        <Link
          href={`/regional/keuangan${regQuery}`}
          className="group bg-white rounded-2xl border border-slate-200 hover:border-emerald-300 p-5 shadow-sm transition-colors"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase">Laba Rugi (Net Profit)</span>
            <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <TrendingUp className="w-5 h-5" aria-hidden="true" />
            </div>
          </div>
          <p
            className={`text-2xl font-extrabold mt-2.5 tabular-nums ${
              (kpi?.labaRugi ?? 0) >= 0 ? "text-emerald-700" : "text-rose-700"
            }`}
          >
            {loading ? "..." : formatRupiahRegional(kpi?.labaRugi ?? 0)}
          </p>
          <div className="flex items-center justify-between text-xs text-slate-500 mt-1.5">
            <span className="tabular-nums">
              Margin: <strong className="text-[#0B1F3A]">{kpi?.marginPersen ?? 0}%</strong>
            </span>
            <span className="inline-flex items-center gap-0.5 text-emerald-700 font-semibold group-hover:underline">
              Keuangan <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
            </span>
          </div>
        </Link>

        <Link
          href={`/regional/sales-marketing${regQuery}`}
          className="group bg-white rounded-2xl border border-emerald-200 hover:border-emerald-400 p-5 shadow-sm transition-colors"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-emerald-800 uppercase">All Closing (Sewa &amp; Jual)</span>
            <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <Award className="w-5 h-5" aria-hidden="true" />
            </div>
          </div>
          <p className="text-2xl font-extrabold text-emerald-700 mt-2.5 tabular-nums">
            {loading ? "..." : `${kpi?.allClosing ?? 0} Unit`}
          </p>
          <div className="flex items-center justify-between text-xs text-slate-500 mt-1.5">
            <span className="tabular-nums">
              Sewa: <strong className="text-sky-700">{kpi?.closingSewa ?? 0}</strong> | Jual:{" "}
              <strong className="text-emerald-700">{kpi?.closingJual ?? 0}</strong>
            </span>
            <span className="inline-flex items-center gap-0.5 text-emerald-700 font-semibold group-hover:underline">
              Detail <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
            </span>
          </div>
        </Link>

        <Link
          href={`/regional/armada${regQuery}`}
          className="group bg-white rounded-2xl border border-slate-200 hover:border-sky-300 p-5 shadow-sm transition-colors"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase">Total Mesin Sewa</span>
            <div className="w-9 h-9 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center">
              <Printer className="w-5 h-5" aria-hidden="true" />
            </div>
          </div>
          <p className="text-2xl font-extrabold text-[#0B1F3A] mt-2.5 tabular-nums">
            {loading ? "..." : `${(kpi?.totalMesinSewa ?? 0).toLocaleString("id-ID")} Unit`}
          </p>
          <div className="flex items-center justify-between text-xs text-slate-500 mt-1.5">
            <span className="tabular-nums">
              BW: <strong className="text-[#0B1F3A]">{kpi?.totalBw ?? 0}</strong> | Color:{" "}
              <strong className="text-sky-700">{kpi?.totalColor ?? 0}</strong>
            </span>
            <span className="inline-flex items-center gap-0.5 text-sky-700 font-semibold group-hover:underline">
              Armada <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
            </span>
          </div>
        </Link>

        <Link
          href={`/regional/sales-marketing${regQuery}`}
          className="group bg-white rounded-2xl border border-slate-200 hover:border-purple-300 p-5 shadow-sm transition-colors"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase">Total All Leads &amp; Rasio</span>
            <div className="w-9 h-9 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center">
              <Target className="w-5 h-5" aria-hidden="true" />
            </div>
          </div>
          <p className="text-2xl font-extrabold text-[#0B1F3A] mt-2.5 tabular-nums">
            {loading ? "..." : `${(kpi?.allLeads ?? 0).toLocaleString("id-ID")} Leads`}
          </p>
          <div className="flex items-center justify-between text-xs text-slate-500 mt-1.5">
            <span className="tabular-nums">
              Prospek: <strong>{kpi?.prospekRate ?? 0}%</strong> | Closing: <strong className="text-purple-700">{kpi?.closingRate ?? 0}%</strong>
            </span>
            <span className="inline-flex items-center gap-0.5 text-purple-700 font-semibold group-hover:underline">
              Sales <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
            </span>
          </div>
        </Link>

        <Link
          href={`/regional/cabang-karyawan${regQuery}`}
          className="group bg-white rounded-2xl border border-slate-200 hover:border-indigo-300 p-5 shadow-sm transition-colors"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase">Karyawan &amp; Cabang</span>
            <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <Users className="w-5 h-5" aria-hidden="true" />
            </div>
          </div>
          <p className="text-2xl font-extrabold text-[#0B1F3A] mt-2.5 tabular-nums">
            {loading ? "..." : `${kpi?.totalKaryawan ?? 0} Orang`}
          </p>
          <div className="flex items-center justify-between text-xs text-slate-500 mt-1.5">
            <span>{kpi?.activeBranches ?? 0} Cabang Aktif</span>
            <span className="inline-flex items-center gap-0.5 text-indigo-700 font-semibold group-hover:underline">
              Direktori <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
            </span>
          </div>
        </Link>
      </div>

      {/* 2 Ringkasan Visual: Grafik Mesin Sewa per Cabang + Rincian Closing */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-bold text-[#0B1F3A]">Jumlah Mesin Sewa per Cabang ({activeRegional})</h2>
              <p className="text-xs text-slate-500">Distribusi unit BW &amp; Color pada periode {periodLabel}</p>
            </div>
            <Link href={`/regional/armada${regQuery}`} className="text-xs font-semibold text-sky-700 hover:underline">
              Lihat Detail Armada
            </Link>
          </div>
          <div className="h-72 w-full">
            {loading ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-400">Memuat grafik...</div>
            ) : (data?.branchMachines || []).length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-400">Belum ada data cabang.</div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data?.branchMachines || []} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="branch" tick={{ fontSize: 11, fill: "#334155" }} />
                  <YAxis tick={{ fontSize: 11, fill: "#64748b" }} allowDecimals={false} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="bw" name="Sewa BW" stackId="a" fill="#0B1F3A" />
                  <Bar dataKey="color" name="Sewa Color" stackId="a" fill="#0284C7" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-bold text-[#0B1F3A]">Rincian Closing &amp; Retensi</h2>
              <p className="text-xs text-slate-500">Sumber closing &amp; penarikan unit ({periodLabel})</p>
            </div>
          </div>
          <div className="space-y-3">
            <div className="flex items-center justify-between p-3.5 rounded-xl bg-sky-50 border border-sky-200">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-sky-600 text-white flex items-center justify-center shrink-0">
                  <Database className="w-4 h-4" aria-hidden="true" />
                </div>
                <div>
                  <p className="text-xs font-bold text-sky-900">Closing Database</p>
                  <p className="text-[11px] text-sky-700">Bersumber dari Database</p>
                </div>
              </div>
              <span className="px-3 py-1 rounded-full bg-white border border-sky-200 text-sm font-extrabold text-sky-900 tabular-nums">
                {loading ? "..." : `${kpi?.closingDatabase ?? 0} Unit`}
              </span>
            </div>

            <div className="flex items-center justify-between p-3.5 rounded-xl bg-indigo-50 border border-indigo-200">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0">
                  <Share2 className="w-4 h-4" aria-hidden="true" />
                </div>
                <div>
                  <p className="text-xs font-bold text-indigo-900">Closing Sosmed</p>
                  <p className="text-[11px] text-indigo-700">IG / FB / TikTok / Meta</p>
                </div>
              </div>
              <span className="px-3 py-1 rounded-full bg-white border border-indigo-200 text-sm font-extrabold text-indigo-900 tabular-nums">
                {loading ? "..." : `${kpi?.closingSosmed ?? 0} Unit`}
              </span>
            </div>

            <div className="flex items-center justify-between p-3.5 rounded-xl bg-emerald-50 border border-emerald-200">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                  <Repeat className="w-4 h-4" aria-hidden="true" />
                </div>
                <div>
                  <p className="text-xs font-bold text-emerald-900">Repeat Order</p>
                  <p className="text-[11px] text-emerald-700">Order ulang klien existing</p>
                </div>
              </div>
              <span className="px-3 py-1 rounded-full bg-white border border-emerald-200 text-sm font-extrabold text-emerald-900 tabular-nums">
                {loading ? "..." : `${kpi?.repeatOrder ?? 0} Unit`}
              </span>
            </div>

            <div className="flex items-center justify-between p-3.5 rounded-xl bg-rose-50 border border-rose-200">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-rose-600 text-white flex items-center justify-center shrink-0">
                  <Truck className="w-4 h-4" aria-hidden="true" />
                </div>
                <div>
                  <p className="text-xs font-bold text-rose-900">Tarik Mesin</p>
                  <p className="text-[11px] text-rose-700">Unit ditarik pada {activeRegional}</p>
                </div>
              </div>
              <span className="px-3 py-1 rounded-full bg-white border border-rose-200 text-sm font-extrabold text-rose-900 tabular-nums">
                {loading ? "..." : `${kpi?.tarikMesin ?? 0} Unit`}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function RegionalDashboardPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-sm text-slate-500">Memuat Dashboard Regional...</div>}>
      <RegionalSummaryContent />
    </Suspense>
  );
}
