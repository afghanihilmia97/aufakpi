"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  Printer,
  HardHat,
  PhoneCall,
  Clock,
  Wrench,
  Building2,
  ClipboardCheck,
  FileCheck2,
  Receipt,
  Cog,
  AlertTriangle,
  Send,
} from "lucide-react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  PieChart,
  Pie,
  Cell,
} from "recharts";
import { formatRupiah } from "@/components/teknisi/TechCrudModule";
import { YearMonthFilter, formatYearMonthLabel } from "@/components/teknisi/MonthPeriodFilter";

interface BranchItem {
  id: string;
  code: string;
  name: string;
  pic?: string;
}

interface DashboardResponse {
  viewer?: {
    role: string;
    allowed_branches: string[] | null;
  };
  availableYears?: string[];
  branches: BranchItem[];
  kpi: {
    totalMachines: number;
    bwMachines: number;
    colorMachines: number;
    activeTechnicians: number;
    totalTechnicians: number;
    openServiceCalls: number;
    totalServiceCalls: number;
    totalOvertimeAmount: number;
    totalOvertimeHours: number;
    pendingOvertime: number;
    totalClaimsAmount: number;
    pendingClaims: number;
    totalPmReports: number;
    totalServiceReports: number;
    totalServiceAndPm: number;
    totalPartReplacementsQty: number;
    totalPartReplacementsCount: number;
    totalDistribusi?: number;
    diterimaCount?: number;
    pendingCount?: number;
  };
  branchDistribution: { branch: string; code: string; total: number; bw: number; color: number }[];
  categoryDistribution: { name: string; value: number }[];
  recentServiceCalls: {
    id: string;
    client_name: string;
    issue: string;
    machine_type?: string | null;
    technician_name?: string | null;
    branch_name?: string | null;
    status: string;
    created_at: string;
  }[];
  withdrawalsConsol?: {
    year: string;
    total: number;
    monthly: { label: string; count: number }[];
    byBranch: { branch: string; code: string; count: number }[];
  };
  additionsConsol?: {
    year: string;
    total: number;
    monthly: { label: string; count: number }[];
    byBranch: { branch: string; code: string; count: number }[];
  };
}

const DONUT_COLORS = ["#0B1F3A", "#0284C7"];

