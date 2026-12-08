"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  TrendingUp,
  CheckCircle2,
  Wallet,
  AlertOctagon,
  Building2,
  Calendar,
  MessageCircle,
  AlertTriangle,
  Receipt,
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
import { buildArReminderWaUrl, formatRupiahAr } from "@/lib/ar-helpers";

interface BranchItem {
  id: string;
  code: string;
  name: string;
}

interface DashboardData {
  viewer?: { role: string; full_name: string; allowed_branches: string[] | null };
  period: string;
  branches: BranchItem[];
  badDebtCount: number;
  kpi: {
    dailyBillingAvg: number;
    dailyCashInAvg: number;
    periodInvoiceTotal: number;
    periodCashInTotal: number;
    elapsedDays: number;
    onTimeRate: number;
    onTimeCount: number;
    totalPaidInvoices: number;
    avgLateDays: number;
    activeReceivables: number;
    activeInvoicesCount: number;
    badDebtAmount: number;
    badDebtClientsCount: number;
    badDebtInvoicesCount: number;
    badDebtRatio: number;
  };
  monthlyComparison: { month: string; label: string; billed: number; collected: number }[];
  agingDistribution: { name: string; value: number; count: number; color: string }[];
  priorityOverdue: {
    id: string;
    invoice_number: string;
    client_name: string;
    branch_name: string;
    due_date: string;
    total_amount: number;
    remaining_amount: number;
    days_overdue: number;
    pic_finance_name: string | null;
    pic_finance_phone: string | null;
  }[];
}

