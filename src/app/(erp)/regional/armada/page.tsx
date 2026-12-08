"use client";

import React, { Suspense, useMemo, useState } from "react";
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
import { Printer, Truck, ClipboardCheck, PhoneCall, Search } from "lucide-react";
import { formatPeriodSuffix, formatYearMonthLabel } from "@/components/teknisi/MonthPeriodFilter";
import { RegionalHeader } from "@/components/regional/RegionalHeader";
import { PageSizeSelect, TablePaginationBar } from "@/components/ui/TablePagination";
import { useTablePagination } from "@/hooks/useTablePagination";
import { useRegionalDashboard } from "@/hooks/useRegionalDashboard";

function RegionalArmadaContent() {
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

  const [searchWithdrawal, setSearchWithdrawal] = useState("");
  const kpi = data?.kpi;
  const periodLabel = formatYearMonthLabel(year, month);
  const armadaRows = data?.armadaByBranch || [];
  const armadaPagination = useTablePagination(armadaRows, 20);

  const filteredWithdrawals = useMemo(() => {
    const q = searchWithdrawal.trim().toLowerCase();
    const list = data?.recentWithdrawals || [];
    if (!q) return list;
    return list.filter((w) =>
      `${w.sn} ${w.machine_type} ${w.client_pt} ${w.branch_name} ${w.reason}`.toLowerCase().includes(q)
    );
  }, [data?.recentWithdrawals, searchWithdrawal]);
  const withdrawalPagination = useTablePagination(filteredWithdrawals, 20);

  function handleExportCsv() {
    const header = ["No", "Cabang", "Kode", "Total Mesin Sewa", "Sewa BW", "Sewa Color", "Tarik Mesin", "Service Call", "SC Aktif", "Laporan Service", "Laporan PM"];
    const lines = [
      header.join(","),
      ...armadaRows.map((r, i) =>
        [i + 1, r.branch, r.code, r.totalMesin, r.bw, r.color, r.tarikMesin, r.serviceCalls, r.openServiceCalls, r.laporanService, r.laporanPm].join(",")
      ),
    ];
    const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `armada-teknisi-${activeRegional.toLowerCase().replace(/\s+/g, "-")}-${formatPeriodSuffix(year, month)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      <RegionalHeader
        title={`Armada & Teknisi — ${activeRegional}`}
        subtitle={`Rekap armada mesin sewa, penarikan mesin, service call, dan laporan service/PM (${periodLabel}).`}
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
        canExport={armadaRows.length > 0}
      />

      {error && <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm">{error}</div>}

      {/* 4 Kartu KPI */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase">Total Mesin Sewa</span>
            <Printer className="w-5 h-5 text-sky-600" aria-hidden="true" />
          </div>
          <p className="text-2xl font-extrabold text-[#0B1F3A] mt-2 tabular-nums">
            {loading ? "..." : `${(kpi?.totalMesinSewa ?? 0).toLocaleString("id-ID")} Unit`}
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            BW: <strong>{kpi?.totalBw ?? 0}</strong> | Color: <strong className="text-sky-700">{kpi?.totalColor ?? 0}</strong>
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-rose-200 p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-rose-700 uppercase">Jumlah Tarik Mesin</span>
            <Truck className="w-5 h-5 text-rose-600" aria-hidden="true" />
          </div>
          <p className="text-2xl font-extrabold text-rose-700 mt-2 tabular-nums">
            {loading ? "..." : `${kpi?.tarikMesin ?? 0} Unit`}
          </p>
          <p className="text-xs text-slate-500 mt-1">Periode {periodLabel}</p>
        </div>

        <div className="bg-white rounded-2xl border border-indigo-200 p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-indigo-800 uppercase">Laporan Service &amp; PM</span>
            <ClipboardCheck className="w-5 h-5 text-indigo-600" aria-hidden="true" />
          </div>
          <p className="text-2xl font-extrabold text-indigo-700 mt-2 tabular-nums">
            {loading ? "..." : (kpi?.laporanService ?? 0) + (kpi?.laporanPm ?? 0)}
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            Service: <strong>{kpi?.laporanService ?? 0}</strong> | PM: <strong>{kpi?.laporanPm ?? 0}</strong>
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-amber-200 p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-amber-800 uppercase">Service Call Aktif</span>
            <PhoneCall className="w-5 h-5 text-amber-600" aria-hidden="true" />
          </div>
          <p className="text-2xl font-extrabold text-amber-700 mt-2 tabular-nums">
            {loading ? "..." : kpi?.openServiceCalls ?? 0}
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            Total tiket masuk: {kpi?.totalServiceCalls ?? 0}
          </p>
        </div>
      </div>

      {/* Grafik Mesin Sewa per Cabang */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
        <h2 className="text-base font-bold text-[#0B1F3A] mb-1">Jumlah Mesin Sewa per Cabang ({activeRegional})</h2>
        <p className="text-xs text-slate-500 mb-4">Komposisi BW &amp; Color per cabang pada periode {periodLabel}</p>
        <div className="h-72 w-full">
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
        </div>
      </div>

      {/* Tabel Rekap Operasional per Cabang */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-[#0B1F3A]">Rekap Armada &amp; Layanan per Cabang</h2>
          <PageSizeSelect id="reg-armada-pagesize" value={armadaPagination.pageSize} onChange={armadaPagination.setPageSize} />
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left whitespace-nowrap">
            <thead className="bg-[#0B1F3A] text-white">
              <tr>
                <th className="p-2.5">No</th>
                <th className="p-2.5">Cabang</th>
                <th className="p-2.5 text-right">Mesin Sewa</th>
                <th className="p-2.5 text-right">BW</th>
                <th className="p-2.5 text-right">Color</th>
                <th className="p-2.5 text-right">Tarik Mesin</th>
                <th className="p-2.5 text-right">Service Call (Aktif)</th>
                <th className="p-2.5 text-right">Lap. Service</th>
                <th className="p-2.5 text-right">Lap. PM</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={9} className="p-6 text-center text-slate-500">Memuat data cabang...</td></tr>
              ) : armadaPagination.paginatedItems.map((r, idx) => (
                <tr key={r.branch} className="border-b hover:bg-slate-50/70">
                  <td className="p-2.5">{armadaPagination.startIndex + idx + 1}</td>
                  <td className="p-2.5 font-bold text-[#0B1F3A]">{r.branch} <span className="text-[10px] font-mono text-slate-500">({r.code})</span></td>
                  <td className="p-2.5 text-right tabular-nums font-bold">{r.totalMesin}</td>
                  <td className="p-2.5 text-right tabular-nums">{r.bw}</td>
                  <td className="p-2.5 text-right tabular-nums text-sky-700 font-semibold">{r.color}</td>
                  <td className="p-2.5 text-right tabular-nums text-rose-700 font-semibold">{r.tarikMesin}</td>
                  <td className="p-2.5 text-right tabular-nums">{r.serviceCalls} <span className="text-amber-700">({r.openServiceCalls})</span></td>
                  <td className="p-2.5 text-right tabular-nums">{r.laporanService}</td>
                  <td className="p-2.5 text-right tabular-nums">{r.laporanPm}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!loading && (
          <TablePaginationBar
            currentPage={armadaPagination.currentPage}
            totalPages={armadaPagination.totalPages}
            totalItems={armadaPagination.totalItems}
            startIndex={armadaPagination.startIndex}
            endIndex={armadaPagination.endIndex}
            pageSize={armadaPagination.pageSize}
            onPageChange={armadaPagination.setCurrentPage}
            className="px-0 pb-0"
          />
        )}
      </div>

      {/* Daftar Tarik Mesin Terbaru (Read-Only) */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-[#0B1F3A]">Daftar Unit Tarik Mesin ({filteredWithdrawals.length})</h2>
            <p className="text-xs text-slate-500">Riwayat penarikan mesin read-only pada {activeRegional}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" aria-hidden="true" />
              <input
                type="text"
                value={searchWithdrawal}
                onChange={(e) => setSearchWithdrawal(e.target.value)}
                placeholder="Cari SN, klien, cabang..."
                className="pl-9 pr-3 py-2 rounded-xl border text-xs w-56"
              />
            </div>
            <PageSizeSelect id="reg-tarik-pagesize" value={withdrawalPagination.pageSize} onChange={withdrawalPagination.setPageSize} />
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left whitespace-nowrap">
            <thead className="bg-[#0B1F3A] text-white">
              <tr>
                <th className="p-2.5">No</th>
                <th className="p-2.5">Tgl Tarik</th>
                <th className="p-2.5">SN</th>
                <th className="p-2.5">Tipe Mesin</th>
                <th className="p-2.5">Klien / PT</th>
                <th className="p-2.5">Cabang</th>
                <th className="p-2.5">Alasan</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={7} className="p-6 text-center text-slate-500">Memuat data tarik mesin...</td></tr>
              ) : withdrawalPagination.paginatedItems.length === 0 ? (
                <tr><td colSpan={7} className="p-6 text-center text-slate-500">Tidak ada data tarik mesin pada periode ini.</td></tr>
              ) : (
                withdrawalPagination.paginatedItems.map((w, idx) => (
                  <tr key={w.id} className="border-b hover:bg-slate-50/70">
                    <td className="p-2.5">{withdrawalPagination.startIndex + idx + 1}</td>
                    <td className="p-2.5 font-semibold">{w.withdrawal_date}</td>
                    <td className="p-2.5 font-mono font-bold text-[#0B1F3A]">{w.sn}</td>
                    <td className="p-2.5">{w.machine_type}</td>
                    <td className="p-2.5 font-semibold">{w.client_pt}</td>
                    <td className="p-2.5">{w.branch_name}</td>
                    <td className="p-2.5 whitespace-normal max-w-[260px] text-slate-600">{w.reason}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        {!loading && (
          <TablePaginationBar
            currentPage={withdrawalPagination.currentPage}
            totalPages={withdrawalPagination.totalPages}
            totalItems={withdrawalPagination.totalItems}
            startIndex={withdrawalPagination.startIndex}
            endIndex={withdrawalPagination.endIndex}
            pageSize={withdrawalPagination.pageSize}
            onPageChange={withdrawalPagination.setCurrentPage}
            className="px-0 pb-0"
          />
        )}
      </div>
    </div>
  );
}

export default function RegionalArmadaPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-sm text-slate-500">Memuat Armada &amp; Teknisi Regional...</div>}>
      <RegionalArmadaContent />
    </Suspense>
  );
}

