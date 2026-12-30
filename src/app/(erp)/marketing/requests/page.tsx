"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ListChecks,
  Plus,
  BookOpen,
  Upload,
  FileSpreadsheet,
  FileDown,
  Search,
  ExternalLink,
  Image as ImageIcon,
  Pencil,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  X,
  Loader2,
  Download,
  ShieldAlert,
} from "lucide-react";
import { uploadFileDirectToSupabase } from "@/lib/client-upload";
import {
  PRIORITY_META,
  REQUEST_CATEGORIES,
  REQUEST_PRIORITIES,
  REQUEST_STATUSES,
  STATUS_META,
  getTodayWibDate,
  type MarketingRequestItem,
  type MarketingRequestsResponse,
  type RequestCategory,
  type RequestPriority,
  type RequestStatus,
} from "@/lib/marketing-requests";
import {
  exportMarketingRequestsExcel,
  exportMarketingRequestsPdf,
  parseMarketingRequestsExcel,
} from "@/lib/marketing-requests-io";
import {
  analyzeRequestPriority,
  isValidHttpOrDomainUrl,
} from "@/lib/request-priority-analyzer";

const MONTH_OPTIONS = [
  { value: "01", label: "Januari" },
  { value: "02", label: "Februari" },
  { value: "03", label: "Maret" },
  { value: "04", label: "April" },
  { value: "05", label: "Mei" },
  { value: "06", label: "Juni" },
  { value: "07", label: "Juli" },
  { value: "08", label: "Agustus" },
  { value: "09", label: "September" },
  { value: "10", label: "Oktober" },
  { value: "11", label: "November" },
  { value: "12", label: "Desember" },
];

type StatusFilterVal = "ALL" | "IN_PROCESS" | RequestStatus;

