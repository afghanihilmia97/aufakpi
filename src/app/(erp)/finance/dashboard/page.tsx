"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  Landmark,
  ArrowDownLeft,
  ArrowUpRight,
  Scale,
  Building2,
  Calendar,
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
import { formatRupiahFin } from "@/lib/finance-helpers";

interface BranchItem { id: string; code: string; name: string; }

interface FinanceDashboardRes {
  period: string;
  branches: BranchItem[];
  kpi: {
    totalBalance: number;
    accountsCount: number;
    totalCashIn: number;
    periodArIn: number;
    periodManualIn: number;
    totalCashOut: number;
    netCashflow: number;
  };
  monthlyCashflow: { month: string; label: string; cashIn: number; cashOut: number }[];
  expenseComposition: { key: string; name: string; value: number; color: string }[];
  disbursementQueue: {
    id: string;
    type: "CLAIM" | "AP";
    title: string;
    branch_name: string;
    date: string;
    amount: number;
    status: string;
  }[];
}

function getCurrentYm() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export default function FinanceDashboardPage() {
  const [branch, setBranch] = useState("ALL");
  const [period, setPeriod] = useState(getCurrentYm);
  const [data, setData] = useState<FinanceDashboardRes | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError("");
      try {
        const qs = new URLSearchParams();
        if (branch !== "ALL") qs.set("branch", branch);
        if (period) qs.set("period", period);
        const res = await fetch(`/api/finance/dashboard?${qs.toString()}`);
        const json = await res.json();
        if (!active) return;
        if (!res.ok) setError(json.error || "Gagal memuat Dashboard Finance.");
        else setData(json);
      } catch {
        if (active) setError("Koneksi terganggu saat memuat Dashboard Finance.");
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [branch, period]);

  const kpi = data?.kpi;
  const totalExpensePie = (data?.expenseComposition || []).reduce((acc, e) => acc + e.value, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#0B1F3A] flex items-center gap-2">
            <Landmark className="w-6 h-6 text-sky-600" aria-hidden="true" /> Dashboard Finance &amp; Treasury
          </h1>
          <p className="text-sm text-slate-600">
            Ringkasan saldo kas &amp; bank, cash-in AR, pengeluaran operasional, arus kas bersih, serta antrean pencairan.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 bg-white border border-slate-300 rounded-xl px-3 py-1.5">
            <Calendar className="w-4 h-4 text-slate-500" aria-hidden="true" />
            <input type="month" aria-label="Filter bulan" value={period} onChange={(e) => setPeriod(e.target.value)} className="text-xs font-semibold text-[#0B1F3A] bg-transparent focus:outline-none cursor-pointer" />
          </div>
          <div className="flex items-center gap-1.5 bg-white border border-slate-300 rounded-xl px-3 py-1.5">
            <Building2 className="w-4 h-4 text-slate-500" aria-hidden="true" />
            <select aria-label="Filter cabang" value={branch} onChange={(e) => setBranch(e.target.value)} className="text-xs font-semibold text-[#0B1F3A] bg-transparent focus:outline-none cursor-pointer">
              <option value="ALL">Semua Cabang ({data?.branches.length ?? 0})</option>
              <option value="Pusat">Pusat</option>
              {(data?.branches || []).map((b) => (
                <option key={b.id} value={b.name}>{b.name} ({b.code})</option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800">
          {error}
        </div>
      )}

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-600">Total Saldo Kas &amp; Bank</span>
            <Landmark className="w-5 h-5 text-[#0B1F3A]" aria-hidden="true" />
          </div>
          <div className="text-2xl font-extrabold text-[#0B1F3A] mt-2">
            {loading ? "..." : formatRupiahFin(kpi?.totalBalance ?? 0)}
          </div>
          <div className="text-xs text-slate-500 mt-1">{kpi?.accountsCount ?? 0} rekening / kas aktif</div>
        </div>

        <div className="bg-white rounded-2xl border border-emerald-200 p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-emerald-800">Pemasukan (Cash-In AR)</span>
            <ArrowDownLeft className="w-5 h-5 text-emerald-600" aria-hidden="true" />
          </div>
          <div className="text-2xl font-extrabold text-emerald-800 mt-2">
            {loading ? "..." : formatRupiahFin(kpi?.totalCashIn ?? 0)}
          </div>
          <div className="text-xs text-slate-600 mt-1">
            AR: {formatRupiahFin(kpi?.periodArIn ?? 0)} | Lainnya: {formatRupiahFin(kpi?.periodManualIn ?? 0)}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-rose-200 p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-rose-800">Pengeluaran (Cash-Out)</span>
            <ArrowUpRight className="w-5 h-5 text-rose-600" aria-hidden="true" />
          </div>
          <div className="text-2xl font-extrabold text-rose-700 mt-2">
            {loading ? "..." : formatRupiahFin(kpi?.totalCashOut ?? 0)}
          </div>
          <div className="text-xs text-slate-500 mt-1">Periode {period}</div>
        </div>

        <div className="bg-white rounded-2xl border border-sky-200 p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-sky-800">Arus Kas Bersih (Net)</span>
            <Scale className="w-5 h-5 text-sky-600" aria-hidden="true" />
          </div>
          <div className={`text-2xl font-extrabold mt-2 ${(kpi?.netCashflow ?? 0) >= 0 ? "text-emerald-800" : "text-rose-700"}`}>
            {loading ? "..." : formatRupiahFin(kpi?.netCashflow ?? 0)}
          </div>
          <div className="text-xs text-slate-500 mt-1">Selisih Cash-In dikurangi Cash-Out</div>
        </div>
      </div>

      {/* 2 Grafik Sejajar */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-bold text-[#0B1F3A]">Cash-In vs Cash-Out (6 Bulan Terakhir)</h2>
              <p className="text-xs text-slate-500">Perbandingan arus kas masuk (termasuk AR) dan pengeluaran bulanan</p>
            </div>
            <Link href="/finance/kas-bank" className="text-xs font-semibold text-sky-700 hover:underline">
              Buku Mutasi
            </Link>
          </div>
          <div className="h-72 w-full">
            {loading ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-500">Memuat grafik...</div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data?.monthlyCashflow || []} margin={{ top: 8, right: 12, left: 8, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#334155" }} />
                  <YAxis tick={{ fontSize: 11, fill: "#334155" }} tickFormatter={(v) => (v >= 1_000_000 ? `${Math.round(v / 1_000_000)}jt` : String(v))} />
                  <Tooltip formatter={(val: number, name: string) => [formatRupiahFin(val), name]} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="cashIn" name="Cash-In" fill="#10B981" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="cashOut" name="Cash-Out" fill="#EF4444" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 flex flex-col justify-between">
          <div>
            <h2 className="text-sm font-bold text-[#0B1F3A]">Komposisi Pengeluaran</h2>
            <p className="text-xs text-slate-500">Distribusi pengeluaran per kategori pada periode {period}</p>
          </div>
          <div className="h-56 w-full my-2">
            {loading ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-500">Memuat grafik...</div>
            ) : totalExpensePie === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-500">Belum ada pengeluaran tercatat di periode ini.</div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={data?.expenseComposition || []} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius={50} outerRadius={80} paddingAngle={3}>
                    {(data?.expenseComposition || []).map((entry) => (
                      <Cell key={entry.key} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(val: number) => formatRupiahFin(val)} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>

      {/* Antrean Pencairan & Tagihan Supplier */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-[#0B1F3A]">Antrean Pencairan Claim &amp; Tagihan Supplier (AP)</h2>
            <p className="text-xs text-slate-500">Claim operasional teknisi belum cair &amp; tagihan supplier mendekati jatuh tempo</p>
          </div>
          <div className="flex gap-3 text-xs font-semibold">
            <Link href="/finance/pencairan" className="text-sky-700 hover:underline">Kelola Pencairan</Link>
            <Link href="/finance/hutang-ap" className="text-sky-700 hover:underline">Kelola Hutang AP</Link>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left whitespace-nowrap">
            <thead className="bg-[#0B1F3A] text-white">
              <tr>
                <th className="p-2.5">Jenis</th>
                <th className="p-2.5">Keterangan / Vendor / Teknisi</th>
                <th className="p-2.5">Cabang</th>
                <th className="p-2.5">Tanggal / JT</th>
                <th className="p-2.5 text-right">Nominal</th>
                <th className="p-2.5 text-center">Status</th>
                <th className="p-2.5 text-center">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={7} className="p-6 text-center text-slate-500">Memuat antrean pencairan...</td></tr>
              ) : (data?.disbursementQueue || []).length === 0 ? (
                <tr><td colSpan={7} className="p-6 text-center text-slate-500">Tidak ada antrean pencairan atau tagihan jatuh tempo.</td></tr>
              ) : (
                (data?.disbursementQueue || []).map((item) => (
                  <tr key={`${item.type}-${item.id}`} className="border-b hover:bg-slate-50/70">
                    <td className="p-2.5">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${item.type === "CLAIM" ? "bg-amber-100 text-amber-900" : "bg-indigo-100 text-indigo-900"}`}>
                        {item.type === "CLAIM" ? "Claim Teknisi" : "Tagihan AP"}
                      </span>
                    </td>
                    <td className="p-2.5 font-semibold text-[#0B1F3A]">{item.title}</td>
                    <td className="p-2.5">{item.branch_name}</td>
                    <td className="p-2.5">{item.date}</td>
                    <td className="p-2.5 text-right font-bold text-rose-700">{formatRupiahFin(item.amount)}</td>
                    <td className="p-2.5 text-center">
                      <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[10px] font-bold">{item.status}</span>
                    </td>
                    <td className="p-2.5 text-center">
                      <Link
                        href={item.type === "CLAIM" ? "/finance/pencairan" : "/finance/hutang-ap"}
                        className="inline-flex items-center px-2.5 py-1 rounded-lg bg-[#0B1F3A] text-white text-[11px] font-semibold hover:bg-[#122C52]"
                      >
                        {item.type === "CLAIM" ? "Cairkan" : "Bayar"}
                      </Link>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
