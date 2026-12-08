"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Award,
  Plus,
  Search,
  Download,
  Pencil,
  Trash2,
  X,
  Building2,
} from "lucide-react";
import { YearMonthFilter } from "@/components/teknisi/MonthPeriodFilter";
import { useTablePagination } from "@/hooks/useTablePagination";
import { PageSizeSelect, TablePaginationBar } from "@/components/ui/TablePagination";

interface BranchItem {
  id: string;
  code: string;
  name: string;
}

interface EmployeeOption {
  id: string;
  full_name: string;
  division: string;
  branch_name: string;
}

interface EvalRow {
  id: string;
  employee_id: string | null;
  employee_name: string;
  division: string | null;
  branch_name: string;
  eval_period: string;
  attendance_score: number;
  performance_score: number;
  attitude_score: number;
  total_score: number;
  grade: string;
  notes: string | null;
  evaluator_name: string | null;
}

function calcGrade(score: number): string {
  if (score >= 85) return "A";
  if (score >= 75) return "B";
  if (score >= 60) return "C";
  return "D";
}

const GRADE_BADGE: Record<string, string> = {
  A: "bg-emerald-100 text-emerald-800",
  B: "bg-sky-100 text-sky-800",
  C: "bg-amber-100 text-amber-800",
  D: "bg-rose-100 text-rose-800",
};