function ensureHttpUrl(raw: string): string {
  const s = raw.trim();
  if (/^https?:\/\//i.test(s)) return s;
  return `https://${s}`;
}

export default function MarketingRequestsPage() {
  const [data, setData] = useState<MarketingRequestsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [forbidden, setForbidden] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [toast, setToast] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilterVal>("ALL");
  const [priorityFilter, setPriorityFilter] = useState<"ALL" | RequestPriority>("ALL");
  const [categoryFilter, setCategoryFilter] = useState<"ALL" | string>("ALL");
  const [yearFilter, setYearFilter] = useState("ALL");
  const [monthFilter, setMonthFilter] = useState("ALL");

  // Modals
  const [guideOpen, setGuideOpen] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<MarketingRequestItem | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [uploadingShot, setUploadingShot] = useState(false);

  // Verifikasi Sales Modal
  const [verifyItem, setVerifyItem] = useState<MarketingRequestItem | null>(null);
  const [verifyText, setVerifyText] = useState("");
  const [verifying, setVerifying] = useState(false);

  // Lightbox preview
  const [lightbox, setLightbox] = useState<{
    url: string;
    title: string;
    filename: string;
  } | null>(null);

  // Import / Export
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const [importing, setImporting] = useState(false);
  const [exportingExcel, setExportingExcel] = useState(false);

  const [form, setForm] = useState({
    request_date: getTodayWibDate(),
    pic_sales_name: "",
    website_url: "",
    category: "Web Accessibility" as RequestCategory,
    detail_request: "",
    priority: "Medium" as RequestPriority,
    evidence_link: "",
    evidence_screenshot_url: "",
    status: "Open" as RequestStatus,
    pic_marketing_name: "",
    target_date: "",
    completed_date: "",
    marketing_action_result: "",
    sales_verification: "",
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg("");
    setForbidden(false);
    try {
      const res = await fetch("/api/marketing/requests", { cache: "no-store" });
      if (res.status === 401 || res.status === 403) {
        setForbidden(true);
        setLoading(false);
        return;
      }
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || "Gagal memuat Request Marketing.");
      setData(json as MarketingRequestsResponse);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Terjadi kesalahan.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const requests = useMemo(() => data?.requests || [], [data]);
  const viewer = data?.viewer;
  const isMarketing = Boolean(viewer?.isMarketing);
  const isSales = Boolean(viewer?.isSales);

  const availableYears = useMemo(() => {
    const yrs = new Set<string>([String(new Date().getFullYear())]);
    for (const r of requests) {
      if (r.request_date && r.request_date.length >= 4) {
        yrs.add(r.request_date.slice(0, 4));
      }
    }
    return Array.from(yrs).sort((a, b) => b.localeCompare(a));
  }, [requests]);

  const kpi = useMemo(() => {
    const total = requests.length;
    const open = requests.filter((r) => r.status === "Open").length;
    const inProcess = requests.filter(
      (r) => r.status === "Checking" || r.status === "On Progress"
    ).length;
    const waitingSales = requests.filter((r) => r.status === "Waiting for Sales").length;
    const completed = requests.filter((r) => r.status === "Completed").length;
    const activeCritical = requests.filter(
      (r) => r.priority === "Critical" && r.status !== "Completed" && r.status !== "Rejected"
    ).length;
    return { total, open, inProcess, waitingSales, completed, activeCritical };
  }, [requests]);

  const filteredRequests = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return requests.filter((r) => {
      if (statusFilter === "IN_PROCESS") {
        if (r.status !== "Checking" && r.status !== "On Progress") return false;
      } else if (statusFilter !== "ALL" && r.status !== statusFilter) {
        return false;
      }
      if (priorityFilter !== "ALL" && r.priority !== priorityFilter) return false;
      if (categoryFilter !== "ALL" && r.category !== categoryFilter) return false;
      if (yearFilter !== "ALL" && !String(r.request_date || "").startsWith(yearFilter)) {
        return false;
      }
      if (monthFilter !== "ALL" && String(r.request_date || "").slice(5, 7) !== monthFilter) {
        return false;
      }
      if (q) {
        const hay = [
          r.pic_sales_name,
          r.pic_marketing_name,
          r.website_url,
          r.category,
          r.detail_request,
          r.marketing_action_result,
          r.sales_verification,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [requests, statusFilter, priorityFilter, categoryFilter, yearFilter, monthFilter, searchQuery]);

  function canSalesEditRow(item: MarketingRequestItem): boolean {
    if (!isSales || !viewer) return false;
    if (item.status !== "Open" && item.status !== "Waiting for Sales") return false;
    if (viewer.role === "MANAGER_SALES") return true;
    const ownsById = item.pic_sales_id && item.pic_sales_id === viewer.id;
    const ownsByName =
      item.pic_sales_name.trim().toLowerCase() === viewer.full_name.trim().toLowerCase();
    return Boolean(ownsById || ownsByName);
  }

  function openCreateModal() {
    setEditingItem(null);
    setFormError("");
    setForm({
      request_date: getTodayWibDate(),
      pic_sales_name: viewer?.full_name || "",
      website_url: "",
      category: "Web Accessibility",
      detail_request: "",
      priority: "Medium",
      evidence_link: "",
      evidence_screenshot_url: "",
      status: "Open",
      pic_marketing_name: "",
      target_date: "",
      completed_date: "",
      marketing_action_result: "",
      sales_verification: "",
    });
    setFormOpen(true);
  }

  function openEditModal(item: MarketingRequestItem) {
    setEditingItem(item);
    setFormError("");
    setForm({
      request_date: item.request_date || getTodayWibDate(),
      pic_sales_name: item.pic_sales_name || "",
      website_url: item.website_url || "",
      category: (REQUEST_CATEGORIES.includes(item.category as RequestCategory)
        ? item.category
        : "Other") as RequestCategory,
      detail_request: item.detail_request || "",
      priority: item.priority || "Medium",
      evidence_link: item.evidence_link || "",
      evidence_screenshot_url: item.evidence_screenshot_url || "",
      status: item.status || "Open",
      pic_marketing_name: item.pic_marketing_name || (isMarketing ? viewer?.full_name || "" : ""),
      target_date: item.target_date || "",
      completed_date: item.completed_date || "",
      marketing_action_result: item.marketing_action_result || "",
      sales_verification: item.sales_verification || "",
    });
    setFormOpen(true);
  }

  async function handleUploadEvidence(file: File) {
    if (!file.type.startsWith("image/")) {
      setFormError("File screenshot harus berupa gambar (JPG, PNG, WebP).");
      return;
    }
    setUploadingShot(true);
    setFormError("");
    try {
      const url = await uploadFileDirectToSupabase(
        file,
        "transaction-proofs",
        "marketing-requests",
        { maxWidth: 1280, quality: 0.78 }
      );
      setForm((f) => ({ ...f, evidence_screenshot_url: url }));
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Gagal mengunggah screenshot.");
    } finally {
      setUploadingShot(false);
    }
  }

  function handleEvidencePaste(e: React.ClipboardEvent) {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (let i = 0; i < items.length; i++) {
      if (items[i].type.startsWith("image/")) {
        const blob = items[i].getAsFile();
        if (blob) {
          e.preventDefault();
          const f = new File([blob], `req-evidence-${Date.now()}.png`, {
            type: blob.type || "image/png",
          });
          void handleUploadEvidence(f);
          return;
        }
      }
    }
  }

  const analyzedPriority = useMemo(
    () => analyzeRequestPriority(form.detail_request, form.category),
    [form.detail_request, form.category]
  );

  async function handleSaveForm(e: React.FormEvent) {
    e.preventDefault();
    if (!isValidHttpOrDomainUrl(form.website_url)) {
      setFormError("Website / URL wajib diisi dengan format domain atau URL yang valid (contoh: https://fotocopy.id).");
      return;
    }
    if (!form.evidence_link.trim() || !isValidHttpOrDomainUrl(form.evidence_link)) {
      setFormError("Bukti Link / URL wajib diisi dengan format URL atau domain yang valid (contoh: https://...).");
      return;
    }
    if (isMarketing && form.status === "Rejected" && !form.marketing_action_result.trim()) {
      setFormError("Alasan penolakan (Hasil Tindakan Marketing) wajib diisi jika status Rejected.");
      return;
    }
    setSaving(true);
    setFormError("");
    setToast(null);
    try {
      const resolvedPriority = isMarketing ? form.priority : analyzedPriority.priority;
      const submitBody = { ...form, priority: resolvedPriority };
      const payload = editingItem ? { id: editingItem.id, ...submitBody } : submitBody;
      const res = await fetch("/api/marketing/requests", {
        method: editingItem ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) {
        setFormError(json.error || "Gagal menyimpan request.");
        return;
      }
      setFormOpen(false);
      setToast({
        type: "success",
        text: editingItem
          ? "Request Marketing berhasil diperbarui."
          : "Request Marketing baru berhasil dikirim.",
      });
      await loadData();
    } catch {
      setFormError("Gangguan jaringan saat menyimpan.");
    } finally {
      setSaving(false);
    }
  }

  async function handleSubmitVerify(e: React.FormEvent) {
    e.preventDefault();
    if (!verifyItem || !verifyText.trim()) return;
    setVerifying(true);
    setToast(null);
    try {
      const res = await fetch("/api/marketing/requests", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: verifyItem.id,
          action: "verify_sales",
          sales_verification: verifyText.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setToast({ type: "error", text: json.error || "Gagal menyimpan verifikasi." });
      } else {
        setVerifyItem(null);
        setVerifyText("");
        setToast({ type: "success", text: "Verifikasi Sales berhasil disimpan." });
        await loadData();
      }
    } finally {
      setVerifying(false);
    }
  }

  async function handleDelete(item: MarketingRequestItem) {
    if (!isMarketing) return;
    if (!window.confirm(`Hapus request untuk "${item.website_url}"?`)) return;
    const res = await fetch(`/api/marketing/requests?id=${encodeURIComponent(item.id)}`, {
      method: "DELETE",
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      setToast({ type: "error", text: json.error || "Gagal menghapus request." });
    } else {
      setToast({ type: "success", text: "Request berhasil dihapus." });
      await loadData();
    }
  }

  async function handleImportExcel(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setImporting(true);
    setToast(null);
    try {
      const { rows, sheetName } = await parseMarketingRequestsExcel(file);
      if (rows.length === 0) {
        setToast({
          type: "error",
          text: `Sheet "${sheetName}" tidak memiliki baris dengan Detail Temuan / Request yang terisi.`,
        });
        return;
      }
      const res = await fetch("/api/marketing/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "import_batch", rows }),
      });
      const json = await res.json();
      if (!res.ok) {
        setToast({ type: "error", text: json.error || "Gagal mengimpor file Excel." });
      } else {
        setToast({
          type: "success",
          text: `Berhasil mengimpor ${json.importedCount} request dari sheet "${sheetName}".`,
        });
        await loadData();
      }
    } catch (err) {
      setToast({
        type: "error",
        text: err instanceof Error ? err.message : "Gagal membaca file Excel.",
      });
    } finally {
      setImporting(false);
    }
  }

  async function handleDownloadLightbox() {
    if (!lightbox) return;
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
    }
  }

  if (forbidden) {
    return (
      <div className="p-6 max-w-2xl mx-auto">
        <div className="bg-white border border-rose-200 rounded-2xl p-6 text-center shadow-xs">
          <ShieldAlert className="w-10 h-10 text-rose-500 mx-auto mb-3" />
          <h2 className="text-lg font-bold text-[#0F1C2E]">Akses Terbatas</h2>
          <p className="text-sm text-slate-600 mt-1">
            Halaman Request Marketing hanya tersedia untuk Admin, Marketing, Manager Marketing, Sales, dan Manager Sales.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 space-y-5 bg-[#F5F7FA] min-h-screen">
      {/* Header */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-[#0F1C2E] text-white flex items-center justify-center shrink-0">
            <ListChecks className="w-5 h-5 text-[#00A8E8]" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-[#0F1C2E] tracking-tight">
              Request Marketing
            </h1>
            <p className="text-sm text-slate-600 mt-0.5">
              Web Monitoring &amp; Marketing Request Tracker lintas divisi Sales dan Marketing.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setGuideOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-[#0F1C2E] text-xs font-semibold cursor-pointer"
          >
            <BookOpen className="w-3.5 h-3.5 text-[#00A8E8]" />
            Panduan Prioritas &amp; Status
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0F1C2E] hover:bg-[#1a2d47] text-white text-xs font-semibold cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 text-[#00A8E8]" />
            Buat Request Baru
          </button>
          {isMarketing && (
            <>
              <input
                ref={importInputRef}
                type="file"
                accept=".xlsx"
                className="hidden"
                onChange={handleImportExcel}
              />
              <button
                type="button"
                disabled={importing}
                onClick={() => importInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 text-xs font-semibold disabled:opacity-50 cursor-pointer"
              >
                {importing ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Upload className="w-3.5 h-3.5" />
                )}
                Import Excel
              </button>
            </>
          )}
          <button
            type="button"
            disabled={exportingExcel || filteredRequests.length === 0}
            onClick={async () => {
              setExportingExcel(true);
              try {
                await exportMarketingRequestsExcel(filteredRequests);
              } finally {
                setExportingExcel(false);
              }
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Export Excel
          </button>
          <button
            type="button"
            disabled={filteredRequests.length === 0}
            onClick={() => exportMarketingRequestsPdf(filteredRequests)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-[#0F1C2E] text-xs font-semibold disabled:opacity-50 cursor-pointer"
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

      {/* 5 Clickable KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        {[
          {
            key: "ALL" as StatusFilterVal,
            label: "Total Request",
            value: kpi.total,
            sub: "Klik untuk tampilkan semua",
            valCls: "text-[#0F1C2E]",
          },
          {
            key: "Open" as StatusFilterVal,
            label: "Open (Baru Masuk)",
            value: kpi.open,
            sub: "Menunggu respon Marketing",
            valCls: "text-blue-700",
          },
          {
            key: "IN_PROCESS" as StatusFilterVal,
            label: "Checking / On Progress",
            value: kpi.inProcess,
            sub: "Sedang diperiksa / dikerjakan",
            valCls: "text-cyan-700",
          },
          {
            key: "Waiting for Sales" as StatusFilterVal,
            label: "Waiting for Sales",
            value: kpi.waitingSales,
            sub: "Butuh info / verifikasi Sales",
            valCls: "text-amber-700",
          },
          {
            key: "Completed" as StatusFilterVal,
            label: "Completed",
            value: kpi.completed,
            sub: "Sudah diselesaikan",
            valCls: "text-emerald-700",
            criticalCount: kpi.activeCritical,
          },
        ].map((card) => {
          const active = statusFilter === card.key;
          return (
            <button
              key={card.key}
              type="button"
              onClick={() => setStatusFilter(card.key)}
              className={`text-left bg-white rounded-2xl border p-4 transition-all cursor-pointer ${
                active
                  ? "border-[#00A8E8] ring-2 ring-[#00A8E8]/30 bg-sky-50/30"
                  : "border-slate-200/80 hover:border-slate-300"
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wide">
                  {card.label}
                </span>
                {card.criticalCount ? (
                  <span className="px-1.5 py-0.5 rounded-full bg-rose-100 text-rose-700 border border-rose-200 text-[10px] font-bold">
                    {card.criticalCount} Critical
                  </span>
                ) : null}
              </div>
              <div className={`text-2xl font-extrabold mt-1.5 ${card.valCls}`}>{card.value}</div>
              <p className="text-[11px] text-slate-500 mt-0.5">{card.sub}</p>
            </button>
          );
        })}
      </div>

      {/* Filter Bar */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
        <div className="lg:col-span-2 relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari URL, temuan, PIC Sales / Marketing..."
            className="w-full h-9 pl-8 pr-3 rounded-xl border border-slate-300 text-xs text-[#0F1C2E]"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as StatusFilterVal)}
          className="h-9 px-2.5 rounded-xl border border-slate-300 bg-white text-xs text-[#0F1C2E]"
        >
          <option value="ALL">Semua Status</option>
          <option value="IN_PROCESS">Checking / On Progress</option>
          {REQUEST_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <select
          value={priorityFilter}
          onChange={(e) => setPriorityFilter(e.target.value as "ALL" | RequestPriority)}
          className="h-9 px-2.5 rounded-xl border border-slate-300 bg-white text-xs text-[#0F1C2E]"
        >
          <option value="ALL">Semua Prioritas</option>
          {REQUEST_PRIORITIES.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="h-9 px-2.5 rounded-xl border border-slate-300 bg-white text-xs text-[#0F1C2E]"
        >
          <option value="ALL">Semua Kategori</option>
          {REQUEST_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <div className="flex gap-1.5">
          <select
            value={monthFilter}
            onChange={(e) => setMonthFilter(e.target.value)}
            className="flex-1 h-9 px-2 rounded-xl border border-slate-300 bg-white text-xs text-[#0F1C2E]"
          >
            <option value="ALL">Bulan</option>
            {MONTH_OPTIONS.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </select>
          <select
            value={yearFilter}
            onChange={(e) => setYearFilter(e.target.value)}
            className="w-20 h-9 px-2 rounded-xl border border-slate-300 bg-white text-xs text-[#0F1C2E]"
          >
            <option value="ALL">Thn</option>
            {availableYears.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* 14-Column Tracker Table */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
          <h2 className="text-sm font-bold text-[#0F1C2E]">Request List</h2>
          <span className="text-xs text-slate-500">
            Menampilkan {filteredRequests.length} dari {requests.length} request
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-[#0F1C2E] text-white text-[10.5px] uppercase tracking-wider">
              <tr>
                <th className="px-3 py-3 text-center w-10">No</th>
                <th className="px-3 py-3 whitespace-nowrap">Tanggal</th>
                <th className="px-3 py-3 whitespace-nowrap">PIC Sales</th>
                <th className="px-3 py-3 whitespace-nowrap">Website / URL</th>
                <th className="px-3 py-3 whitespace-nowrap">Kategori</th>
                <th className="px-3 py-3 min-w-[230px]">Detail Temuan / Request</th>
                <th className="px-3 py-3 text-center">Prioritas</th>
                <th className="px-3 py-3 text-center whitespace-nowrap">Bukti</th>
                <th className="px-3 py-3 text-center">Status</th>
                <th className="px-3 py-3 whitespace-nowrap">PIC Marketing</th>
                <th className="px-3 py-3 whitespace-nowrap">Target Selesai</th>
                <th className="px-3 py-3 whitespace-nowrap">Tgl Selesai</th>
                <th className="px-3 py-3 min-w-[180px]">Hasil Tindakan Marketing</th>
                <th className="px-3 py-3 min-w-[160px]">Verifikasi Sales</th>
                <th className="px-3 py-3 text-center sticky right-0 bg-[#0F1C2E]">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={15} className="px-4 py-12 text-center text-slate-400">
                    <Loader2 className="w-4 h-4 animate-spin inline-block mr-2" /> Memuat data...
                  </td>
                </tr>
              ) : filteredRequests.length === 0 ? (
                <tr>
                  <td colSpan={15} className="px-4 py-12 text-center text-slate-400">
                    Belum ada Request Marketing yang sesuai filter.
                  </td>
                </tr>
              ) : (
                filteredRequests.map((item, idx) => {
                  const pMeta = PRIORITY_META[item.priority] || PRIORITY_META.Medium;
                  const sMeta = STATUS_META[item.status] || STATUS_META.Open;
                  const salesCanVerify =
                    isSales &&
                    (item.status === "Completed" || item.status === "Waiting for Sales");
                  const salesCanEdit = canSalesEditRow(item);

                  return (
                    <tr key={item.id} className="hover:bg-sky-50/30 align-top">
                      <td className="px-3 py-3 text-center text-slate-500 font-semibold">
                        {idx + 1}
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap text-slate-700 font-medium">
                        {item.request_date}
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap font-semibold text-[#0F1C2E]">
                        {item.pic_sales_name}
                      </td>
                      <td className="px-3 py-3 max-w-[180px] truncate">
                        <a
                          href={ensureHttpUrl(item.website_url)}
                          target="_blank"
                          rel="noreferrer"
                          className="text-[#00A8E8] hover:underline font-medium inline-flex items-center gap-1"
                        >
                          <span className="truncate">{item.website_url}</span>
                          <ExternalLink className="w-3 h-3 shrink-0" />
                        </a>
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-semibold text-[10.5px]">
                          {item.category}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-slate-800 whitespace-pre-wrap leading-relaxed">
                        {item.detail_request}
                      </td>
                      <td className="px-3 py-3 text-center whitespace-nowrap">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-full text-[10.5px] font-bold border ${pMeta.badgeCls}`}
                        >
                          {pMeta.label}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-center whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {item.evidence_link && (
                            <a
                              href={ensureHttpUrl(item.evidence_link)}
                              target="_blank"
                              rel="noreferrer"
                              title="Buka Link Bukti"
                              className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded bg-sky-50 text-sky-700 border border-sky-200 hover:bg-sky-100 text-[10px] font-bold"
                            >
                              <ExternalLink className="w-3 h-3" /> Link
                            </a>
                          )}
                          {item.evidence_screenshot_url && (
                            <button
                              type="button"
                              onClick={() =>
                                setLightbox({
                                  url: item.evidence_screenshot_url!,
                                  title: `Bukti: ${item.website_url} (${item.category})`,
                                  filename: `Bukti-Request-${item.request_date}.jpg`,
                                })
                              }
                              className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-600 hover:text-white text-[10px] font-bold cursor-pointer"
                            >
                              <ImageIcon className="w-3 h-3" /> Foto
                            </button>
                          )}
                          {!item.evidence_link && !item.evidence_screenshot_url && (
                            <span className="text-slate-300">-</span>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-3 text-center whitespace-nowrap">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-full text-[10.5px] font-bold border ${sMeta.badgeCls}`}
                        >
                          {sMeta.label}
                        </span>
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap text-slate-700">
                        {item.pic_marketing_name || "-"}
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap text-slate-600">
                        {item.target_date || "-"}
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap text-slate-600">
                        {item.completed_date || "-"}
                      </td>
                      <td className="px-3 py-3 text-slate-700 whitespace-pre-wrap">
                        {item.marketing_action_result || "-"}
                      </td>
                      <td className="px-3 py-3 text-slate-700">
                        {item.sales_verification ? (
                          <div className="space-y-0.5">
                            <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                              <CheckCircle2 className="w-3 h-3 shrink-0" />
                              {item.sales_verification}
                            </span>
                            {item.sales_verified_at && (
                              <span className="block text-[10px] text-slate-400">
                                {new Date(item.sales_verified_at).toLocaleDateString("id-ID")}
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-300">-</span>
                        )}
                      </td>
                      <td className="px-3 py-3 text-center whitespace-nowrap sticky right-0 bg-white border-l border-slate-100">
                        <div className="inline-flex items-center gap-1">
                          {isMarketing && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEditModal(item)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-sky-50 hover:bg-[#00A8E8] hover:text-white text-sky-800 border border-sky-200 text-[11px] font-semibold cursor-pointer"
                              >
                                <Pencil className="w-3 h-3" /> Proses
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDelete(item)}
                                title="Hapus Request"
                                className="p-1 rounded-lg bg-rose-50 hover:bg-rose-600 hover:text-white text-rose-700 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                          {salesCanEdit && (
                            <button
                              type="button"
                              onClick={() => openEditModal(item)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 hover:bg-[#0F1C2E] hover:text-white text-slate-700 text-[11px] font-semibold cursor-pointer"
                            >
                              <Pencil className="w-3 h-3" /> Edit
                            </button>
                          )}
                          {salesCanVerify && (
                            <button
                              type="button"
                              onClick={() => {
                                setVerifyItem(item);
                                setVerifyText(item.sales_verification || "Sudah sesuai / OK");
                              }}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-600 hover:text-white text-emerald-800 border border-emerald-200 text-[11px] font-semibold cursor-pointer"
                            >
                              <CheckCircle2 className="w-3 h-3" /> Verifikasi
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

      {/* Modal Panduan Prioritas & Status (READ ME!) */}
      {guideOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setGuideOpen(false)}
        >
          <div
            className="bg-white rounded-2xl max-w-2xl w-full shadow-2xl border border-slate-200 overflow-hidden max-h-[88vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-[#0F1C2E] text-white px-5 py-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-[#00A8E8]" />
                <h3 className="text-base font-bold">Panduan Prioritas &amp; Status (READ ME!)</h3>
              </div>
              <button
                type="button"
                onClick={() => setGuideOpen(false)}
                className="p-1 rounded-lg hover:bg-white/10 text-slate-300 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-5 text-xs">
              <div className="space-y-2">
                <h4 className="font-bold text-[#0F1C2E] uppercase tracking-wider text-[11px]">
                  Standar 4 Tingkat Prioritas
                </h4>
                <div className="space-y-2">
                  {REQUEST_PRIORITIES.map((p) => (
                    <div
                      key={p}
                      className="flex items-center gap-3 p-2.5 rounded-xl bg-slate-50 border border-slate-200/80"
                    >
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border w-24 text-center shrink-0 ${PRIORITY_META[p].badgeCls}`}
                      >
                        {p}
                      </span>
                      <span className="text-slate-700">{PRIORITY_META[p].description}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <h4 className="font-bold text-[#0F1C2E] uppercase tracking-wider text-[11px]">
                  Alur 6 Status Pengerjaan
                </h4>
                <div className="space-y-2">
                  {REQUEST_STATUSES.map((s) => (
                    <div
                      key={s}
                      className="flex items-center gap-3 p-2.5 rounded-xl bg-slate-50 border border-slate-200/80"
                    >
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border w-36 text-center shrink-0 ${STATUS_META[s].badgeCls}`}
                      >
                        {s}
                      </span>
                      <span className="text-slate-700">{STATUS_META[s].description}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Buat / Edit / Proses Request */}
      {formOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => !saving && setFormOpen(false)}
        >
          <div
            className="bg-white rounded-2xl max-w-2xl w-full shadow-2xl border border-slate-200 overflow-hidden max-h-[92vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-[#0F1C2E] text-white px-5 py-4 flex items-center justify-between">
              <h3 className="text-base font-bold">
                {editingItem
                  ? isMarketing
                    ? "Proses & Update Request Marketing"
                    : "Edit Detail Request"
                  : "Buat Request Marketing Baru"}
              </h3>
              <button
                type="button"
                disabled={saving}
                onClick={() => setFormOpen(false)}
                className="p-1 rounded-lg hover:bg-white/10 text-slate-300 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveForm} className="p-5 overflow-y-auto space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Tanggal Request *
                  </label>
                  <input
                    type="date"
                    required
                    value={form.request_date}
                    onChange={(e) => setForm((f) => ({ ...f, request_date: e.target.value }))}
                    className="w-full h-9 px-3 rounded-xl border border-slate-300 text-xs text-[#0F1C2E]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    PIC Sales *
                  </label>
                  <input
                    type="text"
                    required
                    readOnly={viewer?.role === "SALES"}
                    value={form.pic_sales_name}
                    onChange={(e) => setForm((f) => ({ ...f, pic_sales_name: e.target.value }))}
                    className={`w-full h-9 px-3 rounded-xl border border-slate-300 text-xs text-[#0F1C2E] ${
                      viewer?.role === "SALES" ? "bg-slate-100 text-slate-600" : "bg-white"
                    }`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Website / URL *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.website_url}
                    onChange={(e) => setForm((f) => ({ ...f, website_url: e.target.value }))}
                    placeholder="Contoh: fotocopy.id atau jakartafotocopy.com"
                    className="w-full h-9 px-3 rounded-xl border border-slate-300 text-xs text-[#0F1C2E]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Kategori *
                  </label>
                  <select
                    value={form.category}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, category: e.target.value as RequestCategory }))
                    }
                    className="w-full h-9 px-3 rounded-xl border border-slate-300 bg-white text-xs text-[#0F1C2E]"
                  >
                    {REQUEST_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Detail Temuan / Request *
                  </label>
                  <textarea
                    required
                    rows={3}
                    value={form.detail_request}
                    onChange={(e) => setForm((f) => ({ ...f, detail_request: e.target.value }))}
                    placeholder="Jelaskan kendala, halaman terkait, atau perubahan konten/harga yang diminta..."
                    className="w-full p-3 rounded-xl border border-slate-300 text-xs text-[#0F1C2E]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {isMarketing ? "Prioritas *" : "Prioritas Otomatis (Analisa Sistem)"}
                  </label>
                  {isMarketing ? (
                    <div className="space-y-1">
                      <select
                        value={form.priority}
                        onChange={(e) =>
                          setForm((f) => ({ ...f, priority: e.target.value as RequestPriority }))
                        }
                        className="w-full h-9 px-3 rounded-xl border border-slate-300 bg-white text-xs text-[#0F1C2E]"
                      >
                        {REQUEST_PRIORITIES.map((p) => (
                          <option key={p} value={p}>
                            {p} - {PRIORITY_META[p].description}
                          </option>
                        ))}
                      </select>
                      <p className="text-[11px] text-slate-500">
                        Saran sistem:{" "}
                        <span className="font-bold text-[#0F1C2E]">{analyzedPriority.priority}</span>{" "}
                        &mdash; {analyzedPriority.reason}
                      </p>
                    </div>
                  ) : (
                    <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 space-y-1">
                      <div className="flex items-center gap-2">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold ${
                            PRIORITY_META[analyzedPriority.priority].badgeCls
                          }`}
                        >
                          {analyzedPriority.priority}
                        </span>
                        <span className="text-[11px] text-slate-600 font-medium">
                          {PRIORITY_META[analyzedPriority.priority].description}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500">
                        Alasan: {analyzedPriority.reason}
                      </p>
                    </div>
                  )}
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Bukti Link / URL *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.evidence_link}
                    onChange={(e) => setForm((f) => ({ ...f, evidence_link: e.target.value }))}
                    placeholder="https://... (wajib diisi)"
                    className="w-full h-9 px-3 rounded-xl border border-slate-300 text-xs text-[#0F1C2E]"
                  />
                  <p className="text-[10px] text-slate-500 mt-1">
                    Wajib menyertakan link halaman / bukti URL terkait temuan.
                  </p>
                </div>
              </div>

              {/* Upload / Paste Screenshot */}
              <div
                tabIndex={0}
                onPaste={handleEvidencePaste}
                className="rounded-xl border border-dashed border-slate-300 bg-[#F5F7FA] p-3.5 space-y-2 focus:outline-none focus:ring-2 focus:ring-[#00A8E8]"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-[#0F1C2E] uppercase">
                    Bukti Screenshot (Opsional)
                  </span>
                  <span className="text-[10px] text-slate-500">
                    Pilih file atau klik kotak ini lalu Ctrl+V
                  </span>
                </div>
                {form.evidence_screenshot_url ? (
                  <div className="flex items-center gap-3">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={form.evidence_screenshot_url}
                      alt="Bukti Screenshot"
                      className="w-28 h-20 rounded-lg object-cover border border-slate-200 bg-white"
                    />
                    <div className="flex flex-wrap gap-2">
                      <label className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-xs font-semibold text-[#0F1C2E] cursor-pointer hover:bg-slate-50">
                        <Upload className="w-3.5 h-3.5" /> Ganti Foto
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) void handleUploadEvidence(f);
                            e.target.value = "";
                          }}
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() => setForm((f) => ({ ...f, evidence_screenshot_url: "" }))}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-50 text-rose-700 text-xs font-semibold hover:bg-rose-100 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Hapus Foto
                      </button>
                    </div>
                  </div>
                ) : (
                  <label className="flex items-center justify-center gap-2 h-16 rounded-lg bg-white border border-slate-200 text-xs text-slate-600 cursor-pointer hover:bg-sky-50/40">
                    {uploadingShot ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin text-[#00A8E8]" /> Mengompres &amp; upload...
                      </>
                    ) : (
                      <>
                        <Upload className="w-4 h-4 text-slate-400" /> Klik untuk upload gambar atau tekan Ctrl+V
                      </>
                    )}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      disabled={uploadingShot}
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) void handleUploadEvidence(f);
                        e.target.value = "";
                      }}
                    />
                  </label>
                )}
              </div>

              {/* Bagian Pemrosesan Marketing (khusus MARKETING, MANAGER_MARKETING, ADMIN) */}
              {isMarketing && (
                <div className="rounded-xl bg-sky-50/60 border border-sky-200 p-4 space-y-3">
                  <p className="text-[11px] font-bold text-[#0F1C2E] uppercase tracking-wider">
                    Tindak Lanjut Tim Marketing
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Status Pengerjaan
                      </label>
                      <select
                        value={form.status}
                        onChange={(e) =>
                          setForm((f) => ({ ...f, status: e.target.value as RequestStatus }))
                        }
                        className="w-full h-9 px-3 rounded-xl border border-slate-300 bg-white text-xs text-[#0F1C2E]"
                      >
                        {REQUEST_STATUSES.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        PIC Marketing
                      </label>
                      <input
                        type="text"
                        value={form.pic_marketing_name}
                        onChange={(e) =>
                          setForm((f) => ({ ...f, pic_marketing_name: e.target.value }))
                        }
                        placeholder="Otomatis terisi saat diproses"
                        className="w-full h-9 px-3 rounded-xl border border-slate-300 bg-white text-xs text-[#0F1C2E]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Target Selesai
                      </label>
                      <input
                        type="date"
                        value={form.target_date}
                        onChange={(e) => setForm((f) => ({ ...f, target_date: e.target.value }))}
                        className="w-full h-9 px-3 rounded-xl border border-slate-300 bg-white text-xs text-[#0F1C2E]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Tanggal Selesai (otomatis jika Completed)
                      </label>
                      <input
                        type="date"
                        value={form.completed_date}
                        onChange={(e) => setForm((f) => ({ ...f, completed_date: e.target.value }))}
                        className="w-full h-9 px-3 rounded-xl border border-slate-300 bg-white text-xs text-[#0F1C2E]"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Hasil Tindakan Marketing {form.status === "Rejected" ? "*" : ""}
                      </label>
                      <textarea
                        rows={2}
                        required={form.status === "Rejected"}
                        value={form.marketing_action_result}
                        onChange={(e) =>
                          setForm((f) => ({ ...f, marketing_action_result: e.target.value }))
                        }
                        placeholder={
                          form.status === "Rejected"
                            ? "Wajib jelaskan alasan penolakan request..."
                            : "Ringkasan perbaikan / tindakan yang telah dilakukan..."
                        }
                        className="w-full p-2.5 rounded-xl border border-slate-300 bg-white text-xs text-[#0F1C2E]"
                      />
                    </div>
                  </div>
                </div>
              )}

              {formError && (
                <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-700 flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setFormOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving || uploadingShot}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0F1C2E] hover:bg-[#1a2d47] text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                >
                  {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {editingItem ? "Simpan Perubahan" : "Kirim Request"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Verifikasi Sales */}
      {verifyItem && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => !verifying && setVerifyItem(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-[#0F1C2E] text-white px-5 py-4 flex items-center justify-between">
              <h3 className="text-sm font-bold flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400" /> Verifikasi Sales
              </h3>
              <button
                type="button"
                onClick={() => setVerifyItem(null)}
                className="p-1 rounded-lg hover:bg-white/10 text-slate-300 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSubmitVerify} className="p-5 space-y-4">
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs space-y-1">
                <p className="font-bold text-[#0F1C2E]">{verifyItem.website_url}</p>
                <p className="text-slate-600">{verifyItem.detail_request}</p>
                {verifyItem.marketing_action_result && (
                  <p className="text-emerald-700 pt-1 border-t border-slate-200">
                    Hasil Marketing: {verifyItem.marketing_action_result}
                  </p>
                )}
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Hasil Verifikasi / Konfirmasi Sales *
                </label>
                <textarea
                  required
                  rows={2}
                  value={verifyText}
                  onChange={(e) => setVerifyText(e.target.value)}
                  placeholder="Contoh: Sudah dicek dan tampil sesuai di HP & Desktop."
                  className="w-full p-2.5 rounded-xl border border-slate-300 text-xs text-[#0F1C2E]"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setVerifyItem(null)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={verifying}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {verifying && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Simpan Verifikasi
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Lightbox Preview & Download Bukti */}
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
              <h3 className="text-sm font-bold truncate">{lightbox.title}</h3>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleDownloadLightbox}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" /> Download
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
