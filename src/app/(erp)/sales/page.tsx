"use client";

import { NumericInput } from "@/components/ui/NumericInput";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { TablePaginationBar } from "@/components/ui/TablePagination";
import { useTablePagination } from "@/hooks/useTablePagination";

interface SalesItem {
  id: string;
  sales_code: string;
  name: string;
  username: string;
  regional_id: number;
  marketing_id: string | null;
  marketing?: { name: string } | null;
  user_id?: string | null;
  default_monthly_target: number;
  is_active: boolean;
  sheet_webhook_url?: string | null;
}

interface MarketingOpt {
  id: string;
  name: string;
  regional_id: number;
}

export default function SalesPage() {
  const [items, setItems] = useState<SalesItem[]>([]);
  const pagination = useTablePagination(items, 20);
  const [marketings, setMarketings] = useState<MarketingOpt[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [editingHasAccount, setEditingHasAccount] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const [form, setForm] = useState({
    name: "",
    username: "",
    regional_id: 1,
    marketing_id: "",
    default_monthly_target: 150,
    is_active: true,
    sheet_webhook_url: "",
  });

  async function loadData() {
    const [sRes, mRes] = await Promise.all([fetch("/api/sales"), fetch("/api/marketing")]);
    const sJson = await sRes.json();
    const mJson = await mRes.json();
    setItems(sJson.data || []);
    setMarketings(mJson.data || []);
  }

  useEffect(() => { loadData(); }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setStatusMsg("");
    const wantsAccount = !editingHasAccount && password !== "";
    if (wantsAccount && (form.username.trim().length < 3 || password.length < 8)) {
      setStatusMsg("Untuk membuat akun login: NIP minimal 3 karakter dan password minimal 8 karakter.");
      return;
    }
    const payload = {
      ...form,
      marketing_id: form.marketing_id || null,
      sheet_webhook_url: form.sheet_webhook_url.trim() || null,
      ...(editingId ? { id: editingId } : {}),
    };
    const res = await fetch("/api/sales", {
      method: editingId ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    if (res.ok) {
      let msg = editingId ? "Perubahan data Sales berhasil disimpan." : "Sales baru berhasil ditambahkan.";
      if (wantsAccount) {
        const salesId = editingId || json.data?.id;
        const accRes = await fetch("/api/admin/accounts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ nip: form.username.trim(), password, full_name: form.name, role: "SALES", sales_id: salesId, regional_id: form.regional_id }),
        });
        const accJson = await accRes.json();
        msg = accRes.ok
          ? `${msg} Akun login NIP ${form.username.trim().toUpperCase()} berhasil dibuat.`
          : `Data sales tersimpan, tetapi akun login gagal dibuat: ${accJson.error || "terjadi kesalahan"}`;
      }
      setStatusMsg(msg);
      setEditingId(null);
      setPassword("");
      setEditingHasAccount(false);
      setForm({ name: "", username: "", regional_id: 1, marketing_id: "", default_monthly_target: 150, is_active: true, sheet_webhook_url: "" });
      loadData();
    } else {
      setStatusMsg(json.error || "Gagal menyimpan data sales.");
    }
  }

  async function handleDelete(id: string) {
    const res = await fetch(`/api/sales?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    if (res.ok) loadData();
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#0B1F3A]">Daftar Tim Sales</h1>
        <p className="text-sm text-slate-500">Manager Sales &amp; Admin dapat menambah, mengedit, dan menghapus data Sales.</p>
      </div>

      <form onSubmit={handleSubmit} className="bg-white rounded-2xl border border-slate-200 p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-3 items-end">
        <input type="text" required placeholder="Nama Sales" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="px-3 py-2 rounded-xl border text-xs" />
        <input type="text" required placeholder="NIP / Username" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} className="px-3 py-2 rounded-xl border text-xs" />
        <select value={form.regional_id} onChange={(e) => setForm({ ...form, regional_id: Number(e.target.value) })} className="px-3 py-2 rounded-xl border text-xs bg-white">
          <option value={1}>Regional 1</option>
          <option value={2}>Regional 2</option>
        </select>
        <select value={form.marketing_id} onChange={(e) => setForm({ ...form, marketing_id: e.target.value })} className="px-3 py-2 rounded-xl border text-xs bg-white">
          <option value="">-- Pilih Marketing --</option>
          {marketings.map((m) => <option key={m.id} value={m.id}>{m.name} (R{m.regional_id})</option>)}
        </select>
        <NumericInput min={1} required value={form.default_monthly_target} onValueChange={(v) => setForm({ ...form, default_monthly_target: v })} className="px-3 py-2 rounded-xl border text-xs tabular-nums" placeholder="Target" />
        {editingHasAccount ? (
          <div className="px-3 py-2 text-[11px] text-slate-500">Sudah punya akun login</div>
        ) : (
          <input type="password" autoComplete="new-password" placeholder="Password akun (opsional)" value={password} onChange={(e) => setPassword(e.target.value)} className="px-3 py-2 rounded-xl border text-xs" />
        )}
        <button type="submit" className="px-4 py-2 rounded-xl bg-[#0B1F3A] hover:bg-[#122C52] text-white text-xs font-semibold cursor-pointer">
          {editingId ? "Simpan Edit" : "+ Tambah Sales"}
        </button>
        <div className="col-span-full flex flex-wrap items-center gap-2">
          <label htmlFor="sales-sheet-webhook" className="text-[11px] font-semibold text-slate-600 shrink-0">
            Link Webhook Google Sheet (opsional):
          </label>
          <input
            id="sales-sheet-webhook"
            type="url"
            placeholder="https://script.google.com/macros/s/.../exec"
            value={form.sheet_webhook_url}
            onChange={(e) => setForm({ ...form, sheet_webhook_url: e.target.value })}
            className="flex-1 min-w-[260px] px-3 py-2 rounded-xl border text-xs bg-white"
          />
          {editingId && (
            <button
              type="button"
              onClick={() => {
                setEditingId(null);
                setPassword("");
                setEditingHasAccount(false);
                setStatusMsg("");
                setForm({ name: "", username: "", regional_id: 1, marketing_id: "", default_monthly_target: 150, is_active: true, sheet_webhook_url: "" });
              }}
              className="px-3 py-2 rounded-xl border text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
            >
              Batal
            </button>
          )}
        </div>
        {statusMsg && <p className="col-span-full text-xs font-semibold text-sky-700">{statusMsg}</p>}
      </form>

      <div className="bg-white rounded-2xl border border-slate-200 p-5 overflow-x-auto">
        <table className="w-full text-xs text-left">
          <thead className="bg-[#0B1F3A] text-white">
            <tr>
              <th className="p-2.5">Kode</th><th className="p-2.5">Nama Sales</th><th className="p-2.5">Regional</th><th className="p-2.5">Marketing</th><th className="p-2.5">Google Sheet</th><th className="p-2.5 text-right">Target</th><th className="p-2.5 text-center">Aksi</th>
            </tr>
          </thead>
          <tbody>
            {pagination.paginatedItems.map((s) => (
              <tr key={s.id} className="border-b">
                <td className="p-2.5 text-slate-500">{s.sales_code}</td>
                <td className="p-2.5 font-bold text-[#0B1F3A]">{s.name}</td>
                <td className="p-2.5">Regional {s.regional_id}</td>
                <td className="p-2.5">{s.marketing?.name || "-"}</td>
                <td className="p-2.5">
                  {s.sheet_webhook_url ? (
                    <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-300 text-emerald-700 text-[10px] font-semibold" title={s.sheet_webhook_url}>
                      Terhubung
                    </span>
                  ) : (
                    <span className="text-slate-400">-</span>
                  )}
                </td>
                <td className="p-2.5 text-right">{s.default_monthly_target}</td>
                <td className="p-2.5 text-center space-x-1.5">
                  <Link href={`/sales/${s.id}`} className="px-2 py-1 rounded bg-[#0B1F3A] text-white font-semibold">Detail</Link>
                  <button type="button" onClick={() => { setEditingId(s.id); setPassword(""); setEditingHasAccount(!!s.user_id); setStatusMsg(""); setForm({ name: s.name, username: s.username, regional_id: s.regional_id, marketing_id: s.marketing_id || "", default_monthly_target: s.default_monthly_target, is_active: s.is_active, sheet_webhook_url: s.sheet_webhook_url || "" }); }} className="px-2 py-1 rounded bg-sky-50 text-[#0B1F3A] font-semibold cursor-pointer">Edit</button>
                  <button type="button" onClick={() => handleDelete(s.id)} className="px-2 py-1 rounded bg-rose-50 text-rose-700 font-semibold cursor-pointer">Hapus</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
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
      </div>
    </div>
  );
}
