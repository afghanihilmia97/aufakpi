"use client";

import React, { useEffect, useMemo, useState } from "react";
import { getCached, setCached, invalidateCache } from "@/lib/client-cache";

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
  sales?: AssignedSales[];
  lead_sources?: string[];
}

interface LeadSourceOption {
  id: string;
  name: string;
}

export default function MarketingPage() {
  const [items, setItems] = useState<MarketingItem[]>([]);
  const [allSales, setAllSales] = useState<AssignedSales[]>([]);
  const [leadSourceOptions, setLeadSourceOptions] = useState<LeadSourceOption[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [regionalId, setRegionalId] = useState(1);
  const [nip, setNip] = useState("");
  const [password, setPassword] = useState("");
  const [editingHasAccount, setEditingHasAccount] = useState(false);
  const [selectedSalesIds, setSelectedSalesIds] = useState<string[]>([]);
  const [selectedLeadSources, setSelectedLeadSources] = useState<string[]>([]);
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
      const cachedSources = getCached<LeadSourceOption[]>("lead-sources:list");
      if (cachedSources) {
        setLeadSourceOptions(cachedSources);
      }
    } else {
      invalidateCache("marketing:");
      invalidateCache("dashboard:");
    }

    const [mktRes, lsRes] = await Promise.all([
      fetch("/api/marketing"),
      fetch("/api/lead-sources"),
    ]);
    const mktJson = await mktRes.json();
    setCached("marketing:list", mktJson);
    setItems(mktJson.data || []);
    setAllSales(mktJson.all_sales || []);

    if (lsRes.ok) {
      const lsJson = await lsRes.json();
      const opts = (lsJson.data || []) as LeadSourceOption[];
      setCached("lead-sources:list", opts);
      setLeadSourceOptions(opts);
    }
  }

  useEffect(() => {
    loadData();
  }, []);

  function toggleSales(salesId: string) {
    setSelectedSalesIds((prev) =>
      prev.includes(salesId) ? prev.filter((id) => id !== salesId) : [...prev, salesId]
    );
  }

  function toggleLeadSource(sourceName: string) {
    setSelectedLeadSources((prev) =>
      prev.some((s) => s.toLowerCase() === sourceName.toLowerCase())
        ? prev.filter((s) => s.toLowerCase() !== sourceName.toLowerCase())
        : [...prev, sourceName]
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
    setSelectedLeadSources([]);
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
      ? {
          id: editingId,
          name,
          email,
          regional_id: regionalId,
          sales_ids: selectedSalesIds,
          lead_sources: selectedLeadSources,
        }
      : {
          name,
          email,
          regional_id: regionalId,
          sales_ids: selectedSalesIds,
          lead_sources: selectedLeadSources,
        };
    const res = await fetch("/api/marketing", {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const json = await res.json();
    if (res.ok) {
      let msg = editingId
        ? "Perubahan marketing, daftar sales, dan sumber lead berhasil disimpan."
        : "Marketing baru, penugasan sales, dan sumber lead berhasil ditambahkan.";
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

  // Gabungkan master /api/lead-sources dengan nilai tersimpan agar tidak hilang saat edit
  const mergedLeadSources = useMemo(() => {
    const map = new Map<string, string>();
    for (const opt of leadSourceOptions) {
      const trimmed = opt.name.trim();
      if (trimmed) map.set(trimmed.toLowerCase(), trimmed);
    }
    for (const src of selectedLeadSources) {
      const trimmed = src.trim();
      if (trimmed && !map.has(trimmed.toLowerCase())) {
        map.set(trimmed.toLowerCase(), trimmed);
      }
    }
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b));
  }, [leadSourceOptions, selectedLeadSources]);

  const visibleSales = allSales.filter((s) => salesRegFilter === "ALL" || String(s.regional_id) === salesRegFilter);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#0B1F3A]">Daftar Marketing &amp; Penugasan Sales</h1>
        <p className="text-sm text-slate-500">
          Manager Marketing &amp; Admin dapat mengatur profil Marketing, memilih Sales (1 Sales bisa dipegang 2+ Marketing), serta membagi Sumber Lead KPI.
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

        {/* SUMBER LEAD YANG DIHITUNG KE KPI MARKETING INI */}
        <div className="p-4 rounded-xl bg-[#F4F8FC] border border-slate-200 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-bold text-[#0B1F3A]">
                Sumber Lead yang Dihitung ke KPI Marketing Ini (
                {selectedLeadSources.length === 0 ? "Semua Sumber" : `${selectedLeadSources.length} dipilih`})
              </p>
              <p className="text-[11px] text-slate-500">
                Kosongkan jika ingin menghitung semua Sumber Lead; centang sumber tertentu (mis. GMB, Tidak Diketahui, Google) agar masuk ke hitungan call Marketing ini.
              </p>
            </div>
            {selectedLeadSources.length > 0 && (
              <button
                type="button"
                onClick={() => setSelectedLeadSources([])}
                className="px-2.5 py-1 rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 text-xs font-semibold cursor-pointer"
              >
                Kosongkan (Semua Sumber)
              </button>
            )}
          </div>

          {mergedLeadSources.length === 0 ? (
            <p className="text-xs text-slate-400 italic">Belum ada data master Sumber Lead.</p>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2">
              {mergedLeadSources.map((src) => {
                const checked = selectedLeadSources.some((s) => s.toLowerCase() === src.toLowerCase());
                return (
                  <label
                    key={src}
                    className={`flex items-center gap-2 p-2.5 rounded-xl border text-xs cursor-pointer transition ${
                      checked
                        ? "bg-amber-50 border-amber-500 text-[#0B1F3A] font-semibold"
                        : "bg-white border-slate-200 text-slate-700 hover:border-amber-300"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleLeadSource(src)}
                      className="accent-amber-600 cursor-pointer"
                    />
                    <span className="truncate" title={src}>{src}</span>
                  </label>
                );
              })}
            </div>
          )}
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
          return (
            <div key={m.id} className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col justify-between gap-3">
              <div className="space-y-3">
                <div>
                  <h3 className="font-bold text-base text-[#0B1F3A]">{m.name}</h3>
                  <p className="text-xs text-slate-500">
                    {m.code} &bull; Regional {m.regional_id} {m.email ? `• ${m.email}` : ""}
                  </p>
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
                      Semua Sumber Lead
                    </span>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {sources.map((src) => (
                        <span
                          key={src}
                          className="px-2 py-0.5 rounded-full bg-amber-50 border border-amber-300 text-amber-800 text-[11px] font-semibold"
                        >
                          {src}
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
                    setSelectedLeadSources(sources);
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
