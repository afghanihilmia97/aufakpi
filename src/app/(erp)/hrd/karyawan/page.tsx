"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as XLSX from "xlsx";
import {
  Users,
  Plus,
  Search,
  Download,
  Upload,
  RefreshCw,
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

interface EmployeeRow {
  id: string;
  nip: string | null;
  full_name: string;
  division: string;
  position: string | null;
  branch_name: string;
  employment_type: string;
  join_date: string | null;
  contract_end_date: string | null;
  birth_date: string | null;
  phone: string | null;
  base_salary: number;
  status: string;
  notes: string | null;
  created_at: string;
}

const DIVISIONS = [
  "Teknisi",
  "Sales",
  "Marketing",
  "AR",
  "Finance",
  "Administrasi",
  "Tax",
  "HRD",
];

const EMPTY_FORM = {
  id: "",
  nip: "",
  full_name: "",
  division: "Teknisi",
  position: "",
  branch_name: "Pusat",
  employment_type: "PKWT",
  join_date: "",
  contract_end_date: "",
  birth_date: "",
  phone: "",
  base_salary: "0",
  status: "AKTIF",
  notes: "",
};

function calcTenure(joinDate?: string | null): string {
  if (!joinDate) return "-";
  const start = new Date(`${String(joinDate).slice(0, 10)}T00:00:00`);
  if (Number.isNaN(start.getTime())) return "-";
  const now = new Date();
  let months = (now.getFullYear() - start.getFullYear()) * 12 + (now.getMonth() - start.getMonth());
  if (months < 0) return "0 bln";
  const yrs = Math.floor(months / 12);
  const rem = months % 12;
  if (yrs === 0) return `${rem} bln`;
  if (rem === 0) return `${yrs} thn`;
  return `${yrs} thn ${rem} bln`;
}

function calcAge(birthDate?: string | null): string {
  if (!birthDate) return "-";
  const b = new Date(`${String(birthDate).slice(0, 10)}T00:00:00`);
  if (Number.isNaN(b.getTime())) return "-";
  const now = new Date();
  let age = now.getFullYear() - b.getFullYear();
  const m = now.getMonth() - b.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < b.getDate())) age--;
  return age >= 0 ? `${age} thn` : "-";
}

function formatRp(val: number): string {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(val || 0);
}

