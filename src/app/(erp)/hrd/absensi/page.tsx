"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  UserCheck,
  Clock,
  FileText,
  UserX,
  Plus,
  Search,
  Download,
  FileSpreadsheet,
  Trash2,
  X,
  Building2,
  Pencil,
  ExternalLink,
  MapPin,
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
  user_id: string | null;
  employee_id: string | null;
  employee_name: string;
  employee_role: string | null;
  division: string | null;
  branch_name: string;
  attendance_date: string;
  work_mode: string | null;
  check_in: string | null;
  check_in_photo_url: string | null;
  check_in_lat: number | null;
  check_in_lng: number | null;
  check_out: string | null;
  check_out_photo_url: string | null;
  check_out_lat: number | null;
  check_out_lng: number | null;
  late_minutes: number | null;
  early_leave_minutes: number | null;
  status: string;
  source: string | null;
  notes: string | null;
}

const STATUS_OPTIONS = ["HADIR", "TERLAMBAT", "DINAS_LUAR", "IZIN", "SAKIT", "CUTI", "ALPHA"];

const STATUS_BADGE: Record<string, string> = {
  HADIR: "bg-emerald-100 text-emerald-800 border-emerald-200",
  TERLAMBAT: "bg-amber-100 text-amber-800 border-amber-200",
  DINAS_LUAR: "bg-sky-100 text-sky-800 border-sky-200",
  IZIN: "bg-yellow-100 text-yellow-800 border-yellow-200",
  SAKIT: "bg-orange-100 text-orange-800 border-orange-200",
  CUTI: "bg-indigo-100 text-indigo-800 border-indigo-200",
  ALPHA: "bg-rose-100 text-rose-800 border-rose-200",
};