function getCurrentYm() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export default function ArDashboardPage() {
  const [branch, setBranch] = useState("ALL");
  const [period, setPeriod] = useState(getCurrentYm);
  const [data, setData] = useState<DashboardData | null>(null);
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
        const res = await fetch(`/api/ar/dashboard?${qs.toString()}`);
        const json = await res.json();
        if (!active) return;
        if (!res.ok) {
          setError(json.error || "Gagal memuat Dashboard Account Receivable.");
        } else {
          setData(json);
        }
      } catch {
        if (active) setError("Koneksi terganggu saat memuat Dashboard AR.");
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
  const totalAging = (data?.agingDistribution || []).reduce((acc, a) => acc + a.value, 0);
  const hasNoBranch =
    !loading && data?.viewer?.role === "STAFF_AR" && (data.branches || []).length === 0;

  return (
    <div className="space-y-6">
      {/* Header & Filter */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#0B1F3A] flex items-center gap-2">
            <Receipt className="w-6 h-6 text-sky-600" aria-hidden="true" /> Dashboard Account Receivable
          </h1>
          <p className="text-sm text-slate-600">
            Pantau tagihan harian, cash-in, ketepatan pembayaran, aging piutang, dan prioritas penagihan.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1.5 bg-white border border-slate-300 rounded-xl px-3 py-1.5">
            <Calendar className="w-4 h-4 text-slate-500" aria-hidden="true" />
            <input
              type="month"
              aria-label="Filter bulan dan tahun"
              value={period}
              onChange={(e) => setPeriod(e.target.value)}
              className="text-xs font-semibold text-[#0B1F3A] bg-transparent focus:outline-none cursor-pointer"
            />
          </div>
          <div className="flex items-center gap-1.5 bg-white border border-slate-300 rounded-xl px-3 py-1.5">
            <Building2 className="w-4 h-4 text-slate-500" aria-hidden="true" />
            <select
              aria-label="Filter Cabang AR"
              value={branch}
              onChange={(e) => setBranch(e.target.value)}
              className="text-xs font-semibold text-[#0B1F3A] bg-transparent focus:outline-none cursor-pointer"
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

      {hasNoBranch && (
        <div
          role="alert"
          className="rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3.5 text-xs font-semibold text-amber-900 flex items-start gap-2.5"
        >
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            Wilayah cabang akun Staff AR Anda belum diatur. Hubungi Manager AR untuk mengatur cabang di menu Users &amp; Akses AR.
          </span>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800">
          {error}
        </div>
      )}

      {/* 4 Kartu KPI Utama */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-600">Tagihan Rata-Rata Harian</span>
            <TrendingUp className="w-5 h-5 text-sky-600" aria-hidden="true" />
          </div>
          <div className="text-2xl font-extrabold text-[#0B1F3A] mt-2">
            {loading ? "..." : formatRupiahAr(kpi?.dailyBillingAvg ?? 0)}
          </div>
          <div className="text-xs font-semibold text-emerald-700 mt-1">
            Cash-in: {formatRupiahAr(kpi?.dailyCashInAvg ?? 0)}/hari
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-emerald-200 p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-emerald-800">Ketepatan Pembayaran</span>
            <CheckCircle2 className="w-5 h-5 text-emerald-600" aria-hidden="true" />
          </div>
          <div className="text-2xl font-extrabold text-emerald-800 mt-2">
            {loading ? "..." : `${kpi?.onTimeRate ?? 0}%`}
          </div>
          <div className="text-xs text-slate-600 mt-1">
            Tepat waktu ({kpi?.onTimeCount ?? 0}/{kpi?.totalPaidInvoices ?? 0}) &bull; Avg telat {kpi?.avgLateDays ?? 0} hr
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-sky-200 p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-sky-800">Total Piutang Aktif</span>
            <Wallet className="w-5 h-5 text-sky-600" aria-hidden="true" />
          </div>
          <div className="text-2xl font-extrabold text-[#0B1F3A] mt-2">
            {loading ? "..." : formatRupiahAr(kpi?.activeReceivables ?? 0)}
          </div>
          <div className="text-xs text-slate-600 mt-1">
            {kpi?.activeInvoicesCount ?? 0} invoice berjalan belum lunas
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-rose-200 p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-rose-800">Piutang Macet (&gt;60 Hr)</span>
            <AlertOctagon className="w-5 h-5 text-rose-600" aria-hidden="true" />
          </div>
          <div className="text-2xl font-extrabold text-rose-700 mt-2">
            {loading ? "..." : formatRupiahAr(kpi?.badDebtAmount ?? 0)}
          </div>
          <div className="text-xs text-rose-700/80 font-semibold mt-1">
            {kpi?.badDebtClientsCount ?? 0} klien &bull; {kpi?.badDebtRatio ?? 0}% rasio macet
          </div>
        </div>
      </div>

      {/* 2 Grafik Sejajar (60% / 40%) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-bold text-[#0B1F3A]">Tagihan vs Pembayaran Masuk (6 Bulan Terakhir)</h2>
              <p className="text-xs text-slate-500">Perbandingan total nilai invoice terbit dan cash-in bulanan</p>
            </div>
            <Link href="/ar/pembayaran" className="text-xs font-semibold text-sky-700 hover:underline">
              Catat Cash-In
            </Link>
          </div>
          <div className="h-72 w-full">
            {loading ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-500">Memuat grafik...</div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data?.monthlyComparison || []} margin={{ top: 8, right: 12, left: 8, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#334155" }} />
                  <YAxis
                    tick={{ fontSize: 11, fill: "#334155" }}
                    tickFormatter={(v) => (v >= 1_000_000 ? `${Math.round(v / 1_000_000)}jt` : String(v))}
                  />
                  <Tooltip formatter={(val: number, name: string) => [formatRupiahAr(val), name]} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="billed" name="Tagihan Terbit" fill="#0B1F3A" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="collected" name="Pembayaran Masuk" fill="#0EA5E9" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 flex flex-col justify-between">
          <div>
            <h2 className="text-sm font-bold text-[#0B1F3A]">Aging Piutang</h2>
            <p className="text-xs text-slate-500">Sebaran sisa piutang berdasarkan umur jatuh tempo</p>
          </div>

          <div className="h-56 w-full my-2">
            {loading ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-500">Memuat grafik...</div>
            ) : totalAging === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-500">
                Belum ada sisa piutang aktif.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={data?.agingDistribution || []}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={52}
                    outerRadius={82}
                    paddingAngle={3}
                  >
                    {(data?.agingDistribution || []).map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(val: number) => formatRupiahAr(val)} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>

          <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100 text-[11px]">
            {(data?.agingDistribution || []).map((b) => (
              <div key={b.name} className="rounded-xl bg-slate-50 p-2">
                <div className="flex items-center gap-1.5 text-slate-600 font-semibold">
                  <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: b.color }} />
                  <span className="truncate">{(b.name || "").split(" ")[0]}</span>
                </div>
                <div className="font-bold text-[#0B1F3A] mt-0.5 truncate">{formatRupiahAr(b.value)}</div>
                <div className="text-[10px] text-slate-500">{b.count} inv</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Tabel Prioritas Penagihan Piutang Macet */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-[#0B1F3A]">Prioritas Penagihan Piutang Macet &amp; Lewat Jatuh Tempo</h2>
            <p className="text-xs text-slate-500">Diurutkan dari keterlambatan terlama untuk tindak lanjut cepat</p>
          </div>
          <Link href="/ar/piutang-macet" className="text-xs font-semibold text-sky-700 hover:underline">
            Lihat Semua &amp; Follow-Up
          </Link>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left whitespace-nowrap">
            <thead className="bg-[#0B1F3A] text-white">
              <tr>
                <th className="p-2.5">Klien / PT</th>
                <th className="p-2.5">No. Invoice</th>
                <th className="p-2.5">Cabang</th>
                <th className="p-2.5">Jatuh Tempo</th>
                <th className="p-2.5 text-right">Nominal Sisa</th>
                <th className="p-2.5 text-center">Hari Telat</th>
                <th className="p-2.5 text-center">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={7} className="p-6 text-center text-slate-500">Memuat daftar prioritas penagihan...</td>
                </tr>
              ) : (data?.priorityOverdue || []).length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-6 text-center text-slate-500">
                    Tidak ada piutang lewat jatuh tempo pada filter saat ini.
                  </td>
                </tr>
              ) : (
                (data?.priorityOverdue || []).map((row) => {
                  const waUrl = buildArReminderWaUrl({
                    phone: row.pic_finance_phone,
                    clientName: row.client_name,
                    invoiceNumber: row.invoice_number,
                    remainingAmount: row.remaining_amount,
                    dueDate: row.due_date,
                    daysOverdue: row.days_overdue,
                  });
                  const badgeCls =
                    row.days_overdue > 60
                      ? "bg-rose-100 text-rose-800 border-rose-200"
                      : row.days_overdue > 30
                        ? "bg-amber-100 text-amber-900 border-amber-200"
                        : "bg-sky-100 text-sky-900 border-sky-200";
                  return (
                    <tr key={row.id} className="border-b hover:bg-slate-50/70">
                      <td className="p-2.5 font-semibold text-[#0B1F3A]">{row.client_name}</td>
                      <td className="p-2.5 font-mono text-slate-700">{row.invoice_number}</td>
                      <td className="p-2.5">{row.branch_name}</td>
                      <td className="p-2.5">{row.due_date}</td>
                      <td className="p-2.5 text-right font-bold text-rose-700">
                        {formatRupiahAr(row.remaining_amount)}
                      </td>
                      <td className="p-2.5 text-center">
                        <span className={`px-2 py-0.5 rounded-full border text-[11px] font-bold ${badgeCls}`}>
                          {row.days_overdue} hari
                        </span>
                      </td>
                      <td className="p-2.5 text-center">
                        <a
                          href={waUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-semibold hover:bg-emerald-700"
                        >
                          <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" /> Kirim WA
                        </a>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
