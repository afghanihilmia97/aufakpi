"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
  CartesianGrid,
} from "recharts";
import {
  Percent,
  ArrowUpRight,
  ArrowDownLeft,
  Calculator,
  AlertCircle,
  CalendarClock,
  MessageCircle,
  RefreshCw,
  CheckCircle2,
  Clock,
  FileOutput,
  FileInput,
  FileCheck,
} from "lucide-react";

interface DashboardData {
  period: string;
  branch: string;
  branches: string[];
  kpi: {
    ppnKeluaran: number;
    ppnMasukan: number;
    estimasiNetPpn: number;
    bupotBelumMasukCount: number;
    bupotBelumMasukAmount: number;
  };
  chart6Months: {
    period: string;
    label: string;
    ppnKeluaran: number;
    ppnMasukan: number;
  }[];
  calendarDeadlines: {
    id: string;
    dayLabel: string;
    title: string;
    subtitle: string;
    status: string;
  }[];
  monitoringRows: {
    id: string;
    invoice_number: string;
    client_name: string;
    branch_name: string;
    tax_period: string;
    dpp_amount: number;
    ppn_amount: number;
    faktur_pajak_no: string;
    pph23_amount: number;
    bupot_status: string;
    bupot_number: string;
    pic_finance_name: string;
    pic_finance_phone: string;
  }[];
}

function formatRupiah(n: number) {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(n || 0);
}

function getDefaultPeriod() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function buildWaLink(phone: string, clientName: string, invNo: string, period: string, pph23: number) {
  const digits = String(phone || "").replace(/\D/g, "");
  const normalized = digits.startsWith("0") ? `62${digits.slice(1)}` : digits;
  const msg = encodeURIComponent(
    `Halo Tim Finance ${clientName}, kami dari Divisi Tax PT Aufa Jaya Indonesia. Mohon bantuannya untuk mengirimkan Bukti Potong PPh 23 atas Invoice ${invNo} (Masa Pajak ${period}, PPh 23: ${formatRupiah(pph23)}). Terima kasih atas kerjasamanya.`
  );
  return normalized ? `https://wa.me/${normalized}?text=${msg}` : `https://wa.me/?text=${msg}`;
}

