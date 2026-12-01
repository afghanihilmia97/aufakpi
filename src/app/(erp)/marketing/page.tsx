"use client";

import React, { useEffect, useState } from "react";
import { getCached, setCached, invalidateCache } from "@/lib/client-cache";

interface AssignedSales {
  id: string;
  name: string;
  sales_code: string;
  regional_id: number;
  marketing_id: string | null;
}

interface MarketingItem {
  id: string;
  code: string;
  name: string;
  email?: string | null;
  regional_id: number;
  user_id?: string | null;
  sales?: AssignedSales[];
}

export default function MarketingPage() {
  const [items, setItems] = useState<MarketingItem[]>([]);
  const [allSales, setAllSales] = useState<AssignedSales[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [regionalId, setRegionalId] = useState(1);
  const [nip, setNip] = useState("");
  const [password, setPassword] = useState("");
  const [editingHasAccount, setEditingHasAccount] = useState(false);
  const [selectedSalesIds, setSelectedSalesIds] = useState<string[]>([]);
  const [salesRegFilter, setSalesRegFilter] = useState<"ALL" | "1" | "2">("ALL");
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");

  async function loadData(bypass = false) {
    if (!bypass) {
      const cached = getCached<{ data: MarketingItem[]; all_sales: AssignedSales[] }>("marketing:list");
      if (cached) {
        setItems(cached.data || []);
        setAllSales(cached.all_sales || []);
      }
    } else {
      invalidateCache("marketing:");
      invalidateCache("dashboard:");
    }
    const res = await fetch("/api/marketing");
    const json = await res.json();
    setCached("marketing:list", json);
    setItems(json.data || []);
    setAllSales(json.all_sales || []);
  }

  useEffect(() => { loadData(); }, []);

  function toggleSales(salesId: string) {
    setSelectedSalesIds((prev) =>
      prev.includes(salesId) ? prev.filter((id) => id !== salesId) : [...prev, salesId]
    );
  }

  function resetForm() {
    setEditingId(null);
    setName("");
    setEmail("");
    setRegionalId(1);
    setNip("");
    setPassword("");
    setEditingHasAccount(false);
    setSelectedSalesIds([]);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setStatusMsg("");
    const wantsAccount = !editingHasAccount && (nip.trim() !== "" || password !== "");
    if (wantsAccount && (nip.trim().length < 3 || password.length < 8)) {
      setStatusMsg("Untuk membuat akun login: NIP minimal 3 karakter dan password minimal 8 karakter.");
      return;
    }
    setSaving(true);
    const method = editingId ? "PATCH" : "POST";
    const body = editingId
      ? { id: editingId, name, email, regional_id: regionalId, sales_ids: selectedSalesIds }
      : { name, email, regional_id: regionalId, sales_ids: selectedSalesIds };
    const res = await fetch("/api/marketing", {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const json = await res.json();
    if (res.ok) {
      let msg = editingId ? "Perubahan marketing & daftar sales berhasil disimpan." : "Marketing baru & penugasan sales berhasil ditambahkan.";
      if (wantsAccount) {
        const marketingId = editingId || json.data?.id;
        const accRes = await fetch("/api/admin/accounts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ nip: nip.trim(), password, full_name: name, role: "MARKETING", marketing_id: marketingId, regional_id: regionalId }),
        });
        const accJson = await accRes.json();
        msg = accRes.ok
          ? `${msg} Akun login NIP ${nip.trim().toUpperCase()} berhasil dibuat.`
          : `Data marketing tersimpan, tetapi akun login gagal dibuat: ${accJson.error || "terjadi kesalahan"}`;
      }
      setSaving(false);
      setStatusMsg(msg);
      resetForm();
      loadData(true);
    } else {
      setSaving(false);
      setStatusMsg(json.error || "Gagal menyimpan data marketing.");
    }
  }

  async function handleDelete(id: string) {
    if (!window.confirm("Hapus data Marketing ini? Sales yang dipegang akan dilepas otomatis.")) return;
    const res = await fetch(`/api/marketing?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    if (res.ok) loadData(true);
  }

  const marketingNameById = Object.fromEntries(items.map((m) => [m.id, m.name]));
  const visibleSales = allSales.filter((s) => salesRegFilter === "ALL" || String(s.regional_id) === salesRegFilter);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#0B1F3A]">Daftar Marketing &amp; Penugasan Sales</h1>
        <p className="text-sm text-slate-500">Manager Marketing &amp; Admin dapat mengatur profil Marketing sekaligus memilih Sales mana saja yang dipegang.</p>
      </div>

      <form onSubmit={handleSubmit} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
        <div className="flex flex-wrap gap-3 items-end">
          <div className="flex-1 min-w-[180px]">
            <label className="block text-xs font-semibold text-slate-600 mb-1">Nama Marketing</label>
            <input type="text" required value={name} onChange={(e) => setName(e.target.value)} className="w-full px-3 py-2 rounded-xl border text-sm" placeholder="Nama lengkap" />
          </div>
          <div className="flex-1 min-w-[180px]">
            <label className="block text-xs font-semibold text-slate-600 mb-1">Email</label>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="w-full px-3 py-2 rounded-xl border text-sm" placeholder="email@company.co.id" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Regional</label>
            <select value={regionalId} onChange={(e) => setRegionalId(Number(e.target.value))} className="px-3 py-2 rounded-xl border text-sm bg-white">
              <option value={1}>Regional 1</option>
              <option value={2}>Regional 2</option>
            </select>
          </div>
        </div>

        {/* AKUN LOGIN MARKETING */}
        {editingHasAccount ? (
          <p className="text-xs text-slate-500">Marketing ini sudah punya akun login.</p>
        ) : (
          <div className="p-4 rounded-xl bg-[#F4F8FC] border border-slate-200 space-y-3">
            <div>
              <p className="text-xs font-bold text-[#0B1F3A]">Akun Login (opsional)</p>
              <p className="text-[11px] text-slate-500">Isi NIP dan password untuk sekaligus membuat akun login Marketing. Kosongkan jika belum perlu.</p>
            </div>
            <div className="flex flex-wrap gap-3">
              <div className="flex-1 min-w-[180px]">
                <label className="block text-xs font-semibold text-slate-600 mb-1">NIP</label>
                <input type="text" value={nip} onChange={(e) => setNip(e.target.value)} autoComplete="off" className="w-full px-3 py-2 rounded-xl border text-sm bg-white" placeholder="Contoh: MKT001" />
              </div>
              <div className="flex-1 min-w-[180px]">
                <label className="block text-xs font-semibold text-slate-600 mb-1">Password</label>
                <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" className="w-full px-3 py-2 rounded-xl border text-sm bg-white" placeholder="Minimal 8 karakter" />
              </div>
            </div>
          </div>
        )}

        {/* PILIH SALES YANG DIPEGANG */}
        <div className="p-4 rounded-xl bg-[#F4F8FC] border border-slate-200 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <label className="block text-xs font-bold text-[#0B1F3A]">
                Pilih Sales yang Dipegang ({selectedSalesIds.length} dipilih)
              </label>
              <p className="text-[11px] text-slate-500">Klik nama sales untuk menugaskan atau melepas dari marketing ini.</p>
            </div>
            <div className="flex items-center gap-1.5 text-xs">
              {(["ALL", "1", "2"] as const).map((reg) => (
                <button
                  key={reg}
                  type="button"
                  onClick={() => setSalesRegFilter(reg)}
                  className={`px-2.5 py-1 rounded-lg border font-semibold ${
                    salesRegFilter === reg
                      ? "bg-[#0B1F3A] text-white border-[#0B1F3A]"
                      : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  {reg === "ALL" ? "Semua Reg" : `Regional ${reg}`}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2">
            {visibleSales.map((s) => {
              const checked = selectedSalesIds.includes(s.id);
              const otherMkt = s.marketing_id && s.marketing_id !== editingId ? marketingNameById[s.marketing_id] : null;
              return (
                <label
                  key={s.id}
                  className={`flex items-start gap-2 p-2.5 rounded-xl border text-xs cursor-pointer transition ${
                    checked
                      ? "bg-sky-50 border-sky-500 text-[#0B1F3A] font-semibold"
                      : "bg-white border-slate-200 text-slate-700 hover:border-sky-300"
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleSales(s.id)}
                    className="mt-0.5 accent-[#0B1F3A]"
                  />
                  <div className="min-w-0 leading-tight">
                    <div className="truncate">{s.name}</div>
                    <div className="text-[10px] text-slate-400">Reg {s.regional_id} &bull; {s.sales_code}</div>
                    {otherMkt && (
                      <div className="text-[10px] text-amber-600 truncate">Dipegang: {otherMkt}</div>
                    )}
                  </div>
                </label>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button type="submit" disabled={saving} className="px-4 py-2 rounded-xl bg-[#0B1F3A] text-white text-sm font-semibold disabled:opacity-50">
            {saving ? "Menyimpan..." : editingId ? "Simpan Perubahan" : "+ Tambah Marketing"}
          </button>
          {editingId && (
            <button type="button" onClick={resetForm} className="px-3 py-2 rounded-xl border text-sm">Batal</button>
          )}
          {statusMsg && <span className="text-xs font-semibold text-sky-700">{statusMsg}</span>}
        </div>
      </form>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {items.map((m) => {
          const handled = m.sales || [];
          return (
            <div key={m.id} className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col justify-between gap-3">
              <div className="space-y-2.5">
                <div>
                  <h3 className="font-bold text-base text-[#0B1F3A]">{m.name}</h3>
                  <p className="text-xs text-slate-500">{m.code} &bull; Regional {m.regional_id} {m.email ? `• ${m.email}` : ""}</p>
                </div>
                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold text-slate-500">
                    Sales yang Dipegang ({handled.length}):
                  </div>
                  {handled.length === 0 ? (
                    <span className="inline-block text-[11px] text-slate-400 italic">Belum ada sales dipilih</span>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {handled.map((s) => (
                        <span key={s.id} className="px-2 py-0.5 rounded-full bg-sky-50 border border-sky-200 text-[#0B1F3A] text-[11px] font-semibold">
                          {s.name}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t">
                <button
                  type="button"
                  onClick={() => {
                    setEditingId(m.id);
                    setName(m.name);
                    setEmail(m.email || "");
                    setRegionalId(m.regional_id);
                    setSelectedSalesIds(handled.map((s) => s.id));
                    setNip("");
                    setPassword("");
                    setEditingHasAccount(!!m.user_id);
                    setStatusMsg("");
                    window.scrollTo({ top: 0, behavior: "smooth" });
                  }}
                  className="px-3 py-1 rounded-lg bg-sky-50 text-[#0B1F3A] text-xs font-semibold"
                >
                  Edit &amp; Atur Sales
                </button>
                <button type="button" onClick={() => handleDelete(m.id)} className="px-3 py-1 rounded-lg bg-rose-50 text-rose-700 text-xs font-semibold">Hapus</button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