export default function HrdKaryawanPage() {
  const [rows, setRows] = useState<EmployeeRow[]>([]);
  const [branches, setBranches] = useState<BranchItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [importing, setImporting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [branch, setBranch] = useState("ALL");
  const [division, setDivision] = useState("ALL");
  const [status, setStatus] = useState("ALL");
  const [year, setYear] = useState("");
  const [month, setMonth] = useState("");
  const [search, setSearch] = useState("");

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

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
      const res = await fetch(`/api/hrd/karyawan?${qs.toString()}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal memuat data karyawan");
      setRows(json.data || []);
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

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (r) =>
        r.full_name.toLowerCase().includes(q) ||
        String(r.nip || "").toLowerCase().includes(q) ||
        r.division.toLowerCase().includes(q) ||
        String(r.position || "").toLowerCase().includes(q) ||
        r.branch_name.toLowerCase().includes(q) ||
        String(r.phone || "").toLowerCase().includes(q)
    );
  }, [rows, search]);

  const pagination = useTablePagination(filteredRows, 20);

  const summary = useMemo(() => {
    const aktif = filteredRows.filter((r) => r.status === "AKTIF").length;
    const pkwt = filteredRows.filter((r) => r.employment_type === "PKWT").length;
    const pkwtt = filteredRows.filter((r) => r.employment_type === "PKWTT").length;
    return { total: filteredRows.length, aktif, pkwt, pkwtt };
  }, [filteredRows]);

  const openCreate = () => {
    setForm(EMPTY_FORM);
    setModalOpen(true);
  };

  const openEdit = (r: EmployeeRow) => {
    setForm({
      id: r.id,
      nip: r.nip || "",
      full_name: r.full_name,
      division: r.division,
      position: r.position || "",
      branch_name: r.branch_name,
      employment_type: r.employment_type,
      join_date: r.join_date ? String(r.join_date).slice(0, 10) : "",
      contract_end_date: r.contract_end_date ? String(r.contract_end_date).slice(0, 10) : "",
      birth_date: r.birth_date ? String(r.birth_date).slice(0, 10) : "",
      phone: r.phone || "",
      base_salary: String(r.base_salary || 0),
      status: r.status,
      notes: r.notes || "",
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const method = form.id ? "PATCH" : "POST";
      const res = await fetch("/api/hrd/karyawan", {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          base_salary: Number(form.base_salary || 0),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal menyimpan data karyawan");
      setModalOpen(false);
      setNotice(form.id ? "Data karyawan berhasil diperbarui." : "Karyawan baru berhasil ditambahkan.");
      await fetchData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menyimpan");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (r: EmployeeRow) => {
    if (!confirm(`Hapus karyawan "${r.full_name}"? Data absensi/cuti terkait juga akan terhapus.`)) return;
    setError("");
    setNotice("");
    try {
      const res = await fetch(`/api/hrd/karyawan?id=${encodeURIComponent(r.id)}`, { method: "DELETE" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal menghapus karyawan");
      setNotice(`Karyawan ${r.full_name} berhasil dihapus.`);
      await fetchData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menghapus");
    }
  };

  const handleSyncFromExisting = async () => {
    setSyncing(true);
    setError("");
    setNotice("");
    try {
      const res = await fetch("/api/hrd/karyawan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "sync_from_existing" }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal sinkronisasi");
      setNotice(json.message || "Sinkronisasi selesai.");
      await fetchData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal sinkronisasi");
    } finally {
      setSyncing(false);
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImporting(true);
    setError("");
    setNotice("");
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: "array" });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const raw = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: "" });
      const mapped = raw.map((item) => ({
        nip: item.nip || item.NIP || "",
        full_name: item.full_name || item.nama || item.Nama || item["Nama Lengkap"] || "",
        division: item.division || item.divisi || item.Divisi || "Teknisi",
        position: item.position || item.jabatan || item.Jabatan || "",
        branch_name: item.branch_name || item.cabang || item.Cabang || "Pusat",
        employment_type: item.employment_type || item.tipe || item.Tipe || "PKWT",
        join_date: item.join_date || item["Tanggal Masuk"] || "",
        contract_end_date: item.contract_end_date || item["Akhir Kontrak"] || "",
        birth_date: item.birth_date || item["Tanggal Lahir"] || "",
        phone: item.phone || item.hp || item["No HP"] || "",
        base_salary: Number(item.base_salary || item["Gaji Pokok"] || 0),
        status: item.status || item.Status || "AKTIF",
        notes: item.notes || item.Catatan || "",
      }));

      const res = await fetch("/api/hrd/karyawan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "import_bulk", rows: mapped }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal mengimpor file");
      setNotice(json.message || "Impor karyawan berhasil.");
      await fetchData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memproses file Excel/CSV");
    } finally {
      setImporting(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const exportCsv = () => {
    const headers = [
      "NIP",
      "Nama Lengkap",
      "Divisi",
      "Jabatan",
      "Cabang",
      "Tipe Kontrak",
      "Tanggal Masuk",
      "Masa Kerja",
      "Akhir Kontrak",
      "Tanggal Lahir",
      "Usia",
      "No HP",
      "Gaji Pokok",
      "Status",
    ];
    const dataRows = filteredRows.map((r) => [
      r.nip || "",
      r.full_name,
      r.division,
      r.position || "",
      r.branch_name,
      r.employment_type,
      r.join_date || "",
      calcTenure(r.join_date),
      r.contract_end_date || "",
      r.birth_date || "",
      calcAge(r.birth_date),
      r.phone || "",
      String(r.base_salary || 0),
      r.status,
    ]);
    const csv = [headers, ...dataRows]
      .map((line) => line.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `hrd-master-karyawan-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#0B1F3A] tracking-tight">
            Master Karyawan
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Data seluruh karyawan lintas divisi dan 12 cabang, lengkap dengan masa kerja, usia, dan sinkronisasi otomatis.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={syncing}
            onClick={handleSyncFromExisting}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-indigo-200 bg-indigo-50 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? "animate-spin" : ""}`} />
            {syncing ? "Menyinkronkan..." : "Sinkron dari Data Teknisi & Akun Login"}
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            onChange={handleImportFile}
            className="hidden"
          />
          <button
            type="button"
            disabled={importing}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            {importing ? "Mengimpor..." : "Import Excel/CSV"}
          </button>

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
            Tambah Karyawan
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

      {/* Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-semibold text-slate-500">Total Data</p>
          <p className="text-2xl font-bold text-[#0B1F3A] mt-1 tabular-nums">{summary.total}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-semibold text-slate-500">Status Aktif</p>
          <p className="text-2xl font-bold text-emerald-700 mt-1 tabular-nums">{summary.aktif}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-semibold text-slate-500">Karyawan PKWT</p>
          <p className="text-2xl font-bold text-amber-700 mt-1 tabular-nums">{summary.pkwt}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-semibold text-slate-500">Karyawan Tetap (PKWTT)</p>
          <p className="text-2xl font-bold text-sky-700 mt-1 tabular-nums">{summary.pkwtt}</p>
        </div>
      </div>

      {/* Filters & Table */}
      <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari nama, NIP, jabatan..."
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

            <select
              aria-label="Filter Divisi"
              value={division}
              onChange={(e) => setDivision(e.target.value)}
              className="px-2.5 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-[#0B1F3A] cursor-pointer"
            >
              <option value="ALL">Semua Divisi</option>
              {DIVISIONS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter Status"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className="px-2.5 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-[#0B1F3A] cursor-pointer"
            >
              <option value="ALL">Semua Status</option>
              <option value="AKTIF">Aktif</option>
              <option value="RESIGN">Resign</option>
              <option value="NONAKTIF">Nonaktif</option>
            </select>

            <YearMonthFilter
              year={year}
              month={month}
              onYearChange={setYear}
              onMonthChange={setMonth}
              idPrefix="hrd-karyawan-period"
              label="Masuk:"
            />
          </div>

          <PageSizeSelect value={pagination.pageSize} onChange={pagination.setPageSize} id="hrd-emp-page-size" />
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
              <tr>
                <th className="px-4 py-3 w-12">No</th>
                <th className="px-4 py-3">NIP / Nama</th>
                <th className="px-4 py-3">Divisi & Jabatan</th>
                <th className="px-4 py-3">Cabang</th>
                <th className="px-4 py-3">Tipe</th>
                <th className="px-4 py-3">Masa Kerja</th>
                <th className="px-4 py-3">Usia</th>
                <th className="px-4 py-3 text-right">Gaji Pokok</th>
                <th className="px-4 py-3 text-center">Status</th>
                <th className="px-4 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={10} className="px-4 py-10 text-center text-slate-400">
                    Memuat data karyawan...
                  </td>
                </tr>
              ) : pagination.paginatedItems.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-4 py-10 text-center text-slate-500">
                    Belum ada data karyawan. Klik &ldquo;Sinkron dari Data Teknisi &amp; Akun Login&rdquo; atau &ldquo;Tambah Karyawan&rdquo;.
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
                      <p className="text-[11px] text-slate-500 tabular-nums">
                        {r.nip || "-"} {r.phone ? `/ ${r.phone}` : ""}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <span className="font-semibold text-slate-700">{r.division}</span>
                      <p className="text-[11px] text-slate-500">{r.position || "-"}</p>
                    </td>
                    <td className="px-4 py-3 text-slate-700">{r.branch_name}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`px-2 py-0.5 rounded-full font-semibold ${
                          r.employment_type === "PKWTT"
                            ? "bg-sky-100 text-sky-800"
                            : r.employment_type === "MAGANG"
                              ? "bg-purple-100 text-purple-800"
                              : "bg-amber-100 text-amber-800"
                        }`}
                      >
                        {r.employment_type}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-700 tabular-nums">
                      {calcTenure(r.join_date)}
                    </td>
                    <td className="px-4 py-3 text-slate-700 tabular-nums">
                      {calcAge(r.birth_date)}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-[#0B1F3A] tabular-nums whitespace-nowrap">
                      {formatRp(r.base_salary)}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span
                        className={`px-2 py-0.5 rounded-full font-semibold ${
                          r.status === "AKTIF"
                            ? "bg-emerald-100 text-emerald-800"
                            : r.status === "RESIGN"
                              ? "bg-rose-100 text-rose-800"
                              : "bg-slate-200 text-slate-700"
                        }`}
                      >
                        {r.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEdit(r)}
                          aria-label={`Edit ${r.full_name}`}
                          className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 hover:text-sky-700 cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(r)}
                          aria-label={`Hapus ${r.full_name}`}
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

      {/* Modal Tambah / Edit Karyawan */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-[#0B1F3A]" />
                <h2 className="text-base font-bold text-[#0B1F3A]">
                  {form.id ? "Edit Data Karyawan" : "Tambah Karyawan Baru"}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Tutup modal"
                className="p-1 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-5 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">NIP</label>
                  <input
                    type="text"
                    value={form.nip}
                    onChange={(e) => setForm({ ...form, nip: e.target.value })}
                    placeholder="Opsional, misal AJ-001"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:ring-2 focus:ring-sky-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Nama Lengkap <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={form.full_name}
                    onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:ring-2 focus:ring-sky-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Divisi</label>
                  <select
                    value={form.division}
                    onChange={(e) => setForm({ ...form, division: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white cursor-pointer"
                  >
                    {DIVISIONS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Jabatan</label>
                  <input
                    type="text"
                    value={form.position}
                    onChange={(e) => setForm({ ...form, position: e.target.value })}
                    placeholder="Misal: Teknisi Lapangan / Staff AR"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:ring-2 focus:ring-sky-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Cabang</label>
                  <select
                    value={form.branch_name}
                    onChange={(e) => setForm({ ...form, branch_name: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white cursor-pointer"
                  >
                    <option value="Pusat">Pusat</option>
                    {branches.map((b) => (
                      <option key={b.id} value={b.name}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Tipe Kontrak</label>
                  <select
                    value={form.employment_type}
                    onChange={(e) => setForm({ ...form, employment_type: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white cursor-pointer"
                  >
                    <option value="PKWT">PKWT (Kontrak)</option>
                    <option value="PKWTT">PKWTT (Tetap)</option>
                    <option value="MAGANG">Magang</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Tanggal Masuk</label>
                  <input
                    type="date"
                    value={form.join_date}
                    onChange={(e) => setForm({ ...form, join_date: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Akhir Kontrak (PKWT)</label>
                  <input
                    type="date"
                    value={form.contract_end_date}
                    onChange={(e) => setForm({ ...form, contract_end_date: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Tanggal Lahir</label>
                  <input
                    type="date"
                    value={form.birth_date}
                    onChange={(e) => setForm({ ...form, birth_date: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">No. HP / WhatsApp</label>
                  <input
                    type="text"
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    placeholder="08xxxxxxxxxx"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Gaji Pokok (Rp)</label>
                  <input
                    type="number"
                    min={0}
                    value={form.base_salary}
                    onChange={(e) => setForm({ ...form, base_salary: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Status</label>
                  <select
                    value={form.status}
                    onChange={(e) => setForm({ ...form, status: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white cursor-pointer"
                  >
                    <option value="AKTIF">AKTIF</option>
                    <option value="RESIGN">RESIGN</option>
                    <option value="NONAKTIF">NONAKTIF</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Catatan</label>
                <textarea
                  rows={2}
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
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
                  {saving ? "Menyimpan..." : "Simpan Karyawan"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
