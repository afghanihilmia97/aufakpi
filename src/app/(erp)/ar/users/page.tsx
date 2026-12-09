"use client";

import React, { useEffect, useMemo, useState } from "react";
import { UserCog, Plus, Search, X } from "lucide-react";
import { PageSizeSelect, TablePaginationBar } from "@/components/ui/TablePagination";
import { useTablePagination } from "@/hooks/useTablePagination";

interface BranchItem { id: string; code: string; name: string; }

interface ArAccount {
  id: string;
  nip: string;
  full_name: string;
  role: "MANAGER_AR" | "STAFF_AR";
  is_active: boolean;
  created_at: string;
  branch_ids: string[];
  branches: BranchItem[];
}

export default function ArUsersAksesPage() {
  const [accounts, setAccounts] = useState<ArAccount[]>([]);
  const [branches, setBranches] = useState<BranchItem[]>([]);
  const [viewerRole, setViewerRole] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [search, setSearch] = useState("");

  const [form, setForm] = useState({
    role: "STAFF_AR" as "MANAGER_AR" | "STAFF_AR",
    full_name: "",
    nip: "",
    password: "",
    branch_ids: [] as string[],
  });

  const [editing, setEditing] = useState<{
    id: string;
    nip: string;
    full_name: string;
    role: "MANAGER_AR" | "STAFF_AR";
    branch_ids: string[];
    password: string;
  } | null>(null);

  async function loadAll() {
    setLoading(true);
    setErrorMsg("");
    try {
      const res = await fetch("/api/ar/users");
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error || "Gagal memuat data akun AR.");
      } else {
        setAccounts(json.data || []);
        setBranches(json.branches || []);
        if (json.viewerRole) setViewerRole(json.viewerRole);
      }
    } catch {
      setErrorMsg("Koneksi terganggu saat memuat data akun AR.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  const isAdmin = viewerRole === "ADMIN";

  function toggleFormBranch(branchId: string) {
    setForm((prev) => ({
      ...prev,
      branch_ids: prev.branch_ids.includes(branchId)
        ? prev.branch_ids.filter((id) => id !== branchId)
        : [...prev.branch_ids, branchId],
    }));
  }

  function toggleEditBranch(branchId: string) {
    setEditing((prev) =>
      prev
        ? {
            ...prev,
            branch_ids: prev.branch_ids.includes(branchId)
              ? prev.branch_ids.filter((id) => id !== branchId)
              : [...prev.branch_ids, branchId],
          }
        : prev
    );
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setStatusMsg("");
    setErrorMsg("");
    if (form.role === "STAFF_AR" && form.branch_ids.length === 0) {
      setErrorMsg("Pilih minimal 1 wilayah cabang untuk akun Staff AR.");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/ar/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const json = await res.json();
      if (res.ok) {
        setStatusMsg(`Akun ${form.full_name} (NIP: ${form.nip.toUpperCase()}) berhasil dibuat.`);
        setForm({ role: "STAFF_AR", full_name: "", nip: "", password: "", branch_ids: [] });
        loadAll();
      } else {
        setErrorMsg(json.error || "Gagal membuat akun AR.");
      }
    } catch {
      setErrorMsg("Kesalahan jaringan saat membuat akun.");
    } finally {
      setSaving(false);
    }
  }

  async function handleUpdate(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    setStatusMsg("");
    setErrorMsg("");
    if (editing.role === "STAFF_AR" && editing.branch_ids.length === 0) {
      setErrorMsg("Pilih minimal 1 wilayah cabang untuk akun Staff AR.");
      return;
    }
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        id: editing.id,
        nip: editing.nip,
        full_name: editing.full_name,
        role: editing.role,
        branch_ids: editing.role === "STAFF_AR" ? editing.branch_ids : [],
      };
      if (editing.password.trim()) payload.password = editing.password;
      const res = await fetch("/api/ar/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (res.ok) {
        setStatusMsg("Data akun AR berhasil diperbarui.");
        setEditing(null);
        loadAll();
      } else {
        setErrorMsg(json.error || "Gagal memperbarui akun AR.");
      }
    } catch {
      setErrorMsg("Kesalahan jaringan saat memperbarui akun.");
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleActive(acc: ArAccount) {
    const res = await fetch("/api/ar/users", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: acc.id, is_active: !acc.is_active }),
    });
    if (res.ok) loadAll();
  }

  async function handleDelete(acc: ArAccount) {
    if (!window.confirm(`Hapus akun ${acc.full_name} (NIP: ${acc.nip})?`)) return;
    const res = await fetch(`/api/ar/users?id=${encodeURIComponent(acc.id)}`, { method: "DELETE" });
    const json = await res.json().catch(() => ({}));
    if (res.ok) {
      setStatusMsg(`Akun ${acc.nip} berhasil dihapus.`);
      loadAll();
    } else {
      setErrorMsg(json.error || "Gagal menghapus akun.");
    }
  }

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return accounts;
    return accounts.filter((a) => {
      const bNames = a.branches.map((b) => b.name).join(" ");
      return `${a.nip} ${a.full_name} ${a.role} ${bNames}`.toLowerCase().includes(q);
    });
  }, [accounts, search]);

  const pagination = useTablePagination(filtered, 20);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#0B1F3A] flex items-center gap-2">
          <UserCog className="w-6 h-6 text-sky-600" aria-hidden="true" /> Users &amp; Akses Account Receivable
        </h1>
        <p className="text-sm text-slate-600">
          Kelola akun login NIP &amp; Password serta pengaturan wilayah cabang untuk Staff AR dan Manager AR.
        </p>
      </div>

      {(statusMsg || errorMsg) && (
        <div className="space-y-2">
          {statusMsg && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-900 flex items-center justify-between">
              <span>{statusMsg}</span>
              <button type="button" onClick={() => setStatusMsg("")} className="cursor-pointer"><X className="w-3.5 h-3.5" /></button>
            </div>
          )}
          {errorMsg && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-800 flex items-center justify-between">
              <span>{errorMsg}</span>
              <button type="button" onClick={() => setErrorMsg("")} className="cursor-pointer"><X className="w-3.5 h-3.5" /></button>
            </div>
          )}
        </div>
      )}

      {/* Form Buat Akun AR */}
      <form onSubmit={handleCreate} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
        <h2 className="text-sm font-bold text-[#0B1F3A]">Buat Akun AR Baru</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Role</label>
            <select
              value={form.role}
              onChange={(e) => setForm({ ...form, role: e.target.value as "MANAGER_AR" | "STAFF_AR" })}
              className="w-full px-3 py-2 rounded-xl border text-xs bg-white font-semibold cursor-pointer"
            >
              <option value="STAFF_AR">Staff AR</option>
              {isAdmin && <option value="MANAGER_AR">Manager AR</option>}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Nama Lengkap</label>
            <input type="text" required minLength={2} value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} placeholder="Nama lengkap" className="w-full px-3 py-2 rounded-xl border text-xs" />
          </div>
          <div className="px-3 py-2 rounded-xl bg-indigo-50 border border-indigo-200 text-[11px] font-semibold text-indigo-800">
            {form.role === "MANAGER_AR" ? "Akses: Semua 11 Cabang" : `Wilayah: ${form.branch_ids.length} cabang dipilih`}
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">NIP (min 3)</label>
            <input type="text" required minLength={3} value={form.nip} onChange={(e) => setForm({ ...form, nip: e.target.value })} placeholder="AR001" className="w-full px-3 py-2 rounded-xl border text-xs font-mono uppercase" />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Password (min 8)</label>
            <input type="password" required minLength={8} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="Min 8 karakter" className="w-full px-3 py-2 rounded-xl border text-xs" />
          </div>
          <button type="submit" disabled={saving} className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#122C52] disabled:opacity-50 cursor-pointer">
            <Plus className="w-3.5 h-3.5" aria-hidden="true" /> {saving ? "Menyimpan..." : "Buat Akun"}
          </button>
        </div>

        {form.role === "STAFF_AR" && (
          <div className="p-4 rounded-xl bg-[#F4F8FC] border border-indigo-200 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-bold text-[#0B1F3A]">
                  Pilih Wilayah Cabang Staff AR ({form.branch_ids.length} cabang dipilih) <span className="text-rose-600">*</span>
                </p>
                <p className="text-[11px] text-slate-500">
                  Staff AR hanya dapat melihat dan mengelola kontrak, invoice, serta penagihan pada wilayah cabang yang dipilih.
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <button type="button" onClick={() => setForm((p) => ({ ...p, branch_ids: branches.map((b) => b.id) }))} className="px-2.5 py-1 rounded-lg border border-indigo-300 bg-white text-indigo-800 hover:bg-indigo-50 text-[11px] font-semibold cursor-pointer">
                  Pilih Semua
                </button>
                <button type="button" onClick={() => setForm((p) => ({ ...p, branch_ids: [] }))} className="px-2.5 py-1 rounded-lg border border-slate-300 bg-white text-slate-600 hover:bg-slate-50 text-[11px] font-semibold cursor-pointer">
                  Reset
                </button>
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
              {branches.map((b) => {
                const checked = form.branch_ids.includes(b.id);
                return (
                  <label key={b.id} className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-xs cursor-pointer transition ${checked ? "bg-indigo-50 border-indigo-500 text-[#0B1F3A] font-semibold" : "bg-white border-slate-200 text-slate-700 hover:border-indigo-300"}`}>
                    <input type="checkbox" checked={checked} onChange={() => toggleFormBranch(b.id)} className="accent-indigo-600 cursor-pointer" />
                    <span className="truncate">{b.name}</span>
                  </label>
                );
              })}
            </div>
          </div>
        )}
      </form>

      {/* Form Edit */}
      {editing && (
        <form onSubmit={handleUpdate} className="bg-amber-50 rounded-2xl border border-amber-200 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-amber-900">Edit Akun AR / Atur Wilayah Cabang / Reset Password</span>
            <button type="button" onClick={() => setEditing(null)} className="p-1 cursor-pointer"><X className="w-4 h-4 text-amber-900" /></button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2 items-end">
            <div>
              <label className="block text-[11px] font-semibold text-amber-900 mb-1">Nama</label>
              <input type="text" required value={editing.full_name} onChange={(e) => setEditing({ ...editing, full_name: e.target.value })} className="w-full px-3 py-1.5 rounded-lg border bg-white text-xs" />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-amber-900 mb-1">NIP</label>
              <input type="text" required value={editing.nip} onChange={(e) => setEditing({ ...editing, nip: e.target.value })} className="w-full px-3 py-1.5 rounded-lg border bg-white text-xs font-mono uppercase" />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-amber-900 mb-1">Password Baru (opsional)</label>
              <input type="password" minLength={8} placeholder="Min 8 karakter" value={editing.password} onChange={(e) => setEditing({ ...editing, password: e.target.value })} className="w-full px-3 py-1.5 rounded-lg border bg-white text-xs" />
            </div>
            <div className="px-3 py-1.5 rounded-lg bg-white border border-amber-300 text-[11px] font-semibold text-amber-900">
              {editing.role === "MANAGER_AR" ? "Semua 11 Cabang" : `${editing.branch_ids.length} cabang dipilih`}
            </div>
            <div className="flex gap-1.5">
              <button type="submit" disabled={saving} className="flex-1 px-3 py-1.5 rounded-lg bg-[#0B1F3A] text-white text-xs font-semibold cursor-pointer">Simpan</button>
              <button type="button" onClick={() => setEditing(null)} className="px-3 py-1.5 rounded-lg border bg-white text-xs cursor-pointer">Batal</button>
            </div>
          </div>

          {editing.role === "STAFF_AR" && (
            <div className="p-3.5 rounded-xl bg-white border border-amber-200 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold text-[#0B1F3A]">Pilih Wilayah Cabang Staff AR ({editing.branch_ids.length} cabang dipilih) *</p>
                <div className="flex items-center gap-1.5">
                  <button type="button" onClick={() => setEditing((p) => (p ? { ...p, branch_ids: branches.map((b) => b.id) } : p))} className="px-2.5 py-1 rounded-lg border border-indigo-300 bg-white text-indigo-800 text-[11px] font-semibold cursor-pointer">Pilih Semua</button>
                  <button type="button" onClick={() => setEditing((p) => (p ? { ...p, branch_ids: [] } : p))} className="px-2.5 py-1 rounded-lg border border-slate-300 bg-white text-slate-600 text-[11px] font-semibold cursor-pointer">Reset</button>
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                {branches.map((b) => {
                  const checked = editing.branch_ids.includes(b.id);
                  return (
                    <label key={b.id} className={`flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs cursor-pointer transition ${checked ? "bg-indigo-50 border-indigo-500 text-[#0B1F3A] font-semibold" : "bg-white border-slate-200 text-slate-700 hover:border-indigo-300"}`}>
                      <input type="checkbox" checked={checked} onChange={() => toggleEditBranch(b.id)} className="accent-indigo-600 cursor-pointer" />
                      <span className="truncate">{b.name}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}
        </form>
      )}

      {/* Tabel Akun AR */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" aria-hidden="true" />
            <input type="text" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Cari NIP, nama, cabang..." className="w-full pl-9 pr-3 py-2 rounded-xl border text-xs" />
          </div>
          <PageSizeSelect id="ar-users-pagesize" value={pagination.pageSize} onChange={pagination.setPageSize} />
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left whitespace-nowrap">
            <thead className="bg-[#0B1F3A] text-white">
              <tr>
                <th className="p-2.5">NIP</th>
                <th className="p-2.5">Nama</th>
                <th className="p-2.5">Role</th>
                <th className="p-2.5">Wilayah Cabang</th>
                <th className="p-2.5 text-center">Status</th>
                <th className="p-2.5 text-center">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={6} className="p-6 text-center text-slate-500">Memuat daftar akun AR...</td></tr>
              ) : filtered.length === 0 ? (
                <tr><td colSpan={6} className="p-6 text-center text-slate-500">Belum ada akun Divisi AR.</td></tr>
              ) : (
                pagination.paginatedItems.map((a) => {
                  const canEditRow = isAdmin || a.role === "STAFF_AR";
                  return (
                    <tr key={a.id} className="border-b hover:bg-slate-50/70">
                      <td className="p-2.5 font-mono font-bold text-[#0B1F3A]">{a.nip}</td>
                      <td className="p-2.5 font-semibold text-[#0B1F3A]">{a.full_name}</td>
                      <td className="p-2.5">
                        <span className={`px-2 py-0.5 rounded-full border text-[11px] font-bold ${a.role === "MANAGER_AR" ? "bg-indigo-100 text-indigo-900 border-indigo-200" : "bg-sky-100 text-sky-900 border-sky-200"}`}>
                          {a.role === "MANAGER_AR" ? "Manager AR" : "Staff AR"}
                        </span>
                      </td>
                      <td className="p-2.5 whitespace-normal max-w-[260px]">
                        {a.role === "MANAGER_AR" ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-indigo-50 border border-indigo-200 text-indigo-800 text-[10px] font-semibold">
                            Semua 11 Cabang
                          </span>
                        ) : a.branches.length === 0 ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-semibold">
                            Belum diatur
                          </span>
                        ) : (
                          <div className="flex flex-wrap gap-1">
                            {a.branches.map((b) => (
                              <span key={b.id} className="inline-flex items-center px-2 py-0.5 rounded-full bg-slate-100 border border-slate-200 text-[#0B1F3A] text-[10px] font-semibold">
                                {b.name}
                              </span>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="p-2.5 text-center">
                        <button type="button" disabled={!canEditRow} onClick={() => handleToggleActive(a)} className={`px-2.5 py-0.5 rounded-full font-semibold cursor-pointer disabled:opacity-50 ${a.is_active ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-800"}`}>
                          {a.is_active ? "Aktif" : "Nonaktif"}
                        </button>
                      </td>
                      <td className="p-2.5 text-center space-x-1">
                        {canEditRow && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setEditing({
                                  id: a.id,
                                  nip: a.nip,
                                  full_name: a.full_name,
                                  role: a.role,
                                  branch_ids: a.branch_ids || [],
                                  password: "",
                                });
                                window.scrollTo({ top: 0, behavior: "smooth" });
                              }}
                              className="px-2 py-1 rounded bg-sky-50 text-[#0B1F3A] font-semibold hover:bg-sky-100 cursor-pointer"
                            >
                              Edit
                            </button>
                            <button type="button" onClick={() => handleDelete(a)} className="px-2 py-1 rounded bg-rose-50 text-rose-800 font-semibold hover:bg-rose-100 cursor-pointer">
                              Hapus
                            </button>
                          </>
                        )}
                      </td>
                    </tr>
                  );
                })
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
