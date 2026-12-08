"use client";

import React, { Suspense } from "react";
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
import { Wallet, TrendingUp, ArrowDownCircle, AlertOctagon } from "lucide-react";
import { formatPeriodSuffix, formatYearMonthLabel } from "@/components/teknisi/MonthPeriodFilter";
import { RegionalHeader, formatRupiahRegional } from "@/components/regional/RegionalHeader";
import { PageSizeSelect, TablePaginationBar } from "@/components/ui/TablePagination";
import { useTablePagination } from "@/hooks/useTablePagination";
import { useRegionalDashboard } from "@/hooks/useRegionalDashboard";

function RegionalKeuanganContent() {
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

  const rows = data?.financeByBranch || [];
  const pagination = useTablePagination(rows, 20);
  const kpi = data?.kpi;
  const periodLabel = formatYearMonthLabel(year, month);

  function handleExportCsv() {
    const header = ["No", "Cabang", "Kode", "Omset", "Cash-In AR", "Pengeluaran Finance", "Claim Ops", "Total Pengeluaran", "Laba Rugi", "Margin (%)", "Piutang Macet"];
    const lines = [
      header.join(","),
      ...rows.map((r, i) =>
        [i + 1, r.branch, r.code, r.omset, r.cashIn, r.pengeluaranFin, r.pengeluaranClaim, r.totalPengeluaran, r.labaRugi, r.marginPersen, r.piutangMacet].join(",")
      ),
    ];
    const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `keuangan-${activeRegional.toLowerCase().replace(/\s+/g, "-")}-${formatPeriodSuffix(year, month)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      <RegionalHeader
        title={`Keuangan & Omset — ${activeRegional}`}
        subtitle={`Rekap omset, cash-in AR, pengeluaran, laba rugi, dan piutang macet per cabang (${periodLabel}).`}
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
        canExport={rows.length > 0}
      />

      {error && <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm">{error}</div>}

      {/* 4 Kartu KPI */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase">Omset</span>
            <Wallet className="w-5 h-5 text-sky-600" aria-hidden="true" />
          </div>
          <p className="text-2xl font-extrabold text-[#0B1F3A] mt-2 tabular-nums">
            {loading ? "..." : formatRupiahRegional(kpi?.omset ?? 0)}
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            Cash-In AR: {formatRupiahRegional(kpi?.cashInAr ?? 0)}
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-emerald-200 p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-emerald-800 uppercase">Laba Rugi &amp; Margin</span>
            <TrendingUp className="w-5 h-5 text-emerald-600" aria-hidden="true" />
          </div>
          <p className={`text-2xl font-extrabold mt-2 tabular-nums ${(kpi?.labaRugi ?? 0) >= 0 ? "text-emerald-700" : "text-rose-700"}`}>
            {loading ? "..." : formatRupiahRegional(kpi?.labaRugi ?? 0)}
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            Margin Bersih: <strong className="text-[#0B1F3A]">{kpi?.marginPersen ?? 0}%</strong>
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-amber-200 p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-amber-800 uppercase">Total Pengeluaran</span>
            <ArrowDownCircle className="w-5 h-5 text-amber-600" aria-hidden="true" />
          </div>
          <p className="text-2xl font-extrabold text-amber-700 mt-2 tabular-nums">
            {loading ? "..." : formatRupiahRegional(kpi?.totalPengeluaran ?? 0)}
          </p>
          <p className="text-[11px] text-slate-500 mt-1 tabular-nums">
            Fin: {formatRupiahRegional(kpi?.pengeluaranFin ?? 0)} | Claim: {formatRupiahRegional(kpi?.pengeluaranClaim ?? 0)} | Iklan: {formatRupiahRegional(kpi?.pengeluaranAds ?? 0)}
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-rose-200 p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-rose-700 uppercase">Piutang Macet</span>
            <AlertOctagon className="w-5 h-5 text-rose-600" aria-hidden="true" />
          </div>
          <p className="text-2xl font-extrabold text-rose-700 mt-2 tabular-nums">
            {loading ? "..." : formatRupiahRegional(kpi?.piutangMacet ?? 0)}
          </p>
          <p className="text-xs text-slate-500 mt-1">{kpi?.piutangMacetCount ?? 0} invoice lewat jatuh tempo</p>
        </div>
      </div>

      {/* Grafik Omset vs Pengeluaran per Cabang */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
        <h2 className="text-base font-bold text-[#0B1F3A] mb-1">Perbandingan Omset vs Pengeluaran per Cabang</h2>
        <p className="text-xs text-slate-500 mb-4">Performa finansial cabang di {activeRegional} ({periodLabel})</p>
        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={rows} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="branch" tick={{ fontSize: 11, fill: "#334155" }} />
              <YAxis tick={{ fontSize: 11, fill: "#64748b" }} tickFormatter={(v) => (v >= 1000000 ? `${(v / 1000000).toFixed(0)}jt` : String(v))} />
              <Tooltip formatter={(val: number) => formatRupiahRegional(Number(val || 0))} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey="omset" name="Omset" fill="#0284C7" radius={[6, 6, 0, 0]} />
              <Bar dataKey="totalPengeluaran" name="Pengeluaran" fill="#F59E0B" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Tabel Rincian Keuangan per Cabang */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-[#0B1F3A]">Rincian Keuangan per Cabang ({rows.length} Cabang)</h2>
          <PageSizeSelect id="reg-keu-pagesize" value={pagination.pageSize} onChange={pagination.setPageSize} />
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left whitespace-nowrap">
            <thead className="bg-[#0B1F3A] text-white">
              <tr>
                <th className="p-2.5">No</th>
                <th className="p-2.5">Cabang</th>
                <th className="p-2.5 text-right">Omset</th>
                <th className="p-2.5 text-right">Cash-In AR</th>
                <th className="p-2.5 text-right">Pengeluaran</th>
                <th className="p-2.5 text-right">Laba Rugi</th>
                <th className="p-2.5 text-right">Margin</th>
                <th className="p-2.5 text-right">Piutang Macet</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={8} className="p-6 text-center text-slate-500">Memuat rincian keuangan...</td></tr>
              ) : pagination.paginatedItems.length === 0 ? (
                <tr><td colSpan={8} className="p-6 text-center text-slate-500">Belum ada data cabang.</td></tr>
              ) : (
                pagination.paginatedItems.map((r, idx) => (
                  <tr key={r.branch} className="border-b hover:bg-slate-50/70">
                    <td className="p-2.5">{pagination.startIndex + idx + 1}</td>
                    <td className="p-2.5 font-bold text-[#0B1F3A]">{r.branch} <span className="text-[10px] font-mono text-slate-500">({r.code})</span></td>
                    <td className="p-2.5 text-right tabular-nums font-semibold">{formatRupiahRegional(r.omset)}</td>
                    <td className="p-2.5 text-right tabular-nums text-emerald-700">{formatRupiahRegional(r.cashIn)}</td>
                    <td className="p-2.5 text-right tabular-nums text-amber-700">{formatRupiahRegional(r.totalPengeluaran)}</td>
                    <td className={`p-2.5 text-right tabular-nums font-bold ${r.labaRugi >= 0 ? "text-emerald-700" : "text-rose-700"}`}>
                      {formatRupiahRegional(r.labaRugi)}
                    </td>
                    <td className="p-2.5 text-right tabular-nums font-semibold">{r.marginPersen}%</td>
                    <td className="p-2.5 text-right tabular-nums font-semibold text-rose-700">
                      {formatRupiahRegional(r.piutangMacet)} {r.piutangMacetCount > 0 ? `(${r.piutangMacetCount})` : ""}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        {!loading && (
          <TablePaginationBar
            currentPage={pagination.currentPage}
            totalPages={pagination.totalPages}
            totalItems={pagination.totalItems}
            startIndex={pagination.startIndex}
            endIndex={pagination.endIndex}
            pageSize={pagination.pageSize}
            onPageChange={pagination.setCurrentPage}
            className="px-0 pb-0"
          />
        )}
      </div>
    </div>
  );
}

export default function RegionalKeuanganPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-sm text-slate-500">Memuat Keuangan Regional...</div>}>
      <RegionalKeuanganContent />
    </Suspense>
  );
}