export default function TaxDashboardPage() {
  const [period, setPeriod] = useState(getDefaultPeriod);
  const [branch, setBranch] = useState("ALL");
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch(
        `/api/tax/dashboard?period=${encodeURIComponent(period)}&branch=${encodeURIComponent(branch)}`
      );
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal memuat dashboard pajak");
      setData(json);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Terjadi kesalahan");
    } finally {
      setLoading(false);
    }
  }, [period, branch]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const kpi = data?.kpi || {
    ppnKeluaran: 0,
    ppnMasukan: 0,
    estimasiNetPpn: 0,
    bupotBelumMasukCount: 0,
    bupotBelumMasukAmount: 0,
  };

  return (
    <div className="space-y-6">
      {/* Header & Filter */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-sky-700 uppercase tracking-wider">
            <Percent className="w-4 h-4" />
            Divisi Perpajakan (Tax)
          </div>
          <h1 className="text-2xl font-bold text-[#0B1F3A] mt-0.5">Dashboard Perpajakan</h1>
          <p className="text-sm text-slate-500">
            Monitoring PPN Keluaran, PPN Masukan, Bukti Potong PPh 23, dan kalender tenggat SPT.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label="Filter Cabang"
            value={branch}
            onChange={(e) => setBranch(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm text-slate-700 focus:ring-2 focus:ring-sky-500 focus:outline-none"
          >
            <option value="ALL">Semua 12 Cabang</option>
            {(data?.branches || []).map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>

          <input
            type="month"
            aria-label="Filter Masa Pajak"
            value={period}
            onChange={(e) => setPeriod(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm text-slate-700 focus:ring-2 focus:ring-sky-500 focus:outline-none"
          />

          <button
            type="button"
            onClick={loadData}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0B1F3A] hover:bg-[#122C52] text-white text-sm font-medium transition-colors cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm">
          {error}
        </div>
      )}

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <Link
          href="/tax/ppn-keluaran"
          className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm hover:border-sky-300 transition-colors"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase">PPN Keluaran</span>
            <div className="w-9 h-9 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center">
              <ArrowUpRight className="w-5 h-5" />
            </div>
          </div>
          <p className="text-2xl font-bold text-[#0B1F3A] mt-3 tabular-nums">
            {formatRupiah(kpi.ppnKeluaran)}
          </p>
          <p className="text-xs text-slate-500 mt-1">Otomatis dari Invoice AR ({period})</p>
        </Link>

        <Link
          href="/tax/ppn-masukan"
          className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm hover:border-emerald-300 transition-colors"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase">PPN Masukan</span>
            <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <ArrowDownLeft className="w-5 h-5" />
            </div>
          </div>
          <p className="text-2xl font-bold text-emerald-700 mt-3 tabular-nums">
            {formatRupiah(kpi.ppnMasukan)}
          </p>
          <p className="text-xs text-slate-500 mt-1">Otomatis dari Hutang Supplier AP ({period})</p>
        </Link>

        <Link
          href="/tax/spt"
          className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm hover:border-indigo-300 transition-colors"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase">Estimasi Net PPN Bayar</span>
            <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <Calculator className="w-5 h-5" />
            </div>
          </div>
          <p
            className={`text-2xl font-bold mt-3 tabular-nums ${
              kpi.estimasiNetPpn > 0 ? "text-indigo-700" : "text-emerald-700"
            }`}
          >
            {formatRupiah(Math.abs(kpi.estimasiNetPpn))}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {kpi.estimasiNetPpn > 0
              ? "Status: Kurang Bayar (Setor Kas Negara)"
              : kpi.estimasiNetPpn < 0
                ? "Status: Lebih Bayar (Kompensasi)"
                : "Status: Nihil"}
          </p>
        </Link>

        <Link
          href="/tax/pph23"
          className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm hover:border-amber-300 transition-colors"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase">Bupot PPh 23 Belum Masuk</span>
            <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
              <AlertCircle className="w-5 h-5" />
            </div>
          </div>
          <p className="text-2xl font-bold text-amber-700 mt-3 tabular-nums">
            {kpi.bupotBelumMasukCount} Dokumen
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            Nilai Kredit Pajak: {formatRupiah(kpi.bupotBelumMasukAmount)}
          </p>
        </Link>
      </div>

      {/* Quick Navigation Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Link
          href="/tax/ppn-keluaran"
          className="flex items-center justify-between px-4 py-3 rounded-xl bg-white border border-slate-200 hover:border-sky-300 text-sm font-medium text-[#0B1F3A] transition-colors"
        >
          <span className="flex items-center gap-2">
            <FileOutput className="w-4 h-4 text-sky-600" />
            Kelola Faktur Pajak Keluaran
          </span>
          <span className="text-xs text-sky-600 font-semibold">Buka</span>
        </Link>
        <Link
          href="/tax/ppn-masukan"
          className="flex items-center justify-between px-4 py-3 rounded-xl bg-white border border-slate-200 hover:border-emerald-300 text-sm font-medium text-[#0B1F3A] transition-colors"
        >
          <span className="flex items-center gap-2">
            <FileInput className="w-4 h-4 text-emerald-600" />
            Kelola Faktur Pajak Masukan
          </span>
          <span className="text-xs text-emerald-600 font-semibold">Buka</span>
        </Link>
        <Link
          href="/tax/pph23"
          className="flex items-center justify-between px-4 py-3 rounded-xl bg-white border border-slate-200 hover:border-amber-300 text-sm font-medium text-[#0B1F3A] transition-colors"
        >
          <span className="flex items-center gap-2">
            <FileCheck className="w-4 h-4 text-amber-600" />
            Monitoring Bupot PPh 23
          </span>
          <span className="text-xs text-amber-600 font-semibold">Buka</span>
        </Link>
      </div>

      {/* Chart 6 Bulan + Kalender Tenggat Pajak */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-bold text-[#0B1F3A]">PPN Keluaran vs PPN Masukan (6 Bulan)</h2>
              <p className="text-xs text-slate-500">Perbandingan pajak keluaran AR dan pajak masukan AP</p>
            </div>
          </div>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data?.chart6Months || []} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="label" tick={{ fontSize: 12, fill: "#475569" }} />
                <YAxis
                  tick={{ fontSize: 11, fill: "#64748b" }}
                  tickFormatter={(v) => (v >= 1000000 ? `${(v / 1000000).toFixed(0)}jt` : String(v))}
                />
                <Tooltip formatter={(value: number) => formatRupiah(Number(value || 0))} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="ppnKeluaran" name="PPN Keluaran" fill="#0284c7" radius={[6, 6, 0, 0]} />
                <Bar dataKey="ppnMasukan" name="PPN Masukan" fill="#10b981" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 p-5 shadow-sm flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <CalendarClock className="w-5 h-5 text-sky-600" />
              <h2 className="text-base font-bold text-[#0B1F3A]">Kalender Tenggat Pajak</h2>
            </div>
            <Link href="/tax/spt" className="text-xs font-semibold text-sky-600 hover:underline">
              Kelola SPT
            </Link>
          </div>

          <div className="space-y-3 flex-1">
            {(data?.calendarDeadlines || []).map((item) => {
              const done = item.status === "SELESAI";
              return (
                <div
                  key={item.id}
                  className={`p-3.5 rounded-xl border ${
                    done ? "bg-emerald-50/70 border-emerald-200" : "bg-slate-50 border-slate-200"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-lg text-xs font-bold bg-[#0B1F3A] text-white">
                      {item.dayLabel}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                        done
                          ? "bg-emerald-100 text-emerald-700"
                          : item.status === "SUDAH_SETOR"
                            ? "bg-sky-100 text-sky-700"
                            : "bg-amber-100 text-amber-700"
                      }`}
                    >
                      {done ? <CheckCircle2 className="w-3 h-3" /> : <Clock className="w-3 h-3" />}
                      {done ? "Sudah Lapor" : item.status === "SUDAH_SETOR" ? "Sudah Setor" : "Terjadwal"}
                    </span>
                  </div>
                  <p className="text-sm font-semibold text-slate-800 mt-2">{item.title}</p>
                  <p className="text-xs text-slate-500 mt-0.5">{item.subtitle}</p>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Tabel Monitoring Faktur Pajak & Bukti Potong PPh 23 */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-[#0B1F3A]">
              Monitoring Faktur Pajak &amp; Bukti Potong PPh 23
            </h2>
            <p className="text-xs text-slate-500">
              Invoice masa pajak {period} yang memiliki PPN atau potongan PPh 23
            </p>
          </div>
          <Link
            href="/tax/pph23"
            className="text-xs font-semibold text-sky-600 hover:underline"
          >
            Lihat Semua PPh 23
          </Link>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-slate-600 text-xs uppercase border-b border-slate-200">
              <tr>
                <th className="px-4 py-3">No. Invoice</th>
                <th className="px-4 py-3">Klien &amp; Cabang</th>
                <th className="px-4 py-3">No. Faktur Pajak</th>
                <th className="px-4 py-3 text-right">PPN</th>
                <th className="px-4 py-3 text-right">PPh 23</th>
                <th className="px-4 py-3">Status Bupot</th>
                <th className="px-4 py-3 text-center">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                    Memuat data perpajakan...
                  </td>
                </tr>
              ) : (data?.monitoringRows || []).length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                    Belum ada transaksi ber-PPN atau PPh 23 pada masa pajak {period}.
                  </td>
                </tr>
              ) : (
                (data?.monitoringRows || []).map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-medium text-[#0B1F3A] whitespace-nowrap">
                      {row.invoice_number}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-800">{row.client_name}</p>
                      <p className="text-xs text-slate-500">{row.branch_name}</p>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {row.faktur_pajak_no ? (
                        <span className="font-mono text-xs bg-slate-100 px-2 py-1 rounded text-slate-700">
                          {row.faktur_pajak_no}
                        </span>
                      ) : (
                        <span className="text-xs text-amber-600 font-medium">Belum diterbitkan</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums font-medium text-slate-700">
                      {formatRupiah(row.ppn_amount)}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums font-medium text-slate-700">
                      {row.pph23_amount > 0 ? formatRupiah(row.pph23_amount) : "-"}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {row.bupot_status === "DITERIMA" ? (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-700">
                          Diterima
                        </span>
                      ) : row.bupot_status === "BELUM_MASUK" ? (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-700">
                          Belum Masuk
                        </span>
                      ) : (
                        <span className="text-xs text-slate-400">Non-PPh 23</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-center whitespace-nowrap">
                      <a
                        href={buildWaLink(
                          row.pic_finance_phone,
                          row.client_name,
                          row.invoice_number,
                          row.tax_period,
                          row.pph23_amount
                        )}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors cursor-pointer"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        Tagih WA
                      </a>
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
