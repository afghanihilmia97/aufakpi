"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Globe,
  Sparkles,
  Link2,
  Target,
  Plus,
  Wand2,
  FileSpreadsheet,
  FileDown,
  Search,
  ExternalLink,
  Copy,
  Check,
  Pencil,
  History,
  Trash2,
  X,
  Loader2,
  ShieldAlert,
  TrendingUp,
  TrendingDown,
  Share2,
  Eye,
  Image as ImageIcon,
  Upload,
  Download,
} from "lucide-react";
import { uploadFileDirectToSupabase } from "@/lib/client-upload";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip,
  Legend,
} from "recharts";
import {
  AI_STATUS_MAP,
  AI_STATUS_OPTIONS,
  SEO_GEO_11_BRANCHES,
  getBestAiStatus,
  hasAnyAiRecommendation,
  type AiStatus,
  type SeoGeoCategory,
  type SeoGeoHistoryItem,
  type SeoGeoResponse,
  type SeoGeoTarget,
} from "@/lib/seo-geo";
import { exportSeoGeoExcel, exportSeoGeoPdf } from "@/lib/seo-geo-export";

type ActiveTab = "overview" | "seo" | "geo" | "sales";

function fmtDateShort(iso?: string | null): string {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function fmtDateTime(iso?: string | null): string {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function AiBadge({ status, compact = false }: { status: AiStatus; compact?: boolean }) {
  const meta = AI_STATUS_MAP[status] || AI_STATUS_MAP.BELUM_DICEK;
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border whitespace-nowrap ${meta.badgeCls}`}
    >
      {compact ? meta.shortLabel : meta.label}
    </span>
  );
}

const EMPTY_FORM = {
  id: "",
  keyword: "",
  category: "SEWA" as SeoGeoCategory,
  region_name: "Jakarta",
  branch_code: "JKT",
  target_url: "",
  ai_prompt: "",
  google_position: "",
  ai_google_overview: "BELUM_DICEK" as AiStatus,
  ai_gemini: "BELUM_DICEK" as AiStatus,
  ai_chatgpt: "BELUM_DICEK" as AiStatus,
  ai_perplexity: "BELUM_DICEK" as AiStatus,
  ai_citation_link: false,
  seo_screenshot_url: "",
  geo_screenshot_url: "",
  competitors: "",
  notes: "",
};

export default function SeoGeoMonitorPage() {
  const [data, setData] = useState<SeoGeoResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [forbidden, setForbidden] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [toast, setToast] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const [activeTab, setActiveTab] = useState<ActiveTab>("overview");
  const [tabInitialized, setTabInitialized] = useState(false);

  // Filters
  const [regionFilter, setRegionFilter] = useState("ALL");
  const [categoryFilter, setCategoryFilter] = useState<"ALL" | SeoGeoCategory>("ALL");
  const [pageStatusFilter, setPageStatusFilter] = useState<"ALL" | "PAGE_1" | "PAGE_2_PLUS" | "UNCHECKED">("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [salesOnlyWinners, setSalesOnlyWinners] = useState(true);

  // Copy feedback
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Actions
  const [seeding, setSeeding] = useState(false);
  const [exportingExcel, setExportingExcel] = useState(false);

  // Add / Edit modal
  const [modalOpen, setModalOpen] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [uploadingSlot, setUploadingSlot] = useState<"seo" | "geo" | null>(null);

  // Lightbox preview bukti screenshot
  const [lightbox, setLightbox] = useState<{
    url: string;
    title: string;
    filename: string;
  } | null>(null);
  const [downloadingLightbox, setDownloadingLightbox] = useState(false);

  // History modal
  const [historyTarget, setHistoryTarget] = useState<SeoGeoTarget | null>(null);
  const [historyItems, setHistoryItems] = useState<SeoGeoHistoryItem[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg("");
    setForbidden(false);
    try {
      const res = await fetch("/api/marketing/seo-geo", { cache: "no-store" });
      if (res.status === 401 || res.status === 403) {
        setForbidden(true);
        setLoading(false);
        return;
      }
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || "Gagal memuat data SEO & GEO.");
      const payload = json as SeoGeoResponse;
      setData(payload);
      if (!tabInitialized) {
        setActiveTab(payload.isSalesView ? "sales" : "overview");
        setTabInitialized(true);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Terjadi kesalahan.");
    } finally {
      setLoading(false);
    }
  }, [tabInitialized]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const targets = useMemo(() => data?.targets || [], [data]);
  const canEdit = Boolean(data?.canEdit);

  const regionOptions = useMemo(() => {
    const set = new Set<string>(SEO_GEO_11_BRANCHES.map((b) => b.name));
    for (const t of targets) {
      if (t.region_name) set.add(t.region_name);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, "id"));
  }, [targets]);

  const filteredTargets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return targets.filter((t) => {
      if (regionFilter !== "ALL" && t.region_name.toLowerCase() !== regionFilter.toLowerCase()) {
        return false;
      }
      if (categoryFilter !== "ALL" && t.category !== categoryFilter) return false;
      if (pageStatusFilter === "PAGE_1") {
        if (t.google_position === null || t.google_position > 10) return false;
      } else if (pageStatusFilter === "PAGE_2_PLUS") {
        if (t.google_position === null || t.google_position <= 10) return false;
      } else if (pageStatusFilter === "UNCHECKED") {
        if (t.google_position !== null) return false;
      }
      if (q) {
        const hay = [t.keyword, t.region_name, t.target_url, t.ai_prompt, t.competitors, t.notes]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [targets, regionFilter, categoryFilter, pageStatusFilter, searchQuery]);

  const salesTargets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return targets.filter((t) => {
      if (regionFilter !== "ALL" && t.region_name.toLowerCase() !== regionFilter.toLowerCase()) {
        return false;
      }
      const isWinner =
        (t.google_position !== null && t.google_position <= 10) || hasAnyAiRecommendation(t);
      if (salesOnlyWinners && !isWinner) return false;
      if (q) {
        const hay = [t.keyword, t.region_name, t.target_url].filter(Boolean).join(" ").toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [targets, regionFilter, salesOnlyWinners, searchQuery]);

  // Matrix rows: 11 cabang + any custom regions
  const matrixRows = useMemo(() => {
    const map = new Map<
      string,
      { region: string; SEWA?: SeoGeoTarget; JUAL?: SeoGeoTarget; HARGA?: SeoGeoTarget }
    >();
    for (const b of SEO_GEO_11_BRANCHES) {
      map.set(b.name.toLowerCase(), { region: b.name });
    }
    for (const t of targets) {
      const key = t.region_name.trim().toLowerCase();
      const entry = map.get(key) || { region: t.region_name };
      if (t.category === "SEWA" && !entry.SEWA) entry.SEWA = t;
      if (t.category === "JUAL" && !entry.JUAL) entry.JUAL = t;
      if (t.category === "HARGA" && !entry.HARGA) entry.HARGA = t;
      map.set(key, entry);
    }
    return Array.from(map.values());
  }, [targets]);

  async function handleSeed11Cabang() {
    if (!canEdit) return;
    setSeeding(true);
    setToast(null);
    try {
      const res = await fetch("/api/marketing/seo-geo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "seed_11_cabang" }),
      });
      const json = await res.json();
      if (!res.ok) {
        setToast({ type: "error", text: json.error || "Gagal generate 33 keyword." });
      } else {
        setToast({
          type: "success",
          text: `Berhasil menambahkan ${json.insertedCount} keyword baru (${json.skippedCount} sudah ada sebelumnya).`,
        });
        await loadData();
      }
    } catch {
      setToast({ type: "error", text: "Gangguan jaringan saat generate keyword." });
    } finally {
      setSeeding(false);
    }
  }

  function openAddModal() {
    setIsEditing(false);
    setForm(EMPTY_FORM);
    setFormError("");
    setModalOpen(true);
  }

  function openEditModal(t: SeoGeoTarget) {
    setIsEditing(true);
    setForm({
      id: t.id,
      keyword: t.keyword,
      category: t.category,
      region_name: t.region_name,
      branch_code: t.branch_code || "",
      target_url: t.target_url || "",
      ai_prompt: t.ai_prompt || "",
      google_position: t.google_position !== null ? String(t.google_position) : "",
      ai_google_overview: t.ai_google_overview,
      ai_gemini: t.ai_gemini,
      ai_chatgpt: t.ai_chatgpt,
      ai_perplexity: t.ai_perplexity,
      ai_citation_link: Boolean(t.ai_citation_link),
      seo_screenshot_url: t.seo_screenshot_url || "",
      geo_screenshot_url: t.geo_screenshot_url || "",
      competitors: t.competitors || "",
      notes: t.notes || "",
    });
    setFormError("");
    setModalOpen(true);
  }

  async function handleScreenshotUpload(slot: "seo" | "geo", file: File) {
    if (!canEdit) return;
    if (!file.type.startsWith("image/")) {
      setFormError("File bukti harus berupa gambar (JPG, PNG, WebP).");
      return;
    }
    setUploadingSlot(slot);
    setFormError("");
    try {
      const url = await uploadFileDirectToSupabase(file, "transaction-proofs", "seo-geo", {
        maxWidth: 1280,
        quality: 0.78,
      });
      setForm((f) => ({
        ...f,
        ...(slot === "seo" ? { seo_screenshot_url: url } : { geo_screenshot_url: url }),
      }));
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Gagal mengunggah screenshot.");
    } finally {
      setUploadingSlot(null);
    }
  }

  function handleSlotPaste(slot: "seo" | "geo", e: React.ClipboardEvent) {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item.type.startsWith("image/")) {
        const blob = item.getAsFile();
        if (blob) {
          e.preventDefault();
          const pastedFile = new File([blob], `${slot}-screenshot-${Date.now()}.png`, {
            type: blob.type || "image/png",
          });
          void handleScreenshotUpload(slot, pastedFile);
          return;
        }
      }
    }
  }

  async function handleDownloadLightbox() {
    if (!lightbox) return;
    setDownloadingLightbox(true);
    try {
      const res = await fetch(lightbox.url);
      const blob = await res.blob();
      const objUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = objUrl;
      a.download = lightbox.filename;
      a.click();
      URL.revokeObjectURL(objUrl);
    } catch {
      window.open(lightbox.url, "_blank", "noopener,noreferrer");
    } finally {
      setDownloadingLightbox(false);
    }
  }

  async function handleSaveModal(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFormError("");
    setToast(null);
    try {
      const branchMatch = SEO_GEO_11_BRANCHES.find(
        (b) => b.name.toLowerCase() === form.region_name.trim().toLowerCase()
      );
      const payload = {
        ...(isEditing ? { id: form.id } : {}),
        keyword: form.keyword.trim(),
        category: form.category,
        region_name: form.region_name.trim(),
        branch_code: branchMatch?.code || form.branch_code.trim() || null,
        target_url: form.target_url.trim() || null,
        ai_prompt: form.ai_prompt.trim() || null,
        google_position: form.google_position.trim() ? Number(form.google_position) : null,
        ai_google_overview: form.ai_google_overview,
        ai_gemini: form.ai_gemini,
        ai_chatgpt: form.ai_chatgpt,
        ai_perplexity: form.ai_perplexity,
        ai_citation_link: form.ai_citation_link,
        seo_screenshot_url: form.seo_screenshot_url.trim() || null,
        geo_screenshot_url: form.geo_screenshot_url.trim() || null,
        competitors: form.competitors.trim() || null,
        notes: form.notes.trim() || null,
      };

      const res = await fetch("/api/marketing/seo-geo", {
        method: isEditing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) {
        setFormError(json.error || "Gagal menyimpan target.");
        return;
      }
      setModalOpen(false);
      setToast({
        type: "success",
        text: isEditing
          ? `Posisi & status AI untuk "${form.keyword}" berhasil diperbarui.`
          : `Target keyword "${form.keyword}" berhasil ditambahkan.`,
      });
      await loadData();
    } catch {
      setFormError("Terjadi gangguan jaringan saat menyimpan.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteTarget(t: SeoGeoTarget) {
    if (!canEdit) return;
    if (!window.confirm(`Hapus target keyword "${t.keyword}"?`)) return;
    const res = await fetch(`/api/marketing/seo-geo?id=${encodeURIComponent(t.id)}`, {
      method: "DELETE",
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      setToast({ type: "error", text: json.error || "Gagal menghapus target." });
    } else {
      setToast({ type: "success", text: `Target "${t.keyword}" berhasil dihapus.` });
      await loadData();
    }
  }

  async function openHistoryModal(t: SeoGeoTarget) {
    setHistoryTarget(t);
    setHistoryItems([]);
    setLoadingHistory(true);
    try {
      const res = await fetch(
        `/api/marketing/seo-geo?target_id=${encodeURIComponent(t.id)}`,
        { cache: "no-store" }
      );
      if (res.ok) {
        const json = await res.json();
        setHistoryItems(json.history || []);
      }
    } finally {
      setLoadingHistory(false);
    }
  }

  function copyToClipboard(text: string, id: string, successLabel: string) {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(text).then(() => {
        setCopiedId(id);
        setToast({ type: "success", text: successLabel });
        setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 2000);
      });
    }
  }

  function buildPitchingText(t: SeoGeoTarget): string {
    const urlPart = t.target_url ? `\n${t.target_url}` : "";
    return `Halo Bapak/Ibu, berikut informasi layanan ${t.keyword} resmi dari PT Aufa Jaya Indonesia (Cabang ${t.region_name}) yang bisa dijadikan referensi:${urlPart}\nSilakan hubungi saya bila butuh penawaran harga atau demo unit.`;
  }

  if (forbidden) {
    return (
      <div className="p-6 max-w-2xl mx-auto">
        <div className="bg-white border border-rose-200 rounded-2xl p-6 text-center shadow-xs">
          <ShieldAlert className="w-10 h-10 text-rose-500 mx-auto mb-3" />
          <h2 className="text-lg font-bold text-[#0F1C2E]">Akses Terbatas</h2>
          <p className="text-sm text-slate-600 mt-1">
            Halaman SEO &amp; GEO Monitor hanya tersedia untuk Admin, Marketing, Manager Marketing, Sales, dan Manager Sales.
          </p>
        </div>
      </div>
    );
  }

  const summary = data?.summary;

  return (
    <div className="p-4 sm:p-6 space-y-5 bg-[#F5F7FA] min-h-screen">
      {/* Header */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-[#0F1C2E] text-white flex items-center justify-center shrink-0">
            <Sparkles className="w-5 h-5 text-[#00A8E8]" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-bold text-[#0F1C2E] tracking-tight">
                SEO &amp; GEO Monitor
              </h1>
              {!canEdit && data && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-sky-50 text-sky-800 border border-sky-200 text-[11px] font-bold">
                  <Eye className="w-3 h-3" /> Mode Read-Only (Sales)
                </span>
              )}
            </div>
            <p className="text-sm text-slate-600 mt-0.5">
              Pantau ranking halaman website di Google (SEO) dan visibilitas rekomendasi AI (GEO) di seluruh 11 cabang.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canEdit && (
            <>
              <button
                type="button"
                disabled={seeding}
                onClick={handleSeed11Cabang}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#00A8E8] hover:bg-[#0295ce] text-white text-xs font-semibold disabled:opacity-50 transition-colors cursor-pointer"
              >
                {seeding ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Wand2 className="w-3.5 h-3.5" />
                )}
                Generate 33 Keyword (11 Cabang)
              </button>
              <button
                type="button"
                onClick={openAddModal}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0F1C2E] hover:bg-[#1a2d47] text-white text-xs font-semibold transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 text-[#00A8E8]" />
                Tambah Target Keyword
              </button>
            </>
          )}
          <button
            type="button"
            disabled={!summary || targets.length === 0 || exportingExcel}
            onClick={async () => {
              if (!summary) return;
              setExportingExcel(true);
              try {
                await exportSeoGeoExcel(targets, summary);
              } finally {
                setExportingExcel(false);
              }
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Export Excel
          </button>
          <button
            type="button"
            disabled={!summary || targets.length === 0}
            onClick={() => summary && exportSeoGeoPdf(targets, summary)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-300 text-[#0F1C2E] hover:bg-slate-50 text-xs font-semibold disabled:opacity-50 cursor-pointer"
          >
            <FileDown className="w-3.5 h-3.5 text-[#00A8E8]" />
            Export PDF
          </button>
        </div>
      </div>

      {toast && (
        <div
          className={`rounded-xl px-4 py-2.5 text-xs font-semibold flex items-center justify-between border ${
            toast.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-rose-50 border-rose-200 text-rose-800"
          }`}
        >
          <span>{toast.text}</span>
          <button type="button" onClick={() => setToast(null)} className="p-0.5 cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {errorMsg && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-xs text-rose-700">
          {errorMsg}
        </div>
      )}

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
              Keyword Hal. 1 Google
            </span>
            <Globe className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-extrabold text-[#0F1C2E]">
              {summary ? `${summary.googlePage1Count} / ${summary.totalTargets}` : "-"}
            </span>
            <span className="text-xs font-bold text-emerald-700">
              ({summary ? `${summary.googlePage1Pct}%` : "0%"})
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-1">Posisi #1 s/d #10 di pencarian Google</p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
              AI Rekomendasi / GEO
            </span>
            <Sparkles className="w-4 h-4 text-[#00A8E8]" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-extrabold text-[#00A8E8]">
              {summary ? `${summary.aiVisiblePct}%` : "-"}
            </span>
            <span className="text-xs text-slate-500">
              ({summary ? `${summary.aiVisibleCount} keyword` : "0"})
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-1">Muncul di minimal 1 platform AI</p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
              Link Dikutip AI
            </span>
            <Link2 className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-extrabold text-[#0F1C2E]">
              {summary ? summary.aiCitationCount : "-"}
            </span>
            <span className="text-xs text-slate-500">keyword</span>
          </div>
          <p className="text-xs text-slate-500 mt-1">Website dikutip langsung sebagai sumber AI</p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
              Total Target Dipantau
            </span>
            <Target className="w-4 h-4 text-[#0F1C2E]" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-extrabold text-[#0F1C2E]">
              {summary ? summary.totalTargets : "-"}
            </span>
            <span className="text-xs text-slate-500">keyword</span>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Mencakup {summary ? summary.totalRegions : 0} daerah / cabang aktif
          </p>
        </div>
      </div>

      {/* 4 Navigation Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-2">
        {[
          { key: "overview" as ActiveTab, label: "Ringkasan & Matriks Cabang" },
          { key: "seo" as ActiveTab, label: "Ranking Google (SEO)" },
          { key: "geo" as ActiveTab, label: "Rekomendasi AI (GEO)" },
          { key: "sales" as ActiveTab, label: "Tampilan Sales" },
        ].map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setActiveTab(tab.key)}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
              activeTab === tab.key
                ? "bg-[#0F1C2E] text-white shadow-xs"
                : "bg-white border border-slate-200 text-slate-600 hover:text-[#0F1C2E]"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* TAB 1: Ringkasan & Matriks Cabang */}
      {activeTab === "overview" && (
        <div className="space-y-5">
          {/* Grafik Recharts per Kategori */}
          <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs">
            <h2 className="text-base font-bold text-[#0F1C2E]">
              Performa Halaman 1 Google &amp; Rekomendasi AI per Kategori
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 mb-4">
              Perbandingan jumlah target keyword yang tembus Halaman 1 Google vs direkomendasikan AI pada kategori Sewa, Jual, dan Harga.
            </p>
            {loading ? (
              <div className="h-56 flex items-center justify-center text-slate-400 text-xs">
                <Loader2 className="w-4 h-4 animate-spin mr-2" /> Memuat grafik...
              </div>
            ) : (
              <div className="h-60">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={summary?.categoryStats || []}
                    margin={{ top: 10, right: 20, left: 0, bottom: 5 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="label" tick={{ fontSize: 12, fill: "#0F1C2E", fontWeight: 600 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "#64748B" }} />
                    <RechartsTooltip />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar dataKey="total" name="Total Target" fill="#CBD5E1" radius={[6, 6, 0, 0]} />
                    <Bar dataKey="page1" name="Hal. 1 Google (#1-10)" fill="#10B981" radius={[6, 6, 0, 0]} />
                    <Bar dataKey="aiVisible" name="Direkomendasikan AI" fill="#00A8E8" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          {/* Matriks Cabang x 3 Kategori */}
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-[#0F1C2E]">
                  Matriks Daerah / Cabang x 3 Kategori (Sewa | Jual | Harga)
                </h2>
                <p className="text-xs text-slate-500">
                  Klik sel untuk langsung memperbarui posisi Google &amp; status AI (khusus Marketing/Admin).
                </p>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-[#0F1C2E] text-white uppercase tracking-wider text-[11px]">
                  <tr>
                    <th className="px-4 py-3 w-44">Daerah / Cabang</th>
                    <th className="px-4 py-3 text-center">Sewa Mesin Fotocopy</th>
                    <th className="px-4 py-3 text-center">Jual Mesin Fotocopy</th>
                    <th className="px-4 py-3 text-center">Harga Mesin Fotocopy</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {matrixRows.map((row) => (
                    <tr key={row.region} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-bold text-[#0F1C2E]">{row.region}</td>
                      {(["SEWA", "JUAL", "HARGA"] as const).map((cat) => {
                        const cell = row[cat];
                        if (!cell) {
                          return (
                            <td key={cat} className="px-4 py-3 text-center text-slate-300">
                              Belum ada target
                            </td>
                          );
                        }
                        const bestAi = getBestAiStatus(cell);
                        const isPage1 = cell.google_position !== null && cell.google_position <= 10;
                        return (
                          <td
                            key={cat}
                            onClick={() => canEdit && openEditModal(cell)}
                            className={`px-4 py-3 text-center ${
                              canEdit ? "cursor-pointer hover:bg-sky-50/60" : ""
                            }`}
                          >
                            <div className="inline-flex items-center gap-1.5 justify-center flex-wrap">
                              <span
                                className={`px-2 py-0.5 rounded-md font-bold text-[11px] border ${
                                  isPage1
                                    ? "bg-emerald-100 text-emerald-800 border-emerald-200"
                                    : cell.google_position !== null
                                      ? "bg-amber-50 text-amber-800 border-amber-200"
                                      : "bg-slate-100 text-slate-500 border-slate-200"
                                }`}
                              >
                                {cell.google_position !== null ? `G #${cell.google_position}` : "G -"}
                              </span>
                              <AiBadge status={bestAi} compact />
                            </div>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: Ranking Google (SEO) */}
      {activeTab === "seo" && (
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
          <div className="p-4 border-b border-slate-100 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 bg-[#F5F7FA]">
            <select
              value={regionFilter}
              onChange={(e) => setRegionFilter(e.target.value)}
              className="h-9 px-3 rounded-xl border border-slate-300 bg-white text-xs text-[#0F1C2E]"
            >
              <option value="ALL">Semua Daerah / Cabang</option>
              {regionOptions.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as "ALL" | SeoGeoCategory)}
              className="h-9 px-3 rounded-xl border border-slate-300 bg-white text-xs text-[#0F1C2E]"
            >
              <option value="ALL">Semua Kategori</option>
              <option value="SEWA">Sewa</option>
              <option value="JUAL">Jual</option>
              <option value="HARGA">Harga</option>
              <option value="LAINNYA">Lainnya</option>
            </select>
            <select
              value={pageStatusFilter}
              onChange={(e) =>
                setPageStatusFilter(
                  e.target.value as "ALL" | "PAGE_1" | "PAGE_2_PLUS" | "UNCHECKED"
                )
              }
              className="h-9 px-3 rounded-xl border border-slate-300 bg-white text-xs text-[#0F1C2E]"
            >
              <option value="ALL">Semua Status Halaman</option>
              <option value="PAGE_1">Halaman 1 (#1 - #10)</option>
              <option value="PAGE_2_PLUS">Halaman 2+ (&gt; #10)</option>
              <option value="UNCHECKED">Belum Dicek</option>
            </select>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari keyword atau URL..."
                className="w-full h-9 pl-8 pr-3 rounded-xl border border-slate-300 bg-white text-xs text-[#0F1C2E]"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-[#0F1C2E] text-white uppercase tracking-wider text-[11px]">
                <tr>
                  <th className="px-4 py-3">Keyword</th>
                  <th className="px-4 py-3">Daerah</th>
                  <th className="px-4 py-3 text-center">Kategori</th>
                  <th className="px-4 py-3 text-center">Posisi Google</th>
                  <th className="px-4 py-3 text-center">Perubahan</th>
                  <th className="px-4 py-3">Target URL</th>
                  <th className="px-4 py-3 text-center">Terakhir Dicek</th>
                  <th className="px-4 py-3 text-center">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-10 text-center text-slate-400">
                      <Loader2 className="w-4 h-4 animate-spin inline-block mr-2" /> Memuat data...
                    </td>
                  </tr>
                ) : filteredTargets.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-10 text-center text-slate-400">
                      Belum ada target keyword. {canEdit ? "Klik 'Generate 33 Keyword (11 Cabang)' untuk mulai cepat." : ""}
                    </td>
                  </tr>
                ) : (
                  filteredTargets.map((t) => {
                    const isPage1 = t.google_position !== null && t.google_position <= 10;
                    const delta =
                      t.google_position !== null && t.prev_google_position !== null
                        ? t.prev_google_position - t.google_position
                        : null;
                    return (
                      <tr key={t.id} className="hover:bg-sky-50/30">
                        <td className="px-4 py-3 font-semibold text-[#0F1C2E]">{t.keyword}</td>
                        <td className="px-4 py-3 text-slate-700">{t.region_name}</td>
                        <td className="px-4 py-3 text-center">
                          <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-bold text-[10px]">
                            {t.category}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-center">
                          {t.google_position !== null ? (
                            <span
                              className={`inline-flex px-2.5 py-0.5 rounded-full font-bold text-[11px] border ${
                                isPage1
                                  ? "bg-emerald-100 text-emerald-800 border-emerald-200"
                                  : "bg-amber-50 text-amber-800 border-amber-200"
                              }`}
                            >
                              #{t.google_position}
                            </span>
                          ) : (
                            <span className="text-slate-400">Belum dicek</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-center whitespace-nowrap">
                          {delta === null ? (
                            <span className="text-slate-300">-</span>
                          ) : delta > 0 ? (
                            <span className="inline-flex items-center gap-0.5 text-emerald-700 font-bold">
                              <TrendingUp className="w-3.5 h-3.5" /> +{delta}
                            </span>
                          ) : delta < 0 ? (
                            <span className="inline-flex items-center gap-0.5 text-rose-600 font-bold">
                              <TrendingDown className="w-3.5 h-3.5" /> {delta}
                            </span>
                          ) : (
                            <span className="text-slate-400">Tetap</span>
                          )}
                        </td>
                        <td className="px-4 py-3 max-w-[220px] truncate">
                          {t.target_url ? (
                            <a
                              href={t.target_url}
                              target="_blank"
                              rel="noreferrer"
                              className="text-[#00A8E8] hover:underline"
                            >
                              {t.target_url}
                            </a>
                          ) : (
                            <span className="text-slate-400">-</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-center text-slate-600 whitespace-nowrap">
                          {fmtDateShort(t.last_checked_at)}
                        </td>
                        <td className="px-4 py-3 text-center">
                          <div className="inline-flex items-center gap-1.5 flex-wrap justify-center">
                            {t.seo_screenshot_url && (
                              <button
                                type="button"
                                onClick={() =>
                                  setLightbox({
                                    url: t.seo_screenshot_url!,
                                    title: `Bukti Ranking Google: ${t.keyword} (${t.region_name})`,
                                    filename: `Bukti-SEO-${t.keyword.replace(/[^a-zA-Z0-9]+/g, "-")}.jpg`,
                                  })
                                }
                                title="Lihat bukti screenshot Google"
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-600 hover:text-white text-emerald-800 border border-emerald-200 text-[11px] font-semibold cursor-pointer"
                              >
                                <ImageIcon className="w-3 h-3" /> Bukti SEO
                              </button>
                            )}
                            <a
                              href={`https://www.google.com/search?q=${encodeURIComponent(t.keyword)}`}
                              target="_blank"
                              rel="noreferrer"
                              title="Cek langsung di Google"
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 hover:bg-[#0F1C2E] hover:text-white text-slate-700 text-[11px] font-semibold transition-colors"
                            >
                              <ExternalLink className="w-3 h-3" /> Cek
                            </a>
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => openEditModal(t)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-sky-50 hover:bg-[#00A8E8] hover:text-white text-sky-800 border border-sky-200 text-[11px] font-semibold cursor-pointer"
                              >
                                <Pencil className="w-3 h-3" /> Update
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openHistoryModal(t)}
                              title="Lihat Riwayat Posisi"
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-semibold cursor-pointer"
                            >
                              <History className="w-3 h-3" />
                            </button>
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => handleDeleteTarget(t)}
                                title="Hapus Target"
                                className="p-1 rounded-lg bg-rose-50 hover:bg-rose-600 hover:text-white text-rose-700 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: Rekomendasi AI (GEO) */}
      {activeTab === "geo" && (
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
          <div className="p-4 border-b border-slate-100 grid grid-cols-1 sm:grid-cols-3 gap-3 bg-[#F5F7FA]">
            <select
              value={regionFilter}
              onChange={(e) => setRegionFilter(e.target.value)}
              className="h-9 px-3 rounded-xl border border-slate-300 bg-white text-xs text-[#0F1C2E]"
            >
              <option value="ALL">Semua Daerah / Cabang</option>
              {regionOptions.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as "ALL" | SeoGeoCategory)}
              className="h-9 px-3 rounded-xl border border-slate-300 bg-white text-xs text-[#0F1C2E]"
            >
              <option value="ALL">Semua Kategori</option>
              <option value="SEWA">Sewa</option>
              <option value="JUAL">Jual</option>
              <option value="HARGA">Harga</option>
              <option value="LAINNYA">Lainnya</option>
            </select>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari prompt uji atau kompetitor..."
                className="w-full h-9 pl-8 pr-3 rounded-xl border border-slate-300 bg-white text-xs text-[#0F1C2E]"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-[#0F1C2E] text-white uppercase tracking-wider text-[11px]">
                <tr>
                  <th className="px-4 py-3 min-w-[230px]">Prompt Uji &amp; Daerah</th>
                  <th className="px-3 py-3 text-center">Google AI</th>
                  <th className="px-3 py-3 text-center">Gemini</th>
                  <th className="px-3 py-3 text-center">ChatGPT</th>
                  <th className="px-3 py-3 text-center">Perplexity</th>
                  <th className="px-3 py-3 text-center">Link Dikutip</th>
                  <th className="px-3 py-3">Kompetitor</th>
                  <th className="px-4 py-3 text-center">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredTargets.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-10 text-center text-slate-400">
                      Tidak ada target GEO yang sesuai filter.
                    </td>
                  </tr>
                ) : (
                  filteredTargets.map((t) => {
                    const promptText = t.ai_prompt || t.keyword;
                    return (
                      <tr key={t.id} className="hover:bg-sky-50/30 align-top">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-1.5 mb-1">
                            <span className="font-bold text-[#0F1C2E]">{t.region_name}</span>
                            <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-bold">
                              {t.category}
                            </span>
                          </div>
                          <p className="text-slate-700 leading-snug">{promptText}</p>
                        </td>
                        <td className="px-3 py-3 text-center">
                          <AiBadge status={t.ai_google_overview} />
                        </td>
                        <td className="px-3 py-3 text-center">
                          <AiBadge status={t.ai_gemini} />
                        </td>
                        <td className="px-3 py-3 text-center">
                          <AiBadge status={t.ai_chatgpt} />
                        </td>
                        <td className="px-3 py-3 text-center">
                          <AiBadge status={t.ai_perplexity} />
                        </td>
                        <td className="px-3 py-3 text-center">
                          {t.ai_citation_link ? (
                            <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200 text-[10px] font-bold">
                              Ya
                            </span>
                          ) : (
                            <span className="text-slate-400">Belum</span>
                          )}
                        </td>
                        <td className="px-3 py-3 text-slate-600 max-w-[160px]">
                          {t.competitors || "-"}
                        </td>
                        <td className="px-4 py-3 text-center whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {t.geo_screenshot_url && (
                              <button
                                type="button"
                                onClick={() =>
                                  setLightbox({
                                    url: t.geo_screenshot_url!,
                                    title: `Bukti Rekomendasi AI: ${t.keyword} (${t.region_name})`,
                                    filename: `Bukti-AI-${t.keyword.replace(/[^a-zA-Z0-9]+/g, "-")}.jpg`,
                                  })
                                }
                                title="Lihat bukti screenshot AI"
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-600 hover:text-white text-indigo-800 border border-indigo-200 text-[11px] font-semibold cursor-pointer"
                              >
                                <ImageIcon className="w-3 h-3" /> Bukti AI
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                copyToClipboard(
                                  promptText,
                                  `prompt-${t.id}`,
                                  "Prompt uji berhasil disalin ke clipboard."
                                )
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-[#0F1C2E] hover:text-white text-slate-700 text-[11px] font-semibold cursor-pointer"
                            >
                              {copiedId === `prompt-${t.id}` ? (
                                <Check className="w-3 h-3 text-emerald-500" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                              Copy Prompt
                            </button>
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => openEditModal(t)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-50 hover:bg-[#00A8E8] hover:text-white text-sky-800 border border-sky-200 text-[11px] font-semibold cursor-pointer"
                              >
                                <Pencil className="w-3 h-3" /> Update
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: Tampilan Sales (Read-Only + Copy Link Pitching) */}
      {activeTab === "sales" && (
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
          <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3 bg-[#F5F7FA]">
            <div className="flex flex-wrap items-center gap-2.5">
              <select
                value={regionFilter}
                onChange={(e) => setRegionFilter(e.target.value)}
                className="h-9 px-3 rounded-xl border border-slate-300 bg-white text-xs text-[#0F1C2E]"
              >
                <option value="ALL">Semua Cabang</option>
                {regionOptions.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari layanan / daerah..."
                  className="h-9 pl-8 pr-3 rounded-xl border border-slate-300 bg-white text-xs text-[#0F1C2E]"
                />
              </div>
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={salesOnlyWinners}
                onChange={(e) => setSalesOnlyWinners(e.target.checked)}
                className="rounded border-slate-300"
              />
              Hanya tampilkan yang sudah Hal. 1 Google / Rekomendasi AI
            </label>
          </div>

          <div className="p-4 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {salesTargets.length === 0 ? (
              <div className="col-span-full py-12 text-center text-xs text-slate-500">
                Belum ada halaman yang masuk Hal. 1 Google atau Rekomendasi AI pada filter cabang ini. Coba nonaktifkan centang di atas untuk melihat semua target.
              </div>
            ) : (
              salesTargets.map((t) => {
                const isPage1 = t.google_position !== null && t.google_position <= 10;
                const bestAi = getBestAiStatus(t);
                return (
                  <div
                    key={t.id}
                    className="rounded-2xl border border-slate-200 p-4 flex flex-col justify-between gap-3 hover:border-[#00A8E8] transition-colors"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="px-2 py-0.5 rounded-md bg-[#0F1C2E] text-white text-[10px] font-bold">
                          {t.region_name}
                        </span>
                        <span className="text-[10px] font-bold text-slate-500 uppercase">
                          {t.category}
                        </span>
                      </div>
                      <h3 className="font-bold text-sm text-[#0F1C2E]">{t.keyword}</h3>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {isPage1 && (
                          <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200 text-[10px] font-bold">
                            Google Hal. 1 (#{t.google_position})
                          </span>
                        )}
                        {hasAnyAiRecommendation(t) && (
                          <span className="px-2 py-0.5 rounded-full bg-sky-100 text-sky-800 border border-sky-200 text-[10px] font-bold">
                            AI: {AI_STATUS_MAP[bestAi]?.label}
                          </span>
                        )}
                      </div>
                      {t.target_url && (
                        <a
                          href={t.target_url}
                          target="_blank"
                          rel="noreferrer"
                          className="block text-[11px] text-[#00A8E8] hover:underline truncate"
                        >
                          {t.target_url}
                        </a>
                      )}
                    </div>

                    <div className="space-y-2">
                      {(t.seo_screenshot_url || t.geo_screenshot_url) && (
                        <div className="flex flex-wrap gap-1.5">
                          {t.seo_screenshot_url && (
                            <button
                              type="button"
                              onClick={() =>
                                setLightbox({
                                  url: t.seo_screenshot_url!,
                                  title: `Bukti Google: ${t.keyword} (${t.region_name})`,
                                  filename: `Bukti-SEO-${t.keyword.replace(/[^a-zA-Z0-9]+/g, "-")}.jpg`,
                                })
                              }
                              className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-600 hover:text-white text-emerald-800 border border-emerald-200 text-[11px] font-semibold cursor-pointer"
                            >
                              <ImageIcon className="w-3 h-3" /> Lihat Bukti Google
                            </button>
                          )}
                          {t.geo_screenshot_url && (
                            <button
                              type="button"
                              onClick={() =>
                                setLightbox({
                                  url: t.geo_screenshot_url!,
                                  title: `Bukti AI: ${t.keyword} (${t.region_name})`,
                                  filename: `Bukti-AI-${t.keyword.replace(/[^a-zA-Z0-9]+/g, "-")}.jpg`,
                                })
                              }
                              className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-xl bg-sky-50 hover:bg-[#00A8E8] hover:text-white text-sky-800 border border-sky-200 text-[11px] font-semibold cursor-pointer"
                            >
                              <ImageIcon className="w-3 h-3" /> Lihat Bukti AI
                            </button>
                          )}
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={() =>
                          copyToClipboard(
                            buildPitchingText(t),
                            `pitch-${t.id}`,
                            "Link & teks pitching berhasil disalin. Siap paste ke WhatsApp klien."
                          )
                        }
                        className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#0F1C2E] hover:bg-[#1a2d47] text-white text-xs font-semibold cursor-pointer"
                      >
                        {copiedId === `pitch-${t.id}` ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-400" /> Tersalin!
                          </>
                        ) : (
                          <>
                            <Share2 className="w-3.5 h-3.5 text-[#00A8E8]" /> Copy Link Pitching
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* Modal Tambah / Update Target Keyword (khusus ADMIN, MARKETING, MANAGER_MARKETING) */}
      {modalOpen && canEdit && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => !saving && setModalOpen(false)}
        >
          <div
            className="bg-white rounded-2xl max-w-2xl w-full shadow-2xl border border-slate-200 overflow-hidden max-h-[92vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-[#0F1C2E] text-white px-5 py-4 flex items-center justify-between">
              <h3 className="text-base font-bold">
                {isEditing ? "Update Posisi SEO & Status AI (GEO)" : "Tambah Target Keyword Baru"}
              </h3>
              <button
                type="button"
                disabled={saving}
                onClick={() => setModalOpen(false)}
                className="p-1 rounded-lg hover:bg-white/10 text-slate-300 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveModal} className="p-5 overflow-y-auto space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Keyword Target *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.keyword}
                    onChange={(e) => setForm((f) => ({ ...f, keyword: e.target.value }))}
                    placeholder="Contoh: sewa mesin fotocopy cikarang"
                    className="w-full h-9 px-3 rounded-xl border border-slate-300 text-xs text-[#0F1C2E]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Daerah / Cabang *
                  </label>
                  <select
                    value={form.region_name}
                    onChange={(e) => setForm((f) => ({ ...f, region_name: e.target.value }))}
                    className="w-full h-9 px-3 rounded-xl border border-slate-300 text-xs text-[#0F1C2E] bg-white"
                  >
                    {regionOptions.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Kategori *
                  </label>
                  <select
                    value={form.category}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, category: e.target.value as SeoGeoCategory }))
                    }
                    className="w-full h-9 px-3 rounded-xl border border-slate-300 text-xs text-[#0F1C2E] bg-white"
                  >
                    <option value="SEWA">SEWA</option>
                    <option value="JUAL">JUAL</option>
                    <option value="HARGA">HARGA</option>
                    <option value="LAINNYA">LAINNYA</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Posisi Google (1-200, kosongkan jika belum masuk)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={200}
                    value={form.google_position}
                    onChange={(e) => setForm((f) => ({ ...f, google_position: e.target.value }))}
                    placeholder="Contoh: 3"
                    className="w-full h-9 px-3 rounded-xl border border-slate-300 text-xs text-[#0F1C2E]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Target URL Halaman Website
                  </label>
                  <input
                    type="text"
                    value={form.target_url}
                    onChange={(e) => setForm((f) => ({ ...f, target_url: e.target.value }))}
                    placeholder="https://aufajaya.co.id/sewa-mesin-fotocopy-cikarang"
                    className="w-full h-9 px-3 rounded-xl border border-slate-300 text-xs text-[#0F1C2E]"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Prompt Uji AI (GEO)
                  </label>
                  <input
                    type="text"
                    value={form.ai_prompt}
                    onChange={(e) => setForm((f) => ({ ...f, ai_prompt: e.target.value }))}
                    placeholder="Rekomendasi vendor sewa mesin fotocopy terpercaya di..."
                    className="w-full h-9 px-3 rounded-xl border border-slate-300 text-xs text-[#0F1C2E]"
                  />
                </div>
              </div>

              {/* Status 4 Platform AI */}
              <div className="rounded-xl bg-[#F5F7FA] border border-slate-200 p-3.5 space-y-3">
                <p className="text-[11px] font-bold text-[#0F1C2E] uppercase tracking-wider">
                  Status Rekomendasi 4 Platform AI (GEO)
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {[
                    { key: "ai_google_overview" as const, label: "Google AI" },
                    { key: "ai_gemini" as const, label: "Gemini" },
                    { key: "ai_chatgpt" as const, label: "ChatGPT" },
                    { key: "ai_perplexity" as const, label: "Perplexity" },
                  ].map((ai) => (
                    <div key={ai.key}>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        {ai.label}
                      </label>
                      <select
                        value={form[ai.key]}
                        onChange={(e) =>
                          setForm((f) => ({ ...f, [ai.key]: e.target.value as AiStatus }))
                        }
                        className="w-full h-9 px-2 rounded-lg border border-slate-300 bg-white text-xs text-[#0F1C2E]"
                      >
                        {AI_STATUS_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#0F1C2E] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.ai_citation_link}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, ai_citation_link: e.target.checked }))
                    }
                  />
                  Link website PT Aufa Jaya Indonesia dikutip langsung oleh AI
                </label>
              </div>

              {/* Bukti Screenshot (Opsional) - Direct Upload ke Supabase Storage */}
              <div className="rounded-xl bg-[#F5F7FA] border border-slate-200 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <p className="text-[11px] font-bold text-[#0F1C2E] uppercase tracking-wider">
                    Bukti Screenshot (Opsional)
                  </p>
                  <span className="text-[10px] text-slate-500">
                    Klik pilih file atau fokus kotak lalu Ctrl+V (otomatis dikompres)
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {(
                    [
                      {
                        slot: "seo" as const,
                        label: "Bukti Screenshot Ranking Google (SEO)",
                        url: form.seo_screenshot_url,
                      },
                      {
                        slot: "geo" as const,
                        label: "Bukti Screenshot Rekomendasi AI (GEO)",
                        url: form.geo_screenshot_url,
                      },
                    ] as const
                  ).map((box) => (
                    <div
                      key={box.slot}
                      tabIndex={0}
                      onPaste={(e) => handleSlotPaste(box.slot, e)}
                      className="rounded-xl border border-dashed border-slate-300 bg-white p-3 space-y-2 focus:outline-none focus:ring-2 focus:ring-[#00A8E8]"
                    >
                      <p className="text-[11px] font-semibold text-slate-700">{box.label}</p>
                      {box.url ? (
                        <div className="space-y-2">
                          <button
                            type="button"
                            onClick={() =>
                              setLightbox({
                                url: box.url,
                                title: box.label,
                                filename: `Bukti-${box.slot.toUpperCase()}-${Date.now()}.jpg`,
                              })
                            }
                            className="block w-full overflow-hidden rounded-lg border border-slate-200 bg-slate-50 cursor-pointer"
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={box.url}
                              alt={box.label}
                              className="w-full h-28 object-cover hover:opacity-90 transition-opacity"
                            />
                          </button>
                          <div className="flex items-center gap-2">
                            <label className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-[11px] font-semibold text-[#0F1C2E] cursor-pointer">
                              <Upload className="w-3 h-3" />
                              Ganti Foto
                              <input
                                type="file"
                                accept="image/jpeg,image/png,image/webp"
                                className="hidden"
                                onChange={(e) => {
                                  const f = e.target.files?.[0];
                                  if (f) void handleScreenshotUpload(box.slot, f);
                                  e.target.value = "";
                                }}
                              />
                            </label>
                            <button
                              type="button"
                              onClick={() =>
                                setForm((f) => ({
                                  ...f,
                                  ...(box.slot === "seo"
                                    ? { seo_screenshot_url: "" }
                                    : { geo_screenshot_url: "" }),
                                }))
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] font-semibold cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" /> Hapus Foto
                            </button>
                          </div>
                        </div>
                      ) : (
                        <label className="flex flex-col items-center justify-center h-28 rounded-lg bg-slate-50 hover:bg-sky-50/50 border border-slate-200/80 text-center px-3 cursor-pointer transition-colors">
                          {uploadingSlot === box.slot ? (
                            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#00A8E8]">
                              <Loader2 className="w-4 h-4 animate-spin" /> Mengompres &amp; upload...
                            </span>
                          ) : (
                            <>
                              <Upload className="w-5 h-5 text-slate-400 mb-1" />
                              <span className="text-[11px] font-semibold text-slate-600">
                                Klik pilih gambar / Ctrl+V di sini
                              </span>
                              <span className="text-[10px] text-slate-400">
                                JPG, PNG, WebP (kompresi otomatis)
                              </span>
                            </>
                          )}
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            disabled={uploadingSlot !== null}
                            className="hidden"
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              if (f) void handleScreenshotUpload(box.slot, f);
                              e.target.value = "";
                            }}
                          />
                        </label>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Kompetitor di Halaman 1 / AI
                  </label>
                  <input
                    type="text"
                    value={form.competitors}
                    onChange={(e) => setForm((f) => ({ ...f, competitors: e.target.value }))}
                    placeholder="Contoh: kompetitorA.com, kompetitorB.id"
                    className="w-full h-9 px-3 rounded-xl border border-slate-300 text-xs text-[#0F1C2E]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Catatan Optimasi
                  </label>
                  <input
                    type="text"
                    value={form.notes}
                    onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                    placeholder="Contoh: Perlu tambah FAQ & testimoni klien lokal"
                    className="w-full h-9 px-3 rounded-xl border border-slate-300 text-xs text-[#0F1C2E]"
                  />
                </div>
              </div>

              {formError && (
                <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-700">
                  {formError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving || uploadingSlot !== null}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0F1C2E] hover:bg-[#1a2d47] text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                >
                  {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {isEditing ? "Simpan Update & Catat Histori" : "Simpan Target Keyword"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Riwayat Perubahan Posisi & AI */}
      {historyTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setHistoryTarget(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-3xl w-full shadow-2xl border border-slate-200 overflow-hidden max-h-[88vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-[#0F1C2E] text-white px-5 py-4 flex items-center justify-between">
              <div>
                <p className="text-[11px] text-[#00A8E8] font-semibold uppercase">
                  Riwayat Pengecekan SEO &amp; GEO
                </p>
                <h3 className="text-base font-bold">
                  {historyTarget.keyword} ({historyTarget.region_name})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setHistoryTarget(null)}
                className="p-1 rounded-lg hover:bg-white/10 text-slate-300 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto">
              {loadingHistory ? (
                <div className="py-10 text-center text-xs text-slate-400">
                  <Loader2 className="w-4 h-4 animate-spin inline-block mr-2" /> Memuat histori...
                </div>
              ) : historyItems.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400">
                  Belum ada catatan histori pengecekan untuk keyword ini.
                </div>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-100 text-[#0F1C2E] font-bold">
                      <tr>
                        <th className="px-3 py-2">Waktu Dicek</th>
                        <th className="px-3 py-2 text-center">Google</th>
                        <th className="px-3 py-2 text-center">Google AI</th>
                        <th className="px-3 py-2 text-center">Gemini</th>
                        <th className="px-3 py-2 text-center">ChatGPT</th>
                        <th className="px-3 py-2 text-center">Perplexity</th>
                        <th className="px-3 py-2 text-center">Bukti</th>
                        <th className="px-3 py-2">Dicek Oleh</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {historyItems.map((h) => (
                        <tr key={h.id}>
                          <td className="px-3 py-2 whitespace-nowrap text-slate-700">
                            {fmtDateTime(h.checked_at)}
                          </td>
                          <td className="px-3 py-2 text-center font-bold text-[#0F1C2E]">
                            {h.google_position !== null ? `#${h.google_position}` : "-"}
                          </td>
                          <td className="px-3 py-2 text-center">
                            <AiBadge status={(h.ai_google_overview as AiStatus) || "BELUM_DICEK"} compact />
                          </td>
                          <td className="px-3 py-2 text-center">
                            <AiBadge status={(h.ai_gemini as AiStatus) || "BELUM_DICEK"} compact />
                          </td>
                          <td className="px-3 py-2 text-center">
                            <AiBadge status={(h.ai_chatgpt as AiStatus) || "BELUM_DICEK"} compact />
                          </td>
                          <td className="px-3 py-2 text-center">
                            <AiBadge status={(h.ai_perplexity as AiStatus) || "BELUM_DICEK"} compact />
                          </td>
                          <td className="px-3 py-2 text-center whitespace-nowrap">
                            {h.seo_screenshot_url || h.geo_screenshot_url ? (
                              <div className="inline-flex items-center gap-1">
                                {h.seo_screenshot_url && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setLightbox({
                                        url: h.seo_screenshot_url!,
                                        title: `Arsip Bukti SEO (${fmtDateShort(h.checked_at)}): ${h.keyword}`,
                                        filename: `Arsip-SEO-${h.keyword.replace(/[^a-zA-Z0-9]+/g, "-")}.jpg`,
                                      })
                                    }
                                    className="px-1.5 py-0.5 rounded bg-emerald-50 hover:bg-emerald-600 hover:text-white text-emerald-800 border border-emerald-200 text-[10px] font-bold cursor-pointer"
                                  >
                                    SEO
                                  </button>
                                )}
                                {h.geo_screenshot_url && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setLightbox({
                                        url: h.geo_screenshot_url!,
                                        title: `Arsip Bukti AI (${fmtDateShort(h.checked_at)}): ${h.keyword}`,
                                        filename: `Arsip-AI-${h.keyword.replace(/[^a-zA-Z0-9]+/g, "-")}.jpg`,
                                      })
                                    }
                                    className="px-1.5 py-0.5 rounded bg-indigo-50 hover:bg-indigo-600 hover:text-white text-indigo-800 border border-indigo-200 text-[10px] font-bold cursor-pointer"
                                  >
                                    AI
                                  </button>
                                )}
                              </div>
                            ) : (
                              <span className="text-slate-300">-</span>
                            )}
                          </td>
                          <td className="px-3 py-2 text-slate-600">{h.checked_by_name || "-"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal Lightbox Preview & Download Bukti Screenshot */}
      {lightbox && (
        <div
          className="fixed inset-0 z-[60] bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setLightbox(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-4xl w-full shadow-2xl border border-slate-200 overflow-hidden max-h-[92vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-[#0F1C2E] text-white px-5 py-3.5 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[10px] text-[#00A8E8] font-semibold uppercase tracking-wider">
                  Preview Bukti Screenshot
                </p>
                <h3 className="text-sm font-bold truncate">{lightbox.title}</h3>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={downloadingLightbox}
                  onClick={handleDownloadLightbox}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {downloadingLightbox ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Download className="w-3.5 h-3.5" />
                  )}
                  Download Bukti
                </button>
                <button
                  type="button"
                  onClick={() => setLightbox(null)}
                  className="p-1.5 rounded-lg hover:bg-white/10 text-slate-300 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            <div className="p-4 bg-slate-100 overflow-auto flex items-center justify-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={lightbox.url}
                alt={lightbox.title}
                className="max-h-[75vh] max-w-full rounded-xl shadow-md object-contain bg-white"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
