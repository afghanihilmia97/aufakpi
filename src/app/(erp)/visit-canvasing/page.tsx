"use client";

import React, { useEffect, useMemo, useState } from "react";
import { MapPin, CheckCircle2, Image as ImageIcon, X } from "lucide-react";
import { getCached, setCached, invalidateCache } from "@/lib/client-cache";

type VisitType = "VISIT" | "CANVASING";
type VisitStatus = "TERJADWAL" | "SELESAI" | "BATAL";

interface VisitItem {
  id: string;
  sales_id: string;
  visit_date: string;
  visit_time: string;
  visit_type: VisitType;
  customer_name: string;
  instansi: string;
  phone?: string | null;
  location: string;
  status: VisitStatus;
  notes?: string | null;
  proof_url?: string | null;
  sales?: { id: string; name: string; sales_code: string; regional_id: number } | null;
}

interface SalesOption {
  id: string;
  name: string;
  sales_code: string;
  regional_id: number;
}

interface ViewerInfo {
  role: string;
  sales_id: string | null;
  full_name: string;
}

const STATUS_BADGE: Record<VisitStatus, string> = {
  TERJADWAL: "bg-amber-100 text-amber-800 border-amber-200",
  SELESAI: "bg-emerald-100 text-emerald-800 border-emerald-200",
  BATAL: "bg-rose-100 text-rose-700 border-rose-200",
};

