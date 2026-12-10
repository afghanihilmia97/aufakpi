"use client";

import React, { Suspense, useMemo, useState } from "react";
import { Building2, Users, HardHat, Briefcase, Search, Plus, Pencil, Trash2, X } from "lucide-react";
import { formatPeriodSuffix, formatYearMonthLabel } from "@/components/teknisi/MonthPeriodFilter";
import { RegionalHeader } from "@/components/regional/RegionalHeader";
import { PageSizeSelect, TablePaginationBar } from "@/components/ui/TablePagination";
import { useTablePagination } from "@/hooks/useTablePagination";
import { useRegionalDashboard } from "@/hooks/useRegionalDashboard";

const DIVISION_OPTIONS = [
  "Teknisi",
  "Sales",
  "Marketing",
  "AR",
  "Finance",
  "Administrasi",
  "Tax",
  "HRD",
  "Umum",
];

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
  const [notice, setNotice] = useState("");
  const [actionError, setActionError] = useState("");
  const [saving, setSaving] = useState(false);

  // Modal Tambah/Edit Cabang
  const [branchModalOpen, setBranchModalOpen] = useState(false);
  const [branchForm, setBranchForm] = useState({
    id: "",
    code: "",
    name: "",
    pic: "",
    address: "",
    is_active: true,
  });

  // Modal Tambah/Edit Karyawan
  const [empModalOpen, setEmpModalOpen] = useState(false);
  const [empForm, setEmpForm] = useState({
    id: "",
    full_name: "",
    division: "Teknisi",
    position: "",
    branch_name: "",
    phone: "",
    is_active: true,
  });

  const kpi = data?.kpi;
  const periodLabel = formatYearMonthLabel(year, month);
  const regionalBranches = data?.branches || [];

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

  function openAddBranch() {
    setBranchForm({ id: "", code: "", name: "", pic: "", address: "", is_active: true });
    setActionError("");
    setBranchModalOpen(true);
  }

  function openEditBranch(b: { id: string; code: string; name: string; pic: string; is_active: boolean; address?: string }) {
    setBranchForm({
      id: b.id,
      code: b.code,
      name: b.name,
      pic: b.pic === "-" ? "" : b.pic,
      address: b.address || "",
      is_active: b.is_active,
    });
    setActionError("");
    setBranchModalOpen(true);
  }

  async function handleSaveBranch(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setActionError("");
    setNotice("");
    try {
      const method = branchForm.id ? "PATCH" : "POST";
      const res = await fetch("/api/regional/branches", {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...branchForm,
          regional: activeRegional,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Gagal menyimpan data cabang.");
      setBranchModalOpen(false);
      setNotice(branchForm.id ? `Cabang ${branchForm.name} berhasil diperbarui.` : `Cabang ${branchForm.name} berhasil ditambahkan ke ${activeRegional}.`);
      await loadData();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Gagal menyimpan cabang.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteBranch(b: { id: string; name: string; code: string }) {
    if (!window.confirm(`Hapus cabang ${b.name} (${b.code}) secara permanen?`)) return;
    setActionError("");
    setNotice("");
    try {
      const res = await fetch(`/api/regional/branches?id=${encodeURIComponent(b.id)}`, { method: "DELETE" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Gagal menghapus cabang.");
      setNotice(`Cabang ${b.name} berhasil dihapus.`);
      await loadData();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Gagal menghapus cabang.");
    }
  }

  function openAddEmployee() {
    setEmpForm({
      id: "",
      full_name: "",
      division: "Teknisi",
      position: "",
      branch_name: regionalBranches[0]?.name || "",
      phone: "",
      is_active: true,
    });
    setActionError("");
    setEmpModalOpen(true);
  }

  function openEditEmployee(e: { id: string; name: string; roleLabel: string; division: string; branch_name: string; is_active: boolean }) {
    const matchedBranch =
      regionalBranches.find((b) => e.branch_name.toLowerCase().includes(b.name.toLowerCase()))?.name ||
      regionalBranches[0]?.name ||
      "";
    setEmpForm({
      id: e.id,
      full_name: e.name,
      division: e.division || "Umum",
      position: e.roleLabel || "",
      branch_name: matchedBranch,
      phone: "",
      is_active: e.is_active,
    });
    setActionError("");
    setEmpModalOpen(true);
  }

  async function handleSaveEmployee(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setActionError("");
    setNotice("");
    try {
      const method = empForm.id ? "PATCH" : "POST";
      const res = await fetch("/api/regional/employees", {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(empForm),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Gagal menyimpan data karyawan.");
      setEmpModalOpen(false);
      setNotice(empForm.id ? `Data karyawan ${empForm.full_name} berhasil diperbarui.` : `Karyawan ${empForm.full_name} berhasil ditambahkan.`);
      await loadData();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Gagal menyimpan karyawan.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteEmployee(e: { id: string; name: string }) {
    if (!window.confirm(`Hapus / nonaktifkan karyawan "${e.name}"?`)) return;
    setActionError("");
    setNotice("");
    try {
      const res = await fetch(`/api/regional/employees?id=${encodeURIComponent(e.id)}`, { method: "DELETE" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Gagal menghapus karyawan.");
      setNotice(`Data karyawan ${e.name} berhasil dihapus/dinonaktifkan.`);
      await loadData();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Gagal menghapus karyawan.");
    }
  }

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
        subtitle={`Kelola cabang aktif dan direktori seluruh karyawan pada wilayah ${activeRegional} (${periodLabel}).`}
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

      {(error || actionError) && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center justify-between gap-2">
          <span>{actionError || error}</span>
          {actionError && (
            <button type="button" onClick={() => setActionError("")} className="cursor-pointer">
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}
      {notice && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center justify-between gap-2">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice("")} className="cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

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
          <h2 className="text-sm font-bold text-[#0F1C2E]">Daftar Cabang {activeRegional} ({branchSummary.length})</h2>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={openAddBranch}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0F1C2E] hover:bg-[#173252] text-white text-xs font-bold shadow-sm cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 text-[#00A8E8]" />
              Tambah Cabang
            </button>
            <PageSizeSelect id="reg-cabang-pagesize" value={branchPagination.pageSize} onChange={branchPagination.setPageSize} />
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left whitespace-nowrap">
            <thead className="bg-[#0F1C2E] text-white">
              <tr>
                <th className="p-2.5">No</th>
                <th className="p-2.5">Kode</th>
                <th className="p-2.5">Nama Cabang</th>
                <th className="p-2.5">PIC Cabang</th>
                <th className="p-2.5 text-right">Mesin Sewa</th>
                <th className="p-2.5 text-right">Karyawan Cabang</th>
                <th className="p-2.5 text-center">Status</th>
                <th className="p-2.5 text-center">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={8} className="p-6 text-center text-slate-500">Memuat daftar cabang...</td></tr>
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
                  <td className="p-2.5 text-center">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEditBranch(b as { id: string; code: string; name: string; pic: string; is_active: boolean; address?: string })}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-sky-50 hover:bg-sky-100 text-[#0F1C2E] font-semibold cursor-pointer"
                      >
                        <Pencil className="w-3 h-3" /> Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteBranch(b)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 font-semibold cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" /> Hapus
                      </button>
                    </div>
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
            <button
              type="button"
              onClick={openAddEmployee}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0F1C2E] hover:bg-[#173252] text-white text-xs font-bold shadow-sm cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 text-[#00A8E8]" />
              Tambah Karyawan
            </button>
            <select
              aria-label="Filter cabang karyawan"
              value={branchFilter}
              onChange={(e) => setBranchFilter(e.target.value)}
              className="px-3 py-2 rounded-xl border text-xs bg-white font-semibold cursor-pointer"
            >
              <option value="ALL">Semua Cabang / Wilayah</option>
              {regionalBranches.map((b) => (
                <option key={b.id} value={b.name}>{b.name} ({b.code})</option>
              ))}
            </select>
            <PageSizeSelect id="reg-emp-pagesize" value={empPagination.pageSize} onChange={empPagination.setPageSize} />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left whitespace-nowrap">
            <thead className="bg-[#0F1C2E] text-white">
              <tr>
                <th className="p-2.5">No</th>
                <th className="p-2.5">Nama Karyawan</th>
                <th className="p-2.5">Role / Jabatan</th>
                <th className="p-2.5">Divisi</th>
                <th className="p-2.5">Cabang / Wilayah</th>
                <th className="p-2.5 text-center">Status</th>
                <th className="p-2.5 text-center">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={7} className="p-6 text-center text-slate-500">Memuat direktori karyawan...</td></tr>
              ) : empPagination.paginatedItems.length === 0 ? (
                <tr><td colSpan={7} className="p-6 text-center text-slate-500">Tidak ada karyawan sesuai filter.</td></tr>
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
                    <td className="p-2.5 text-center">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditEmployee(e)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-sky-50 hover:bg-sky-100 text-[#0F1C2E] font-semibold cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" /> Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteEmployee(e)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 font-semibold cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" /> Hapus
                        </button>
                      </div>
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

      {/* Modal Tambah / Edit Cabang */}
      {branchModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
          onClick={() => !saving && setBranchModalOpen(false)}
        >
          <div
            className="bg-white rounded-2xl max-w-md w-full shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 bg-[#0F1C2E] text-white flex items-center justify-between">
              <h3 className="font-bold text-sm">
                {branchForm.id ? "Edit Data Cabang" : `Tambah Cabang (${activeRegional})`}
              </h3>
              <button type="button" onClick={() => setBranchModalOpen(false)} className="p-1 rounded-lg hover:bg-white/10">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveBranch} className="p-5 space-y-3.5 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-[#0F1C2E] mb-1">Kode Cabang *</label>
                  <input
                    required
                    minLength={2}
                    maxLength={20}
                    value={branchForm.code}
                    onChange={(e) => setBranchForm({ ...branchForm, code: e.target.value.toUpperCase() })}
                    placeholder="Contoh: BGR"
                    className="w-full px-3 py-2 rounded-xl border font-mono uppercase"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#0F1C2E] mb-1">Wilayah Regional</label>
                  <input
                    type="text"
                    readOnly
                    value={activeRegional}
                    className="w-full px-3 py-2 rounded-xl border bg-slate-100 text-slate-600 font-semibold"
                  />
                </div>
              </div>
              <div>
                <label className="block font-bold text-[#0F1C2E] mb-1">Nama Cabang *</label>
                <input
                  required
                  minLength={2}
                  value={branchForm.name}
                  onChange={(e) => setBranchForm({ ...branchForm, name: e.target.value })}
                  placeholder="Contoh: Bogor"
                  className="w-full px-3 py-2 rounded-xl border"
                />
              </div>
              <div>
                <label className="block font-bold text-[#0F1C2E] mb-1">PIC Cabang</label>
                <input
                  value={branchForm.pic}
                  onChange={(e) => setBranchForm({ ...branchForm, pic: e.target.value })}
                  placeholder="Nama penanggung jawab cabang"
                  className="w-full px-3 py-2 rounded-xl border"
                />
              </div>
              <div>
                <label className="block font-bold text-[#0F1C2E] mb-1">Alamat / Telepon (Opsional)</label>
                <textarea
                  rows={2}
                  value={branchForm.address}
                  onChange={(e) => setBranchForm({ ...branchForm, address: e.target.value })}
                  placeholder="Alamat kantor cabang atau nomor kontak..."
                  className="w-full px-3 py-2 rounded-xl border"
                />
              </div>
              <label className="inline-flex items-center gap-2 font-semibold text-[#0F1C2E] cursor-pointer">
                <input
                  type="checkbox"
                  checked={branchForm.is_active}
                  onChange={(e) => setBranchForm({ ...branchForm, is_active: e.target.checked })}
                  className="w-4 h-4 accent-[#00A8E8]"
                />
                Cabang Aktif
              </label>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setBranchModalOpen(false)}
                  className="px-4 py-2 rounded-xl border text-slate-600 font-semibold hover:bg-slate-50 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-xl bg-[#0F1C2E] hover:bg-[#173252] text-white font-bold disabled:opacity-50 cursor-pointer"
                >
                  {saving ? "Menyimpan..." : "Simpan Cabang"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Tambah / Edit Karyawan */}
      {empModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
          onClick={() => !saving && setEmpModalOpen(false)}
        >
          <div
            className="bg-white rounded-2xl max-w-md w-full shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 bg-[#0F1C2E] text-white flex items-center justify-between">
              <h3 className="font-bold text-sm">
                {empForm.id ? "Edit Data Karyawan" : `Tambah Karyawan (${activeRegional})`}
              </h3>
              <button type="button" onClick={() => setEmpModalOpen(false)} className="p-1 rounded-lg hover:bg-white/10">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveEmployee} className="p-5 space-y-3.5 text-xs">
              <div>
                <label className="block font-bold text-[#0F1C2E] mb-1">Nama Lengkap *</label>
                <input
                  required
                  minLength={2}
                  value={empForm.full_name}
                  onChange={(e) => setEmpForm({ ...empForm, full_name: e.target.value })}
                  placeholder="Nama lengkap karyawan"
                  className="w-full px-3 py-2 rounded-xl border"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-[#0F1C2E] mb-1">Divisi / Role *</label>
                  <select
                    value={empForm.division}
                    onChange={(e) => setEmpForm({ ...empForm, division: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border bg-white"
                  >
                    {DIVISION_OPTIONS.map((d) => (
                      <option key={d} value={d}>{d}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-[#0F1C2E] mb-1">Jabatan</label>
                  <input
                    value={empForm.position}
                    onChange={(e) => setEmpForm({ ...empForm, position: e.target.value })}
                    placeholder="Contoh: Teknisi Senior"
                    className="w-full px-3 py-2 rounded-xl border"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-[#0F1C2E] mb-1">Cabang ({activeRegional}) *</label>
                  <select
                    required
                    value={empForm.branch_name}
                    onChange={(e) => setEmpForm({ ...empForm, branch_name: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border bg-white"
                  >
                    <option value="">-- Pilih Cabang --</option>
                    {regionalBranches.map((b) => (
                      <option key={b.id} value={b.name}>{b.name} ({b.code})</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-[#0F1C2E] mb-1">No. HP / Kontak</label>
                  <input
                    value={empForm.phone}
                    onChange={(e) => setEmpForm({ ...empForm, phone: e.target.value })}
                    placeholder="08..."
                    className="w-full px-3 py-2 rounded-xl border"
                  />
                </div>
              </div>
              <label className="inline-flex items-center gap-2 font-semibold text-[#0F1C2E] cursor-pointer">
                <input
                  type="checkbox"
                  checked={empForm.is_active}
                  onChange={(e) => setEmpForm({ ...empForm, is_active: e.target.checked })}
                  className="w-4 h-4 accent-[#00A8E8]"
                />
                Status Aktif
              </label>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEmpModalOpen(false)}
                  className="px-4 py-2 rounded-xl border text-slate-600 font-semibold hover:bg-slate-50 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-xl bg-[#0F1C2E] hover:bg-[#173252] text-white font-bold disabled:opacity-50 cursor-pointer"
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

export default function RegionalCabangKaryawanPage() {
  return (
    <Suspense fallback={<div className="p-6 text-sm text-slate-500">Memuat Cabang &amp; Karyawan Regional...</div>}>
      <RegionalCabangKaryawanContent />
    </Suspense>
  );
}