export default function HrdAbsensiPage() {
  const [rows, setRows] = useState<AttendanceRow[]>([]);
  const [employees, setEmployees] = useState<EmployeeOption[]>([]);
  const [branches, setBranches] = useState<BranchItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [exportingXlsx, setExportingXlsx] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [branch, setBranch] = useState("ALL");
  const [division, setDivision] = useState("ALL");
  const [status, setStatus] = useState("ALL");
  const [year, setYear] = useState("");
  const [month, setMonth] = useState("");
  const [search, setSearch] = useState("");

  const [previewPhoto, setPreviewPhoto] = useState<{ url: string; title: string } | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    id: "",
    employee_id: "",
    employee_name: "",
    division: "",
    branch_name: "Pusat",
    attendance_date: new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10),
    check_in: "08:00",
    check_out: "17:00",
    work_mode: "KANTOR",
    status: "HADIR",
    notes: "",
  });

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const qs = new URLSearchParams();
      if (branch !== "ALL") qs.set("branch", branch);
      if (division !== "ALL") qs.set("division", division);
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
  }, [branch, division, status, year, month]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const divisionOptions = useMemo(() => {
    const set = new Set<string>();
    rows.forEach((r) => {
      if (r.division) set.add(r.division);
    });
    employees.forEach((e) => {
      if (e.division) set.add(e.division);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [rows, employees]);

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
    const hadirDinas = filteredRows.filter(
      (r) => r.status === "HADIR" || r.status === "DINAS_LUAR"
    ).length;
    const terlambat = filteredRows.filter((r) => r.status === "TERLAMBAT").length;
    const izinSakitCuti = filteredRows.filter(
      (r) => r.status === "IZIN" || r.status === "SAKIT" || r.status === "CUTI"
    ).length;
    const alpha = filteredRows.filter((r) => r.status === "ALPHA").length;
    return { total: filteredRows.length, hadirDinas, terlambat, izinSakitCuti, alpha };
  }, [filteredRows]);

  const openCreate = () => {
    setForm({
      id: "",
      employee_id: "",
      employee_name: "",
      division: "",
      branch_name: "Pusat",
      attendance_date: new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10),
      check_in: "08:00",
      check_out: "17:00",
      work_mode: "KANTOR",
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
      work_mode: r.work_mode || "KANTOR",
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
      setNotice(form.id ? "Data absensi berhasil diperbarui." : "Absensi manual HRD berhasil dicatat.");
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
    const headers = [
      "Tanggal",
      "Nama Karyawan",
      "Divisi",
      "Cabang",
      "Mode",
      "Jam Masuk",
      "Jam Pulang",
      "Status",
      "Telat (Menit)",
      "Sumber",
      "Catatan",
    ];
    const dataRows = filteredRows.map((r) => [
      r.attendance_date,
      r.employee_name,
      r.division || "-",
      r.branch_name,
      r.work_mode || "KANTOR",
      r.check_in || "-",
      r.check_out || "-",
      r.status,
      r.late_minutes ?? 0,
      r.source || "SELFIE_APP",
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

  const exportExcel = async () => {
    setExportingXlsx(true);
    try {
      const ExcelJS = (await import("exceljs")).default;
      const wb = new ExcelJS.Workbook();
      const ws = wb.addWorksheet("Rekap Absensi");

      ws.columns = [
        { header: "No", key: "no", width: 6 },
        { header: "Tanggal", key: "tanggal", width: 14 },
        { header: "Nama Karyawan", key: "nama", width: 26 },
        { header: "Divisi", key: "divisi", width: 16 },
        { header: "Cabang", key: "cabang", width: 16 },
        { header: "Mode Kerja", key: "mode", width: 14 },
        { header: "Jam Masuk", key: "masuk", width: 12 },
        { header: "Jam Pulang", key: "pulang", width: 12 },
        { header: "Status", key: "status", width: 15 },
        { header: "Telat (Menit)", key: "telat", width: 14 },
        { header: "Sumber", key: "sumber", width: 14 },
        { header: "Catatan", key: "catatan", width: 32 },
      ];

      ws.getRow(1).eachCell((cell) => {
        cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F1C2E" } };
        cell.alignment = { vertical: "middle", horizontal: "center" };
      });

      filteredRows.forEach((r, idx) => {
        ws.addRow({
          no: idx + 1,
          tanggal: r.attendance_date,
          nama: r.employee_name,
          divisi: r.division || "-",
          cabang: r.branch_name,
          mode: r.work_mode === "DINAS_LUAR" ? "Dinas Luar" : "Kantor",
          masuk: r.check_in || "-",
          pulang: r.check_out || "-",
          status: r.status,
          telat: r.late_minutes ?? 0,
          sumber: r.source === "MANUAL_HRD" ? "Manual HRD" : "Selfie App",
          catatan: r.notes || "",
        });
      });

      const buffer = await wb.xlsx.writeBuffer();
      const blob = new Blob([buffer], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `hrd-absensi-${new Date().toISOString().slice(0, 10)}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setExportingXlsx(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#0F1C2E] tracking-tight">
            Absensi & Kehadiran (Real-Time)
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Monitoring absensi selfie + GPS seluruh divisi & pencatatan koreksi HRD (Jam Kerja 08:00 - 17:00 WIB).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={exportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700"
          >
            <Download className="w-4 h-4" />
            Export CSV
          </button>
          <button
            type="button"
            disabled={exportingXlsx}
            onClick={exportExcel}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-xs font-semibold text-emerald-800 disabled:opacity-50"
          >
            <FileSpreadsheet className="w-4 h-4" />
            {exportingXlsx ? "Menyiapkan..." : "Export Excel"}
          </button>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0F1C2E] hover:bg-[#173252] text-white text-xs font-bold shadow-sm"
          >
            <Plus className="w-4 h-4 text-[#00A8E8]" />
            Catat Absensi
          </button>
        </div>
      </div>

      {error && (
        <div className="bg-rose-50 border border-rose-200 text-rose-700 px-4 py-3 rounded-xl text-sm">
          {error}
        </div>
      )}
      {notice && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-700 px-4 py-3 rounded-xl text-sm">
          {notice}
        </div>
      )}

      {/* 4 Kartu Statistik */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase text-slate-500">Hadir / Dinas Luar</span>
            <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <UserCheck className="w-4 h-4" />
            </div>
          </div>
          <p className="text-2xl font-bold text-emerald-700 mt-2 tabular-nums">{summary.hadirDinas}</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase text-slate-500">Terlambat</span>
            <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center">
              <Clock className="w-4 h-4" />
            </div>
          </div>
          <p className="text-2xl font-bold text-amber-700 mt-2 tabular-nums">{summary.terlambat}</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase text-slate-500">Izin / Sakit / Cuti</span>
            <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <FileText className="w-4 h-4" />
            </div>
          </div>
          <p className="text-2xl font-bold text-indigo-700 mt-2 tabular-nums">{summary.izinSakitCuti}</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase text-slate-500">Alpha</span>
            <div className="w-8 h-8 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center">
              <UserX className="w-4 h-4" />
            </div>
          </div>
          <p className="text-2xl font-bold text-rose-700 mt-2 tabular-nums">{summary.alpha}</p>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama karyawan, divisi, cabang, catatan..."
            className="w-full pl-9 pr-3 py-2 text-sm rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#00A8E8]"
          />
        </div>

        <div className="flex items-center gap-1.5">
          <Building2 className="w-4 h-4 text-slate-400" />
          <select
            value={branch}
            onChange={(e) => setBranch(e.target.value)}
            className="text-sm rounded-xl border border-slate-200 px-3 py-2 bg-white"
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
          value={division}
          onChange={(e) => setDivision(e.target.value)}
          className="text-sm rounded-xl border border-slate-200 px-3 py-2 bg-white"
        >
          <option value="ALL">Semua Divisi</option>
          {divisionOptions.map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
        </select>

        <select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          className="text-sm rounded-xl border border-slate-200 px-3 py-2 bg-white"
        >
          <option value="ALL">Semua Status</option>
          {STATUS_OPTIONS.map((s) => (
            <option key={s} value={s}>
              {s === "DINAS_LUAR" ? "DINAS LUAR" : s}
            </option>
          ))}
        </select>

        <YearMonthFilter
          year={year}
          month={month}
          onYearChange={setYear}
          onMonthChange={setMonth}
        />

        <PageSizeSelect value={pagination.pageSize} onChange={pagination.setPageSize} />
      </div>

      {/* Tabel Absensi */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-[#F5F7FA] text-slate-600 text-xs uppercase border-b border-slate-200">
                <th className="py-3 px-3 text-center w-12">No</th>
                <th className="py-3 px-3 text-left">Tanggal</th>
                <th className="py-3 px-3 text-left">Karyawan & Divisi/Cabang</th>
                <th className="py-3 px-3 text-left">Jam Masuk</th>
                <th className="py-3 px-3 text-left">Jam Pulang</th>
                <th className="py-3 px-3 text-left">Status</th>
                <th className="py-3 px-3 text-left">Catatan</th>
                <th className="py-3 px-3 text-center w-24">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-400">
                    Memuat data absensi...
                  </td>
                </tr>
              ) : pagination.paginatedItems.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-400">
                    Tidak ada data absensi ditemukan.
                  </td>
                </tr>
              ) : (
                pagination.paginatedItems.map((r, idx) => (
                  <tr key={r.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-3 text-center text-slate-500 text-xs">
                      {pagination.startIndex + idx + 1}
                    </td>
                    <td className="py-3 px-3 font-medium text-[#0F1C2E] whitespace-nowrap">
                      {r.attendance_date}
                    </td>
                    <td className="py-3 px-3">
                      <div className="font-semibold text-[#0F1C2E]">{r.employee_name}</div>
                      <div className="text-xs text-slate-500">
                        {r.division || "-"} • {r.branch_name}
                        {r.source === "MANUAL_HRD" && (
                          <span className="ml-1.5 px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-semibold">
                            Manual HRD
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        {r.check_in_photo_url && (
                          <button
                            type="button"
                            onClick={() =>
                              setPreviewPhoto({
                                url: r.check_in_photo_url!,
                                title: `${r.employee_name} — Masuk (${r.attendance_date} ${r.check_in || ""} WIB)`,
                              })
                            }
                            className="shrink-0"
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={r.check_in_photo_url}
                              alt="Selfie Masuk"
                              className="w-10 h-10 rounded-lg object-cover border border-slate-200 hover:ring-2 hover:ring-[#00A8E8]"
                            />
                          </button>
                        )}
                        <div>
                          <div className="font-mono font-semibold text-slate-800">
                            {r.check_in ? `${r.check_in} WIB` : "-"}
                          </div>
                          {r.check_in_lat !== null && r.check_in_lng !== null && (
                            <a
                              href={`https://maps.google.com/?q=${r.check_in_lat},${r.check_in_lng}`}
                              target="_blank"
                              rel="noreferrer"
                              className="text-[11px] text-[#00A8E8] hover:underline inline-flex items-center gap-0.5"
                            >
                              <MapPin className="w-3 h-3" /> Maps <ExternalLink className="w-2.5 h-2.5" />
                            </a>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        {r.check_out_photo_url && (
                          <button
                            type="button"
                            onClick={() =>
                              setPreviewPhoto({
                                url: r.check_out_photo_url!,
                                title: `${r.employee_name} — Pulang (${r.attendance_date} ${r.check_out || ""} WIB)`,
                              })
                            }
                            className="shrink-0"
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={r.check_out_photo_url}
                              alt="Selfie Pulang"
                              className="w-10 h-10 rounded-lg object-cover border border-slate-200 hover:ring-2 hover:ring-[#00A8E8]"
                            />
                          </button>
                        )}
                        <div>
                          <div className="font-mono font-semibold text-slate-800">
                            {r.check_out ? `${r.check_out} WIB` : "-"}
                          </div>
                          {r.check_out_lat !== null && r.check_out_lng !== null && (
                            <a
                              href={`https://maps.google.com/?q=${r.check_out_lat},${r.check_out_lng}`}
                              target="_blank"
                              rel="noreferrer"
                              className="text-[11px] text-[#00A8E8] hover:underline inline-flex items-center gap-0.5"
                            >
                              <MapPin className="w-3 h-3" /> Maps <ExternalLink className="w-2.5 h-2.5" />
                            </a>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <span
                        className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-bold border ${
                          STATUS_BADGE[r.status] || "bg-slate-100 text-slate-700 border-slate-200"
                        }`}
                      >
                        {r.status === "TERLAMBAT"
                          ? `TERLAMBAT (+${r.late_minutes || 0}m)`
                          : r.status === "DINAS_LUAR"
                            ? "DINAS LUAR"
                            : r.status}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-xs text-slate-600 max-w-xs truncate" title={r.notes || ""}>
                      {r.notes || "-"}
                    </td>
                    <td className="py-3 px-3 text-center whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEdit(r)}
                          title="Edit"
                          className="p-1.5 rounded-lg text-slate-500 hover:text-[#00A8E8] hover:bg-sky-50"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(r)}
                          title="Hapus"
                          className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50"
                        >
                          <Trash2 className="w-4 h-4" />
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
          onPageSizeChange={pagination.setPageSize}
        />
      </div>

      {/* Modal Tambah / Edit Absensi Manual HRD */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full shadow-2xl overflow-hidden">
            <div className="px-5 py-4 bg-[#0F1C2E] text-white flex items-center justify-between">
              <h3 className="font-bold text-base">
                {form.id ? "Edit Catatan Absensi" : "Catat Absensi Manual (HRD)"}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 rounded-lg hover:bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-5 space-y-4">
              {!form.id && (
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Pilih Karyawan (Opsional dari Master Karyawan)
                  </label>
                  <select
                    value={form.employee_id}
                    onChange={(e) => handleSelectEmployee(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  >
                    <option value="">-- Ketik manual atau pilih karyawan --</option>
                    {employees.map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.full_name} ({e.division} - {e.branch_name})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Nama Karyawan *
                  </label>
                  <input
                    required
                    type="text"
                    value={form.employee_name}
                    onChange={(e) => setForm({ ...form, employee_name: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Tanggal *</label>
                  <input
                    required
                    type="date"
                    value={form.attendance_date}
                    onChange={(e) => setForm({ ...form, attendance_date: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Divisi</label>
                  <input
                    type="text"
                    value={form.division}
                    onChange={(e) => setForm({ ...form, division: e.target.value })}
                    placeholder="Sales / Teknisi / HRD..."
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Cabang *</label>
                  <select
                    value={form.branch_name}
                    onChange={(e) => setForm({ ...form, branch_name: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  >
                    <option value="Pusat">Pusat</option>
                    {branches.map((b) => (
                      <option key={b.id} value={b.name}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Jam Masuk</label>
                  <input
                    type="time"
                    value={form.check_in}
                    onChange={(e) => setForm({ ...form, check_in: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Jam Pulang</label>
                  <input
                    type="time"
                    value={form.check_out}
                    onChange={(e) => setForm({ ...form, check_out: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Status *</label>
                  <select
                    value={form.status}
                    onChange={(e) => setForm({ ...form, status: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  >
                    {STATUS_OPTIONS.map((s) => (
                      <option key={s} value={s}>
                        {s === "DINAS_LUAR" ? "DINAS LUAR" : s}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Catatan</label>
                <textarea
                  rows={2}
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  placeholder="Keterangan izin, sakit, alpha, atau koreksi jam..."
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-sm font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-xl bg-[#0F1C2E] hover:bg-[#173252] disabled:opacity-50 text-white text-sm font-bold"
                >
                  {saving ? "Menyimpan..." : "Simpan Absensi"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Preview Foto Selfie Besar */}
      {previewPhoto && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
          onClick={() => setPreviewPhoto(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-xl w-full overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
              <div className="font-bold text-sm text-[#0F1C2E]">{previewPhoto.title}</div>
              <button
                type="button"
                onClick={() => setPreviewPhoto(null)}
                className="p-1 rounded-lg hover:bg-slate-100 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-3 bg-slate-950 flex justify-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={previewPhoto.url}
                alt={previewPhoto.title}
                className="max-h-[75vh] rounded-lg object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
