"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  UserCheck,
  Plus,
  Search,
  Download,
  Trash2,
  X,
  Building2,
  Pencil,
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

interface AttendanceRow {
  id: string;
  employee_id: string | null;
  employee_name: string;
  division: string | null;
  branch_name: string;
  attendance_date: string;
  check_in: string | null;
  check_out: string | null;
  status: string;
  notes: string | null;
}

const STATUS_OPTIONS = ["HADIR", "IZIN", "SAKIT", "CUTI", "ALPHA", "DINAS_LUAR"];

const STATUS_BADGE: Record<string, string> = {
  HADIR: "bg-emerald-100 text-emerald-800",
  DINAS_LUAR: "bg-sky-100 text-sky-800",
  IZIN: "bg-amber-100 text-amber-800",
  SAKIT: "bg-orange-100 text-orange-800",
  CUTI: "bg-indigo-100 text-indigo-800",
  ALPHA: "bg-rose-100 text-rose-800",
};

export default function HrdAbsensiPage() {
  const [rows, setRows] = useState<AttendanceRow[]>([]);
  const [employees, setEmployees] = useState<EmployeeOption[]>([]);
  const [branches, setBranches] = useState<BranchItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [branch, setBranch] = useState("ALL");
  const [status, setStatus] = useState("ALL");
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
    attendance_date: new Date().toISOString().slice(0, 10),
    check_in: "08:00",
    check_out: "17:00",
    status: "HADIR",
    notes: "",
  });

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const qs = new URLSearchParams();
      if (branch !== "ALL") qs.set("branch", branch);
      if (status !== "ALL") qs.set("status", status);
      if (year) qs.set("year", year);
      if (month) qs.set("month", month);
      const res = await fetch(`/api/hrd/absensi?${qs.toString()}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal memuat data absensi");
      setRows(json.data || []);
      setEmployees(json.employees || []);
      setBranches(json.branches || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Terjadi kesalahan");
    } finally {
      setLoading(false);
    }
  }, [branch, status, year, month]);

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
        String(r.notes || "").toLowerCase().includes(q)
    );
  }, [rows, search]);

  const pagination = useTablePagination(filteredRows, 20);

  const summary = useMemo(() => {
    const hadir = filteredRows.filter((r) => r.status === "HADIR" || r.status === "DINAS_LUAR").length;
    const izinSakit = filteredRows.filter((r) => r.status === "IZIN" || r.status === "SAKIT").length;
    const cuti = filteredRows.filter((r) => r.status === "CUTI").length;
    const alpha = filteredRows.filter((r) => r.status === "ALPHA").length;
    return { total: filteredRows.length, hadir, izinSakit, cuti, alpha };
  }, [filteredRows]);

  const openCreate = () => {
    setForm({
      id: "",
      employee_id: "",
      employee_name: "",
      division: "",
      branch_name: "Pusat",
      attendance_date: new Date().toISOString().slice(0, 10),
      check_in: "08:00",
      check_out: "17:00",
      status: "HADIR",
      notes: "",
    });
    setModalOpen(true);
  };

  const openEdit = (r: AttendanceRow) => {
    setForm({
      id: r.id,
      employee_id: r.employee_id || "",
      employee_name: r.employee_name,
      division: r.division || "",
      branch_name: r.branch_name,
      attendance_date: String(r.attendance_date).slice(0, 10),
      check_in: r.check_in || "",
      check_out: r.check_out || "",
      status: r.status,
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
      const res = await fetch("/api/hrd/absensi", {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal menyimpan absensi");
      setModalOpen(false);
      setNotice(form.id ? "Data absensi berhasil diperbarui." : "Absensi berhasil dicatat.");
      await fetchData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menyimpan");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (r: AttendanceRow) => {
    if (!confirm(`Hapus catatan absensi ${r.employee_name} pada ${r.attendance_date}?`)) return;
    try {
      const res = await fetch(`/api/hrd/absensi?id=${encodeURIComponent(r.id)}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Gagal menghapus catatan absensi");
      setNotice("Catatan absensi dihapus.");
      await fetchData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menghapus");
    }
  };

  const exportCsv = () => {
    const headers = ["Tanggal", "Nama Karyawan", "Divisi", "Cabang", "Masuk", "Pulang", "Status", "Catatan"];
    const dataRows = filteredRows.map((r) => [
      r.attendance_date,
      r.employee_name,
      r.division || "-",
      r.branch_name,
      r.check_in || "-",
      r.check_out || "-",
      r.status,
      r.notes || "",
    ]);
    const csv = [headers, ...dataRows]
      .map((line) => line.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `hrd-absensi-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#0B1F3A] tracking-tight">
            Absensi & Kehadiran
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Pencatatan kehadiran harian dan rekap bulanan karyawan seluruh cabang.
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
            Catat Absensi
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
          <p className="text-xs font-semibold text-slate-500">Hadir / Dinas Luar</p>
          <p className="text-2xl font-bold text-emerald-700 mt-1 tabular-nums">{summary.hadir}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-semibold text-slate-500">Izin / Sakit</p>
          <p className="text-2xl font-bold text-amber-700 mt-1 tabular-nums">{summary.izinSakit}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-semibold text-slate-500">Cuti</p>
          <p className="text-2xl font-bold text-indigo-700 mt-1 tabular-nums">{summary.cuti}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-semibold text-slate-500">Alpha</p>
          <p className="text-2xl font-bold text-rose-700 mt-1 tabular-nums">{summary.alpha}</p>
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
                placeholder="Cari karyawan / catatan..."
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

            <select
              aria-label="Filter Status"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className="px-2.5 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-[#0B1F3A] cursor-pointer"
            >
              <option value="ALL">Semua Status</option>
              {STATUS_OPTIONS.map((s) => (
                <option key={s} value={s}>
                  {s.replace("_", " ")}
                </option>
              ))}
            </select>

            <YearMonthFilter
              year={year}
              month={month}
              onYearChange={setYear}
              onMonthChange={setMonth}
              idPrefix="hrd-absensi-period"
            />
          </div>

          <PageSizeSelect value={pagination.pageSize} onChange={pagination.setPageSize} id="hrd-att-page-size" />
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
              <tr>
                <th className="px-4 py-3 w-12">No</th>
                <th className="px-4 py-3">Tanggal</th>
                <th className="px-4 py-3">Karyawan</th>
                <th className="px-4 py-3">Divisi / Cabang</th>
                <th className="px-4 py-3 text-center">Jam Masuk</th>
                <th className="px-4 py-3 text-center">Jam Pulang</th>
                <th className="px-4 py-3 text-center">Status</th>
                <th className="px-4 py-3">Catatan</th>
                <th className="px-4 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={9} className="px-4 py-10 text-center text-slate-400">
                    Memuat data absensi...
                  </td>
                </tr>
              ) : pagination.paginatedItems.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-10 text-center text-slate-500">
                    Belum ada data absensi pada filter ini.
                  </td>
                </tr>
              ) : (
                pagination.paginatedItems.map((r, idx) => (
                  <tr key={r.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 text-slate-500 tabular-nums">
                      {pagination.startIndex + idx + 1}
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-700 whitespace-nowrap tabular-nums">
                      {r.attendance_date}
                    </td>
                    <td className="px-4 py-3 font-semibold text-[#0B1F3A]">{r.employee_name}</td>
                    <td className="px-4 py-3 text-slate-600">
                      {r.division || "-"} / {r.branch_name}
                    </td>
                    <td className="px-4 py-3 text-center tabular-nums text-slate-700">
                      {r.check_in || "-"}
                    </td>
                    <td className="px-4 py-3 text-center tabular-nums text-slate-700">
                      {r.check_out || "-"}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span
                        className={`px-2 py-0.5 rounded-full font-semibold ${
                          STATUS_BADGE[r.status] || "bg-slate-100 text-slate-700"
                        }`}
                      >
                        {r.status.replace("_", " ")}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-600 max-w-[200px] truncate">
                      {r.notes || "-"}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEdit(r)}
                          aria-label="Edit absensi"
                          className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 hover:text-sky-700 cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(r)}
                          aria-label="Hapus absensi"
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
                <UserCheck className="w-4 h-4 text-[#0B1F3A]" />
                <h2 className="text-base font-bold text-[#0B1F3A]">
                  {form.id ? "Edit Catatan Absensi" : "Catat Absensi Karyawan"}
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
                    Pilih Karyawan <span className="text-rose-600">*</span>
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

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Tanggal</label>
                  <input
                    type="date"
                    required
                    value={form.attendance_date}
                    onChange={(e) => setForm({ ...form, attendance_date: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Status</label>
                  <select
                    value={form.status}
                    onChange={(e) => setForm({ ...form, status: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white cursor-pointer"
                  >
                    {STATUS_OPTIONS.map((s) => (
                      <option key={s} value={s}>
                        {s.replace("_", " ")}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Jam Masuk</label>
                  <input
                    type="time"
                    value={form.check_in}
                    onChange={(e) => setForm({ ...form, check_in: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Jam Pulang</label>
                  <input
                    type="time"
                    value={form.check_out}
                    onChange={(e) => setForm({ ...form, check_out: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Catatan</label>
                <textarea
                  rows={2}
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  placeholder="Opsional..."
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
                  {saving ? "Menyimpan..." : "Simpan Absensi"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
