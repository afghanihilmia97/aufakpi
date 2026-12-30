"use client";

import { uploadFileDirectToSupabase } from "@/lib/client-upload";

import React, { useEffect, useMemo, useState } from "react";
import { Share2, ExternalLink, Image as ImageIcon, X, Wallet } from "lucide-react";
import { getCached, setCached, invalidateCache } from "@/lib/client-cache";
import { TablePaginationBar } from "@/components/ui/TablePagination";
import { useTablePagination } from "@/hooks/useTablePagination";
import { SocialMediaBudgetPanel } from "@/components/marketing/SocialMediaBudgetPanel";

type Platform = "INSTAGRAM" | "FACEBOOK" | "TIKTOK";
type ContentType = "REELS" | "FEED" | "STORY" | "VIDEO" | "CAROUSEL" | "LIVE";

interface SocialItem {
  id: string;
  sales_id: string;
  upload_date: string;
  platform: Platform;
  content_type: ContentType;
  title: string;
  post_url?: string | null;
  proof_url?: string | null;
  notes?: string | null;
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

const PLATFORM_META: Record<Platform, { label: string; badge: string }> = {
  INSTAGRAM: { label: "Instagram", badge: "bg-pink-100 text-pink-700 border-pink-200" },
  FACEBOOK: { label: "Facebook", badge: "bg-blue-100 text-blue-700 border-blue-200" },
  TIKTOK: { label: "TikTok", badge: "bg-slate-900 text-white border-slate-900" },
};

const CONTENT_TYPES: { value: ContentType; label: string }[] = [
  { value: "REELS", label: "Reels / Short Video" },
  { value: "FEED", label: "Feed / Postingan" },
  { value: "STORY", label: "Story" },
  { value: "VIDEO", label: "Video Panjang" },
  { value: "CAROUSEL", label: "Carousel / Slide" },
  { value: "LIVE", label: "Live Streaming" },
];

export default function MediaSosialPage() {
  const [activeTab, setActiveTab] = useState<"KONTEN" | "BUDGET">("KONTEN");
  const [items, setItems] = useState<SocialItem[]>([]);
  const [salesList, setSalesList] = useState<SalesOption[]>([]);
  const [viewer, setViewer] = useState<ViewerInfo | null>(null);
  const [loading, setLoading] = useState(true);

  const [filterPlatform, setFilterPlatform] = useState<"ALL" | Platform>("ALL");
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
    upload_date: new Date().toISOString().slice(0, 10),
    platform: "INSTAGRAM" as Platform,
    content_type: "REELS" as ContentType,
    title: "",
    post_url: "",
    proof_url: "",
    notes: "",
  };
  const [form, setForm] = useState(emptyForm);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search), 200);
    return () => clearTimeout(t);
  }, [search]);

  async function loadData(bypass = false) {
    const cacheKey = `social:${filterSalesId}`;
    if (!bypass) {
      const cached = getCached<{ data: SocialItem[]; viewer?: ViewerInfo; sales?: SalesOption[] }>(cacheKey);
      if (cached) {
        setItems(cached.data || []);
        if (cached.viewer) setViewer(cached.viewer);
        if (cached.sales) setSalesList(cached.sales);
        setLoading(false);
      } else {
        setLoading(true);
      }
    } else {
      invalidateCache("social:");
      setLoading(true);
    }

    const qs = new URLSearchParams();
    if (filterSalesId !== "ALL") qs.set("salesId", filterSalesId);
    const [mRes, sRes] = await Promise.all([
      fetch(`/api/media-sosial${qs.toString() ? `?${qs.toString()}` : ""}`),
      fetch("/api/sales"),
    ]);
    const mJson = await mRes.json();
    const sJson = await sRes.json();
    const loadedSales: SalesOption[] = sJson.data || [];

    setItems(mJson.data || []);
    if (mJson.viewer) setViewer(mJson.viewer);
    setSalesList(loadedSales);
    if (!form.sales_id && loadedSales[0]?.id) {
      setForm((prev) => ({ ...prev, sales_id: loadedSales[0].id }));
    }
    setCached(cacheKey, { data: mJson.data || [], viewer: mJson.viewer, sales: loadedSales });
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
    try {
      const url = await uploadFileDirectToSupabase(file, "transaction-proofs", "media-sosial");
      setForm((prev) => ({ ...prev, proof_url: url }));
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Gagal mengunggah bukti screenshot.");
    } finally {
      setUploading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setStatusMsg("");
    const url = editingId ? `/api/media-sosial/${editingId}` : "/api/media-sosial";
    const method = editingId ? "PATCH" : "POST";
    const payload = {
      upload_date: form.upload_date,
      platform: form.platform,
      content_type: form.content_type,
      title: form.title,
      post_url: form.post_url || null,
      proof_url: form.proof_url || null,
      notes: form.notes || null,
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
      setStatusMsg(editingId ? "Task konten berhasil diperbarui." : "Task upload konten berhasil disimpan.");
      setEditingId(null);
      setForm({ ...emptyForm, sales_id: form.sales_id });
      loadData(true);
    } else {
      setStatusMsg(json.error || "Gagal menyimpan data.");
    }
  }

  async function handleDelete(id: string) {
    if (!window.confirm("Hapus catatan upload konten ini?")) return;
    const res = await fetch(`/api/media-sosial/${id}`, { method: "DELETE" });
    if (res.ok) loadData(true);
  }

  const counts = useMemo(() => {
    let ig = 0;
    let fb = 0;
    let tt = 0;
    for (const it of items) {
      if (it.platform === "INSTAGRAM") ig++;
      else if (it.platform === "FACEBOOK") fb++;
      else if (it.platform === "TIKTOK") tt++;
    }
    return { ig, fb, tt, total: items.length };
  }, [items]);

  const filtered = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    return items.filter((it) => {
      if (filterPlatform !== "ALL" && it.platform !== filterPlatform) return false;
      if (q) {
        return `${it.title} ${it.notes || ""} ${it.sales?.name || ""} ${it.platform} ${it.content_type}`.toLowerCase().includes(q);
      }
      return true;
    });
  }, [items, filterPlatform, debouncedSearch]);

  const pagination = useTablePagination(filtered, 20);

  const canEdit = viewer?.role === "SALES" || viewer?.role === "ADMIN";
  const isSalesRole = viewer?.role === "SALES";

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#0B1F3A] flex items-center gap-2">
            <Share2 className="w-6 h-6 text-sky-600" /> Media Sosial Sales
          </h1>
          <p className="text-sm text-slate-500">
            Catat task upload konten harian Sales serta pantau topup budget &amp; iklan Media Sosial per Sales.
          </p>
        </div>

        <div className="inline-flex rounded-xl bg-slate-100 p-1 border border-slate-200 self-start">
          <button
            type="button"
            onClick={() => setActiveTab("KONTEN")}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 transition cursor-pointer ${
              activeTab === "KONTEN"
                ? "bg-[#0F1C2E] text-white shadow-xs"
                : "text-slate-600 hover:text-[#0F1C2E]"
            }`}
          >
            <Share2 className="w-3.5 h-3.5" />
            Upload Konten Harian
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("BUDGET")}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 transition cursor-pointer ${
              activeTab === "BUDGET"
                ? "bg-[#0F1C2E] text-white shadow-xs"
                : "text-slate-600 hover:text-[#0F1C2E]"
            }`}
          >
            <Wallet className="w-3.5 h-3.5" />
            Monitoring Budget &amp; Iklan per Sales
          </button>
        </div>
      </div>

      {activeTab === "BUDGET" ? (
        <SocialMediaBudgetPanel />
      ) : (
        <>
          {/* Ringkasan per Platform */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <div className="text-xs text-slate-500">Total Konten</div>
          <div className="text-2xl font-extrabold text-[#0B1F3A] mt-0.5">{counts.total}</div>
        </div>
        <div className="bg-white rounded-2xl border border-pink-200/80 p-4">
          <div className="text-xs text-pink-600 font-semibold">Instagram</div>
          <div className="text-2xl font-extrabold text-pink-700 mt-0.5">{counts.ig}</div>
        </div>
        <div className="bg-white rounded-2xl border border-blue-200/80 p-4">
          <div className="text-xs text-blue-600 font-semibold">Facebook</div>
          <div className="text-2xl font-extrabold text-blue-700 mt-0.5">{counts.fb}</div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-300 p-4">
          <div className="text-xs text-slate-700 font-semibold">TikTok</div>
          <div className="text-2xl font-extrabold text-slate-900 mt-0.5">{counts.tt}</div>
        </div>
      </div>

      {/* Form Input Task Upload Konten */}
      {canEdit && (
        <form onSubmit={handleSubmit} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#0B1F3A]">
              {editingId ? "Edit Task Upload Konten" : "Catat Upload Konten Baru"}
            </h2>
            {statusMsg && <span className="text-xs font-semibold text-sky-700">{statusMsg}</span>}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {!isSalesRole && (
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">Sales</label>
                <select
                  value={form.sales_id}
                  onChange={(e) => setForm({ ...form, sales_id: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border text-xs bg-white"
                >
                  {salesList.map((s) => (
                    <option key={s.id} value={s.id}>{s.name} ({s.sales_code})</option>
                  ))}
                </select>
              </div>
            )}
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Tanggal Upload</label>
              <input
                type="date"
                required
                value={form.upload_date}
                onChange={(e) => setForm({ ...form, upload_date: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border text-xs bg-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Platform</label>
              <select
                value={form.platform}
                onChange={(e) => setForm({ ...form, platform: e.target.value as Platform })}
                className="w-full px-3 py-2 rounded-xl border text-xs bg-white font-semibold"
              >
                <option value="INSTAGRAM">Instagram</option>
                <option value="FACEBOOK">Facebook</option>
                <option value="TIKTOK">TikTok</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Jenis Konten</label>
              <select
                value={form.content_type}
                onChange={(e) => setForm({ ...form, content_type: e.target.value as ContentType })}
                className="w-full px-3 py-2 rounded-xl border text-xs bg-white"
              >
                {CONTENT_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>{t.label}</option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Judul / Topik Konten</label>
              <input
                type="text"
                required
                placeholder="Contoh: Review Mesin Fotocopy Canon iR Advance"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border text-xs bg-white"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Link Postingan (Opsional)</label>
              <input
                type="url"
                placeholder="https://www.instagram.com/reel/..."
                value={form.post_url}
                onChange={(e) => setForm({ ...form, post_url: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border text-xs bg-white"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Catatan / Caption Singkat</label>
              <input
                type="text"
                placeholder="Catatan singkat (opsional)..."
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border text-xs bg-white"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Bukti Screenshot Upload (JPG/PNG/WebP/PDF)</label>
              <div className="flex items-center gap-2">
                <input type="file" accept="image/jpeg,image/png,image/webp,.pdf" onChange={handleProofUpload} className="text-xs w-full" />
                {uploading && <span className="text-[11px] text-sky-700 shrink-0">Mengunggah...</span>}
                {form.proof_url && (
                  <button type="button" onClick={() => setPreviewUrl(form.proof_url)} className="text-[11px] font-semibold text-emerald-700 underline shrink-0">
                    Lihat Bukti
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="flex gap-2">
            <button type="submit" disabled={saving || uploading} className="px-5 py-2 rounded-xl bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#122C52] disabled:opacity-50">
              {saving ? "Menyimpan..." : editingId ? "Simpan Perubahan" : "+ Simpan Task Konten"}
            </button>
            {editingId && (
              <button type="button" onClick={() => { setEditingId(null); setForm({ ...emptyForm, sales_id: form.sales_id }); }} className="px-4 py-2 rounded-xl border text-xs">
                Batal
              </button>
            )}
          </div>
        </form>
      )}

      {/* Filter & Daftar Task Upload */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(["ALL", "INSTAGRAM", "FACEBOOK", "TIKTOK"] as const).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setFilterPlatform(p)}
                className={`px-3 py-1.5 rounded-xl border text-xs font-semibold transition ${
                  filterPlatform === p
                    ? "bg-[#0B1F3A] text-white border-[#0B1F3A]"
                    : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                }`}
              >
                {p === "ALL" ? `Semua (${counts.total})` : `${PLATFORM_META[p].label} (${p === "INSTAGRAM" ? counts.ig : p === "FACEBOOK" ? counts.fb : counts.tt})`}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!isSalesRole && (
              <select
                value={filterSalesId}
                onChange={(e) => setFilterSalesId(e.target.value)}
                className="px-3 py-1.5 rounded-xl border text-xs bg-white"
              >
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
              placeholder="Cari judul konten..."
              className="px-3 py-1.5 rounded-xl border text-xs bg-white w-52"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left whitespace-nowrap">
            <thead className="bg-[#0B1F3A] text-white">
              <tr>
                <th className="p-2.5">No</th>
                <th className="p-2.5">Tanggal</th>
                {!isSalesRole && <th className="p-2.5">Sales</th>}
                <th className="p-2.5">Platform</th>
                <th className="p-2.5">Jenis</th>
                <th className="p-2.5">Judul / Topik Konten</th>
                <th className="p-2.5">Link</th>
                <th className="p-2.5">Bukti</th>
                {canEdit && <th className="p-2.5 text-center">Aksi</th>}
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={canEdit ? 9 : 8} className="p-6 text-center text-slate-400">Memuat data media sosial...</td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={canEdit ? 9 : 8} className="p-6 text-center text-slate-400">Belum ada task upload konten yang tercatat.</td>
                </tr>
              ) : pagination.paginatedItems.map((it, idx) => (
                <tr key={it.id} className="border-b hover:bg-slate-50/70">
                  <td className="p-2.5">{pagination.startIndex + idx + 1}</td>
                  <td className="p-2.5">{it.upload_date}</td>
                  {!isSalesRole && <td className="p-2.5 font-semibold text-[#0B1F3A]">{it.sales?.name || "-"}</td>}
                  <td className="p-2.5">
                    <span className={`px-2 py-0.5 rounded-full border text-[11px] font-bold ${PLATFORM_META[it.platform].badge}`}>
                      {PLATFORM_META[it.platform].label}
                    </span>
                  </td>
                  <td className="p-2.5">{it.content_type}</td>
                  <td className="p-2.5 min-w-[220px] max-w-[320px] whitespace-normal break-words">
                    <div className="font-semibold text-[#0B1F3A]">{it.title}</div>
                    {it.notes && <div className="text-[11px] text-slate-500 mt-0.5">{it.notes}</div>}
                  </td>
                  <td className="p-2.5">
                    {it.post_url ? (
                      <a href={it.post_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sky-700 font-semibold hover:underline">
                        <ExternalLink className="w-3.5 h-3.5" /> Buka
                      </a>
                    ) : <span className="text-slate-400">-</span>}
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
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(it.id);
                          setForm({
                            sales_id: it.sales_id,
                            upload_date: it.upload_date,
                            platform: it.platform,
                            content_type: it.content_type,
                            title: it.title,
                            post_url: it.post_url || "",
                            proof_url: it.proof_url || "",
                            notes: it.notes || "",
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

      {/* Modal Preview Bukti */}
      {previewUrl && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4" onClick={() => setPreviewUrl(null)}>
          <div className="bg-white rounded-2xl max-w-2xl w-full p-4 space-y-3" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b pb-2">
              <span className="font-bold text-sm text-[#0B1F3A]">Preview Bukti Upload Konten</span>
              <button type="button" onClick={() => setPreviewUrl(null)} className="p-1 rounded-lg hover:bg-slate-100">
                <X className="w-4 h-4" />
              </button>
            </div>
            {previewUrl.toLowerCase().endsWith(".pdf") ? (
              <iframe src={previewUrl} className="w-full h-[70vh] rounded-xl border" title="Preview PDF" />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={previewUrl} alt="Bukti Upload" className="max-h-[70vh] mx-auto rounded-xl object-contain" />
            )}
          </div>
        </div>
      )}
        </>
      )}
    </div>
  );
}
