"use client";

import React, { Suspense, useMemo, useState } from "react";
import { Target, MousePointerClick, Percent, Award, Database, Share2, Repeat, Search } from "lucide-react";
import { formatPeriodSuffix, formatYearMonthLabel } from "@/components/teknisi/MonthPeriodFilter";
import { RegionalHeader, formatRupiahRegional } from "@/components/regional/RegionalHeader";
import { PageSizeSelect, TablePaginationBar } from "@/components/ui/TablePagination";
import { useTablePagination } from "@/hooks/useTablePagination";
import { useRegionalDashboard } from "@/hooks/useRegionalDashboard";

function RegionalSalesMarketingContent() {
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

  const [search, setSearch] = useState("");
  const kpi = data?.kpi;
  const periodLabel = formatYearMonthLabel(year, month);

  const filteredSales = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = data?.salesPerformance || [];
    if (!q) return list;
    return list.filter((s) => `${s.name} ${s.salesCode}`.toLowerCase().includes(q));
  }, [data?.salesPerformance, search]);

  const pagination = useTablePagination(filteredSales, 20);

  function handleExportCsv() {
    const header = ["No", "Kode Sales", "Nama Sales", "All Leads", "Prospek", "Non-Prospek", "Closing Sewa", "Closing Jual", "Total Closing", "Prospek Rate (%)", "Closing Rate (%)"];
    const lines = [
      header.join(","),
      ...filteredSales.map((s, idx) =>
        [idx + 1, s.salesCode, `"${s.name.replace(/"/g, '""')}"`, s.allLeads, s.prospek, s.nonProspek, s.closingSewa, s.closingJual, s.totalClosing, s.prospekRate, s.closingRate].join(",")
      ),
    ];
    const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `sales-marketing-${activeRegional.toLowerCase().replace(/\s+/g, "-")}-${formatPeriodSuffix(year, month)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      <RegionalHeader
        title={`Sales & Marketing — ${activeRegional}`}
        subtitle={`Pencapaian leads, CPC iklan, rasio konversi, sumber closing, dan performa per Sales (${periodLabel}).`}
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
        canExport={filteredSales.length > 0}
      />

      {error && <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm">{error}</div>}

      {/* 4 Kartu KPI */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase">Total All Leads</span>
            <Target className="w-5 h-5 text-sky-600" aria-hidden="true" />
          </div>
          <p className="text-2xl font-extrabold text-[#0B1F3A] mt-2 tabular-nums">
            {loading ? "..." : (kpi?.allLeads ?? 0).toLocaleString("id-ID")}
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            Prospek: <strong className="text-emerald-700">{kpi?.prospek ?? 0}</strong> | Non-Prospek: <strong>{kpi?.nonProspek ?? 0}</strong>
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase">CPC All Iklan</span>
            <MousePointerClick className="w-5 h-5 text-amber-600" aria-hidden="true" />
          </div>
          <p className="text-2xl font-extrabold text-amber-700 mt-2 tabular-nums">
            {loading ? "..." : formatRupiahRegional(kpi?.cpcAllIklan ?? 0)}
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            Klik: {(kpi?.totalAdsClicks ?? 0).toLocaleString("id-ID")} | Biaya: {formatRupiahRegional(kpi?.pengeluaranAds ?? 0)}
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase">Rasio Konversi</span>
            <Percent className="w-5 h-5 text-purple-600" aria-hidden="true" />
          </div>
          <p className="text-2xl font-extrabold text-purple-700 mt-2 tabular-nums">
            {loading ? "..." : `${kpi?.closingRate ?? 0}%`}
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            Prospek Rate: <strong className="text-[#0B1F3A]">{kpi?.prospekRate ?? 0}%</strong> | Closing Rate: <strong className="text-purple-700">{kpi?.closingRate ?? 0}%</strong>
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-emerald-200 p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-emerald-800 uppercase">All Closing (Sewa &amp; Jual)</span>
            <Award className="w-5 h-5 text-emerald-600" aria-hidden="true" />
          </div>
          <p className="text-2xl font-extrabold text-emerald-700 mt-2 tabular-nums">
            {loading ? "..." : `${kpi?.allClosing ?? 0} Unit`}
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            Sewa: <strong className="text-sky-700">{kpi?.closingSewa ?? 0}</strong> | Jual: <strong className="text-emerald-700">{kpi?.closingJual ?? 0}</strong>
          </p>
        </div>
      </div>

      {/* 3 Kartu Sumber Closing */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="flex items-center justify-between p-4 rounded-2xl bg-sky-50 border border-sky-200">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-sky-600 text-white flex items-center justify-center"><Database className="w-5 h-5" aria-hidden="true" /></div>
            <div>
              <p className="text-xs font-bold text-sky-900">Closing Database</p>
              <p className="text-[11px] text-sky-700">Unit bersumber dari Database</p>
            </div>
          </div>
          <span className="text-xl font-extrabold text-sky-900 tabular-nums">{kpi?.closingDatabase ?? 0}</span>
        </div>

        <div className="flex items-center justify-between p-4 rounded-2xl bg-indigo-50 border border-indigo-200">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center"><Share2 className="w-5 h-5" aria-hidden="true" /></div>
            <div>
              <p className="text-xs font-bold text-indigo-900">Closing Sosmed</p>
              <p className="text-[11px] text-indigo-700">IG / FB / TikTok / Meta</p>
            </div>
          </div>
          <span className="text-xl font-extrabold text-indigo-900 tabular-nums">{kpi?.closingSosmed ?? 0}</span>
        </div>

        <div className="flex items-center justify-between p-4 rounded-2xl bg-emerald-50 border border-emerald-200">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center"><Repeat className="w-5 h-5" aria-hidden="true" /></div>
            <div>
              <p className="text-xs font-bold text-emerald-900">Jumlah Repeat Order</p>
              <p className="text-[11px] text-emerald-700">Order ulang klien existing</p>
            </div>
          </div>
          <span className="text-xl font-extrabold text-emerald-900 tabular-nums">{kpi?.repeatOrder ?? 0}</span>
        </div>
      </div>

      {/* Tabel Performa per Sales */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[200px] max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" aria-hidden="true" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama atau kode Sales..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border text-xs"
            />
          </div>
          <PageSizeSelect id="reg-sales-pagesize" value={pagination.pageSize} onChange={pagination.setPageSize} />
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left whitespace-nowrap">
            <thead className="bg-[#0B1F3A] text-white">
              <tr>
                <th className="p-2.5">No</th>
                <th className="p-2.5">Nama Sales</th>
                <th className="p-2.5 text-right">All Leads</th>
                <th className="p-2.5 text-right">Prospek</th>
                <th className="p-2.5 text-right">Closing Sewa</th>
                <th className="p-2.5 text-right">Closing Jual</th>
                <th className="p-2.5 text-right">Total Closing</th>
                <th className="p-2.5 text-right">Prospek Rate</th>
                <th className="p-2.5 text-right">Closing Rate</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={9} className="p-6 text-center text-slate-500">Memuat performa Sales...</td></tr>
              ) : pagination.paginatedItems.length === 0 ? (
                <tr><td colSpan={9} className="p-6 text-center text-slate-500">Belum ada data Sales pada {activeRegional}.</td></tr>
              ) : (
                pagination.paginatedItems.map((s, idx) => (
                  <tr key={s.id} className="border-b hover:bg-slate-50/70">
                    <td className="p-2.5">{pagination.startIndex + idx + 1}</td>
                    <td className="p-2.5">
                      <span className="font-bold text-[#0B1F3A]">{s.name}</span>
                      <span className="ml-1.5 text-[10px] font-mono text-slate-500">{s.salesCode}</span>
                    </td>
                    <td className="p-2.5 text-right tabular-nums">{s.allLeads}</td>
                    <td className="p-2.5 text-right tabular-nums font-semibold text-emerald-700">{s.prospek}</td>
                    <td className="p-2.5 text-right tabular-nums text-sky-700 font-semibold">{s.closingSewa}</td>
                    <td className="p-2.5 text-right tabular-nums text-emerald-700 font-semibold">{s.closingJual}</td>
                    <td className="p-2.5 text-right tabular-nums font-extrabold text-[#0B1F3A]">{s.totalClosing}</td>
                    <td className="p-2.5 text-right tabular-nums">{s.prospekRate}%</td>
                    <td className="p-2.5 text-right tabular-nums font-bold text-purple-700">{s.closingRate}%</td>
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

export default function RegionalSalesMarketingPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-sm text-slate-500">Memuat Sales &amp; Marketing Regional...</div>}>
      <RegionalSalesMarketingContent />
    </Suspense>
  );
}

