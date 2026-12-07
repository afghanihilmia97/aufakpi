"use client";

import React, { useEffect, useState } from "react";
import { UserCog, Plus, X } from "lucide-react";
import { TablePaginationBar } from "@/components/ui/TablePagination";
import { useTablePagination } from "@/hooks/useTablePagination";

interface FinAccountUser {
  id: string;
  nip: string;
  full_name: string;
  role: "MANAGER_FINANCE" | "STAFF_FINANCE";
  is_active: boolean;
  created_at: string;
}

export default function FinanceUsersPage() {
  const [accounts, setAccounts] = useState<FinAccountUser[]>([]);
  const pagination = useTablePagination(accounts, 20);
  const [viewerRole, setViewerRole] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  const [form, setForm] = useState({
    role: "STAFF_FINANCE" as "MANAGER_FINANCE" | "STAFF_FINANCE",
    full_name: "",
    nip: "",
    password: "",
  });

  const [editing, setEditing] = useState<{
    id: string;
    nip: string;
    full_name: string;
    password: string;
  } | null>(null);

  async function loadAll() {
    setLoading(true);
    setErrorMsg("");
    try {
      const res = await fetch("/api/finance/users");
      const json = await res.json();
      if (!res.ok) setErrorMsg(json.error || "Gagal memuat akun Finance.");
      else {
        setAccounts(json.data || []);
        if (json.viewerRole) setViewerRole(json.viewerRole);
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  const isAdmin = viewerRole === "ADMIN";

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setStatusMsg("");
    setErrorMsg("");
    try {
      const res = await fetch("/api/finance/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const json = await res.json();
      if (res.ok) {
        setStatusMsg(`Akun ${form.full_name} (NIP: ${form.nip.toUpperCase()}) berhasil dibuat.`);
        setForm({ role: "STAFF_FINANCE", full_name: "", nip: "", password: "" });
        loadAll();
      } else setErrorMsg(json.error || "Gagal membuat akun Finance.");
    } finally {
      setSaving(false);
    }
  }

  async function handleUpdate(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    setSaving(true);
    try {
      const res = await fetch("/api/finance/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: editing.id,
          nip: editing.nip,
          full_name: editing.full_name,
          ...(editing.password.trim() ? { password: editing.password } : {}),
        }),
      });
      if (res.ok) {
        setStatusMsg("Akun Finance diperbarui.");
        setEditing(null);
        loadAll();
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleToggle(a: FinAccountUser) {
    await fetch("/api/finance/users", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: a.id, is_active: !a.is_active }),
    });
    loadAll();
  }

  async function handleDelete(a: FinAccountUser) {
    if (!window.confirm(`Hapus akun ${a.full_name} (${a.nip})?`)) return;
    const res = await fetch(`/api/finance/users?id=${encodeURIComponent(a.id)}`, { method: "DELETE" });
    if (res.ok) {
      setStatusMsg(`Akun ${a.nip} dihapus.`);
      loadAll();
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#0B1F3A] flex items-center gap-2">
          <UserCog className="w-6 h-6 text-sky-600" aria-hidden="true" /> Users &amp; Akses Divisi Finance
        </h1>
        <p className="text-sm text-slate-600">Kelola akun login NIP &amp; Password untuk Staff Finance dan Manager Finance.</p>
      </div>

      {(statusMsg || errorMsg) && (
        <div className="space-y-2">
          {statusMsg && <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-900 flex justify-between"><span>{statusMsg}</span><button type="button" onClick={() => setStatusMsg("")} className="cursor-pointer"><X className="w-3.5 h-3.5" /></button></div>}
          {errorMsg && <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-800 flex justify-between"><span>{errorMsg}</span><button type="button" onClick={() => setErrorMsg("")} className="cursor-pointer"><X className="w-3.5 h-3.5" /></button></div>}
        </div>
      )}

      <form onSubmit={handleCreate} className="bg-white rounded-2xl border border-slate-200 p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
        <div>
          <label className="block text-[11px] font-semibold text-slate-600 mb-1">Role</label>
          <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as "MANAGER_FINANCE" | "STAFF_FINANCE" })} className="w-full px-3 py-2 rounded-xl border text-xs bg-white font-semibold cursor-pointer">
            <option value="STAFF_FINANCE">Staff Finance</option>
            {isAdmin && <option value="MANAGER_FINANCE">Manager Finance</option>}
          </select>
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-slate-600 mb-1">Nama Lengkap</label>
          <input type="text" required value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} placeholder="Nama lengkap" className="w-full px-3 py-2 rounded-xl border text-xs" />
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-slate-600 mb-1">NIP (min 3)</label>
          <input type="text" required minLength={3} value={form.nip} onChange={(e) => setForm({ ...form, nip: e.target.value })} placeholder="FIN001" className="w-full px-3 py-2 rounded-xl border text-xs font-mono uppercase" />
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-slate-600 mb-1">Password (min 8)</label>
          <input type="password" required minLength={8} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="Min 8 karakter" className="w-full px-3 py-2 rounded-xl border text-xs" />
        </div>
        <button type="submit" disabled={saving} className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B1F3A] text-white text-xs font-semibold cursor-pointer">
          <Plus className="w-3.5 h-3.5" /> Buat Akun
        </button>
      </form>

      {editing && (
        <form onSubmit={handleUpdate} className="bg-amber-50 rounded-2xl border border-amber-200 p-4 flex flex-wrap gap-2 items-center">
          <span className="text-xs font-bold text-amber-900">Edit Akun Finance:</span>
          <input type="text" required value={editing.full_name} onChange={(e) => setEditing({ ...editing, full_name: e.target.value })} className="px-3 py-1.5 rounded-lg border bg-white text-xs" />
          <input type="text" required value={editing.nip} onChange={(e) => setEditing({ ...editing, nip: e.target.value })} className="px-3 py-1.5 rounded-lg border bg-white text-xs font-mono uppercase" />
          <input type="password" minLength={8} placeholder="Password baru (opsional)" value={editing.password} onChange={(e) => setEditing({ ...editing, password: e.target.value })} className="px-3 py-1.5 rounded-lg border bg-white text-xs" />
          <button type="submit" disabled={saving} className="px-3 py-1.5 rounded-lg bg-[#0B1F3A] text-white text-xs font-semibold cursor-pointer">Simpan</button>
          <button type="button" onClick={() => setEditing(null)} className="px-3 py-1.5 rounded-lg border bg-white text-xs cursor-pointer">Batal</button>
        </form>
      )}

      <div className="bg-white rounded-2xl border border-slate-200 p-5 overflow-x-auto">
        <table className="w-full text-xs text-left whitespace-nowrap">
          <thead className="bg-[#0B1F3A] text-white">
            <tr>
              <th className="p-2.5">NIP</th>
              <th className="p-2.5">Nama</th>
              <th className="p-2.5">Role</th>
              <th className="p-2.5 text-center">Status</th>
              <th className="p-2.5 text-center">Aksi</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={5} className="p-6 text-center text-slate-500">Memuat daftar akun Finance...</td></tr>
            ) : accounts.length === 0 ? (
              <tr><td colSpan={5} className="p-6 text-center text-slate-500">Belum ada akun Divisi Finance.</td></tr>
            ) : (
              pagination.paginatedItems.map((a) => {
                const canEdit = isAdmin || a.role === "STAFF_FINANCE";
                return (
                  <tr key={a.id} className="border-b hover:bg-slate-50/70">
                    <td className="p-2.5 font-mono font-bold text-[#0B1F3A]">{a.nip}</td>
                    <td className="p-2.5 font-semibold">{a.full_name}</td>
                    <td className="p-2.5">
                      <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${a.role === "MANAGER_FINANCE" ? "bg-indigo-100 text-indigo-900" : "bg-sky-100 text-sky-900"}`}>
                        {a.role === "MANAGER_FINANCE" ? "Manager Finance" : "Staff Finance"}
                      </span>
                    </td>
                    <td className="p-2.5 text-center">
                      <button type="button" disabled={!canEdit} onClick={() => handleToggle(a)} className={`px-2.5 py-0.5 rounded-full font-semibold cursor-pointer ${a.is_active ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-800"}`}>
                        {a.is_active ? "Aktif" : "Nonaktif"}
                      </button>
                    </td>
                    <td className="p-2.5 text-center space-x-1">
                      {canEdit && (
                        <>
                          <button type="button" onClick={() => setEditing({ id: a.id, nip: a.nip, full_name: a.full_name, password: "" })} className="px-2 py-1 rounded bg-sky-50 text-[#0B1F3A] font-semibold cursor-pointer">Edit</button>
                          <button type="button" onClick={() => handleDelete(a)} className="px-2 py-1 rounded bg-rose-50 text-rose-800 font-semibold cursor-pointer">Hapus</button>
                        </>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
        {!loading && (
          <TablePaginationBar
            currentPage={pagination.currentPage}
            totalPages={pagination.totalPages}
            totalItems={pagination.totalItems}
            startIndex={pagination.startIndex}
            endIndex={pagination.endIndex}
            pageSize={pagination.pageSize}
            onPageChange={pagination.setCurrentPage}
            onPageSizeChange={pagination.setPageSize}
            showPageSizeSelect={true}
            className="px-0 pb-0"
          />
        )}
      </div>
    </div>
  );
}
