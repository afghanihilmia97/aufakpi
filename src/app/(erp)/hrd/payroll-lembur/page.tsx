"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Wallet,
  Search,
  Download,
  Building2,
  Clock,
  Award,
  Users,
} from "lucide-react";
import { YearMonthFilter, formatYearMonthLabel } from "@/components/teknisi/MonthPeriodFilter";
import { useTablePagination } from "@/hooks/useTablePagination";
import { PageSizeSelect, TablePaginationBar } from "@/components/ui/TablePagination";

interface BranchItem {
  id: string;
  code: string;
  name: string;
}

interface PayrollRow {
  id: string;
  nip: string;
  full_name: string;
  division: string;
  position: string;
  branch_name: string;
  base_salary: number;
  overtime_hours: number;
  overtime_amount: number;
  incentive_count: number;
  incentive_amount: number;
  take_home_pay: number;
}

function formatRp(val: number): string {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(val || 0);
}

export default function HrdPayrollLemburPage() {
  const now = new Date();
  const [rows, setRows] = useState<PayrollRow[]>([]);
  const [branches, setBranches] = useState<BranchItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [branch, setBranch] = useState("ALL");
  const [year, setYear] = useState(String(now.getFullYear()));
  const [month, setMonth] = useState(String(now.getMonth() + 1).padStart(2, "0"));
  const [search, setSearch] = useState("");

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const qs = new URLSearchParams();
      if (branch !== "ALL") qs.set("branch", branch);
      if (year) qs.set("year", year);
      if (month) qs.set("month", month);
      const res = await fetch(`/api/hrd/payroll-lembur?${qs.toString()}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal memuat rekap payroll & lembur");
      setRows(json.data || []);
      setBranches(json.branches || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Terjadi kesalahan");
    } finally {
      setLoading(false);
    }
  }, [branch, year, month]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (r) =>
        String(r.full_name || "").toLowerCase().includes(q) ||
        String(r.nip || "").toLowerCase().includes(q) ||
        String(r.division || "").toLowerCase().includes(q) ||
        String(r.branch_name || "").toLowerCase().includes(q)
    );
  }, [rows, search]);

  const pagination = useTablePagination(filteredRows, 20);

  const summary = useMemo(() => {
    return {
      totalEmployees: filteredRows.length,
      totalBaseSalary: filteredRows.reduce((s, r) => s + r.base_salary, 0),
      totalOvertimeAmount: filteredRows.reduce((s, r) => s + r.overtime_amount, 0),
      totalOvertimeHours: Math.round(filteredRows.reduce((s, r) => s + r.overtime_hours, 0) * 10) / 10,
      totalIncentiveAmount: filteredRows.reduce((s, r) => s + r.incentive_amount, 0),
      totalTakeHomePay: filteredRows.reduce((s, r) => s + r.take_home_pay, 0),
    };
  }, [filteredRows]);

  const periodLabel = formatYearMonthLabel(year, month) || "Semua Periode";

  const exportCsvForFinance = () => {
    const headers = [
      "Periode",
      "NIP",
      "Nama Karyawan",
      "Divisi",
      "Jabatan",
      "Cabang",
      "Gaji Pokok",
      "Jam Lembur",
      "Nominal Lembur",
      "Jumlah Insentif Service",
      "Nominal Insentif Service",
      "Estimasi Take-Home Pay",
    ];
    const dataRows = filteredRows.map((r) => [
      periodLabel,
      r.nip,
      r.full_name,
      r.division,
      r.position,
      r.branch_name,
      String(r.base_salary),
      String(r.overtime_hours),
      String(r.overtime_amount),
      String(r.incentive_count),
      String(r.incentive_amount),
      String(r.take_home_pay),
    ]);
    const csv = [headers, ...dataRows]
      .map((line) => line.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `hrd-rekap-payroll-finance-${year || "all"}-${month || "all"}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#0B1F3A] tracking-tight">
            Rekap Lembur & Payroll
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Integrasi gaji pokok karyawan, jam lembur teknisi, dan insentif service untuk serah terima ke Divisi Finance.
          </p>
        </div>

        <button
          type="button"
          onClick={exportCsvForFinance}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#132f57] cursor-pointer self-start"
        >
          <Download className="w-3.5 h-3.5" />
          Export CSV untuk Finance
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Total Gaji Pokok</span>
            <Users className="w-4 h-4 text-sky-600" />
          </div>
          <p className="text-xl font-bold text-[#0B1F3A] mt-2 tabular-nums">
            {formatRp(summary.totalBaseSalary)}
          </p>
          <p className="text-[11px] text-slate-500 mt-1 tabular-nums">
            {summary.totalEmployees} karyawan aktif
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Total Lembur</span>
            <Clock className="w-4 h-4 text-amber-600" />
          </div>
          <p className="text-xl font-bold text-amber-700 mt-2 tabular-nums">
            {formatRp(summary.totalOvertimeAmount)}
          </p>
          <p className="text-[11px] text-slate-500 mt-1 tabular-nums">
            Total {summary.totalOvertimeHours} jam ({periodLabel})
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Total Insentif Service</span>
            <Award className="w-4 h-4 text-indigo-600" />
          </div>
          <p className="text-xl font-bold text-indigo-700 mt-2 tabular-nums">
            {formatRp(summary.totalIncentiveAmount)}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            Dari modul Insentif Teknisi
          </p>
        </div>

        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-emerald-800">
            <span>Estimasi Take-Home Pay</span>
            <Wallet className="w-4 h-4 text-emerald-700" />
          </div>
          <p className="text-xl font-bold text-emerald-800 mt-2 tabular-nums">
            {formatRp(summary.totalTakeHomePay)}
          </p>
          <p className="text-[11px] text-emerald-700/80 mt-1">
            Gaji Pokok + Lembur + Insentif
          </p>
        </div>
      </div>

      {/* Table */}
      <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari karyawan / NIP / divisi..."
                className="pl-8 pr-3 py-2 rounded-xl border border-slate-300 text-xs w-52 focus:ring-2 focus:ring-sky-500 focus:outline-none"
              />
            </div>

            <div className="inline-flex items-center gap-1.5">
              <Building2 className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
              <select
                aria-label="Filter Cabang"
                value={branch}
                onChange={(e) => setBranch(e.target.value)}
                className="px-2.5 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-[#0B1F3A] cursor-pointer"
              >
                <option value="ALL">Semua Cabang</option>
                <option value="Pusat">Pusat</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.name}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>

            <YearMonthFilter
              year={year}
              month={month}
              onYearChange={setYear}
              onMonthChange={setMonth}
              idPrefix="hrd-payroll-period"
            />
          </div>

          <PageSizeSelect value={pagination.pageSize} onChange={pagination.setPageSize} id="hrd-payroll-page-size" />
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
              <tr>
                <th className="px-4 py-3 w-12">No</th>
                <th className="px-4 py-3">Karyawan</th>
                <th className="px-4 py-3">Divisi / Cabang</th>
                <th className="px-4 py-3 text-right">Gaji Pokok</th>
                <th className="px-4 py-3 text-right">Lembur (Jam & Nominal)</th>
                <th className="px-4 py-3 text-right">Insentif Service</th>
                <th className="px-4 py-3 text-right">Estimasi Take-Home Pay</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-slate-400">
                    Menghitung rekap payroll dan lembur...
                  </td>
                </tr>
              ) : pagination.paginatedItems.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                    Tidak ada karyawan aktif pada filter ini.
                  </td>
                </tr>
              ) : (
                pagination.paginatedItems.map((r, idx) => (
                  <tr key={r.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 text-slate-500 tabular-nums">
                      {pagination.startIndex + idx + 1}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-[#0B1F3A]">{r.full_name}</p>
                      <p className="text-[11px] text-slate-500">{r.nip} / {r.position}</p>
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      {r.division} / {r.branch_name}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-slate-700 whitespace-nowrap">
                      {formatRp(r.base_salary)}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums whitespace-nowrap">
                      <p className="font-semibold text-amber-700">{formatRp(r.overtime_amount)}</p>
                      <p className="text-[11px] text-slate-500">{r.overtime_hours} jam</p>
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums whitespace-nowrap">
                      <p className="font-semibold text-indigo-700">{formatRp(r.incentive_amount)}</p>
                      <p className="text-[11px] text-slate-500">{r.incentive_count} tugas</p>
                    </td>
                    <td className="px-4 py-3 text-right font-bold text-emerald-700 tabular-nums whitespace-nowrap">
                      {formatRp(r.take_home_pay)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <TablePaginationBar
          currentPage={pagination.currentPage}
          totalPages={pagination.totalPages}
          totalItems={pagination.totalItems}
          startIndex={pagination.startIndex}
          endIndex={pagination.endIndex}
          pageSize={pagination.pageSize}
          onPageChange={pagination.setCurrentPage}
        />
      </div>
    </div>
  );
}
