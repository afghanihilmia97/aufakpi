"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { CheckCircle2, Pencil, Plus, Search, Trash2, Wallet, X } from "lucide-react";

interface AdBudgetRow {
  id: string;
  sales_name: string;
  sales_id?: string | null;
  period_year: number;
  period_month: number;
  is_topup: boolean;
  topup_amount: number;
  topup_date?: string | null;
  remaining_budget: number;
  active_ads: string;
  platforms: string[];
  ad_status: "AKTIF" | "PAUSED" | "BELUM_JALAN";
  notes?: string | null;
  updated_by?: string | null;
}

interface SalesOpt {
  id: string;
  name: string;
  sales_code: string;
}

const MONTH_NAMES = [
  "",
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];

const PLATFORM_CHOICES = ["Meta Ads", "TikTok Ads", "Instagram Ads", "Facebook Ads", "YouTube Ads"];

export function SocialMediaBudgetPanel() {
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [topupFilter, setTopupFilter] = useState<"ALL" | "TOPUP" | "NOT_TOPUP">("ALL");
  const [search, setSearch] = useState("");

  const [rows, setRows] = useState<AdBudgetRow[]>([]);
  const [salesList, setSalesList] = useState<SalesOpt[]>([]);
  const [canEdit, setCanEdit] = useState(false);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState("");

  const [modalOpen, setModalOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    sales_id: "",
    sales_name: "",
    is_topup: false,
    topup_amount: "0",
    topup_date: "",
    remaining_budget: "0",
    active_ads: "",
    platforms: [] as string[],
    ad_status: "BELUM_JALAN" as "AKTIF" | "PAUSED" | "BELUM_JALAN",
    notes: "",
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(
        `/api/marketing/social-media-budgets?year=${year}&month=${month}`,
        { cache: "no-store" }
      );
      const json = await res.json();
      if (res.ok) {
        setRows((json.data || []) as AdBudgetRow[]);
        setSalesList((json.sales_list || []) as SalesOpt[]);
        setCanEdit(Boolean(json.canEdit));
      }
    } finally {
      setLoading(false);
    }
  }, [year, month]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (topupFilter === "TOPUP" && !r.is_topup) return false;
      if (topupFilter === "NOT_TOPUP" && r.is_topup) return false;
      if (q && !`${r.sales_name} ${r.active_ads} ${(r.platforms || []).join(" ")}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [rows, topupFilter, search]);

  const kpis = useMemo(() => {
    const totalSales = rows.length;
    const topupCount = rows.filter((r) => r.is_topup).length;
    const notTopupCount = totalSales - topupCount;
    const activeAdsCount = rows.filter((r) => r.ad_status === "AKTIF").length;
    return { totalSales, topupCount, notTopupCount, activeAdsCount };
  }, [rows]);

  function openNew() {
    setEditId(null);
    const first = salesList[0];
    setForm({
      sales_id: first?.id || "",
      sales_name: first?.name || "",
      is_topup: false,
      topup_amount: "0",
      topup_date: "",
      remaining_budget: "0",
      active_ads: "",
      platforms: ["Meta Ads"],
      ad_status: "BELUM_JALAN",
      notes: "",
    });
    setModalOpen(true);
  }

  function openEdit(r: AdBudgetRow) {
    setEditId(r.id);
    setForm({
      sales_id: r.sales_id || "",
      sales_name: r.sales_name,
      is_topup: Boolean(r.is_topup),
      topup_amount: String(r.topup_amount || 0),
      topup_date: r.topup_date || "",
      remaining_budget: String(r.remaining_budget || 0),
      active_ads: r.active_ads || "",
      platforms: Array.isArray(r.platforms) ? r.platforms : [],
      ad_status: r.ad_status || "BELUM_JALAN",
      notes: r.notes || "",
    });
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setMsg("");
    try {
      const res = await fetch("/api/marketing/social-media-budgets", {
        method: editId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(editId ? { id: editId } : {}),
          sales_id: form.sales_id || null,
          sales_name: form.sales_name,
          period_year: year,
          period_month: month,
          is_topup: form.is_topup,
          topup_amount: Number(form.topup_amount || 0),
          topup_date: form.topup_date || null,
          remaining_budget: Number(form.remaining_budget || 0),
          active_ads: form.active_ads,
          platforms: form.platforms,
          ad_status: form.ad_status,
          notes: form.notes || null,
        }),
      });
      const json = await res.json();
      if (res.ok) {
        setModalOpen(false);
        setMsg(editId ? "Data budget iklan berhasil diperbarui." : "Data budget iklan berhasil ditambahkan.");
        loadData();
      } else {
        setMsg(json.error || "Gagal menyimpan data.");
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: string) {
    if (!window.confirm("Hapus catatan budget iklan sales ini?")) return;
    const res = await fetch(`/api/marketing/social-media-budgets?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    if (res.ok) {
      setMsg("Data dihapus.");
      loadData();
    }
  }

  return (
    <div className="space-y-4">
      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <div className="text-xs font-semibold text-slate-500">Total Sales Tercatat</div>
          <div className="text-2xl font-extrabold text-[#0F1C2E] mt-0.5 tabular-nums">{kpis.totalSales}</div>
        </div>
        <button
          type="button"
          onClick={() => setTopupFilter((prev) => (prev === "TOPUP" ? "ALL" : "TOPUP"))}
          className={`text-left bg-white rounded-2xl border p-4 cursor-pointer transition ${
            topupFilter === "TOPUP" ? "ring-2 ring-[#00A8E8] border-[#00A8E8]" : "border-emerald-200"
          }`}
        >
          <div className="text-xs font-semibold text-emerald-700">Sudah Top-Up</div>
          <div className="text-2xl font-extrabold text-emerald-800 mt-0.5 tabular-nums">{kpis.topupCount}</div>
        </button>
        <button
          type="button"
          onClick={() => setTopupFilter((prev) => (prev === "NOT_TOPUP" ? "ALL" : "NOT_TOPUP"))}
          className={`text-left bg-white rounded-2xl border p-4 cursor-pointer transition ${
            topupFilter === "NOT_TOPUP" ? "ring-2 ring-[#00A8E8] border-[#00A8E8]" : "border-rose-200"
          }`}
        >
          <div className="text-xs font-semibold text-rose-700">Belum Top-Up</div>
          <div className="text-2xl font-extrabold text-rose-800 mt-0.5 tabular-nums">{kpis.notTopupCount}</div>
        </button>
        <div className="bg-white rounded-2xl border border-sky-200 p-4">
          <div className="text-xs font-semibold text-sky-800">Total Iklan Aktif</div>
          <div className="text-2xl font-extrabold text-[#0F1C2E] mt-0.5 tabular-nums">{kpis.activeAdsCount}</div>
        </div>
      </div>

      {msg && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-900 flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" aria-hidden="true" />
            {msg}
          </span>
          <button type="button" onClick={() => setMsg("")} className="cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Filter & Table */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" aria-hidden="true" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama sales atau campaign..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border text-xs bg-white"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={month}
              onChange={(e) => setMonth(Number(e.target.value))}
              className="px-3 py-2 rounded-xl border text-xs bg-white font-semibold cursor-pointer"
            >
              {MONTH_NAMES.slice(1).map((m, i) => (
                <option key={m} value={i + 1}>{m}</option>
              ))}
            </select>
            <select
              value={year}
              onChange={(e) => setYear(Number(e.target.value))}
              className="px-3 py-2 rounded-xl border text-xs bg-white font-semibold cursor-pointer"
            >
              {[2025, 2026, 2027].map((y) => (
                <option key={y} value={y}>{y}</option>
              ))}
            </select>
            <select
              value={topupFilter}
              onChange={(e) => setTopupFilter(e.target.value as "ALL" | "TOPUP" | "NOT_TOPUP")}
              className="px-3 py-2 rounded-xl border text-xs bg-white font-semibold cursor-pointer"
            >
              <option value="ALL">Semua Status Top-Up</option>
              <option value="TOPUP">Sudah Top-Up</option>
              <option value="NOT_TOPUP">Belum Top-Up</option>
            </select>
            {canEdit && (
              <button
                type="button"
                onClick={openNew}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0F1C2E] text-white text-xs font-semibold hover:bg-[#1a2d47] cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" /> Tambah / Update Budget
              </button>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-[#0F1C2E] text-white">
              <tr>
                <th className="p-2.5">Nama Sales</th>
                <th className="p-2.5 text-center">Status Top-Up</th>
                <th className="p-2.5 text-right">Nominal &amp; Tgl Top-Up</th>
                <th className="p-2.5 text-right">Sisa Budget</th>
                <th className="p-2.5">Platform &amp; Campaign Aktif</th>
                <th className="p-2.5 text-center">Status Iklan</th>
                {canEdit && <th className="p-2.5 text-center">Aksi</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr><td colSpan={canEdit ? 7 : 6} className="p-6 text-center text-slate-400">Memuat monitoring budget iklan...</td></tr>
              ) : filtered.length === 0 ? (
                <tr><td colSpan={canEdit ? 7 : 6} className="p-6 text-center text-slate-400">Belum ada data budget iklan untuk periode {MONTH_NAMES[month]} {year}.</td></tr>
              ) : (
                filtered.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50 align-top">
                    <td className="p-2.5 font-bold text-[#0F1C2E] whitespace-nowrap">{r.sales_name}</td>
                    <td className="p-2.5 text-center whitespace-nowrap">
                      <span
                        className={`px-2.5 py-0.5 rounded-full border text-[10px] font-bold ${
                          r.is_topup
                            ? "bg-emerald-100 text-emerald-900 border-emerald-200"
                            : "bg-rose-100 text-rose-800 border-rose-200"
                        }`}
                      >
                        {r.is_topup ? "Sudah Top-Up" : "Belum Top-Up"}
                      </span>
                    </td>
                    <td className="p-2.5 text-right tabular-nums whitespace-nowrap">
                      <div className="font-bold text-[#0F1C2E]">
                        Rp {Number(r.topup_amount || 0).toLocaleString("id-ID")}
                      </div>
                      <div className="text-[10px] text-slate-500">{r.topup_date || "-"}</div>
                    </td>
                    <td className="p-2.5 text-right font-bold text-sky-900 tabular-nums whitespace-nowrap">
                      Rp {Number(r.remaining_budget || 0).toLocaleString("id-ID")}
                    </td>
                    <td className="p-2.5 max-w-[260px]">
                      <div className="flex flex-wrap gap-1 mb-1">
                        {(r.platforms || []).map((p) => (
                          <span key={p} className="px-1.5 py-0.5 rounded bg-sky-50 text-sky-800 border border-sky-200 text-[10px] font-semibold">
                            {p}
                          </span>
                        ))}
                      </div>
                      <div className="text-slate-700">{r.active_ads || "-"}</div>
                    </td>
                    <td className="p-2.5 text-center whitespace-nowrap">
                      <span
                        className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${
                          r.ad_status === "AKTIF"
                            ? "bg-emerald-100 text-emerald-900 border-emerald-200"
                            : r.ad_status === "PAUSED"
                              ? "bg-amber-100 text-amber-900 border-amber-200"
                              : "bg-slate-100 text-slate-600 border-slate-200"
                        }`}
                      >
                        {r.ad_status === "AKTIF" ? "Aktif" : r.ad_status === "PAUSED" ? "Paused" : "Belum Jalan"}
                      </span>
                    </td>
                    {canEdit && (
                      <td className="p-2.5 text-center whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEdit(r)}
                            className="p-1.5 rounded-lg bg-sky-50 text-[#0F1C2E] hover:bg-sky-100 cursor-pointer"
                            title="Edit"
                          >
                            <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(r.id)}
                            className="p-1.5 rounded-lg bg-rose-50 text-rose-700 hover:bg-rose-100 cursor-pointer"
                            title="Hapus"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Tambah / Update Budget Iklan */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4"
          onClick={() => setModalOpen(false)}
        >
          <form
            onSubmit={handleSave}
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-lg w-full shadow-2xl border border-slate-200 overflow-hidden"
          >
            <div className="bg-[#0F1C2E] text-white px-5 py-4 flex items-center justify-between">
              <div className="flex items-center gap-2 font-bold text-sm">
                <Wallet className="w-4 h-4 text-[#00A8E8]" aria-hidden="true" />
                {editId ? "Update Budget & Iklan Sales" : "Tambah Budget & Iklan Sales"}
              </div>
              <button type="button" onClick={() => setModalOpen(false)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-600 mb-1">Nama Sales</label>
                <select
                  required
                  value={form.sales_name}
                  onChange={(e) => {
                    const picked = salesList.find((s) => s.name === e.target.value);
                    setForm({ ...form, sales_name: e.target.value, sales_id: picked?.id || "" });
                  }}
                  className="w-full px-3 py-2 rounded-xl border bg-white"
                >
                  <option value="">-- Pilih Sales --</option>
                  {salesList.map((s) => (
                    <option key={s.id} value={s.name}>{s.name} ({s.sales_code})</option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="flex items-center gap-2 font-semibold text-[#0F1C2E] cursor-pointer pt-2">
                  <input
                    type="checkbox"
                    checked={form.is_topup}
                    onChange={(e) => setForm({ ...form, is_topup: e.target.checked })}
                    className="w-4 h-4 accent-[#00A8E8]"
                  />
                  Sudah Top-Up
                </label>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Tanggal Top-Up</label>
                  <input
                    type="date"
                    value={form.topup_date}
                    onChange={(e) => setForm({ ...form, topup_date: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border bg-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Nominal Top-Up (Rp)</label>
                  <input
                    type="number"
                    min={0}
                    value={form.topup_amount}
                    onChange={(e) => setForm({ ...form, topup_amount: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border bg-white tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Sisa Budget (Rp)</label>
                  <input
                    type="number"
                    min={0}
                    value={form.remaining_budget}
                    onChange={(e) => setForm({ ...form, remaining_budget: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border bg-white tabular-nums"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-600 mb-1">Platform Iklan</label>
                <div className="flex flex-wrap gap-1.5">
                  {PLATFORM_CHOICES.map((p) => {
                    const active = form.platforms.includes(p);
                    return (
                      <button
                        key={p}
                        type="button"
                        onClick={() =>
                          setForm((prev) => ({
                            ...prev,
                            platforms: active
                              ? prev.platforms.filter((x) => x !== p)
                              : [...prev.platforms, p],
                          }))
                        }
                        className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                          active
                            ? "bg-[#0F1C2E] text-white border-[#0F1C2E]"
                            : "bg-slate-50 text-slate-600 border-slate-200"
                        }`}
                      >
                        {p}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Campaign / Iklan Dijalankan</label>
                  <input
                    type="text"
                    value={form.active_ads}
                    onChange={(e) => setForm({ ...form, active_ads: e.target.value })}
                    placeholder="Contoh: Lead Sewa JKT + Video Reels"
                    className="w-full px-3 py-2 rounded-xl border bg-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Status Iklan</label>
                  <select
                    value={form.ad_status}
                    onChange={(e) => setForm({ ...form, ad_status: e.target.value as "AKTIF" | "PAUSED" | "BELUM_JALAN" })}
                    className="w-full px-3 py-2 rounded-xl border bg-white"
                  >
                    <option value="AKTIF">Aktif</option>
                    <option value="PAUSED">Paused</option>
                    <option value="BELUM_JALAN">Belum Jalan</option>
                  </select>
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-xl border cursor-pointer">
                  Batal
                </button>
                <button type="submit" disabled={saving} className="px-4 py-2 rounded-xl bg-[#0F1C2E] text-white font-semibold cursor-pointer">
                  {saving ? "Menyimpan..." : "Simpan"}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