export default function TeknisiDashboardPage() {
  const [branch, setBranch] = useState("ALL");
  const [year, setYear] = useState("");
  const [month, setMonth] = useState("");
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [withdrawalView, setWithdrawalView] = useState<"monthly" | "branch">("monthly");
  const [additionView, setAdditionView] = useState<"monthly" | "branch">("monthly");

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError("");
      try {
        const params = new URLSearchParams();
        if (branch !== "ALL") params.set("branch", branch);
        if (year) params.set("year", year);
        if (month) params.set("month", month);
        const qs = params.toString() ? `?${params.toString()}` : "";
        const res = await fetch(`/api/teknisi/dashboard${qs}`);
        const json = await res.json();
        if (!active) return;
        if (!res.ok) {
          setError(json.error || "Gagal memuat dashboard Technical Operations.");
        } else {
          setData(json);
        }
      } catch {
        if (active) setError("Koneksi terganggu saat memuat dashboard.");
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [branch, year, month]);

  const hasPeriodFilter = Boolean(year || month);
  const periodLabel = formatYearMonthLabel(year, month);

  const kpi = data?.kpi;
  const totalMachines = kpi?.totalMachines || 0;
  const colorPct = totalMachines > 0 ? Math.round(((kpi?.colorMachines || 0) / totalMachines) * 100) : 0;
  const bwPct = totalMachines > 0 ? 100 - colorPct : 0;

  return (
    <div className="space-y-6">
      {/* Header & Branch Filter */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#0B1F3A] flex items-center gap-2">
            <Wrench className="w-6 h-6 text-sky-600" aria-hidden="true" /> Dashboard Technical Operations
          </h1>
          <p className="text-sm text-slate-600">
            Ringkasan armada mesin sewa, teknisi aktif, antrian service call, dan payroll lembur lintas 11 cabang.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <YearMonthFilter
            idPrefix="dash"
            label="Periode:"
            year={year}
            month={month}
            onYearChange={setYear}
            onMonthChange={setMonth}
            extraYears={data?.availableYears || []}
          />
          <div className="flex items-center gap-2">
            <Building2 className="w-4 h-4 text-slate-500" aria-hidden="true" />
            <label htmlFor="dash-branch" className="text-xs font-semibold text-slate-600">
              Filter Cabang:
            </label>
            <select
              id="dash-branch"
              value={branch}
              onChange={(e) => setBranch(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-[#0B1F3A] cursor-pointer"
            >
              <option value="ALL">Semua Cabang ({data?.branches.length ?? 0})</option>
              {(data?.branches || []).map((b) => (
                <option key={b.id} value={b.name}>
                  {b.name} ({b.code})
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Quick 12-Branch Pill Strip */}
      {data && data.branches.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setBranch("ALL")}
            className={`px-3 py-1.5 rounded-xl border text-xs font-semibold transition cursor-pointer ${
              branch === "ALL"
                ? "bg-[#0B1F3A] text-white border-[#0B1F3A]"
                : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
            }`}
          >
            Semua Cabang
          </button>
          {data.branches.map((b) => (
            <button
              key={b.id}
              type="button"
              onClick={() => setBranch(b.name)}
              className={`px-3 py-1.5 rounded-xl border text-xs font-semibold transition cursor-pointer ${
                branch === b.name
                  ? "bg-sky-600 text-white border-sky-600"
                  : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
              }`}
            >
              {b.name}
            </button>
          ))}
        </div>
      )}

      {!loading &&
        data &&
        (data.viewer?.role === "TEKNISI" || data.viewer?.role === "KEPALA_TEKNISI") &&
        data.branches.length === 0 && (
          <div
            role="alert"
            className="rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3.5 text-xs font-semibold text-amber-900 flex items-start gap-2.5"
          >
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              Wilayah cabang akun Anda belum diatur. Hubungi Manager Teknisi untuk mengatur cabang di menu Users &amp; Akses.
            </span>
          </div>
        )}

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800">
          {error}
        </div>
      )}

      {/* 6 KPI Cards (3x2 Simetris) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-600">Total Mesin Sewa</span>
            <Printer className="w-5 h-5 text-sky-600" aria-hidden="true" />
          </div>
          <div className="text-3xl font-extrabold text-[#0B1F3A] mt-2">
            {loading ? "..." : kpi?.totalMachines ?? 0}
          </div>
          <div className="text-xs text-slate-600 mt-1">
            BW: <span className="font-bold text-[#0B1F3A]">{kpi?.bwMachines ?? 0}</span> | Color:{" "}
            <span className="font-bold text-sky-700">{kpi?.colorMachines ?? 0}</span>
          </div>
          {hasPeriodFilter && (
            <div className="text-[11px] text-sky-700 font-semibold mt-0.5">
              Periode: {periodLabel}
            </div>
          )}
        </div>

        <div className="bg-white rounded-2xl border border-emerald-200 p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-emerald-800">Teknisi Aktif</span>
            <HardHat className="w-5 h-5 text-emerald-600" aria-hidden="true" />
          </div>
          <div className="text-3xl font-extrabold text-emerald-800 mt-2">
            {loading ? "..." : kpi?.activeTechnicians ?? 0}
          </div>
          <div className="text-xs text-slate-600 mt-1">
            Dari total {kpi?.totalTechnicians ?? 0} teknisi terdaftar
          </div>
          {hasPeriodFilter && <div className="text-[11px] text-slate-400 mt-0.5">Teknisi aktif saat ini</div>}
        </div>

        <div className="bg-white rounded-2xl border border-amber-200 p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-amber-800">Service Call (Copy Service) Aktif</span>
            <PhoneCall className="w-5 h-5 text-amber-600" aria-hidden="true" />
          </div>
          <div className="text-3xl font-extrabold text-amber-800 mt-2">
            {loading ? "..." : kpi?.openServiceCalls ?? 0}
          </div>
          <div className="text-xs text-slate-600 mt-1">
            Total tiket masuk: {kpi?.totalServiceCalls ?? 0}
            {hasPeriodFilter ? ` (${periodLabel})` : ""}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-indigo-200 p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-indigo-800">Laporan Service (Sewa) &amp; PM</span>
            <ClipboardCheck className="w-5 h-5 text-indigo-600" aria-hidden="true" />
          </div>
          <div className="text-3xl font-extrabold text-indigo-800 mt-2">
            {loading ? "..." : kpi?.totalServiceAndPm ?? 0}
          </div>
          <div className="text-xs text-slate-600 mt-1">
            Total kunjungan teknisi (Service: {kpi?.totalServiceReports ?? 0} | PM: {kpi?.totalPmReports ?? 0})
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-teal-200 p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-teal-800">Pergantian Spare Part</span>
            <Cog className="w-5 h-5 text-teal-600" aria-hidden="true" />
          </div>
          <div className="text-3xl font-extrabold text-teal-800 mt-2">
            {loading ? "..." : kpi?.totalPartReplacementsQty ?? 0}
          </div>
          <div className="text-xs text-slate-600 mt-1">
            Total item tercatat
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-sky-200 p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-sky-800">Total Payroll Lembur</span>
            <Clock className="w-5 h-5 text-sky-600" aria-hidden="true" />
          </div>
          <div className="text-2xl font-extrabold text-[#0B1F3A] mt-2">
            {loading ? "..." : formatRupiah(kpi?.totalOvertimeAmount ?? 0)}
          </div>
          <div className="text-xs text-slate-600 mt-1">
            {kpi?.totalOvertimeHours ?? 0} jam | Pending: {kpi?.pendingOvertime ?? 0}
          </div>
        </div>
      </div>

      {/* Charts Row: Bar Chart Distribusi Mesin per Cabang + Donut Chart Color vs B&W */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-bold text-[#0B1F3A]">Distribusi Mesin Sewa per Cabang</h2>
              <p className="text-xs text-slate-500">Perbandingan unit Sewa BW dan Sewa Color di setiap cabang</p>
            </div>
            <Link href="/teknisi/mesin-sewa" className="text-xs font-semibold text-sky-700 hover:underline">
              Lihat Semua Mesin
            </Link>
          </div>
          <div className="h-72 w-full">
            {loading ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-500">Memuat grafik...</div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data?.branchDistribution || []} margin={{ top: 8, right: 12, left: -12, bottom: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="code" tick={{ fontSize: 11, fill: "#334155" }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "#334155" }} />
                  <Tooltip
                    formatter={(val: number, name: string) => [val, name]}
                    labelFormatter={(label) => {
                      const found = data?.branchDistribution.find((b) => b.code === label);
                      return found ? `${found.branch} (${found.code})` : String(label);
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="bw" name="Sewa BW" stackId="a" fill="#0B1F3A" radius={[0, 0, 0, 0]} />
                  <Bar dataKey="color" name="Sewa Color" stackId="a" fill="#0284C7" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col justify-between">
          <div>
            <h2 className="text-sm font-bold text-[#0B1F3A]">Komposisi Color vs B&amp;W</h2>
            <p className="text-xs text-slate-500">Proporsi unit armada mesin sewa aktif</p>
          </div>

          <div className="h-56 w-full my-2">
            {loading ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-500">Memuat grafik...</div>
            ) : totalMachines === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-500">Belum ada unit mesin sewa.</div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={data?.categoryDistribution || []}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={52}
                    outerRadius={82}
                    paddingAngle={3}
                  >
                    {(data?.categoryDistribution || []).map((entry, idx) => (
                      <Cell key={entry.name} fill={DONUT_COLORS[idx % DONUT_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100 text-xs">
            <div className="rounded-xl bg-slate-50 p-2.5">
              <div className="text-slate-600">Sewa BW</div>
              <div className="font-bold text-[#0B1F3A] text-sm">
                {kpi?.bwMachines ?? 0} ({bwPct}%)
              </div>
            </div>
            <div className="rounded-xl bg-sky-50 p-2.5">
              <div className="text-sky-800">Sewa Color</div>
              <div className="font-bold text-sky-900 text-sm">
                {kpi?.colorMachines ?? 0} ({colorPct}%)
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Ringkasan Operasional + Service Call Terbaru */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
          <h2 className="text-sm font-bold text-[#0B1F3A]">Ringkasan Operasional</h2>
          <div className="space-y-2.5 text-xs">
            <Link href="/teknisi/laporan-service" className="flex items-center justify-between p-3 rounded-xl bg-slate-50 hover:bg-slate-100 transition">
              <span className="inline-flex items-center gap-2 font-semibold text-[#0B1F3A]">
                <ClipboardCheck className="w-4 h-4 text-sky-600" aria-hidden="true" /> Laporan Service (Sewa)
              </span>
              <span className="font-bold text-[#0B1F3A]">{kpi?.totalServiceReports ?? 0}</span>
            </Link>
            <Link href="/teknisi/laporan-pm" className="flex items-center justify-between p-3 rounded-xl bg-slate-50 hover:bg-slate-100 transition">
              <span className="inline-flex items-center gap-2 font-semibold text-[#0B1F3A]">
                <FileCheck2 className="w-4 h-4 text-emerald-600" aria-hidden="true" /> Laporan PM
              </span>
              <span className="font-bold text-[#0B1F3A]">{kpi?.totalPmReports ?? 0}</span>
            </Link>
            <Link href="/teknisi/claim-operasional" className="flex items-center justify-between p-3 rounded-xl bg-slate-50 hover:bg-slate-100 transition">
              <span className="inline-flex items-center gap-2 font-semibold text-[#0B1F3A]">
                <Receipt className="w-4 h-4 text-amber-600" aria-hidden="true" /> Claim Operasional
              </span>
              <span className="font-bold text-[#0B1F3A]">
                {formatRupiah(kpi?.totalClaimsAmount ?? 0)} ({kpi?.pendingClaims ?? 0} pending)
              </span>
            </Link>
            <Link href="/teknisi/distribusi-invoice" className="flex items-center justify-between p-3 rounded-xl bg-slate-50 hover:bg-slate-100 transition">
              <span className="inline-flex items-center gap-2 font-semibold text-[#0B1F3A]">
                <Send className="w-4 h-4 text-indigo-600" aria-hidden="true" /> Distribusi Invoice
              </span>
              <span className="font-bold text-[#0B1F3A] tabular-nums">
                {kpi?.totalDistribusi ?? 0} ({kpi?.diterimaCount ?? 0} diterima / {kpi?.pendingCount ?? 0} pending)
              </span>
            </Link>
          </div>
        </div>

        <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-bold text-[#0B1F3A]">Service Call (Copy Service) Terbaru</h2>
            <Link href="/teknisi/service-call" className="text-xs font-semibold text-sky-700 hover:underline">
              Kelola Service Call (Copy Service)
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left whitespace-nowrap">
              <thead className="bg-[#0B1F3A] text-white">
                <tr>
                  <th className="p-2">Klien</th>
                  <th className="p-2">Cabang</th>
                  <th className="p-2">Keluhan</th>
                  <th className="p-2">Teknisi</th>
                  <th className="p-2">Status</th>
                </tr>
              </thead>
              <tbody>
                {(data?.recentServiceCalls || []).length === 0 ? (
                  <tr>
                    <td colSpan={5} className="p-5 text-center text-slate-500">
                      Belum ada tiket service call.
                    </td>
                  </tr>
                ) : (
                  (data?.recentServiceCalls || []).map((c) => (
                    <tr key={c.id} className="border-b hover:bg-slate-50">
                      <td className="p-2 font-semibold text-[#0B1F3A]">{c.client_name}</td>
                      <td className="p-2">{c.branch_name || "-"}</td>
                      <td className="p-2 max-w-[240px] truncate">{c.issue}</td>
                      <td className="p-2">{c.technician_name || "-"}</td>
                      <td className="p-2">
                        <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 font-semibold text-[11px]">
                          {c.status}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* 2 Grafik Konsolidasi: Tarik Mesin Consol & Penambahan Sewa Consol */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Grafik Tarik Mesin Consol */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <div className="flex flex-wrap items-start justify-between gap-2 mb-4">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold text-[#0F1C2E]">Grafik Tarik Mesin Consol</h2>
                <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 text-[11px] font-bold tabular-nums">
                  {loading ? "..." : `${(data?.withdrawalsConsol?.total ?? 0).toLocaleString("id-ID")} Unit`}
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Konsolidasi penarikan unit mesin sewa tahun {data?.withdrawalsConsol?.year || year || new Date().getFullYear()}
              </p>
            </div>
            <div className="inline-flex rounded-xl bg-slate-100 p-0.5 text-[11px] font-semibold">
              <button
                type="button"
                onClick={() => setWithdrawalView("monthly")}
                className={`px-2.5 py-1 rounded-lg transition cursor-pointer ${
                  withdrawalView === "monthly" ? "bg-[#0F1C2E] text-white" : "text-slate-600 hover:text-[#0F1C2E]"
                }`}
              >
                Per Bulan
              </button>
              <button
                type="button"
                onClick={() => setWithdrawalView("branch")}
                className={`px-2.5 py-1 rounded-lg transition cursor-pointer ${
                  withdrawalView === "branch" ? "bg-[#0F1C2E] text-white" : "text-slate-600 hover:text-[#0F1C2E]"
                }`}
              >
                Per Cabang
              </button>
            </div>
          </div>

          <div className="h-64 w-full">
            {loading ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-500">Memuat grafik...</div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={
                    withdrawalView === "monthly"
                      ? data?.withdrawalsConsol?.monthly || []
                      : data?.withdrawalsConsol?.byBranch || []
                  }
                  margin={{ top: 8, right: 12, left: -16, bottom: 20 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis
                    dataKey={withdrawalView === "monthly" ? "label" : "branch"}
                    tick={{ fontSize: 11, fill: "#334155" }}
                    angle={withdrawalView === "branch" ? -25 : 0}
                    textAnchor={withdrawalView === "branch" ? "end" : "middle"}
                    interval={0}
                  />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "#334155" }} />
                  <Tooltip />
                  <Bar dataKey="count" name="Unit Ditarik" fill="#E11D48" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Grafik Penambahan Sewa Consol */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <div className="flex flex-wrap items-start justify-between gap-2 mb-4">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold text-[#0F1C2E]">Grafik Penambahan Sewa Consol</h2>
                <span className="px-2 py-0.5 rounded-full bg-sky-100 text-sky-900 text-[11px] font-bold tabular-nums">
                  {loading ? "..." : `${(data?.additionsConsol?.total ?? 0).toLocaleString("id-ID")} Unit`}
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Konsolidasi penambahan mesin sewa baru tahun {data?.additionsConsol?.year || year || new Date().getFullYear()}
              </p>
            </div>
            <div className="inline-flex rounded-xl bg-slate-100 p-0.5 text-[11px] font-semibold">
              <button
                type="button"
                onClick={() => setAdditionView("monthly")}
                className={`px-2.5 py-1 rounded-lg transition cursor-pointer ${
                  additionView === "monthly" ? "bg-[#0F1C2E] text-white" : "text-slate-600 hover:text-[#0F1C2E]"
                }`}
              >
                Per Bulan
              </button>
              <button
                type="button"
                onClick={() => setAdditionView("branch")}
                className={`px-2.5 py-1 rounded-lg transition cursor-pointer ${
                  additionView === "branch" ? "bg-[#0F1C2E] text-white" : "text-slate-600 hover:text-[#0F1C2E]"
                }`}
              >
                Per Cabang
              </button>
            </div>
          </div>

          <div className="h-64 w-full">
            {loading ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-500">Memuat grafik...</div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={
                    additionView === "monthly"
                      ? data?.additionsConsol?.monthly || []
                      : data?.additionsConsol?.byBranch || []
                  }
                  margin={{ top: 8, right: 12, left: -16, bottom: 20 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis
                    dataKey={additionView === "monthly" ? "label" : "branch"}
                    tick={{ fontSize: 11, fill: "#334155" }}
                    angle={additionView === "branch" ? -25 : 0}
                    textAnchor={additionView === "branch" ? "end" : "middle"}
                    interval={0}
                  />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "#334155" }} />
                  <Tooltip />
                  <Bar dataKey="count" name="Unit Sewa Baru" fill="#00A8E8" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