export default function HrdEvaluasiPage() {
  const defaultPeriod = new Date().toISOString().slice(0, 7);
  const [rows, setRows] = useState<EvalRow[]>([]);
  const [employees, setEmployees] = useState<EmployeeOption[]>([]);
  const [branches, setBranches] = useState<BranchItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [branch, setBranch] = useState("ALL");
  const [year, setYear] = useState("");
  const [month, setMonth] = useState("");
  const [search, setSearch] = useState("");

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    id: "",
    employee_id: "",
    employee_name: "",
    division: "",
    branch_name: "Pusat",
    eval_period: defaultPeriod,
    attendance_score: "85",
    performance_score: "85",
    attitude_score: "85",
    notes: "",
  });

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const qs = new URLSearchParams();
      if (branch !== "ALL") qs.set("branch", branch);
      if (year) qs.set("year", year);
      if (month) qs.set("month", month);
      const res = await fetch(`/api/hrd/evaluasi?${qs.toString()}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal memuat data evaluasi KPI");
      setRows(json.data || []);
      setEmployees(json.employees || []);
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
        String(r.employee_name || "").toLowerCase().includes(q) ||
        String(r.division || "").toLowerCase().includes(q) ||
        String(r.branch_name || "").toLowerCase().includes(q) ||
        String(r.eval_period || "").toLowerCase().includes(q) ||
        String(r.grade || "").toLowerCase().includes(q)
    );
  }, [rows, search]);

  const pagination = useTablePagination(filteredRows, 20);

  const summary = useMemo(() => {
    const total = filteredRows.length;
    const avg =
      total > 0
        ? Math.round((filteredRows.reduce((s, r) => s + Number(r.total_score || 0), 0) / total) * 10) / 10
        : 0;
    const gradeA = filteredRows.filter((r) => r.grade === "A").length;
    const gradeB = filteredRows.filter((r) => r.grade === "B").length;
    const needCoaching = filteredRows.filter((r) => r.grade === "C" || r.grade === "D").length;
    return { total, avg, gradeA, gradeB, needCoaching };
  }, [filteredRows]);

  const openCreate = () => {
    setForm({
      id: "",
      employee_id: "",
      employee_name: "",
      division: "",
      branch_name: "Pusat",
      eval_period: defaultPeriod,
      attendance_score: "85",
      performance_score: "85",
      attitude_score: "85",
      notes: "",
    });
    setModalOpen(true);
  };

  const openEdit = (r: EvalRow) => {
    setForm({
      id: r.id,
      employee_id: r.employee_id || "",
      employee_name: r.employee_name,
      division: r.division || "",
      branch_name: r.branch_name,
      eval_period: r.eval_period,
      attendance_score: String(r.attendance_score),
      performance_score: String(r.performance_score),
      attitude_score: String(r.attitude_score),
      notes: r.notes || "",
    });
    setModalOpen(true);
  };

  const handleSelectEmployee = (empId: string) => {
    const emp = employees.find((e) => e.id === empId);
    if (!emp) {
      setForm({ ...form, employee_id: "", employee_name: "" });
      return;
    }
    setForm({
      ...form,
      employee_id: emp.id,
      employee_name: emp.full_name,
      division: emp.division,
      branch_name: emp.branch_name,
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const method = form.id ? "PATCH" : "POST";
      const res = await fetch("/api/hrd/evaluasi", {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          attendance_score: Number(form.attendance_score || 0),
          performance_score: Number(form.performance_score || 0),
          attitude_score: Number(form.attitude_score || 0),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal menyimpan evaluasi KPI");
      setModalOpen(false);
      setNotice(form.id ? "Evaluasi KPI berhasil diperbarui." : "Evaluasi KPI berhasil disimpan.");
      await fetchData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menyimpan");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (r: EvalRow) => {
    if (!confirm(`Hapus evaluasi KPI ${r.employee_name} periode ${r.eval_period}?`)) return;
    try {
      const res = await fetch(`/api/hrd/evaluasi?id=${encodeURIComponent(r.id)}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Gagal menghapus evaluasi");
      setNotice("Evaluasi KPI dihapus.");
      await fetchData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menghapus");
    }
  };

  const exportCsv = () => {
    const headers = [
      "Periode",
      "Karyawan",
      "Divisi",
      "Cabang",
      "Skor Kehadiran",
      "Skor Performa",
      "Skor Sikap",
      "Total Skor",
      "Grade",
      "Evaluator",
      "Catatan",
    ];
    const dataRows = filteredRows.map((r) => [
      r.eval_period,
      r.employee_name,
      r.division || "-",
      r.branch_name,
      String(r.attendance_score),
      String(r.performance_score),
      String(r.attitude_score),
      String(r.total_score),
      r.grade,
      r.evaluator_name || "-",
      r.notes || "",
    ]);
    const csv = [headers, ...dataRows]
      .map((line) => line.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `hrd-evaluasi-kpi-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const previewScore =
    Math.round(
      ((Number(form.attendance_score || 0) +
        Number(form.performance_score || 0) +
        Number(form.attitude_score || 0)) /
        3) *
        100
    ) / 100;
  const previewGrade = calcGrade(previewScore);

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#0B1F3A] tracking-tight">
            Evaluasi & KPI Karyawan
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Penilaian bulanan Kehadiran, Performa, dan Sikap (0 sampai 100) dengan perhitungan Grade otomatis.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={exportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#132f57] cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Input Evaluasi KPI
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          {notice}
        </div>
      )}

      {/* Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-semibold text-slate-500">Rata-rata Skor KPI</p>
          <p className="text-2xl font-bold text-[#0B1F3A] mt-1 tabular-nums">{summary.avg}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-semibold text-slate-500">Grade A (&ge; 85)</p>
          <p className="text-2xl font-bold text-emerald-700 mt-1 tabular-nums">{summary.gradeA}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-semibold text-slate-500">Grade B (75 - 84)</p>
          <p className="text-2xl font-bold text-sky-700 mt-1 tabular-nums">{summary.gradeB}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-semibold text-slate-500">Perlu Pembinaan (C / D)</p>
          <p className="text-2xl font-bold text-amber-700 mt-1 tabular-nums">{summary.needCoaching}</p>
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
                placeholder="Cari karyawan / grade..."
                className="pl-8 pr-3 py-2 rounded-xl border border-slate-300 text-xs w-48 focus:ring-2 focus:ring-sky-500 focus:outline-none"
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
              idPrefix="hrd-eval-period"
            />
          </div>

          <PageSizeSelect value={pagination.pageSize} onChange={pagination.setPageSize} id="hrd-eval-page-size" />
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
              <tr>
                <th className="px-4 py-3 w-12">No</th>
                <th className="px-4 py-3">Periode</th>
                <th className="px-4 py-3">Karyawan</th>
                <th className="px-4 py-3">Divisi / Cabang</th>
                <th className="px-4 py-3 text-center">Kehadiran</th>
                <th className="px-4 py-3 text-center">Performa</th>
                <th className="px-4 py-3 text-center">Sikap</th>
                <th className="px-4 py-3 text-center">Total</th>
                <th className="px-4 py-3 text-center">Grade</th>
                <th className="px-4 py-3">Catatan</th>
                <th className="px-4 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={11} className="px-4 py-10 text-center text-slate-400">
                    Memuat data evaluasi KPI...
                  </td>
                </tr>
              ) : pagination.paginatedItems.length === 0 ? (
                <tr>
                  <td colSpan={11} className="px-4 py-10 text-center text-slate-500">
                    Belum ada evaluasi KPI pada filter ini.
                  </td>
                </tr>
              ) : (
                pagination.paginatedItems.map((r, idx) => (
                  <tr key={r.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 text-slate-500 tabular-nums">
                      {pagination.startIndex + idx + 1}
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-700 tabular-nums whitespace-nowrap">
                      {r.eval_period}
                    </td>
                    <td className="px-4 py-3 font-semibold text-[#0B1F3A]">{r.employee_name}</td>
                    <td className="px-4 py-3 text-slate-600">
                      {r.division || "-"} / {r.branch_name}
                    </td>
                    <td className="px-4 py-3 text-center tabular-nums">{r.attendance_score}</td>
                    <td className="px-4 py-3 text-center tabular-nums">{r.performance_score}</td>
                    <td className="px-4 py-3 text-center tabular-nums">{r.attitude_score}</td>
                    <td className="px-4 py-3 text-center font-bold text-[#0B1F3A] tabular-nums">
                      {Number(r.total_score).toFixed(1)}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span
                        className={`px-2.5 py-0.5 rounded-full font-bold ${
                          GRADE_BADGE[r.grade] || "bg-slate-100 text-slate-700"
                        }`}
                      >
                        {r.grade}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-600 max-w-[180px] truncate" title={r.notes || ""}>
                      {r.notes || "-"}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEdit(r)}
                          aria-label="Edit evaluasi"
                          className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 hover:text-sky-700 cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(r)}
                          aria-label="Hapus evaluasi"
                          className="p-1.5 rounded-lg text-slate-600 hover:bg-rose-50 hover:text-rose-700 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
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

      {/* Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-lg">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <Award className="w-4 h-4 text-[#0B1F3A]" />
                <h2 className="text-base font-bold text-[#0B1F3A]">
                  {form.id ? "Edit Evaluasi KPI" : "Input Evaluasi KPI Karyawan"}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Tutup"
                className="p-1 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-5 space-y-4 text-xs">
              {!form.id && (
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Karyawan <span className="text-rose-600">*</span>
                  </label>
                  <select
                    required
                    value={form.employee_id}
                    onChange={(e) => handleSelectEmployee(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white cursor-pointer"
                  >
                    <option value="">-- Pilih Karyawan Aktif --</option>
                    {employees.map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        {emp.full_name} ({emp.division} / {emp.branch_name})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Periode Evaluasi (YYYY-MM)
                </label>
                <input
                  type="month"
                  required
                  disabled={Boolean(form.id)}
                  value={form.eval_period}
                  onChange={(e) => setForm({ ...form, eval_period: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 disabled:bg-slate-100"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Kehadiran (0-100)</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    required
                    value={form.attendance_score}
                    onChange={(e) => setForm({ ...form, attendance_score: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Performa (0-100)</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    required
                    value={form.performance_score}
                    onChange={(e) => setForm({ ...form, performance_score: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Sikap (0-100)</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    required
                    value={form.attitude_score}
                    onChange={(e) => setForm({ ...form, attitude_score: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 tabular-nums"
                  />
                </div>
              </div>

              <div className="rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2.5 flex items-center justify-between">
                <span className="font-semibold text-slate-700">
                  Skor Rata-rata Otomatis:{" "}
                  <strong className="text-[#0B1F3A] tabular-nums">{previewScore.toFixed(1)}</strong>
                </span>
                <span
                  className={`px-2.5 py-0.5 rounded-full font-bold ${
                    GRADE_BADGE[previewGrade] || "bg-slate-200 text-slate-700"
                  }`}
                >
                  Grade {previewGrade}
                </span>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Catatan Evaluasi</label>
                <textarea
                  rows={2}
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  placeholder="Masukan / target perbaikan bulan berikutnya..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-xl bg-[#0B1F3A] text-white font-semibold hover:bg-[#132f57] disabled:opacity-50 cursor-pointer"
                >
                  {saving ? "Menyimpan..." : "Simpan Evaluasi"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
