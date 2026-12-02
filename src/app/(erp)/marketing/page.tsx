"use client";

import React, { useEffect, useMemo, useState } from "react";
import { getCached, setCached, invalidateCache } from "@/lib/client-cache";

const ACOID_PRESET_SOURCES = ["Web Acoid", "ADVA", "GMB", "Tidak Diketahui", "Visit", "Google"];

interface AssignedSales {
  id: string;
  name: string;
  sales_code: string;
  regional_id: number;
  marketing_id: string | null;
  marketing_ids?: string[];
}

interface MarketingItem {
  id: string;
  code: string;
  name: string;
  email?: string | null;
  regional_id: number;
  user_id?: string | null;
  is_acoid_manager?: boolean;
  sales?: AssignedSales[];
  lead_sources?: string[];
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
  const [isAcoidManager, setIsAcoidManager] = useState(false);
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

  useEffect(() => {
    loadData();
  }, []);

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
    setIsAcoidManager(false);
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
    const leadSources = isAcoidManager ? [...ACOID_PRESET_SOURCES] : [];
    const method = editingId ? "PATCH" : "POST";
    const body = editingId
      ? {
          id: editingId,
          name,
          email,
          regional_id: regionalId,
          sales_ids: selectedSalesIds,
          is_acoid_manager: isAcoidManager,
          lead_sources: leadSources,
        }
      : {
          name,
          email,
          regional_id: regionalId,
          sales_ids: selectedSalesIds,
          is_acoid_manager: isAcoidManager,
          lead_sources: leadSources,
        };
    const res = await fetch("/api/marketing", {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const json = await res.json();
    if (res.ok) {
      let msg = editingId
        ? "Perubahan marketing & daftar sales berhasil disimpan."
        : "Marketing baru & penugasan sales berhasil ditambahkan.";
      if (wantsAccount) {
        const marketingId = editingId || json.data?.id;
        const accRes = await fetch("/api/admin/accounts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            nip: nip.trim(),
            password,
            full_name: name,
            role: "MARKETING",
            marketing_id: marketingId,
            regional_id: regionalId,
          }),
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
    if (!window.confirm("Hapus data Marketing ini? Penugasan sales milik marketing ini akan dilepas otomatis.")) return;
    const res = await fetch(`/api/marketing?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    if (res.ok) loadData(true);
  }

  const marketingNameById = useMemo(
    () => Object.fromEntries(items.map((m) => [m.id, m.name])),
    [items]
  );

  const visibleSales = allSales.filter((s) => salesRegFilter === "ALL" || String(s.regional_id) === salesRegFilter);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#0B1F3A]">Daftar Marketing &amp; Penugasan Sales</h1>
        <p className="text-sm text-slate-500">
          Manager Marketing &amp; Admin dapat mengatur profil Marketing, menandai Pengelola Web Acoid, serta memilih Sales yang dipegang (1 Sales bisa dipegang 2+ Marketing).
        </p>
        <p className="text-xs text-amber-700 mt-1">
          Call Marketing hanya menghitung sumber Google &amp; Website (lead dari FB/Meta, TikTok, &amp; Instagram hanya masuk ke hitungan Sales).
        </p>
      </div>

      <form onSubmit={handleSubmit} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
        <div className="flex flex-wrap gap-3 items-end">
          <div className="flex-1 min-w-[180px]">
            <label htmlFor="mkt-name" className="block text-xs font-semibold text-slate-600 mb-1">Nama Marketing</label>
            <input
              id="mkt-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border text-sm"
              placeholder="Nama lengkap"
            />
          </div>
          <div className="flex-1 min-w-[180px]">
            <label htmlFor="mkt-email" className="block text-xs font-semibold text-slate-600 mb-1">Email</label>
            <input
              id="mkt-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border text-sm"
              placeholder="email@company.co.id"
            />
          </div>
          <div>
            <label htmlFor="mkt-regional" className="block text-xs font-semibold text-slate-600 mb-1">Regional</label>
            <select
              id="mkt-regional"
              value={regionalId}
              onChange={(e) => setRegionalId(Number(e.target.value))}
              className="px-3 py-2 rounded-xl border text-sm bg-white"
            >
              <option value={1}>Regional 1</option>
              <option value={2}>Regional 2</option>
            </select>
          </div>
        </div>

        {/* TOGGLE PENGELOLA WEB ACOID */}
        <label
          className={`flex items-start gap-3 p-4 rounded-xl border cursor-pointer transition ${
            isAcoidManager
              ? "bg-amber-50/70 border-amber-400"
              : "bg-[#F4F8FC] border-slate-200 hover:border-amber-300"
          }`}
        >
          <input
            type="checkbox"
            checked={isAcoidManager}
            onChange={(e) => setIsAcoidManager(e.target.checked)}
            className="mt-1 w-4 h-4 accent-amber-600 cursor-pointer shrink-0"
          />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs sm:text-sm font-bold text-[#0B1F3A]">
                Tandai sebagai Pengelola Web Acoid (Auto-Hitung 6 Kategori Lead)
              </span>
              {isAcoidManager && (
                <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-amber-100 border border-amber-400 text-amber-800 text-[10px] font-bold">
                  &#9733; Pengelola Web Acoid
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-600 mt-0.5">
              Jika dicentang, otomatis menghitung 6 kategori lead (Web Acoid, ADVA, GMB, Tidak Diketahui, Visit, Google). Jika tidak dicentang, otomatis menghitung semua sumber Google &amp; Website (non-medsos) dari sales yang dipegang.
            </p>
          </div>
        </label>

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
                <label htmlFor="mkt-nip" className="block text-xs font-semibold text-slate-600 mb-1">NIP</label>
                <input
                  id="mkt-nip"
                  type="text"
                  value={nip}
                  onChange={(e) => setNip(e.target.value)}
                  autoComplete="off"
                  className="w-full px-3 py-2 rounded-xl border text-sm bg-white"
                  placeholder="Contoh: MKT001"
                />
              </div>
              <div className="flex-1 min-w-[180px]">
                <label htmlFor="mkt-pass" className="block text-xs font-semibold text-slate-600 mb-1">Password</label>
                <input
                  id="mkt-pass"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="new-password"
                  className="w-full px-3 py-2 rounded-xl border text-sm bg-white"
                  placeholder="Minimal 8 karakter"
                />
              </div>
            </div>
          </div>
        )}

        {/* PILIH SALES YANG DIPEGANG (MULTI-MARKETING) */}
        <div className="p-4 rounded-xl bg-[#F4F8FC] border border-slate-200 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-bold text-[#0B1F3A]">
                Pilih Sales yang Dipegang ({selectedSalesIds.length} dipilih)
              </p>
              <p className="text-[11px] text-slate-500">
                1 Sales dapat dipilih oleh lebih dari 1 Marketing sekaligus tanpa menghapus penugasan Marketing lain.
              </p>
            </div>
            <div className="flex items-center gap-1.5 text-xs">
              {(["ALL", "1", "2"] as const).map((reg) => (
                <button
                  key={reg}
                  type="button"
                  onClick={() => setSalesRegFilter(reg)}
                  className={`px-2.5 py-1 rounded-lg border font-semibold cursor-pointer ${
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
              const mktIds = Array.from(
                new Set([
                  ...(Array.isArray(s.marketing_ids) ? s.marketing_ids : []),
                  ...(s.marketing_id ? [s.marketing_id] : []),
                ])
              );
              const holderNames = mktIds
                .map((mid) => marketingNameById[mid])
                .filter((v): v is string => Boolean(v));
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
                    className="mt-0.5 accent-[#0B1F3A] cursor-pointer"
                  />
                  <div className="min-w-0 leading-tight">
                    <div className="truncate">{s.name}</div>
                    <div className="text-[10px] text-slate-400">Reg {s.regional_id} &bull; {s.sales_code}</div>
                    {holderNames.length > 0 && (
                      <div className="text-[10px] text-amber-700 truncate" title={`Dipegang: ${holderNames.join(", ")}`}>
                        Dipegang: {holderNames.join(", ")}
                      </div>
                    )}
                  </div>
                </label>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 rounded-xl bg-[#0B1F3A] hover:bg-[#122C52] text-white text-sm font-semibold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {saving ? "Menyimpan..." : editingId ? "Simpan Perubahan" : "+ Tambah Marketing"}
          </button>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="px-3 py-2 rounded-xl border text-sm cursor-pointer hover:bg-slate-50"
            >
              Batal
            </button>
          )}
          {statusMsg && <span className="text-xs font-semibold text-sky-700">{statusMsg}</span>}
        </div>
      </form>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {items.map((m) => {
          const handled = m.sales || [];
          const sources = m.lead_sources || [];
          const isAcoid = Boolean(m.is_acoid_manager);
          return (
            <div
              key={m.id}
              className={`rounded-2xl border p-5 flex flex-col justify-between gap-3 transition ${
                isAcoid
                  ? "border-amber-400 border-t-4 bg-amber-50/40 shadow-sm"
                  : "bg-white border-slate-200"
              }`}
            >
              <div className="space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="font-bold text-base text-[#0B1F3A]">{m.name}</h3>
                    <p className="text-xs text-slate-500">
                      {m.code} &bull; Regional {m.regional_id} {m.email ? `• ${m.email}` : ""}
                    </p>
                  </div>
                  {isAcoid && (
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-amber-100 border border-amber-400 text-amber-800 text-[11px] font-bold shrink-0">
                      &#9733; Pengelola Web Acoid
                    </span>
                  )}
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
                        <span
                          key={s.id}
                          className="px-2 py-0.5 rounded-full bg-sky-50 border border-sky-200 text-[#0B1F3A] text-[11px] font-semibold"
                        >
                          {s.name}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold text-slate-500">
                    Sumber Lead KPI:
                  </div>
                  {sources.length === 0 ? (
                    <span className="inline-block px-2 py-0.5 rounded-full bg-slate-100 border border-slate-200 text-slate-600 text-[11px] font-medium">
                      Google &amp; Website (Non-Medsos)
                    </span>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {sources.map((src) => (
                        <span
                          key={src}
                          className="px-2 py-0.5 rounded-full bg-amber-100/80 border border-amber-300 text-amber-900 text-[11px] font-semibold"
                        >
                          {src}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200/80">
                <button
                  type="button"
                  onClick={() => {
                    setEditingId(m.id);
                    setName(m.name);
                    setEmail(m.email || "");
                    setRegionalId(m.regional_id);
                    setIsAcoidManager(isAcoid);
                    setSelectedSalesIds(handled.map((s) => s.id));
                    setNip("");
                    setPassword("");
                    setEditingHasAccount(!!m.user_id);
                    setStatusMsg("");
                    window.scrollTo({ top: 0, behavior: "smooth" });
                  }}
                  className="px-3 py-1 rounded-lg bg-sky-50 hover:bg-sky-100 text-[#0B1F3A] text-xs font-semibold cursor-pointer"
                >
                  Edit &amp; Atur Sales
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(m.id)}
                  className="px-3 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold cursor-pointer"
                >
                  Hapus
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