export default function VisitCanvasingPage() {
  const [items, setItems] = useState<VisitItem[]>([]);
  const [salesList, setSalesList] = useState<SalesOption[]>([]);
  const [viewer, setViewer] = useState<ViewerInfo | null>(null);
  const [loading, setLoading] = useState(true);

  const [filterStatus, setFilterStatus] = useState<"ALL" | VisitStatus>("ALL");
  const [filterType, setFilterType] = useState<"ALL" | VisitType>("ALL");
  const [filterSalesId, setFilterSalesId] = useState<string>("ALL");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");

  const [editingId, setEditingId] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const emptyForm = {
    sales_id: "",
    visit_date: new Date().toISOString().slice(0, 10),
    visit_time: "09:00",
    visit_type: "VISIT" as VisitType,
    customer_name: "",
    instansi: "",
    phone: "",
    location: "",
    status: "TERJADWAL" as VisitStatus,
    notes: "",
    proof_url: "",
  };
  const [form, setForm] = useState(emptyForm);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search), 200);
    return () => clearTimeout(t);
  }, [search]);

  async function loadData(bypass = false) {
    const cacheKey = `visits:${filterSalesId}`;
    if (!bypass) {
      const cached = getCached<{ data: VisitItem[]; viewer?: ViewerInfo; sales?: SalesOption[] }>(cacheKey);
      if (cached) {
        setItems(cached.data || []);
        if (cached.viewer) setViewer(cached.viewer);
        if (cached.sales) setSalesList(cached.sales);
        setLoading(false);
      } else {
        setLoading(true);
      }
    } else {
      invalidateCache("visits:");
      setLoading(true);
    }

    const qs = new URLSearchParams();
    if (filterSalesId !== "ALL") qs.set("salesId", filterSalesId);
    const [vRes, sRes] = await Promise.all([
      fetch(`/api/visit-canvasing${qs.toString() ? `?${qs.toString()}` : ""}`),
      fetch("/api/sales"),
    ]);
    const vJson = await vRes.json();
    const sJson = await sRes.json();
    const loadedSales: SalesOption[] = sJson.data || [];

    setItems(vJson.data || []);
    if (vJson.viewer) setViewer(vJson.viewer);
    setSalesList(loadedSales);
    if (!form.sales_id && loadedSales[0]?.id) {
      setForm((prev) => ({ ...prev, sales_id: loadedSales[0].id }));
    }
    setCached(cacheKey, { data: vJson.data || [], viewer: vJson.viewer, sales: loadedSales });
    setLoading(false);
  }

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterSalesId]);

  async function handleProofUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setStatusMsg("");
    const fd = new FormData();
    fd.append("file", file);
    const res = await fetch("/api/upload", { method: "POST", body: fd });
    const json = await res.json();
    setUploading(false);
    if (res.ok && json.url) {
      setForm((prev) => ({ ...prev, proof_url: json.url }));
    } else {
      setStatusMsg(json.error || "Gagal mengunggah foto bukti kunjungan.");
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setStatusMsg("");
    const url = editingId ? `/api/visit-canvasing/${editingId}` : "/api/visit-canvasing";
    const method = editingId ? "PATCH" : "POST";
    const payload = {
      visit_date: form.visit_date,
      visit_time: form.visit_time.slice(0, 5),
      visit_type: form.visit_type,
      customer_name: form.customer_name,
      instansi: form.instansi || "Pribadi",
      phone: form.phone || null,
      location: form.location,
      status: form.status,
      notes: form.notes || null,
      proof_url: form.proof_url || null,
      ...(viewer?.role === "ADMIN" && form.sales_id ? { sales_id: form.sales_id } : {}),
    };
    const res = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    setSaving(false);
    if (res.ok) {
      setStatusMsg(editingId ? "Jadwal kunjungan berhasil diperbarui." : "Jadwal kunjungan berhasil disimpan.");
      setEditingId(null);
      setForm({ ...emptyForm, sales_id: form.sales_id });
      loadData(true);
    } else {
      setStatusMsg(json.error || "Gagal menyimpan jadwal kunjungan.");
    }
  }

  async function handleMarkDone(id: string) {
    const res = await fetch(`/api/visit-canvasing/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "SELESAI" }),
    });
    if (res.ok) loadData(true);
  }

  async function handleDelete(id: string) {
    if (!window.confirm("Hapus jadwal kunjungan ini?")) return;
    const res = await fetch(`/api/visit-canvasing/${id}`, { method: "DELETE" });
    if (res.ok) loadData(true);
  }

  const counts = useMemo(() => {
    let scheduled = 0;
    let done = 0;
    let canvasing = 0;
    for (const it of items) {
      if (it.status === "TERJADWAL") scheduled++;
      else if (it.status === "SELESAI") done++;
      if (it.visit_type === "CANVASING") canvasing++;
    }
    return { total: items.length, scheduled, done, canvasing };
  }, [items]);

  const filtered = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    return items.filter((it) => {
      if (filterStatus !== "ALL" && it.status !== filterStatus) return false;
      if (filterType !== "ALL" && it.visit_type !== filterType) return false;
      if (q) {
        return `${it.customer_name} ${it.instansi} ${it.location} ${it.notes || ""} ${it.sales?.name || ""}`.toLowerCase().includes(q);
      }
      return true;
    });
  }, [items, filterStatus, filterType, debouncedSearch]);

  const canEdit = viewer?.role === "SALES" || viewer?.role === "ADMIN";
  const isSalesRole = viewer?.role === "SALES";

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#0B1F3A] flex items-center gap-2">
          <MapPin className="w-6 h-6 text-sky-600" /> Visit &amp; Canvasing Sales
        </h1>
        <p className="text-sm text-slate-500">
          Jadwalkan kunjungan prospek &amp; canvasing lapangan harian lengkap dengan status dan bukti foto kunjungan.
        </p>
      </div>

      {/* Ringkasan Jadwal */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <div className="text-xs text-slate-500">Total Jadwal</div>
          <div className="text-2xl font-extrabold text-[#0B1F3A] mt-0.5">{counts.total}</div>
        </div>
        <div className="bg-white rounded-2xl border border-amber-200 p-4">
          <div className="text-xs text-amber-700 font-semibold">Terjadwal</div>
          <div className="text-2xl font-extrabold text-amber-700 mt-0.5">{counts.scheduled}</div>
        </div>
        <div className="bg-white rounded-2xl border border-emerald-200 p-4">
          <div className="text-xs text-emerald-700 font-semibold">Selesai Dikunjungi</div>
          <div className="text-2xl font-extrabold text-emerald-700 mt-0.5">{counts.done}</div>
        </div>
        <div className="bg-white rounded-2xl border border-sky-200 p-4">
          <div className="text-xs text-sky-700 font-semibold">Canvasing Lapangan</div>
          <div className="text-2xl font-extrabold text-sky-700 mt-0.5">{counts.canvasing}</div>
        </div>
      </div>

      {/* Form Penjadwalan */}
      {canEdit && (
        <form onSubmit={handleSubmit} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#0B1F3A]">
              {editingId ? "Edit Jadwal Kunjungan" : "Jadwalkan Visit / Canvasing Baru"}
            </h2>
            {statusMsg && <span className="text-xs font-semibold text-sky-700">{statusMsg}</span>}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {!isSalesRole && (
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">Sales</label>
                <select value={form.sales_id} onChange={(e) => setForm({ ...form, sales_id: e.target.value })} className="w-full px-3 py-2 rounded-xl border text-xs bg-white">
                  {salesList.map((s) => (
                    <option key={s.id} value={s.id}>{s.name} ({s.sales_code})</option>
                  ))}
                </select>
              </div>
            )}
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Tanggal Kunjungan</label>
              <input type="date" required value={form.visit_date} onChange={(e) => setForm({ ...form, visit_date: e.target.value })} className="w-full px-3 py-2 rounded-xl border text-xs bg-white" />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Jam</label>
              <input type="time" required value={form.visit_time} onChange={(e) => setForm({ ...form, visit_time: e.target.value })} className="w-full px-3 py-2 rounded-xl border text-xs bg-white" />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Jenis Aktivitas</label>
              <select value={form.visit_type} onChange={(e) => setForm({ ...form, visit_type: e.target.value as VisitType })} className="w-full px-3 py-2 rounded-xl border text-xs bg-white font-semibold">
                <option value="VISIT">Visit Prospek</option>
                <option value="CANVASING">Canvasing Lapangan</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Status</label>
              <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as VisitStatus })} className="w-full px-3 py-2 rounded-xl border text-xs bg-white font-semibold">
                <option value="TERJADWAL">Terjadwal</option>
                <option value="SELESAI">Selesai</option>
                <option value="BATAL">Batal</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Nama PIC / Customer</label>
              <input type="text" required placeholder="Nama customer / PIC" value={form.customer_name} onChange={(e) => setForm({ ...form, customer_name: e.target.value })} className="w-full px-3 py-2 rounded-xl border text-xs bg-white" />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Instansi / Perusahaan / Toko</label>
              <input type="text" required placeholder="Contoh: CV Maju Jaya / Fotocopy Berkah" value={form.instansi} onChange={(e) => setForm({ ...form, instansi: e.target.value })} className="w-full px-3 py-2 rounded-xl border text-xs bg-white" />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">No. WA / Telp (Opsional)</label>
              <input type="text" placeholder="0812..." value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="w-full px-3 py-2 rounded-xl border text-xs bg-white" />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Alamat / Lokasi Kunjungan</label>
              <input type="text" required placeholder="Contoh: Jl. Ahmad Yani No. 12, Bekasi" value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} className="w-full px-3 py-2 rounded-xl border text-xs bg-white" />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Tujuan / Hasil Kunjungan</label>
              <input type="text" placeholder="Demo mesin, antar penawaran, follow-up PO, dll..." value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="w-full px-3 py-2 rounded-xl border text-xs bg-white" />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Foto Bukti Kunjungan (JPG/PNG/WebP/PDF)</label>
              <div className="flex items-center gap-2">
                <input type="file" accept="image/jpeg,image/png,image/webp,.pdf" onChange={handleProofUpload} className="text-xs w-full" />
                {uploading && <span className="text-[11px] text-sky-700 shrink-0">Mengunggah...</span>}
                {form.proof_url && (
                  <button type="button" onClick={() => setPreviewUrl(form.proof_url)} className="text-[11px] font-semibold text-emerald-700 underline shrink-0">
                    Lihat Foto
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="flex gap-2">
            <button type="submit" disabled={saving || uploading} className="px-5 py-2 rounded-xl bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#122C52] disabled:opacity-50">
              {saving ? "Menyimpan..." : editingId ? "Simpan Perubahan" : "+ Simpan Jadwal"}
            </button>
            {editingId && (
              <button type="button" onClick={() => { setEditingId(null); setForm({ ...emptyForm, sales_id: form.sales_id }); }} className="px-4 py-2 rounded-xl border text-xs">
                Batal
              </button>
            )}
          </div>
        </form>
      )}

      {/* Filter & Tabel */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(["ALL", "TERJADWAL", "SELESAI", "BATAL"] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setFilterStatus(st)}
                className={`px-3 py-1.5 rounded-xl border text-xs font-semibold transition ${
                  filterStatus === st
                    ? "bg-[#0B1F3A] text-white border-[#0B1F3A]"
                    : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                }`}
              >
                {st === "ALL" ? `Semua (${counts.total})` : st}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select value={filterType} onChange={(e) => setFilterType(e.target.value as "ALL" | VisitType)} className="px-3 py-1.5 rounded-xl border text-xs bg-white">
              <option value="ALL">Semua Jenis</option>
              <option value="VISIT">Visit Prospek</option>
              <option value="CANVASING">Canvasing</option>
            </select>
            {!isSalesRole && (
              <select value={filterSalesId} onChange={(e) => setFilterSalesId(e.target.value)} className="px-3 py-1.5 rounded-xl border text-xs bg-white">
                <option value="ALL">Semua Sales</option>
                {salesList.map((s) => (
                  <option key={s.id} value={s.id}>{s.name} (R{s.regional_id})</option>
                ))}
              </select>
            )}
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari PIC, instansi, lokasi..."
              className="px-3 py-1.5 rounded-xl border text-xs bg-white w-52"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left whitespace-nowrap">
            <thead className="bg-[#0B1F3A] text-white">
              <tr>
                <th className="p-2.5">No</th>
                <th className="p-2.5">Jadwal</th>
                {!isSalesRole && <th className="p-2.5">Sales</th>}
                <th className="p-2.5">Jenis</th>
                <th className="p-2.5">PIC &amp; Instansi</th>
                <th className="p-2.5">Lokasi &amp; Catatan</th>
                <th className="p-2.5">Status</th>
                <th className="p-2.5">Bukti</th>
                {canEdit && <th className="p-2.5 text-center">Aksi</th>}
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={canEdit ? 9 : 8} className="p-6 text-center text-slate-400">Memuat jadwal kunjungan...</td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={canEdit ? 9 : 8} className="p-6 text-center text-slate-400">Belum ada jadwal visit / canvasing.</td>
                </tr>
              ) : filtered.map((it, idx) => (
                <tr key={it.id} className="border-b hover:bg-slate-50/70">
                  <td className="p-2.5">{idx + 1}</td>
                  <td className="p-2.5">
                    <div className="font-semibold text-[#0B1F3A]">{it.visit_date}</div>
                    <div className="text-[11px] text-slate-500">{String(it.visit_time).slice(0, 5)}</div>
                  </td>
                  {!isSalesRole && <td className="p-2.5 font-semibold text-[#0B1F3A]">{it.sales?.name || "-"}</td>}
                  <td className="p-2.5">
                    <span className={`px-2 py-0.5 rounded-full border text-[11px] font-bold ${it.visit_type === "CANVASING" ? "bg-sky-100 text-sky-800 border-sky-200" : "bg-indigo-100 text-indigo-800 border-indigo-200"}`}>
                      {it.visit_type}
                    </span>
                  </td>
                  <td className="p-2.5">
                    <div className="font-semibold text-[#0B1F3A]">{it.customer_name}</div>
                    <div className="text-[11px] text-slate-500">{it.instansi}{it.phone ? ` • ${it.phone}` : ""}</div>
                  </td>
                  <td className="p-2.5 min-w-[220px] max-w-[320px] whitespace-normal break-words">
                    <div className="text-[#0B1F3A]">{it.location}</div>
                    {it.notes && <div className="text-[11px] text-slate-500 mt-0.5">{it.notes}</div>}
                  </td>
                  <td className="p-2.5">
                    <span className={`px-2 py-0.5 rounded-full border text-[11px] font-bold ${STATUS_BADGE[it.status]}`}>
                      {it.status}
                    </span>
                  </td>
                  <td className="p-2.5">
                    {it.proof_url ? (
                      <button type="button" onClick={() => setPreviewUrl(it.proof_url!)} className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-50 text-emerald-700 font-semibold hover:bg-emerald-100">
                        <ImageIcon className="w-3.5 h-3.5" /> Lihat
                      </button>
                    ) : <span className="text-slate-400">-</span>}
                  </td>
                  {canEdit && (
                    <td className="p-2.5 text-center space-x-1">
                      {it.status === "TERJADWAL" && (
                        <button type="button" onClick={() => handleMarkDone(it.id)} className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-50 text-emerald-700 font-semibold" title="Tandai Selesai">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Selesai
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(it.id);
                          setForm({
                            sales_id: it.sales_id,
                            visit_date: it.visit_date,
                            visit_time: String(it.visit_time).slice(0, 5),
                            visit_type: it.visit_type,
                            customer_name: it.customer_name,
                            instansi: it.instansi,
                            phone: it.phone || "",
                            location: it.location,
                            status: it.status,
                            notes: it.notes || "",
                            proof_url: it.proof_url || "",
                          });
                          window.scrollTo({ top: 0, behavior: "smooth" });
                        }}
                        className="px-2 py-1 rounded bg-sky-50 text-[#0B1F3A] font-semibold"
                      >
                        Edit
                      </button>
                      <button type="button" onClick={() => handleDelete(it.id)} className="px-2 py-1 rounded bg-rose-50 text-rose-700 font-semibold">
                        Hapus
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Preview Bukti */}
      {previewUrl && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4" onClick={() => setPreviewUrl(null)}>
          <div className="bg-white rounded-2xl max-w-2xl w-full p-4 space-y-3" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b pb-2">
              <span className="font-bold text-sm text-[#0B1F3A]">Preview Bukti Kunjungan</span>
              <button type="button" onClick={() => setPreviewUrl(null)} className="p-1 rounded-lg hover:bg-slate-100">
                <X className="w-4 h-4" />
              </button>
            </div>
            {previewUrl.toLowerCase().endsWith(".pdf") ? (
              <iframe src={previewUrl} className="w-full h-[70vh] rounded-xl border" title="Preview PDF" />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={previewUrl} alt="Bukti Kunjungan" className="max-h-[70vh] mx-auto rounded-xl object-contain" />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
