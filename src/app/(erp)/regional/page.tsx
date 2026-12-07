"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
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
  Map as MapIcon,
  TrendingUp,
  Wallet,
  Users,
  Truck,
  Target,
  MousePointerClick,
  Percent,
  Award,
  Download,
  RefreshCw,
  Database,
  Share2,
  Repeat,
  Printer,
} from "lucide-react";
import {
  YearMonthFilter,
  formatPeriodSuffix,
  formatYearMonthLabel,
} from "@/components/teknisi/MonthPeriodFilter";

interface RegionalDashboardData {
  regional: "Regional 1" | "Regional 2";
  regionalId: number;
  viewerRole?: string;
  canSwitchRegional?: boolean;
  availableYears: string[];
  branches: { id: string; code: string; name: string }[];
  kpi: {
    omset: number;
    cashInAr: number;
    totalPengeluaran: number;
    pengeluaranFin: number;
    pengeluaranClaim: number;
    pengeluaranAds: number;
    labaRugi: number;
    marginPersen: number;
    totalKaryawan: number;
    activeTechs: number;
    activeSales: number;
    activeMarketings: number;
    activeBranches: number;
    totalBranches: number;
    tarikMesin: number;
    allLeads: number;
    prospek: number;
    nonProspek: number;
    cpcAllIklan: number;
    totalAdsClicks: number;
    prospekRate: number;
    closingRate: number;
    allClosing: number;
    closingSewa: number;
    closingJual: number;
    closingDatabase: number;
    closingSosmed: number;
    repeatOrder: number;
    totalMesinSewa: number;
    totalBw: number;
    totalColor: number;
  };
  branchMachines: {
    branch: string;
    code: string;
    total: number;
    bw: number;
    color: number;
  }[];
}

function formatRupiah(n: number) {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(n || 0);
}

function RegionalDashboardContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialReg = searchParams.get("reg") === "2" ? "Regional 2" : "Regional 1";

  const [regional, setRegional] = useState<"Regional 1" | "Regional 2">(initialReg);
  const [year, setYear] = useState("");
  const [month, setMonth] = useState("");
  const [data, setData] = useState<RegionalDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Sinkronkan state regional ketika query ?reg=1 / ?reg=2 berubah dari Sidebar
  useEffect(() => {
    const regParam = searchParams.get("reg");
    if (regParam === "2") setRegional("Regional 2");
    else if (regParam === "1") setRegional("Regional 1");
  }, [searchParams]);

  const switchRegional = (target: "Regional 1" | "Regional 2") => {
    setRegional(target);
    router.replace(target === "Regional 2" ? "/regional?reg=2" : "/regional?reg=1");
  };

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const qs = new URLSearchParams({ regional });
      if (year) qs.set("year", year);
      if (month) qs.set("month", month);
      const res = await fetch(`/api/regional/dashboard?${qs.toString()}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal memuat Dashboard Regional.");
      setData(json);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Terjadi kesalahan jaringan.");
    } finally {
      setLoading(false);
    }
  }, [regional, year, month]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const kpi = data?.kpi;
  const activeRegional = data?.regional || regional;
  const canSwitch = data?.canSwitchRegional === true;
  const periodLabel = formatYearMonthLabel(year, month);

  function handleExportCsv() {
    if (!data) return;
    const k = data.kpi;
    const lines = [
      ["Metrik", "Nilai", "Keterangan"].join(","),
      ["Regional", data.regional, `Periode: ${periodLabel}`].join(","),
      ["Omset", k.omset, `Cash-In AR: ${k.cashInAr}`].join(","),
      ["Total Pengeluaran", k.totalPengeluaran, `Finance: ${k.pengeluaranFin} | Claim: ${k.pengeluaranClaim} | Iklan: ${k.pengeluaranAds}`].join(","),
      ["Laba Rugi (Net Profit)", k.labaRugi, `Margin Bersih: ${k.marginPersen}%`].join(","),
      ["Karyawan Aktif", k.totalKaryawan, `Teknisi: ${k.activeTechs} | Sales: ${k.activeSales} | Marketing: ${k.activeMarketings}`].join(","),
      ["Cabang Aktif", k.activeBranches, `Total Cabang: ${k.totalBranches}`].join(","),
      ["Jumlah Tarik Mesin", k.tarikMesin, "Unit"].join(","),
      ["Total All Leads", k.allLeads, `Prospek: ${k.prospek} | Non-Prospek: ${k.nonProspek}`].join(","),
      ["CPC All Iklan", k.cpcAllIklan, `Total Klik: ${k.totalAdsClicks}`].join(","),
      ["Rasio Konversi", `${k.prospekRate}% / ${k.closingRate}%`, "Prospek Rate / Closing Rate"].join(","),
      ["All Closing", k.allClosing, `Sewa: ${k.closingSewa} | Jual: ${k.closingJual}`].join(","),
      ["Closing Database", k.closingDatabase, "Unit"].join(","),
      ["Closing Sosmed", k.closingSosmed, "Unit"].join(","),
      ["Jumlah Repeat Order", k.repeatOrder, "Unit"].join(","),
      ["Total Mesin Sewa", k.totalMesinSewa, `BW: ${k.totalBw} | Color: ${k.totalColor}`].join(","),
      "",
      ["Cabang", "Kode", "Total Mesin Sewa", "BW", "Color"].join(","),
      ...data.branchMachines.map((b) => [b.branch, b.code, b.total, b.bw, b.color].join(",")),
    ];
    const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `dashboard-${regional.toLowerCase().replace(/\s+/g, "-")}-${formatPeriodSuffix(year, month)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      {/* Header + Pill Toggle + YearMonthFilter + Export */}
      <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-sky-700 uppercase tracking-wider">
            <MapIcon className="w-4 h-4" aria-hidden="true" />
            Executive Regional Overview
          </div>
          <h1 className="text-2xl font-bold text-[#0B1F3A] mt-0.5">Dashboard {activeRegional}</h1>
          <p className="text-sm text-slate-500">
            Ringkasan 12 KPI eksekutif lintas divisi pada wilayah {activeRegional} ({periodLabel}).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Pill Toggle (khusus ADMIN) atau Badge Statis (untuk REGIONAL_1 & REGIONAL_2) */}
          {canSwitch ? (
            <div
              role="tablist"
              aria-label="Pilih Regional"
              className="inline-flex rounded-xl bg-slate-200/80 p-1"
            >
              {(["Regional 1", "Regional 2"] as const).map((reg) => (
                <button
                  key={reg}
                  type="button"
                  role="tab"
                  aria-selected={activeRegional === reg}
                  onClick={() => switchRegional(reg)}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    activeRegional === reg
                      ? "bg-[#0B1F3A] text-white shadow-sm"
                      : "text-slate-700 hover:text-[#0B1F3A]"
                  }`}
                >
                  {reg}
                </button>
              ))}
            </div>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0B1F3A] text-white text-xs font-bold shadow-sm">
              <MapIcon className="w-3.5 h-3.5 text-sky-300" aria-hidden="true" />
              {activeRegional}
            </span>
          )}

          <YearMonthFilter
            idPrefix="regional"
            year={year}
            month={month}
            onYearChange={setYear}
            onMonthChange={setMonth}
            extraYears={data?.availableYears || []}
          />

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={!data}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-[#0B1F3A] cursor-pointer disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            Export CSV
          </button>

          <button
            type="button"
            onClick={loadData}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0B1F3A] hover:bg-[#122C52] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
            Refresh
          </button>
        </div>
      </div>

      {/* Daftar Cabang dalam Regional Aktif */}
      {data && data.branches.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-semibold text-slate-500 mr-1">Cabang {regional}:</span>
          {data.branches.map((b) => (
            <span
              key={b.id}
              className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-[11px] font-semibold text-[#0B1F3A]"
            >
              {b.name} ({b.code})
            </span>
          ))}
        </div>
      )}

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm font-medium">
          {error}
        </div>
      )}

      {/* BARIS 1: 4 Kartu KPI Finansial & Operasional */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* 1. Omset */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase">1. Omset</span>
            <div className="w-9 h-9 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center">
              <Wallet className="w-5 h-5" aria-hidden="true" />
            </div>
          </div>
          <p className="text-2xl font-extrabold text-[#0B1F3A] mt-2.5 tabular-nums">
            {loading ? "..." : formatRupiah(kpi?.omset ?? 0)}
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            Cash-In AR: {formatRupiah(kpi?.cashInAr ?? 0)}
          </p>
        </div>

        {/* 2. Laba Rugi */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase">2. Laba Rugi (Net Profit)</span>
            <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <TrendingUp className="w-5 h-5" aria-hidden="true" />
            </div>
          </div>
          <p
            className={`text-2xl font-extrabold mt-2.5 tabular-nums ${
              (kpi?.labaRugi ?? 0) >= 0 ? "text-emerald-700" : "text-rose-700"
            }`}
          >
            {loading ? "..." : formatRupiah(kpi?.labaRugi ?? 0)}
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            Margin Bersih: <span className="font-bold text-[#0B1F3A]">{kpi?.marginPersen ?? 0}%</span> | Biaya:{" "}
            {formatRupiah(kpi?.totalPengeluaran ?? 0)}
          </p>
        </div>

        {/* 3. Karyawan & Cabang */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase">3. Karyawan &amp; Cabang</span>
            <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <Users className="w-5 h-5" aria-hidden="true" />
            </div>
          </div>
          <p className="text-2xl font-extrabold text-[#0B1F3A] mt-2.5 tabular-nums">
            {loading ? "..." : `${kpi?.totalKaryawan ?? 0} Orang`}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {kpi?.activeBranches ?? 0} Cabang Aktif | Teknisi: {kpi?.activeTechs ?? 0} | Sales: {kpi?.activeSales ?? 0}
          </p>
        </div>

        {/* 4. Jumlah Tarik Mesin */}
        <div className="bg-white rounded-2xl border border-rose-200 p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-rose-700 uppercase">4. Jumlah Tarik Mesin</span>
            <div className="w-9 h-9 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center">
              <Truck className="w-5 h-5" aria-hidden="true" />
            </div>
          </div>
          <p className="text-2xl font-extrabold text-rose-700 mt-2.5 tabular-nums">
            {loading ? "..." : `${kpi?.tarikMesin ?? 0} Unit`}
          </p>
          <p className="text-xs text-slate-500 mt-1">Penarikan mesin pada {periodLabel}</p>
        </div>
      </div>

      {/* BARIS 2: 4 Kartu KPI Sales & Marketing */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* 5. Total All Leads */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase">5. Total All Leads</span>
            <div className="w-9 h-9 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center">
              <Target className="w-5 h-5" aria-hidden="true" />
            </div>
          </div>
          <p className="text-2xl font-extrabold text-[#0B1F3A] mt-2.5 tabular-nums">
            {loading ? "..." : (kpi?.allLeads ?? 0).toLocaleString("id-ID")}
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            Prospek: <span className="font-bold text-emerald-700">{kpi?.prospek ?? 0}</span> | Non-Prospek:{" "}
            <span className="font-bold text-slate-700">{kpi?.nonProspek ?? 0}</span>
          </p>
        </div>

        {/* 6. CPC All Iklan */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase">6. CPC All Iklan</span>
            <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
              <MousePointerClick className="w-5 h-5" aria-hidden="true" />
            </div>
          </div>
          <p className="text-2xl font-extrabold text-amber-700 mt-2.5 tabular-nums">
            {loading ? "..." : formatRupiah(kpi?.cpcAllIklan ?? 0)}
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            Total Klik: {(kpi?.totalAdsClicks ?? 0).toLocaleString("id-ID")} | Biaya: {formatRupiah(kpi?.pengeluaranAds ?? 0)}
          </p>
        </div>

        {/* 7. Rasio Konversi */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase">7. Rasio Konversi</span>
            <div className="w-9 h-9 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center">
              <Percent className="w-5 h-5" aria-hidden="true" />
            </div>
          </div>
          <p className="text-2xl font-extrabold text-purple-700 mt-2.5 tabular-nums">
            {loading ? "..." : `${kpi?.closingRate ?? 0}%`}
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            Prospek Rate: <span className="font-bold text-[#0B1F3A]">{kpi?.prospekRate ?? 0}%</span> | Closing Rate:{" "}
            <span className="font-bold text-purple-700">{kpi?.closingRate ?? 0}%</span>
          </p>
        </div>

        {/* 8. All Closing (Sewa & Jual) */}
        <div className="bg-white rounded-2xl border border-emerald-200 p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-emerald-800 uppercase">8. All Closing (Sewa &amp; Jual)</span>
            <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <Award className="w-5 h-5" aria-hidden="true" />
            </div>
          </div>
          <p className="text-2xl font-extrabold text-emerald-700 mt-2.5 tabular-nums">
            {loading ? "..." : `${kpi?.allClosing ?? 0} Unit`}
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            Sewa: <span className="font-bold text-sky-700">{kpi?.closingSewa ?? 0}</span> | Jual:{" "}
            <span className="font-bold text-emerald-700">{kpi?.closingJual ?? 0}</span>
          </p>
        </div>
      </div>

      {/* BARIS 3: 2 Panel Sejajar (58% Grafik Mesin Sewa per Cabang | 42% Rincian Closing & Repeat Order) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Kiri (58% -> 7/12): Jumlah Mesin Sewa per Cabang */}
        <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-base font-bold text-[#0B1F3A] flex items-center gap-2">
                <Printer className="w-4 h-4 text-sky-600" aria-hidden="true" />
                12. Jumlah Mesin Sewa per Cabang ({regional})
              </h2>
              <p className="text-xs text-slate-500">
                Total: <span className="font-bold text-[#0B1F3A]">{kpi?.totalMesinSewa ?? 0} unit</span> (BW:{" "}
                {kpi?.totalBw ?? 0} | Color: {kpi?.totalColor ?? 0})
              </p>
            </div>
          </div>
          <div className="h-72 w-full">
            {loading ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-400">Memuat grafik cabang...</div>
            ) : (data?.branchMachines || []).length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-400">
                Belum ada cabang terdaftar pada {regional}.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data?.branchMachines || []} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="branch" tick={{ fontSize: 11, fill: "#334155" }} />
                  <YAxis tick={{ fontSize: 11, fill: "#64748b" }} allowDecimals={false} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="bw" name="Sewa BW" stackId="a" fill="#0B1F3A" radius={[0, 0, 0, 0]} />
                  <Bar dataKey="color" name="Sewa Color" stackId="a" fill="#0284C7" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Kanan (42% -> 5/12): Rincian Closing & Repeat Order */}
        <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 shadow-sm flex flex-col justify-between">
          <div>
            <h2 className="text-base font-bold text-[#0B1F3A]">Rincian Closing &amp; Repeat Order</h2>
            <p className="text-xs text-slate-500 mb-4">
              Breakdown sumber closing &amp; retensi armada pada {regional} ({periodLabel})
            </p>

            <div className="space-y-3">
              {/* 9. Closing Database */}
              <div className="flex items-center justify-between p-3.5 rounded-xl bg-sky-50 border border-sky-200">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-sky-600 text-white flex items-center justify-center shrink-0">
                    <Database className="w-4 h-4" aria-hidden="true" />
                  </div>
                  <div>
                    <p className="text-xs font-bold text-sky-900">9. Closing Database</p>
                    <p className="text-[11px] text-sky-700">Transaksi bersumber dari Database</p>
                  </div>
                </div>
                <span className="px-3 py-1 rounded-full bg-white border border-sky-200 text-sm font-extrabold text-sky-900 tabular-nums">
                  {loading ? "..." : `${kpi?.closingDatabase ?? 0} Unit`}
                </span>
              </div>

              {/* 10. Closing Sosmed */}
              <div className="flex items-center justify-between p-3.5 rounded-xl bg-indigo-50 border border-indigo-200">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0">
                    <Share2 className="w-4 h-4" aria-hidden="true" />
                  </div>
                  <div>
                    <p className="text-xs font-bold text-indigo-900">10. Closing Sosmed</p>
                    <p className="text-[11px] text-indigo-700">Sumber IG / FB / TikTok / Meta</p>
                  </div>
                </div>
                <span className="px-3 py-1 rounded-full bg-white border border-indigo-200 text-sm font-extrabold text-indigo-900 tabular-nums">
                  {loading ? "..." : `${kpi?.closingSosmed ?? 0} Unit`}
                </span>
              </div>

              {/* 11. Jumlah Repeat Order */}
              <div className="flex items-center justify-between p-3.5 rounded-xl bg-emerald-50 border border-emerald-200">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                    <Repeat className="w-4 h-4" aria-hidden="true" />
                  </div>
                  <div>
                    <p className="text-xs font-bold text-emerald-900">11. Jumlah Repeat Order</p>
                    <p className="text-[11px] text-emerald-700">Order ulang / penambahan unit klien</p>
                  </div>
                </div>
                <span className="px-3 py-1 rounded-full bg-white border border-emerald-200 text-sm font-extrabold text-emerald-900 tabular-nums">
                  {loading ? "..." : `${kpi?.repeatOrder ?? 0} Unit`}
                </span>
              </div>

              {/* Tarik Mesin */}
              <div className="flex items-center justify-between p-3.5 rounded-xl bg-rose-50 border border-rose-200">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-rose-600 text-white flex items-center justify-center shrink-0">
                    <Truck className="w-4 h-4" aria-hidden="true" />
                  </div>
                  <div>
                    <p className="text-xs font-bold text-rose-900">Tarik Mesin</p>
                    <p className="text-[11px] text-rose-700">Unit ditarik pada wilayah {regional}</p>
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
    </div>
  );
}

export default function RegionalDashboardPage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-center text-sm text-slate-500">Memuat Dashboard Regional...</div>
      }
    >
      <RegionalDashboardContent />
    </Suspense>
  );
}
