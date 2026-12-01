"use client";

import React, { useEffect, useState } from "react";

interface AccountRow {
  id: string;
  nip: string;
  full_name: string;
  role: string;
  is_active: boolean;
}

export default function MasterDataPage() {
  const [accounts, setAccounts] = useState<AccountRow[]>([]);
  const [msg, setMsg] = useState("");
  const [editing, setEditing] = useState<{ id: string; nip: string; password: string } | null>(null);
  const [form, setForm] = useState({ role: "SALES", full_name: "", regional_id: 1, nip: "", password: "" });

  async function loadAccounts() {
    const res = await fetch("/api/admin/accounts");
    const json = await res.json();
    setAccounts(json.data || []);
  }

  useEffect(() => { loadAccounts(); }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setMsg("");
    const res = await fetch("/api/admin/accounts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });
    const json = await res.json();
    if (res.ok) {
      setMsg(`Akun ${form.full_name} (NIP: ${form.nip.toUpperCase()}) berhasil dibuat!`);
      setForm({ ...form, full_name: "", nip: "", password: "" });
      loadAccounts();
    } else setMsg(json.error || "Gagal membuat akun.");
  }

  async function handleUpdate(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    const res = await fetch("/api/admin/accounts", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(editing),
    });
    if (res.ok) {
      setMsg("NIP / Password berhasil diperbarui.");
      setEditing(null);
      loadAccounts();
    }
  }

  async function toggleActive(a: AccountRow) {
    await fetch("/api/admin/accounts", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: a.id, is_active: !a.is_active }),
    });
    loadAccounts();
  }

  async function handleDelete(id: string) {
    const res = await fetch(`/api/admin/accounts?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    if (res.ok) loadAccounts();
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#0B1F3A]">Master Data — Akun Login (NIP &amp; Password)</h1>
        <p className="text-sm text-slate-500">Buat, edit NIP, reset password, nonaktifkan, atau hapus akun Sales, Marketing, Manager Sales, Manager Marketing, Manager Teknisi, dan Teknisi.</p>
      </div>
      {msg && <div className="p-3 rounded-xl bg-sky-50 border border-sky-200 text-sky-900 text-sm">{msg}</div>}

      <form onSubmit={handleCreate} className="bg-white rounded-2xl border border-slate-200 p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
        <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })} className="px-3 py-2 rounded-xl border text-xs bg-white font-semibold">
          <option value="SALES">Sales</option>
          <option value="MARKETING">Marketing</option>
          <option value="MANAGER_SALES">Manager Sales</option>
          <option value="MANAGER_MARKETING">Manager Marketing</option>
          <option value="MANAGER_TEKNISI">Manager Teknisi</option>
          <option value="KEPALA_TEKNISI">Kepala Teknisi</option>
          <option value="TEKNISI">Teknisi</option>
        </select>
        <input type="text" required placeholder="Nama Lengkap" value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} className="px-3 py-2 rounded-xl border text-xs" />
        <select value={form.regional_id} onChange={(e) => setForm({ ...form, regional_id: Number(e.target.value) })} className="px-3 py-2 rounded-xl border text-xs bg-white">
          <option value={1}>Regional 1</option><option value={2}>Regional 2</option>
        </select>
        <input type="text" required placeholder="NIP" value={form.nip} onChange={(e) => setForm({ ...form, nip: e.target.value })} className="px-3 py-2 rounded-xl border text-xs uppercase font-mono" />
        <input type="password" required minLength={6} placeholder="Password (min 6)" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} className="px-3 py-2 rounded-xl border text-xs" />
        <button type="submit" className="px-4 py-2 rounded-xl bg-[#0B1F3A] text-white text-xs font-semibold">+ Buat Akun</button>
      </form>

      {editing && (
        <form onSubmit={handleUpdate} className="bg-amber-50 rounded-2xl border border-amber-200 p-4 flex flex-wrap gap-2 items-center">
          <span className="text-xs font-bold text-amber-900">Edit NIP / Reset Password:</span>
          <input type="text" required value={editing.nip} onChange={(e) => setEditing({ ...editing, nip: e.target.value })} className="px-3 py-1.5 rounded-lg border bg-white text-xs font-mono uppercase" />
          <input type="password" minLength={6} placeholder="Password baru (opsional)" value={editing.password} onChange={(e) => setEditing({ ...editing, password: e.target.value })} className="px-3 py-1.5 rounded-lg border bg-white text-xs" />
          <button type="submit" className="px-3 py-1.5 rounded-lg bg-[#0B1F3A] text-white text-xs font-semibold">Simpan</button>
          <button type="button" onClick={() => setEditing(null)} className="px-3 py-1.5 rounded-lg border bg-white text-xs">Batal</button>
        </form>
      )}

      <div className="bg-white rounded-2xl border border-slate-200 p-5 overflow-x-auto">
        <table className="w-full text-xs text-left">
          <thead className="bg-[#0B1F3A] text-white">
            <tr><th className="p-2.5">NIP</th><th className="p-2.5">Nama</th><th className="p-2.5">Role</th><th className="p-2.5 text-center">Status</th><th className="p-2.5 text-center">Aksi</th></tr>
          </thead>
          <tbody>
            {accounts.map((a) => (
              <tr key={a.id} className="border-b">
                <td className="p-2.5 font-mono font-bold">{a.nip}</td>
                <td className="p-2.5 font-semibold">{a.full_name}</td>
                <td className="p-2.5">{a.role}</td>
                <td className="p-2.5 text-center">
                  <button type="button" onClick={() => toggleActive(a)} className={`px-2 py-0.5 rounded-full font-semibold ${a.is_active ? "bg-emerald-100 text-emerald-700" : "bg-rose-100 text-rose-700"}`}>
                    {a.is_active ? "Aktif" : "Nonaktif"}
                  </button>
                </td>
                <td className="p-2.5 text-center space-x-1">
                  <button type="button" onClick={() => setEditing({ id: a.id, nip: a.nip, password: "" })} className="px-2 py-1 rounded bg-sky-50 text-[#0B1F3A] font-semibold">Edit NIP/Pass</button>
                  {a.role !== "ADMIN" && <button type="button" onClick={() => handleDelete(a.id)} className="px-2 py-1 rounded bg-rose-50 text-rose-700 font-semibold">Hapus</button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
