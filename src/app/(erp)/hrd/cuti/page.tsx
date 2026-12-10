"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  CalendarClock,
  Plus,
  Search,
  Download,
  CheckCircle2,
  XCircle,
  Trash2,
  X,
  Building2,
  Paperclip,
  Upload,
} from "lucide-react";
import { YearMonthFilter } from "@/components/teknisi/MonthPeriodFilter";
import { useTablePagination } from "@/hooks/useTablePagination";
import { PageSizeSelect, TablePaginationBar } from "@/components/ui/TablePagination";
import { CentralizedLeaveHrdPanel } from "@/components/hrd/CentralizedLeaveHrdPanel";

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

interface LeaveRow {
  id: string;
  employee_id: string | null;
  employee_name: string;
  division: string | null;
  branch_name: string;
  leave_type: string;
  start_date: string;
  end_date: string;
  total_days: number;
  reason: string | null;
  status: string;
  attachment_url: string | null;
  created_at: string;
}

const LEAVE_TYPES = [
  { value: "CUTI_TAHUNAN", label: "Cuti Tahunan" },
  { value: "IZIN", label: "Izin" },
  { value: "SAKIT", label: "Sakit" },
  { value: "CUTI_KHUSUS", label: "Cuti Khusus" },
];

function calcDays(start: string, end: string): number {
  if (!start || !end) return 1;
  const s = new Date(`${start}T00:00:00Z`).getTime();
  const e = new Date(`${end}T00:00:00Z`).getTime();
  if (Number.isNaN(s) || Number.isNaN(e) || e < s) return 1;
  return Math.floor((e - s) / 86400000) + 1;
}

function labelLeaveType(val: string): string {
  return LEAVE_TYPES.find((t) => t.value === val)?.label || val;
}

