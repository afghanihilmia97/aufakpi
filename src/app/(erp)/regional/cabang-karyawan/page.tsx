"use client";

import React, { Suspense, useMemo, useState } from "react";
import { Building2, Users, HardHat, Briefcase, Search } from "lucide-react";
import { formatPeriodSuffix, formatYearMonthLabel } from "@/components/teknisi/MonthPeriodFilter";
import { RegionalHeader } from "@/components/regional/RegionalHeader";
import { PageSizeSelect, TablePaginationBar } from "@/components/ui/TablePagination";
import { useTablePagination } from "@/hooks/useTablePagination";
import { useRegionalDashboard } from "@/hooks/useRegionalDashboard";

function RegionalCabangKaryawanContent() {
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
  const [branchFilter, setBranchFilter] = useState("ALL");
  const kpi = data?.kpi;
  const periodLabel = formatYearMonthLabel(year, month);

  const branchSummary = data?.branchSummary || [];
  const branchPagination = useTablePagination(branchSummary, 20);

  const filteredEmployees = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (data?.employees || []).filter((e) => {
      if (branchFilter !== "ALL" && !e.branch_name.toLowerCase().includes(branchFilter.toLowerCase())) {
        return false;
      }
      if (!q) return true;
      return `${e.name} ${e.roleLabel} ${e.division} ${e.branch_name}`.toLowerCase().includes(q);
    });
  }, [data?.employees, search, branchFilter]);
  const empPagination = useTablePagination(filteredEmployees, 20);

  function handleExportCsv() {
    const header = ["No", "Nama Karyawan", "Role / Jabatan", "Divisi", "Cabang / Wilayah", "Status"];
    const lines = [
      header.join(","),
      ...filteredEmployees.map((e, i) =>
        [i + 1, `"${e.name.replace(/"/g, '""')}"`, e.roleLabel, e.division, `"${e.branch_name.replace(/"/g, '""')}"`, e.is_active ? "Aktif" : "Nonaktif"].join(",")
      ),
    ];
    const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `karyawan-${activeRegional.toLowerCase().replace(/\s+/g, "-")}-${formatPeriodSuffix(year, month)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      <RegionalHeader
        title={`Cabang & Karyawan — ${activeRegional}`}
        subtitle={`Daftar cabang aktif dan direktori seluruh karyawan pada wilayah ${activeRegional} (${periodLabel}).`}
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
        canExport={filteredEmployees.length > 0}
      />

      {error && <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm">{error}</div>}

      {/* 4 Kartu KPI */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase">Cabang Aktif</span>
            <Building2 className="w-5 h-5 text-sky-600" aria-hidden="true" />
          </div>
          <p className="text-2xl font-extrabold text-[#0B1F3A] mt-2 tabular-nums">
            {loading ? "..." : `${kpi?.activeBranches ?? 0} Cabang`}
          </p>
          <p className="text-xs text-slate-500 mt-1">Dari total {kpi?.totalBranches ?? 0} cabang di {activeRegional}</p>
        </div>

        <div className="bg-white rounded-2xl border border-indigo-200 p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-indigo-800 uppercase">Total Karyawan Aktif</span>
            <Users className="w-5 h-5 text-indigo-600" aria-hidden="true" />
          </div>
          <p className="text-2xl font-extrabold text-indigo-700 mt-2 tabular-nums">
            {loading ? "..." : `${kpi?.totalKaryawan ?? 0} Orang`}
          </p>
          <p className="text-xs text-slate-500 mt-1">Gabungan lintas divisi di {activeRegional}</p>
        </div>

        <div className="bg-white rounded-2xl border border-emerald-200 p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-emerald-800 uppercase">Tim Teknisi</span>
            <HardHat className="w-5 h-5 text-emerald-600" aria-hidden="true" />
          </div>
          <p className="text-2xl font-extrabold text-emerald-700 mt-2 tabular-nums">
            {loading ? "..." : `${kpi?.activeTechs ?? 0} Orang`}
          </p>
          <p className="text-xs text-slate-500 mt-1">Teknisi lapangan aktif per cabang</p>
        </div>

        <div className="bg-white rounded-2xl border border-amber-200 p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-amber-800 uppercase">Sales, Marketing &amp; Staff</span>
            <Briefcase className="w-5 h-5 text-amber-600" aria-hidden="true" />
          </div>
          <p className="text-2xl font-extrabold text-amber-700 mt-2 tabular-nums">
            {loading ? "..." : `${(kpi?.activeSales ?? 0) + (kpi?.activeMarketings ?? 0) + (kpi?.activeOtherStaff ?? 0)} Orang`}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Sales: {kpi?.activeSales ?? 0} | Mkt: {kpi?.activeMarketings ?? 0} | Lainnya: {kpi?.activeOtherStaff ?? 0}
          </p>
        </div>
      </div>

      {/* Daftar Cabang di Regional */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-[#0B1F3A]">Daftar Cabang {activeRegional} ({branchSummary.length})</h2>
          <PageSizeSelect id="reg-cabang-pagesize" value={branchPagination.pageSize} onChange={branchPagination.setPageSize} />
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left whitespace-nowrap">
            <thead className="bg-[#0B1F3A] text-white">
              <tr>
                <th className="p-2.5">No</th>
                <th className="p-2.5">Kode</th>
                <th className="p-2.5">Nama Cabang</th>
                <th className="p-2.5">PIC Cabang</th>
                <th className="p-2.5 text-right">Mesin Sewa</th>
                <th className="p-2.5 text-right">Karyawan Cabang</th>
                <th className="p-2.5 text-center">Status</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={7} className="p-6 text-center text-slate-500">Memuat daftar cabang...</td></tr>
              ) : branchPagination.paginatedItems.map((b, idx) => (
                <tr key={b.id} className="border-b hover:bg-slate-50/70">
                  <td className="p-2.5">{branchPagination.startIndex + idx + 1}</td>
                  <td className="p-2.5 font-mono font-bold text-[#0B1F3A]">{b.code}</td>
                  <td className="p-2.5 font-semibold text-[#0B1F3A]">{b.name}</td>
                  <td className="p-2.5">{b.pic}</td>
                  <td className="p-2.5 text-right tabular-nums font-bold">{b.totalMesin} <span className="text-[10px] font-normal text-slate-500">(BW {b.bw} / C {b.color})</span></td>
                  <td className="p-2.5 text-right tabular-nums font-semibold">{b.totalKaryawan}</td>
                  <td className="p-2.5 text-center">
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${b.is_active ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-800"}`}>
                      {b.is_active ? "Aktif" : "Nonaktif"}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!loading && (
          <TablePaginationBar
            currentPage={branchPagination.currentPage}
            totalPages={branchPagination.totalPages}
            totalItems={branchPagination.totalItems}
            startIndex={branchPagination.startIndex}
            endIndex={branchPagination.endIndex}
            pageSize={branchPagination.pageSize}
            onPageChange={branchPagination.setCurrentPage}
            className="px-0 pb-0"
          />
        )}
      </div>

      {/* Direktori Seluruh Karyawan Regional */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[200px] max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" aria-hidden="true" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama karyawan, divisi, role..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border text-xs"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter cabang karyawan"
              value={branchFilter}
              onChange={(e) => setBranchFilter(e.target.value)}
              className="px-3 py-2 rounded-xl border text-xs bg-white font-semibold cursor-pointer"
            >
              <option value="ALL">Semua Cabang / Wilayah</option>
              {(data?.branches || []).map((b) => (
                <option key={b.id} value={b.name}>{b.name} ({b.code})</option>
              ))}
            </select>
            <PageSizeSelect id="reg-emp-pagesize" value={empPagination.pageSize} onChange={empPagination.setPageSize} />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left whitespace-nowrap">
            <thead className="bg-[#0B1F3A] text-white">
              <tr>
                <th className="p-2.5">No</th>
                <th className="p-2.5">Nama Karyawan</th>
                <th className="p-2.5">Role / Jabatan</th>
                <th className="p-2.5">Divisi</th>
                <th className="p-2.5">Cabang / Wilayah</th>
                <th className="p-2.5 text-center">Status</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={6} className="p-6 text-center text-slate-500">Memuat direktori karyawan...</td></tr>
              ) : empPagination.paginatedItems.length === 0 ? (
                <tr><td colSpan={6} className="p-6 text-center text-slate-500">Tidak ada karyawan sesuai filter.</td></tr>
              ) : (
                empPagination.paginatedItems.map((e, idx) => (
                  <tr key={e.id} className="border-b hover:bg-slate-50/70">
                    <td className="p-2.5">{empPagination.startIndex + idx + 1}</td>
                    <td className="p-2.5 font-bold text-[#0B1F3A]">{e.name}</td>
                    <td className="p-2.5">{e.roleLabel}</td>
                    <td className="p-2.5">
                      <span className="px-2 py-0.5 rounded-full bg-slate-100 text-[#0B1F3A] text-[10px] font-bold">
                        {e.division}
                      </span>
                    </td>
                    <td className="p-2.5">{e.branch_name}</td>
                    <td className="p-2.5 text-center">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${e.is_active ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-800"}`}>
                        {e.is_active ? "Aktif" : "Nonaktif"}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        {!loading && (
          <TablePaginationBar
            currentPage={empPagination.currentPage}
            totalPages={empPagination.totalPages}
            totalItems={empPagination.totalItems}
            startIndex={empPagination.startIndex}
            endIndex={empPagination.endIndex}
            pageSize={empPagination.pageSize}
            onPageChange={empPagination.setCurrentPage}
            className="px-0 pb-0"
          />
        )}
      </div>
    </div>
  );
}

export default function RegionalCabangKaryawanPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-sm text-slate-500">Memuat Cabang &amp; Karyawan Regional...</div>}>
      <RegionalCabangKaryawanContent />
    </Suspense>
  );
}