export default function HrdCutiPage() {
  const [rows, setRows] = useState<LeaveRow[]>([]);
  const [employees, setEmployees] = useState<EmployeeOption[]>([]);
  const [branches, setBranches] = useState<BranchItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [actionId, setActionId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [branch, setBranch] = useState("ALL");
  const [status, setStatus] = useState("ALL");
  const [year, setYear] = useState("");
  const [month, setMonth] = useState("");
  const [search, setSearch] = useState("");

  const today = new Date().toISOString().slice(0, 10);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    employee_id: "",
    employee_name: "",
    division: "",
    branch_name: "Pusat",
    leave_type: "CUTI_TAHUNAN",
    start_date: today,
    end_date: today,
    reason: "",
    attachment_url: "",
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
      const res = await fetch(`/api/hrd/cuti?${qs.toString()}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal memuat data cuti");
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
        String(r.reason || "").toLowerCase().includes(q)
    );
  }, [rows, search]);

  const pagination = useTablePagination(filteredRows, 20);

  const summary = useMemo(() => {
    const pending = filteredRows.filter((r) => r.status === "MENUNGGU").length;
    const approved = filteredRows.filter((r) => r.status === "DISETUJUI").length;
    const rejected = filteredRows.filter((r) => r.status === "DITOLAK").length;
    const totalDays = filteredRows
      .filter((r) => r.status === "DISETUJUI")
      .reduce((s, r) => s + Number(r.total_days || 0), 0);
    return { pending, approved, rejected, totalDays };
  }, [filteredRows]);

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

  const handleUploadAttachment = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError("");
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/upload", { method: "POST", body: fd });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal mengunggah lampiran");
      setForm((prev) => ({ ...prev, attachment_url: json.url || "" }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload gagal");
    } finally {
      setUploading(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const totalDays = calcDays(form.start_date, form.end_date);
      const res = await fetch("/api/hrd/cuti", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, total_days: totalDays }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal membuat pengajuan cuti");
      setModalOpen(false);
      setNotice("Pengajuan cuti/izin berhasil dibuat.");
      await fetchData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menyimpan");
    } finally {
      setSaving(false);
    }
  };

  const handleDecision = async (id: string, nextStatus: "DISETUJUI" | "DITOLAK") => {
    setActionId(id);
    setError("");
    setNotice("");
    try {
      const res = await fetch("/api/hrd/cuti", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, status: nextStatus }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal memperbarui status");
      setNotice(
        nextStatus === "DISETUJUI"
          ? "Pengajuan berhasil disetujui."
          : "Pengajuan berhasil ditolak."
      );
      await fetchData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memperbarui");
    } finally {
      setActionId(null);
    }
  };

  const handleDelete = async (r: LeaveRow) => {
    if (!confirm(`Hapus pengajuan cuti ${r.employee_name}?`)) return;
    try {
      const res = await fetch(`/api/hrd/cuti?id=${encodeURIComponent(r.id)}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Gagal menghapus pengajuan");
      setNotice("Pengajuan dihapus.");
      await fetchData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menghapus");
    }
  };

  const exportCsv = () => {
    const headers = ["Karyawan", "Divisi", "Cabang", "Jenis", "Mulai", "Selesai", "Hari", "Alasan", "Status"];
    const dataRows = filteredRows.map((r) => [
      r.employee_name,
      r.division || "-",
      r.branch_name,
      labelLeaveType(r.leave_type),
      r.start_date,
      r.end_date,
      String(r.total_days),
      r.reason || "",
      r.status,
    ]);
    const csv = [headers, ...dataRows]
      .map((line) => line.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `hrd-cuti-izin-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const computedDays = calcDays(form.start_date, form.end_date);

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#0B1F3A] tracking-tight">
            Pengajuan Cuti & Izin
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Kelola pengajuan cuti tahunan, izin, sakit, dan lampiran surat dokter dengan persetujuan cepat.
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
            onClick={() => {
              setForm({
                employee_id: "",
                employee_name: "",
                division: "",
                branch_name: "Pusat",
                leave_type: "CUTI_TAHUNAN",
                start_date: today,
                end_date: today,
                reason: "",
                attachment_url: "",
              });
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#132f57] cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Buat Pengajuan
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

      {/* Panel Pengajuan Cuti Terpusat Seluruh Divisi (Approval 3 Tahap) */}
      <CentralizedLeaveHrdPanel />

      {/* Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-amber-200 bg-amber-50/40 p-4 shadow-sm">
          <p className="text-xs font-semibold text-amber-800">Menunggu Approval</p>
          <p className="text-2xl font-bold text-amber-700 mt-1 tabular-nums">{summary.pending}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-semibold text-slate-500">Disetujui</p>
          <p className="text-2xl font-bold text-emerald-700 mt-1 tabular-nums">{summary.approved}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-semibold text-slate-500">Ditolak</p>
          <p className="text-2xl font-bold text-rose-700 mt-1 tabular-nums">{summary.rejected}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-semibold text-slate-500">Total Hari Disetujui</p>
          <p className="text-2xl font-bold text-[#0B1F3A] mt-1 tabular-nums">{summary.totalDays} hr</p>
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
                placeholder="Cari karyawan / alasan..."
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
              <option value="MENUNGGU">Menunggu</option>
              <option value="DISETUJUI">Disetujui</option>
              <option value="DITOLAK">Ditolak</option>
            </select>

            <YearMonthFilter
              year={year}
              month={month}
              onYearChange={setYear}
              onMonthChange={setMonth}
              idPrefix="hrd-cuti-period"
            />
          </div>

          <PageSizeSelect value={pagination.pageSize} onChange={pagination.setPageSize} id="hrd-cuti-page-size" />
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
              <tr>
                <th className="px-4 py-3 w-12">No</th>
                <th className="px-4 py-3">Karyawan</th>
                <th className="px-4 py-3">Divisi / Cabang</th>
                <th className="px-4 py-3">Jenis</th>
                <th className="px-4 py-3">Periode</th>
                <th className="px-4 py-3 text-center">Hari</th>
                <th className="px-4 py-3">Alasan & Lampiran</th>
                <th className="px-4 py-3 text-center">Status</th>
                <th className="px-4 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={9} className="px-4 py-10 text-center text-slate-400">
                    Memuat data pengajuan cuti...
                  </td>
                </tr>
              ) : pagination.paginatedItems.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-10 text-center text-slate-500">
                    Belum ada pengajuan cuti atau izin pada filter ini.
                  </td>
                </tr>
              ) : (
                pagination.paginatedItems.map((r, idx) => (
                  <tr key={r.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 text-slate-500 tabular-nums">
                      {pagination.startIndex + idx + 1}
                    </td>
                    <td className="px-4 py-3 font-semibold text-[#0B1F3A]">{r.employee_name}</td>
                    <td className="px-4 py-3 text-slate-600">
                      {r.division || "-"} / {r.branch_name}
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-700">
                      {labelLeaveType(r.leave_type)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap tabular-nums text-slate-600">
                      {r.start_date} s/d {r.end_date}
                    </td>
                    <td className="px-4 py-3 text-center font-bold text-[#0B1F3A] tabular-nums">
                      {r.total_days} hr
                    </td>
                    <td className="px-4 py-3 text-slate-600 max-w-[220px]">
                      <p className="truncate" title={r.reason || ""}>
                        {r.reason || "-"}
                      </p>
                      {r.attachment_url && (
                        <a
                          href={r.attachment_url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-700 hover:underline mt-0.5"
                        >
                          <Paperclip className="w-3 h-3" /> Lihat Lampiran
                        </a>
                      )}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span
                        className={`px-2 py-0.5 rounded-full font-semibold ${
                          r.status === "DISETUJUI"
                            ? "bg-emerald-100 text-emerald-800"
                            : r.status === "DITOLAK"
                              ? "bg-rose-100 text-rose-800"
                              : "bg-amber-100 text-amber-800"
                        }`}
                      >
                        {r.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        {r.status === "MENUNGGU" && (
                          <>
                            <button
                              type="button"
                              disabled={actionId === r.id}
                              onClick={() => handleDecision(r.id, "DISETUJUI")}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-600 text-white font-semibold hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                            >
                              <CheckCircle2 className="w-3 h-3" />
                              Setujui
                            </button>
                            <button
                              type="button"
                              disabled={actionId === r.id}
                              onClick={() => handleDecision(r.id, "DITOLAK")}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-600 text-white font-semibold hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
                            >
                              <XCircle className="w-3 h-3" />
                              Tolak
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDelete(r)}
                          aria-label="Hapus pengajuan"
                          className="p-1.5 rounded-lg text-slate-500 hover:bg-rose-50 hover:text-rose-700 cursor-pointer"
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

      {/* Modal Buat Pengajuan */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-lg">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <CalendarClock className="w-4 h-4 text-[#0B1F3A]" />
                <h2 className="text-base font-bold text-[#0B1F3A]">
                  Buat Pengajuan Cuti / Izin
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

              <div className="grid grid-cols-2 gap-3">
                <div className="col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">Jenis Pengajuan</label>
                  <select
                    value={form.leave_type}
                    onChange={(e) => setForm({ ...form, leave_type: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white cursor-pointer"
                  >
                    {LEAVE_TYPES.map((t) => (
                      <option key={t.value} value={t.value}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Tanggal Mulai</label>
                  <input
                    type="date"
                    required
                    value={form.start_date}
                    onChange={(e) => setForm({ ...form, start_date: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Tanggal Selesai</label>
                  <input
                    type="date"
                    required
                    min={form.start_date}
                    value={form.end_date}
                    onChange={(e) => setForm({ ...form, end_date: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
              </div>

              <div className="rounded-xl bg-sky-50 border border-sky-200 px-3 py-2 text-sky-800 font-semibold tabular-nums">
                Durasi otomatis: {computedDays} hari kerja/kalender
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Alasan</label>
                <textarea
                  rows={2}
                  value={form.reason}
                  onChange={(e) => setForm({ ...form, reason: e.target.value })}
                  placeholder="Tuliskan keterangan cuti / izin..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Lampiran Surat Dokter / Bukti (Opsional)
                </label>
                <label className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 cursor-pointer font-semibold text-slate-700">
                  <Upload className="w-3.5 h-3.5" />
                  {uploading ? "Mengunggah..." : form.attachment_url ? "Ganti Lampiran" : "Pilih File"}
                  <input type="file" onChange={handleUploadAttachment} className="hidden" />
                </label>
                {form.attachment_url && (
                  <p className="text-[11px] text-emerald-700 mt-1">
                    Lampiran terunggah siap disimpan.
                  </p>
                )}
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
                  disabled={saving || uploading}
                  className="px-4 py-2 rounded-xl bg-[#0B1F3A] text-white font-semibold hover:bg-[#132f57] disabled:opacity-50 cursor-pointer"
                >
                  {saving ? "Menyimpan..." : "Kirim Pengajuan"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
