"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Pencil,
  Plus,
  Receipt,
  Search,
  Send,
  ShieldAlert,
  Trash2,
  Upload,
  Wallet,
  X,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { uploadFileDirectToSupabase } from "@/lib/client-upload";
import {
  exportBudgetListExcel,
  exportBudgetProposalPdf,
  formatRp,
  getPeriodLabel,
  MONTH_NAMES_ID,
  type BudgetItemRow,
  type BudgetProposalRow,
} from "@/lib/marketing-budget-export";

const BUDGET_CATEGORIES = [
  "Google Ads",
  "Meta/IG/TikTok Ads",
  "SEO Domain & Hosting",
  "Tools & Software",
  "Produksi Konten & Desain",
  "Promosi/Event",
  "Lainnya",
] as const;

const UNIT_OPTIONS = ["Paket", "Bulan", "Hari", "Unit", "Artikel", "Kampanye"] as const;

const BRANCH_SCOPE_OPTIONS = [
  "Nasional (11 Cabang)",
  "Regional 1 (Jakarta, Tangerang, Bogor)",
  "Regional 2 (Bandung, Cikarang, Cirebon, Purwakarta, Purwokerto, Semarang, Solo, Surabaya)",
  "Jakarta",
  "Tangerang",
  "Bogor",
  "Bandung",
  "Cikarang",
  "Cirebon",
  "Purwakarta",
  "Purwokerto",
  "Semarang",
  "Solo",
  "Surabaya",
];

const STATUS_BADGE: Record<string, string> = {
  Draft: "bg-slate-100 text-slate-700 border-slate-300",
  Diajukan: "bg-sky-100 text-sky-900 border-sky-200",
  Revisi: "bg-amber-100 text-amber-900 border-amber-300",
  Disetujui: "bg-emerald-100 text-emerald-900 border-emerald-200",
  Dicairkan: "bg-indigo-100 text-indigo-900 border-indigo-200",
  Selesai: "bg-teal-100 text-teal-900 border-teal-200",
  Ditolak: "bg-rose-100 text-rose-900 border-rose-200",
};

interface SummaryStats {
  totalRequested: number;
  totalApproved: number;
  totalRealized: number;
  remainingBudget: number;
  absorptionRate: number;
  pendingCount: number;
  totalCount: number;
}

interface CategoryStat {
  category: string;
  requested: number;
  realized: number;
}

interface ViewerInfo {
  id: string;
  full_name: string;
  role: string;
  canPropose: boolean;
  canApprove: boolean;
}

interface DraftItemForm {
  category: string;
  item_name: string;
  specification: string;
  vendor_name: string;
  qty: string;
  unit: string;
  unit_price: string;
  actual_spent: number;
  proof_url: string | null;
}

function emptyDraftItem(): DraftItemForm {
  return {
    category: "Google Ads",
    item_name: "",
    specification: "",
    vendor_name: "",
    qty: "1",
    unit: "Paket",
    unit_price: "",
    actual_spent: 0,
    proof_url: null,
  };
}

function parseCleanNumber(val: string | number): number {
  if (typeof val === "number") return Number.isFinite(val) ? val : 0;
  const cleaned = String(val || "").replace(/[^0-9.]/g, "");
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : 0;
}

export default function MarketingBudgetPage() {
  const now = new Date();
  const [yearFilter, setYearFilter] = useState<string>(String(now.getFullYear()));
  const [monthFilter, setMonthFilter] = useState<string>("ALL");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [search, setSearch] = useState<string>("");
  const [debouncedSearch, setDebouncedSearch] = useState<string>("");

  const [proposals, setProposals] = useState<BudgetProposalRow[]>([]);
  const [summary, setSummary] = useState<SummaryStats>({
    totalRequested: 0,
    totalApproved: 0,
    totalRealized: 0,
    remainingBudget: 0,
    absorptionRate: 0,
    pendingCount: 0,
    totalCount: 0,
  });
  const [categoryBreakdown, setCategoryBreakdown] = useState<CategoryStat[]>([]);
  const [viewer, setViewer] = useState<ViewerInfo | null>(null);

  const [loading, setLoading] = useState(true);
  const [forbidden, setForbidden] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [statusMsg, setStatusMsg] = useState("");

  // Modal Form Buat / Edit
  const [formOpen, setFormOpen] = useState(false);
  const [editingProposal, setEditingProposal] = useState<BudgetProposalRow | null>(null);
  const [formTitle, setFormTitle] = useState("");
  const [formMonth, setFormMonth] = useState<number>(now.getMonth() + 1);
  const [formYear, setFormYear] = useState<number>(now.getFullYear());
  const [formBranchScope, setFormBranchScope] = useState<string>("Nasional (11 Cabang)");
  const [formObjective, setFormObjective] = useState("");
  const [formItems, setFormItems] = useState<DraftItemForm[]>([emptyDraftItem()]);
  const [savingForm, setSavingForm] = useState(false);

  // Modal Detail Laporan Budget
  const [detailProposal, setDetailProposal] = useState<BudgetProposalRow | null>(null);
  const [realizeMode, setRealizeMode] = useState(false);
  const [realizeDraft, setRealizeDraft] = useState<Record<string, { actual_spent: string; proof_url: string | null }>>({});
  const [uploadingItemId, setUploadingItemId] = useState<string | null>(null);
  const [savingRealize, setSavingRealize] = useState(false);

  // Panel Approval
  const [approvalAmount, setApprovalAmount] = useState("");
  const [approvalNotes, setApprovalNotes] = useState("");
  const [savingApproval, setSavingApproval] = useState(false);

  // Preview Lightbox
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search), 250);
    return () => clearTimeout(t);
  }, [search]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg("");
    try {
      const qs = new URLSearchParams();
      if (yearFilter && yearFilter !== "ALL") qs.set("year", yearFilter);
      if (monthFilter && monthFilter !== "ALL") qs.set("month", monthFilter);
      if (statusFilter && statusFilter !== "ALL") qs.set("status", statusFilter);
      if (debouncedSearch.trim()) qs.set("q", debouncedSearch.trim());

      const res = await fetch(`/api/marketing/budget?${qs.toString()}`, { cache: "no-store" });
      if (res.status === 403) {
        setForbidden(true);
        setLoading(false);
        return;
      }
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error || "Gagal memuat data laporan budget.");
        setLoading(false);
        return;
      }
      setForbidden(false);
      setProposals((json.proposals || []) as BudgetProposalRow[]);
      if (json.summary) setSummary(json.summary as SummaryStats);
      setCategoryBreakdown((json.categoryBreakdown || []) as CategoryStat[]);
      if (json.viewer) setViewer(json.viewer as ViewerInfo);
    } catch {
      setErrorMsg("Koneksi bermasalah saat memuat laporan budget.");
    } finally {
      setLoading(false);
    }
  }, [yearFilter, monthFilter, statusFilter, debouncedSearch]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Sinkronkan detailProposal jika data di-refresh
  useEffect(() => {
    if (!detailProposal) return;
    const fresh = proposals.find((p) => p.id === detailProposal.id);
    if (fresh) {
      setDetailProposal(fresh);
    }
  }, [proposals, detailProposal]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (previewUrl) setPreviewUrl(null);
        else if (formOpen) setFormOpen(false);
        else if (detailProposal) setDetailProposal(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [previewUrl, formOpen, detailProposal]);

  function openCreateModal() {
    setEditingProposal(null);
    setFormTitle("");
    setFormMonth(monthFilter !== "ALL" ? Number(monthFilter) : now.getMonth() + 1);
    setFormYear(yearFilter !== "ALL" ? Number(yearFilter) : now.getFullYear());
    setFormBranchScope("Nasional (11 Cabang)");
    setFormObjective("");
    setFormItems([emptyDraftItem()]);
    setFormOpen(true);
  }

  function openEditModal(p: BudgetProposalRow) {
    setEditingProposal(p);
    setFormTitle(p.title);
    setFormMonth(p.period_month);
    setFormYear(p.period_year);
    setFormBranchScope(p.branch_scope || "Nasional (11 Cabang)");
    setFormObjective(p.objective || "");
    setFormItems(
      (p.items || []).length > 0
        ? p.items.map((it) => ({
            category: it.category,
            item_name: it.item_name,
            specification: it.specification || "",
            vendor_name: it.vendor_name || "",
            qty: String(it.qty ?? 1),
            unit: it.unit || "Paket",
            unit_price: String(it.unit_price ?? 0),
            actual_spent: it.actual_spent || 0,
            proof_url: it.proof_url || null,
          }))
        : [emptyDraftItem()]
    );
    setFormOpen(true);
  }

  function openDetailModal(p: BudgetProposalRow) {
    setDetailProposal(p);
    setRealizeMode(false);
    const draftMap: Record<string, { actual_spent: string; proof_url: string | null }> = {};
    for (const it of p.items || []) {
      if (it.id) {
        draftMap[it.id] = {
          actual_spent: String(it.actual_spent || 0),
          proof_url: it.proof_url || null,
        };
      }
    }
    setRealizeDraft(draftMap);
    setApprovalAmount(String(p.total_approved > 0 ? p.total_approved : p.total_requested));
    setApprovalNotes(p.approval_notes || "");
  }

  const formGrandTotal = useMemo(() => {
    return formItems.reduce((acc, it) => {
      const qty = Math.max(0, parseCleanNumber(it.qty));
      const price = Math.max(0, parseCleanNumber(it.unit_price));
      return acc + Math.round(qty * price);
    }, 0);
  }, [formItems]);

  async function handleSaveProposal(submitNow: boolean) {
    if (!formTitle.trim()) {
      setErrorMsg("Judul pengajuan budget wajib diisi.");
      return;
    }
    const cleanItems = formItems.map((it) => ({
      category: it.category,
      item_name: it.item_name.trim(),
      specification: it.specification.trim() || null,
      vendor_name: it.vendor_name.trim() || null,
      qty: Math.max(1, parseCleanNumber(it.qty) || 1),
      unit: it.unit || "Paket",
      unit_price: Math.max(0, Math.round(parseCleanNumber(it.unit_price))),
      actual_spent: it.actual_spent || 0,
      proof_url: it.proof_url || null,
    }));

    if (cleanItems.some((it) => !it.item_name)) {
      setErrorMsg("Semua baris item wajib diisi Nama Item / Kampanye.");
      return;
    }

    setSavingForm(true);
    setErrorMsg("");
    setStatusMsg("");
    try {
      const isEdit = Boolean(editingProposal);
      const res = await fetch("/api/marketing/budget", {
        method: isEdit ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(isEdit ? { id: editingProposal!.id, action: "edit" } : {}),
          title: formTitle.trim(),
          period_month: formMonth,
          period_year: formYear,
          branch_scope: formBranchScope,
          objective: formObjective.trim() || null,
          submit: submitNow,
          items: cleanItems,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error || "Gagal menyimpan pengajuan budget.");
        return;
      }
      setFormOpen(false);
      setEditingProposal(null);
      setStatusMsg(
        submitNow
          ? "Pengajuan budget berhasil disimpan dan diajukan untuk persetujuan."
          : "Pengajuan budget berhasil disimpan sebagai Draft."
      );
      await loadData();
    } catch {
      setErrorMsg("Kesalahan jaringan saat menyimpan pengajuan budget.");
    } finally {
      setSavingForm(false);
    }
  }

  async function handleDeleteProposal(p: BudgetProposalRow) {
    if (!window.confirm(`Yakin ingin menghapus pengajuan ${p.proposal_number} (${p.title})?`)) {
      return;
    }
    setErrorMsg("");
    setStatusMsg("");
    try {
      const res = await fetch(`/api/marketing/budget?id=${encodeURIComponent(p.id)}`, {
        method: "DELETE",
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error || "Gagal menghapus pengajuan.");
        return;
      }
      if (detailProposal?.id === p.id) setDetailProposal(null);
      setStatusMsg(`Pengajuan ${p.proposal_number} berhasil dihapus.`);
      await loadData();
    } catch {
      setErrorMsg("Kesalahan jaringan saat menghapus pengajuan.");
    }
  }

  async function handleUploadProof(itemId: string, file: File) {
    setUploadingItemId(itemId);
    setErrorMsg("");
    try {
      const publicUrl = await uploadFileDirectToSupabase(
        file,
        "transaction-proofs",
        "marketing-budget",
        { maxWidth: 1280, quality: 0.75 }
      );
      setRealizeDraft((prev) => ({
        ...prev,
        [itemId]: {
          actual_spent: prev[itemId]?.actual_spent ?? "0",
          proof_url: publicUrl,
        },
      }));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Gagal mengunggah bukti nota.");
    } finally {
      setUploadingItemId(null);
    }
  }

  async function handleSaveRealization() {
    if (!detailProposal) return;
    setSavingRealize(true);
    setErrorMsg("");
    setStatusMsg("");
    try {
      const itemsPayload = (detailProposal.items || [])
        .filter((it) => Boolean(it.id))
        .map((it) => ({
          id: it.id!,
          actual_spent: Math.max(0, Math.round(parseCleanNumber(realizeDraft[it.id!]?.actual_spent ?? it.actual_spent))),
          proof_url: realizeDraft[it.id!]?.proof_url ?? it.proof_url ?? null,
        }));

      const res = await fetch("/api/marketing/budget", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: detailProposal.id,
          action: "realize",
          items: itemsPayload,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error || "Gagal menyimpan realisasi belanja.");
        return;
      }
      setRealizeMode(false);
      setStatusMsg("Realisasi belanja & bukti nota berhasil disimpan.");
      await loadData();
    } catch {
      setErrorMsg("Kesalahan jaringan saat menyimpan realisasi.");
    } finally {
      setSavingRealize(false);
    }
  }

  async function handleApprovalAction(nextStatus: string) {
    if (!detailProposal) return;
    if ((nextStatus === "Revisi" || nextStatus === "Ditolak") && !approvalNotes.trim()) {
      setErrorMsg(`Mohon isi catatan approval saat memilih status ${nextStatus}.`);
      return;
    }
    setSavingApproval(true);
    setErrorMsg("");
    setStatusMsg("");
    try {
      const res = await fetch("/api/marketing/budget", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: detailProposal.id,
          action: "approve",
          status: nextStatus,
          total_approved: Math.max(0, Math.round(parseCleanNumber(approvalAmount))),
          approval_notes: approvalNotes.trim() || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error || "Gagal memproses persetujuan.");
        return;
      }
      setStatusMsg(`Status pengajuan ${detailProposal.proposal_number} diperbarui menjadi ${nextStatus}.`);
      await loadData();
    } catch {
      setErrorMsg("Kesalahan jaringan saat memproses persetujuan.");
    } finally {
      setSavingApproval(false);
    }
  }

  const periodFilterLabel = useMemo(() => {
    const mLabel = monthFilter === "ALL" ? "Semua Bulan" : MONTH_NAMES_ID[Number(monthFilter)] || monthFilter;
    const yLabel = yearFilter === "ALL" ? "Semua Tahun" : yearFilter;
    return `${mLabel} ${yLabel}`;
  }, [monthFilter, yearFilter]);

  const yearOptions = useMemo(() => {
    const cy = now.getFullYear();
    return [cy - 1, cy, cy + 1];
  }, [now]);

  if (forbidden) {
    return (
      <div className="max-w-xl mx-auto mt-10 bg-white rounded-2xl border border-rose-200 p-8 text-center space-y-3">
        <ShieldAlert className="w-10 h-10 text-rose-600 mx-auto" aria-hidden="true" />
        <h1 className="text-lg font-bold text-[#0F1C2E]">Akses Dibatasi (403)</h1>
        <p className="text-xs text-slate-600">
          Halaman <strong>Pengajuan &amp; Laporan Budget Marketing</strong> hanya dapat diakses oleh Manager Marketing, Finance, Sekretaris Owner, dan Admin.
        </p>
      </div>
    );
  }

  const canEditProposal = (p: BudgetProposalRow) =>
    Boolean(viewer?.canPropose) &&
    (viewer?.role === "ADMIN" || p.status === "Draft" || p.status === "Revisi");

  const canDeleteProposal = (p: BudgetProposalRow) =>
    Boolean(viewer?.canPropose) && (viewer?.role === "ADMIN" || p.status === "Draft");

  const canRealizeProposal = (p: BudgetProposalRow) =>
    Boolean(viewer?.canPropose) &&
    (viewer?.role === "ADMIN" || p.status === "Disetujui" || p.status === "Dicairkan" || p.status === "Selesai");

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#0F1C2E] flex items-center gap-2">
            <Wallet className="w-6 h-6 text-[#00A8E8]" aria-hidden="true" />
            <span>Pengajuan &amp; Laporan Budget Marketing</span>
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Rincian pengajuan anggaran multi-item, perbandingan Budget vs Realisasi, alur persetujuan Finance, serta cetak PDF resmi.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={proposals.length === 0}
            onClick={() => exportBudgetListExcel(proposals, periodFilterLabel)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
            Export Excel (.xlsx)
          </button>
          {viewer?.canPropose && (
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0F1C2E] text-white text-xs font-semibold hover:bg-[#1a2d47] cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              Buat Pengajuan Budget
            </button>
          )}
        </div>
      </div>

      {/* Feedback Banner */}
      {(statusMsg || errorMsg) && (
        <div className="space-y-2">
          {statusMsg && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-900 flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
                {statusMsg}
              </span>
              <button type="button" onClick={() => setStatusMsg("")} aria-label="Tutup notifikasi" className="p-1 cursor-pointer">
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          )}
          {errorMsg && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-800 flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" aria-hidden="true" />
                {errorMsg}
              </span>
              <button type="button" onClick={() => setErrorMsg("")} aria-label="Tutup error" className="p-1 cursor-pointer">
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* 5 Kartu KPI Interaktif */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
        <button
          type="button"
          onClick={() => setStatusFilter("ALL")}
          className={`text-left bg-white rounded-2xl border p-4 transition cursor-pointer hover:bg-slate-50 ${
            statusFilter === "ALL" ? "ring-2 ring-[#00A8E8] border-[#00A8E8] bg-sky-50/30" : "border-slate-200"
          }`}
        >
          <div className="text-[11px] font-semibold text-slate-500">Total Budget Diajukan</div>
          <div className="text-lg font-extrabold text-[#0F1C2E] mt-1 tabular-nums">
            {formatRp(summary.totalRequested)}
          </div>
          <div className="text-[10px] text-slate-400 mt-0.5">{summary.totalCount} pengajuan</div>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter((prev) => (prev === "APPROVED_OR_DISBURSED" ? "ALL" : "APPROVED_OR_DISBURSED"))}
          className={`text-left bg-white rounded-2xl border p-4 transition cursor-pointer hover:bg-slate-50 ${
            statusFilter === "APPROVED_OR_DISBURSED"
              ? "ring-2 ring-[#00A8E8] border-[#00A8E8] bg-sky-50/30"
              : "border-emerald-200"
          }`}
        >
          <div className="text-[11px] font-semibold text-emerald-700">Total Disetujui / Cair</div>
          <div className="text-lg font-extrabold text-emerald-800 mt-1 tabular-nums">
            {formatRp(summary.totalApproved)}
          </div>
          <div className="text-[10px] text-emerald-600/80 mt-0.5">Klik untuk filter disetujui</div>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter((prev) => (prev === "REALIZED" ? "ALL" : "REALIZED"))}
          className={`text-left bg-white rounded-2xl border p-4 transition cursor-pointer hover:bg-slate-50 ${
            statusFilter === "REALIZED"
              ? "ring-2 ring-[#00A8E8] border-[#00A8E8] bg-sky-50/30"
              : "border-sky-200"
          }`}
        >
          <div className="text-[11px] font-semibold text-sky-700">Total Realisasi Terpakai</div>
          <div className="text-lg font-extrabold text-sky-900 mt-1 tabular-nums">
            {formatRp(summary.totalRealized)}
          </div>
          <div className="text-[10px] text-sky-600 mt-0.5">Serapan {summary.absorptionRate}%</div>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter("ALL")}
          className="text-left bg-white rounded-2xl border border-indigo-200 p-4 transition cursor-pointer hover:bg-slate-50"
        >
          <div className="text-[11px] font-semibold text-indigo-700">Sisa Budget / Selisih</div>
          <div
            className={`text-lg font-extrabold mt-1 tabular-nums ${
              summary.remainingBudget < 0 ? "text-rose-700" : "text-indigo-900"
            }`}
          >
            {formatRp(summary.remainingBudget)}
          </div>
          <div className="text-[10px] text-indigo-600 mt-0.5">
            {summary.remainingBudget < 0 ? "Melebihi anggaran" : `Serapan ${summary.absorptionRate}%`}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter((prev) => (prev === "PENDING_APPROVAL" ? "ALL" : "PENDING_APPROVAL"))}
          className={`text-left bg-white rounded-2xl border p-4 transition cursor-pointer hover:bg-slate-50 ${
            statusFilter === "PENDING_APPROVAL"
              ? "ring-2 ring-[#00A8E8] border-[#00A8E8] bg-sky-50/30"
              : "border-amber-200"
          }`}
        >
          <div className="text-[11px] font-semibold text-amber-700">Menunggu Approval</div>
          <div className="text-lg font-extrabold text-amber-800 mt-1 tabular-nums">
            {summary.pendingCount} Pengajuan
          </div>
          <div className="text-[10px] text-amber-600 mt-0.5">Status Diajukan / Revisi</div>
        </button>
      </div>

      {/* Grafik Perbandingan Budget vs Realisasi per Kategori */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="text-sm font-bold text-[#0F1C2E]">
              Perbandingan Budget Diajukan vs Realisasi per Kategori
            </h2>
            <p className="text-xs text-slate-500">
              Periode: {periodFilterLabel}
            </p>
          </div>
        </div>
        <div className="h-[260px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={categoryBreakdown}
              margin={{ top: 8, right: 16, left: 10, bottom: 16 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
              <XAxis
                dataKey="category"
                tick={{ fontSize: 10, fill: "#475569" }}
                interval={0}
                angle={-10}
                textAnchor="end"
                height={44}
              />
              <YAxis
                tick={{ fontSize: 10, fill: "#475569" }}
                tickFormatter={(v) => (v >= 1_000_000 ? `${(v / 1_000_000).toFixed(1)}jt` : `${(v / 1000).toFixed(0)}rb`)}
              />
              <Tooltip
                formatter={(val) => formatRp(Number(val || 0))}
                contentStyle={{ borderRadius: 12, fontSize: 12, borderColor: "#CBD5E1" }}
              />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <Bar dataKey="requested" name="Budget Diajukan" fill="#0F1C2E" radius={[6, 6, 0, 0]} />
              <Bar dataKey="realized" name="Realisasi Terpakai" fill="#00A8E8" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Filter & Tabel Pengajuan */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[220px] max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" aria-hidden="true" />
            <input
              type="text"
              aria-label="Cari pengajuan budget"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nomor pengajuan, judul, cabang..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border text-xs bg-white"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter Tahun"
              value={yearFilter}
              onChange={(e) => setYearFilter(e.target.value)}
              className="px-3 py-2 rounded-xl border text-xs bg-white font-semibold cursor-pointer"
            >
              <option value="ALL">Semua Tahun</option>
              {yearOptions.map((y) => (
                <option key={y} value={String(y)}>
                  {y}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter Bulan"
              value={monthFilter}
              onChange={(e) => setMonthFilter(e.target.value)}
              className="px-3 py-2 rounded-xl border text-xs bg-white font-semibold cursor-pointer"
            >
              <option value="ALL">Semua Bulan</option>
              {MONTH_NAMES_ID.slice(1).map((mName, idx) => (
                <option key={mName} value={String(idx + 1)}>
                  {mName}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter Status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-2 rounded-xl border text-xs bg-white font-semibold cursor-pointer"
            >
              <option value="ALL">Semua Status</option>
              <option value="Draft">Draft</option>
              <option value="Diajukan">Diajukan</option>
              <option value="Revisi">Revisi</option>
              <option value="Disetujui">Disetujui</option>
              <option value="Dicairkan">Dicairkan</option>
              <option value="Selesai">Selesai</option>
              <option value="Ditolak">Ditolak</option>
            </select>

            <span className="text-xs text-slate-600 font-semibold">
              {proposals.length} pengajuan
            </span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left whitespace-nowrap">
            <thead className="bg-[#0F1C2E] text-white">
              <tr>
                <th className="p-2.5">No. Pengajuan</th>
                <th className="p-2.5">Judul &amp; Cakupan</th>
                <th className="p-2.5">Periode</th>
                <th className="p-2.5 text-center">Item</th>
                <th className="p-2.5 text-right">Diajukan</th>
                <th className="p-2.5 text-right">Disetujui</th>
                <th className="p-2.5 text-right">Realisasi</th>
                <th className="p-2.5 text-center">Status</th>
                <th className="p-2.5 text-center">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={9} className="p-6 text-center text-slate-500">
                    Memuat data pengajuan budget...
                  </td>
                </tr>
              ) : proposals.length === 0 ? (
                <tr>
                  <td colSpan={9} className="p-8 text-center text-slate-500">
                    Belum ada pengajuan budget pada filter ini.
                  </td>
                </tr>
              ) : (
                proposals.map((p) => {
                  const base = p.total_approved > 0 ? p.total_approved : p.total_requested;
                  const pct = base > 0 ? Math.round((p.total_realized / base) * 100) : 0;
                  return (
                    <tr
                      key={p.id}
                      onClick={() => openDetailModal(p)}
                      className="cursor-pointer hover:bg-sky-50/70 transition-colors align-top"
                    >
                      <td className="p-2.5 font-mono font-bold text-[#0F1C2E]">
                        {p.proposal_number}
                      </td>
                      <td className="p-2.5 max-w-[260px] whitespace-normal">
                        <div className="font-bold text-[#0F1C2E]">{p.title}</div>
                        <div className="text-[11px] text-slate-500 mt-0.5">{p.branch_scope}</div>
                      </td>
                      <td className="p-2.5 font-semibold text-slate-700">
                        {getPeriodLabel(p.period_month, p.period_year)}
                      </td>
                      <td className="p-2.5 text-center font-semibold text-slate-700">
                        {p.items.length}
                      </td>
                      <td className="p-2.5 text-right font-bold text-[#0F1C2E] tabular-nums">
                        {formatRp(p.total_requested)}
                      </td>
                      <td className="p-2.5 text-right font-bold text-emerald-800 tabular-nums">
                        {p.total_approved > 0 ? formatRp(p.total_approved) : "-"}
                      </td>
                      <td className="p-2.5 text-right tabular-nums">
                        <div className="font-bold text-sky-900">{formatRp(p.total_realized)}</div>
                        <div className="text-[10px] text-slate-500">{pct}% serapan</div>
                      </td>
                      <td className="p-2.5 text-center">
                        <span
                          className={`px-2.5 py-0.5 rounded-full border text-[11px] font-bold ${
                            STATUS_BADGE[p.status] || "bg-slate-100 text-slate-700 border-slate-200"
                          }`}
                        >
                          {p.status}
                        </span>
                      </td>
                      <td className="p-2.5 text-center" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center justify-center gap-1">
                          <button
                            type="button"
                            onClick={() => exportBudgetProposalPdf(p)}
                            title="Cetak PDF Resmi"
                            className="p-1.5 rounded-lg bg-rose-50 text-rose-700 hover:bg-rose-100 cursor-pointer"
                          >
                            <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                          {canEditProposal(p) && (
                            <button
                              type="button"
                              onClick={() => openEditModal(p)}
                              title="Edit Pengajuan"
                              className="p-1.5 rounded-lg bg-sky-50 text-[#0F1C2E] hover:bg-sky-100 cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          )}
                          {canDeleteProposal(p) && (
                            <button
                              type="button"
                              onClick={() => handleDeleteProposal(p)}
                              title="Hapus Pengajuan"
                              className="p-1.5 rounded-lg bg-rose-50 text-rose-800 hover:bg-rose-100 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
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

      {/* Modal Form Buat / Edit Pengajuan Budget Detail */}
      {formOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
          onClick={() => setFormOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Form Pengajuan Budget Marketing"
        >
          <div
            className="bg-white rounded-2xl max-w-5xl w-full shadow-2xl border border-slate-200 overflow-hidden max-h-[92vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-[#0F1C2E] text-white px-5 py-4 flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold">
                  {editingProposal
                    ? `Edit Pengajuan Budget (${editingProposal.proposal_number})`
                    : "Buat Pengajuan Budget Marketing Baru"}
                </h2>
                <p className="text-xs text-slate-300 mt-0.5">
                  Lengkapi detail periode, tujuan KPI, serta rincian item anggaran di bawah ini.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                aria-label="Tutup form"
                className="p-1.5 rounded-lg hover:bg-white/10 text-slate-300 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto bg-[#F5F7FA] space-y-4 flex-1">
              {/* Header Pengajuan */}
              <div className="bg-white rounded-xl border border-slate-200 p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Judul Pengajuan <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    value={formTitle}
                    onChange={(e) => setFormTitle(e.target.value)}
                    placeholder="Contoh: Budget Digital Ads & SEO Desember 2026"
                    className="w-full px-3 py-2 rounded-xl border text-xs bg-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Bulan Periode <span className="text-rose-600">*</span>
                  </label>
                  <select
                    value={formMonth}
                    onChange={(e) => setFormMonth(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl border text-xs bg-white cursor-pointer"
                  >
                    {MONTH_NAMES_ID.slice(1).map((mName, idx) => (
                      <option key={mName} value={idx + 1}>
                        {mName}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Tahun <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="number"
                    min={2020}
                    max={2100}
                    value={formYear}
                    onChange={(e) => setFormYear(Number(e.target.value) || now.getFullYear())}
                    className="w-full px-3 py-2 rounded-xl border text-xs bg-white"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Cakupan Cabang
                  </label>
                  <select
                    value={formBranchScope}
                    onChange={(e) => setFormBranchScope(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border text-xs bg-white cursor-pointer"
                  >
                    {BRANCH_SCOPE_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Tujuan &amp; Target KPI
                  </label>
                  <input
                    type="text"
                    value={formObjective}
                    onChange={(e) => setFormObjective(e.target.value)}
                    placeholder="Contoh: Target 150 leads sewa & 15 closing baru di 11 cabang"
                    className="w-full px-3 py-2 rounded-xl border text-xs bg-white"
                  />
                </div>
              </div>

              {/* Tabel Rincian Item Dinamis */}
              <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-bold text-[#0F1C2E]">Rincian Item Anggaran</h3>
                    <p className="text-[11px] text-slate-500">
                      Subtotal dan Grand Total dihitung otomatis dari Qty x Harga Satuan.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setFormItems((prev) => [...prev, emptyDraftItem()])}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#00A8E8] text-white text-xs font-semibold hover:bg-sky-600 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" /> Tambah Item
                  </button>
                </div>

                <div className="space-y-2.5">
                  {formItems.map((it, idx) => {
                    const sub = Math.round(
                      Math.max(0, parseCleanNumber(it.qty)) * Math.max(0, parseCleanNumber(it.unit_price))
                    );
                    return (
                      <div
                        key={idx}
                        className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 grid grid-cols-1 sm:grid-cols-12 gap-2 items-end"
                      >
                        <div className="sm:col-span-3">
                          <label className="block text-[10px] font-semibold text-slate-500 mb-1">
                            Kategori
                          </label>
                          <select
                            value={it.category}
                            onChange={(e) =>
                              setFormItems((prev) =>
                                prev.map((row, i) => (i === idx ? { ...row, category: e.target.value } : row))
                              )
                            }
                            className="w-full px-2.5 py-1.5 rounded-lg border text-xs bg-white cursor-pointer"
                          >
                            {BUDGET_CATEGORIES.map((c) => (
                              <option key={c} value={c}>
                                {c}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="sm:col-span-4">
                          <label className="block text-[10px] font-semibold text-slate-500 mb-1">
                            Nama Item / Kampanye <span className="text-rose-600">*</span>
                          </label>
                          <input
                            type="text"
                            value={it.item_name}
                            onChange={(e) =>
                              setFormItems((prev) =>
                                prev.map((row, i) => (i === idx ? { ...row, item_name: e.target.value } : row))
                              )
                            }
                            placeholder="Contoh: Google Search Ads Sewa Fotocopy"
                            className="w-full px-2.5 py-1.5 rounded-lg border text-xs bg-white"
                          />
                        </div>

                        <div className="sm:col-span-3">
                          <label className="block text-[10px] font-semibold text-slate-500 mb-1">
                            Vendor / Platform
                          </label>
                          <input
                            type="text"
                            value={it.vendor_name}
                            onChange={(e) =>
                              setFormItems((prev) =>
                                prev.map((row, i) => (i === idx ? { ...row, vendor_name: e.target.value } : row))
                              )
                            }
                            placeholder="Google, Meta, Niagahoster..."
                            className="w-full px-2.5 py-1.5 rounded-lg border text-xs bg-white"
                          />
                        </div>

                        <div className="sm:col-span-2 flex justify-end">
                          {formItems.length > 1 && (
                            <button
                              type="button"
                              onClick={() => setFormItems((prev) => prev.filter((_, i) => i !== idx))}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-50 text-rose-700 text-[11px] font-semibold hover:bg-rose-100 cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" aria-hidden="true" /> Hapus
                            </button>
                          )}
                        </div>

                        <div className="sm:col-span-4">
                          <label className="block text-[10px] font-semibold text-slate-500 mb-1">
                            Spesifikasi / Keterangan Target
                          </label>
                          <input
                            type="text"
                            value={it.specification}
                            onChange={(e) =>
                              setFormItems((prev) =>
                                prev.map((row, i) =>
                                  i === idx ? { ...row, specification: e.target.value } : row
                                )
                              )
                            }
                            placeholder="Area Jabodetabek, 30 hari tayang..."
                            className="w-full px-2.5 py-1.5 rounded-lg border text-xs bg-white"
                          />
                        </div>

                        <div className="sm:col-span-2">
                          <label className="block text-[10px] font-semibold text-slate-500 mb-1">Qty</label>
                          <input
                            type="number"
                            min={1}
                            step="any"
                            value={it.qty}
                            onChange={(e) =>
                              setFormItems((prev) =>
                                prev.map((row, i) => (i === idx ? { ...row, qty: e.target.value } : row))
                              )
                            }
                            className="w-full px-2.5 py-1.5 rounded-lg border text-xs bg-white text-right tabular-nums"
                          />
                        </div>

                        <div className="sm:col-span-2">
                          <label className="block text-[10px] font-semibold text-slate-500 mb-1">Satuan</label>
                          <select
                            value={it.unit}
                            onChange={(e) =>
                              setFormItems((prev) =>
                                prev.map((row, i) => (i === idx ? { ...row, unit: e.target.value } : row))
                              )
                            }
                            className="w-full px-2.5 py-1.5 rounded-lg border text-xs bg-white cursor-pointer"
                          >
                            {UNIT_OPTIONS.map((u) => (
                              <option key={u} value={u}>
                                {u}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="sm:col-span-2">
                          <label className="block text-[10px] font-semibold text-slate-500 mb-1">
                            Harga Satuan (Rp)
                          </label>
                          <input
                            type="number"
                            min={0}
                            value={it.unit_price}
                            onChange={(e) =>
                              setFormItems((prev) =>
                                prev.map((row, i) =>
                                  i === idx ? { ...row, unit_price: e.target.value } : row
                                )
                              )
                            }
                            placeholder="0"
                            className="w-full px-2.5 py-1.5 rounded-lg border text-xs bg-white text-right tabular-nums"
                          />
                        </div>

                        <div className="sm:col-span-2 text-right">
                          <div className="text-[10px] font-semibold text-slate-500 mb-1">Subtotal</div>
                          <div className="px-2.5 py-1.5 rounded-lg bg-[#0F1C2E]/5 text-xs font-extrabold text-[#0F1C2E] tabular-nums">
                            {formatRp(sub)}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Grand Total Live */}
                <div className="flex items-center justify-between pt-3 border-t border-slate-200">
                  <span className="text-xs font-bold text-slate-600">
                    Grand Total Pengajuan ({formItems.length} item)
                  </span>
                  <span className="text-lg font-extrabold text-[#0F1C2E] tabular-nums">
                    {formatRp(formGrandTotal)}
                  </span>
                </div>
              </div>
            </div>

            <div className="px-5 py-3.5 bg-white border-t border-slate-200 flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                disabled={savingForm}
                onClick={() => setFormOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={savingForm}
                onClick={() => handleSaveProposal(false)}
                className="px-4 py-2 rounded-xl border border-[#0F1C2E] text-[#0F1C2E] text-xs font-semibold hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
              >
                {savingForm ? "Menyimpan..." : "Simpan sebagai Draft"}
              </button>
              <button
                type="button"
                disabled={savingForm}
                onClick={() => handleSaveProposal(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0F1C2E] text-white text-xs font-semibold hover:bg-[#1a2d47] disabled:opacity-50 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" aria-hidden="true" />
                {savingForm ? "Mengajukan..." : "Simpan & Ajukan"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Detail Laporan Budget */}
      {detailProposal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
          onClick={() => setDetailProposal(null)}
          role="dialog"
          aria-modal="true"
          aria-label="Detail Laporan Budget Marketing"
        >
          <div
            className="bg-white rounded-2xl max-w-5xl w-full shadow-2xl border border-slate-200 overflow-hidden max-h-[92vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header Detail */}
            <div className="bg-[#0F1C2E] text-white px-5 py-4 flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-bold px-2.5 py-0.5 rounded-lg bg-white/15 text-sky-200">
                    {detailProposal.proposal_number}
                  </span>
                  <span
                    className={`px-2.5 py-0.5 rounded-full border text-[11px] font-bold ${
                      STATUS_BADGE[detailProposal.status] || "bg-slate-100 text-slate-700"
                    }`}
                  >
                    {detailProposal.status}
                  </span>
                </div>
                <h2 className="text-base font-extrabold text-white">{detailProposal.title}</h2>
                <p className="text-xs text-slate-300">
                  Periode: {getPeriodLabel(detailProposal.period_month, detailProposal.period_year)} |{" "}
                  {detailProposal.branch_scope} | Pengaju: {detailProposal.submitted_by_name || "-"}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => exportBudgetProposalPdf(detailProposal)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#00A8E8] text-white text-xs font-bold hover:bg-sky-500 cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                  Cetak / Download PDF Resmi
                </button>
                <button
                  type="button"
                  onClick={() => setDetailProposal(null)}
                  aria-label="Tutup detail budget"
                  className="p-1.5 rounded-lg hover:bg-white/10 text-slate-300 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            {/* Body Detail */}
            <div className="p-5 overflow-y-auto bg-[#F5F7FA] space-y-4 flex-1">
              {detailProposal.objective && (
                <div className="bg-white rounded-xl border border-slate-200 p-3.5">
                  <div className="text-[11px] font-semibold text-slate-500 mb-0.5">Tujuan &amp; Target KPI</div>
                  <div className="text-xs text-[#0F1C2E] font-medium whitespace-pre-wrap">
                    {detailProposal.objective}
                  </div>
                </div>
              )}

              {/* Ringkasan Angka */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="bg-white rounded-xl border border-slate-200 p-3">
                  <div className="text-[11px] font-semibold text-slate-500">Total Diajukan</div>
                  <div className="text-sm font-extrabold text-[#0F1C2E] tabular-nums mt-0.5">
                    {formatRp(detailProposal.total_requested)}
                  </div>
                </div>
                <div className="bg-white rounded-xl border border-emerald-200 p-3">
                  <div className="text-[11px] font-semibold text-emerald-700">Total Disetujui</div>
                  <div className="text-sm font-extrabold text-emerald-800 tabular-nums mt-0.5">
                    {formatRp(detailProposal.total_approved)}
                  </div>
                </div>
                <div className="bg-white rounded-xl border border-sky-200 p-3">
                  <div className="text-[11px] font-semibold text-sky-700">Total Realisasi</div>
                  <div className="text-sm font-extrabold text-sky-900 tabular-nums mt-0.5">
                    {formatRp(detailProposal.total_realized)}
                  </div>
                </div>
                <div className="bg-white rounded-xl border border-indigo-200 p-3">
                  <div className="text-[11px] font-semibold text-indigo-700">Sisa / Selisih</div>
                  <div className="text-sm font-extrabold text-indigo-900 tabular-nums mt-0.5">
                    {formatRp(
                      (detailProposal.total_approved > 0
                        ? detailProposal.total_approved
                        : detailProposal.total_requested) - detailProposal.total_realized
                    )}
                  </div>
                </div>
              </div>

              {/* Tabel Rincian Item + Mode Realisasi */}
              <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#0F1C2E]">
                    Rincian Item Anggaran ({detailProposal.items.length} item)
                  </span>
                  {canRealizeProposal(detailProposal) && (
                    <div className="flex items-center gap-2">
                      {!realizeMode ? (
                        <button
                          type="button"
                          onClick={() => setRealizeMode(true)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#00A8E8] text-white text-xs font-semibold hover:bg-sky-600 cursor-pointer"
                        >
                          <Receipt className="w-3.5 h-3.5" aria-hidden="true" />
                          Input Realisasi &amp; Bukti Nota
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            disabled={savingRealize}
                            onClick={() => setRealizeMode(false)}
                            className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                          >
                            Batal
                          </button>
                          <button
                            type="button"
                            disabled={savingRealize || uploadingItemId !== null}
                            onClick={handleSaveRealization}
                            className="px-3.5 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
                          >
                            {savingRealize ? "Menyimpan..." : "Simpan Realisasi"}
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-[#0F1C2E] text-white">
                      <tr>
                        <th className="p-2.5">No</th>
                        <th className="p-2.5">Kategori</th>
                        <th className="p-2.5">Item &amp; Spesifikasi</th>
                        <th className="p-2.5">Vendor</th>
                        <th className="p-2.5 text-center">Qty</th>
                        <th className="p-2.5 text-right">Harga Satuan</th>
                        <th className="p-2.5 text-right">Budget</th>
                        <th className="p-2.5 text-right">Realisasi</th>
                        <th className="p-2.5 text-right">Selisih</th>
                        <th className="p-2.5 text-center">Bukti Nota</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {detailProposal.items.map((it: BudgetItemRow, idx: number) => {
                        const itemId = it.id || String(idx);
                        const draft = realizeDraft[itemId];
                        const effActual = realizeMode && draft ? parseCleanNumber(draft.actual_spent) : it.actual_spent;
                        const effProof = realizeMode && draft ? draft.proof_url : it.proof_url;
                        const diff = it.subtotal_requested - effActual;
                        return (
                          <tr key={itemId} className="align-top hover:bg-slate-50/70">
                            <td className="p-2.5 text-slate-500">{idx + 1}</td>
                            <td className="p-2.5 whitespace-nowrap">
                              <span className="px-2 py-0.5 rounded-full bg-slate-100 text-[#0F1C2E] text-[10px] font-bold">
                                {it.category}
                              </span>
                            </td>
                            <td className="p-2.5 min-w-[180px]">
                              <div className="font-semibold text-[#0F1C2E]">{it.item_name}</div>
                              {it.specification && (
                                <div className="text-[11px] text-slate-500 mt-0.5">{it.specification}</div>
                              )}
                            </td>
                            <td className="p-2.5 text-slate-700 whitespace-nowrap">{it.vendor_name || "-"}</td>
                            <td className="p-2.5 text-center whitespace-nowrap">
                              {it.qty} {it.unit}
                            </td>
                            <td className="p-2.5 text-right tabular-nums whitespace-nowrap">
                              {formatRp(it.unit_price)}
                            </td>
                            <td className="p-2.5 text-right font-bold text-[#0F1C2E] tabular-nums whitespace-nowrap">
                              {formatRp(it.subtotal_requested)}
                            </td>
                            <td className="p-2.5 text-right tabular-nums whitespace-nowrap">
                              {realizeMode && it.id ? (
                                <input
                                  type="number"
                                  min={0}
                                  value={draft?.actual_spent ?? String(it.actual_spent || 0)}
                                  onChange={(e) =>
                                    setRealizeDraft((prev) => ({
                                      ...prev,
                                      [it.id!]: {
                                        actual_spent: e.target.value,
                                        proof_url: prev[it.id!]?.proof_url ?? it.proof_url ?? null,
                                      },
                                    }))
                                  }
                                  className="w-28 px-2 py-1 rounded-lg border text-xs text-right bg-white"
                                />
                              ) : (
                                <span className="font-semibold text-sky-900">{formatRp(it.actual_spent)}</span>
                              )}
                            </td>
                            <td
                              className={`p-2.5 text-right font-semibold tabular-nums whitespace-nowrap ${
                                diff < 0 ? "text-rose-700" : "text-emerald-700"
                              }`}
                            >
                              {formatRp(diff)}
                            </td>
                            <td className="p-2.5 text-center whitespace-nowrap">
                              {realizeMode && it.id ? (
                                <div className="flex flex-col items-center gap-1">
                                  <label className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-sky-50 text-sky-800 border border-sky-200 text-[10px] font-semibold hover:bg-sky-100 cursor-pointer">
                                    <Upload className="w-3 h-3" aria-hidden="true" />
                                    {uploadingItemId === it.id ? "Upload..." : effProof ? "Ganti" : "Upload"}
                                    <input
                                      type="file"
                                      accept="image/jpeg,image/png,image/webp,.pdf"
                                      className="hidden"
                                      onChange={(e) => {
                                        const f = e.target.files?.[0];
                                        if (f) handleUploadProof(it.id!, f);
                                      }}
                                    />
                                  </label>
                                  {effProof && (
                                    <button
                                      type="button"
                                      onClick={() => setPreviewUrl(effProof)}
                                      className="text-[10px] text-emerald-700 underline cursor-pointer"
                                    >
                                      Lihat Nota
                                    </button>
                                  )}
                                </div>
                              ) : effProof ? (
                                <button
                                  type="button"
                                  onClick={() => setPreviewUrl(effProof)}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 font-semibold hover:bg-emerald-100 cursor-pointer"
                                >
                                  <ImageIcon className="w-3 h-3" aria-hidden="true" /> Lihat
                                </button>
                              ) : (
                                <span className="text-slate-400">-</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Catatan Approval Terakhir */}
              {(detailProposal.approval_notes || detailProposal.approved_by_name) && (
                <div className="bg-white rounded-xl border border-slate-200 p-3.5 text-xs space-y-1">
                  <div className="font-bold text-[#0F1C2E]">
                    Riwayat Persetujuan {detailProposal.approved_by_name ? `(${detailProposal.approved_by_name})` : ""}
                  </div>
                  <div className="text-slate-600">
                    {detailProposal.approval_notes || "Tidak ada catatan tambahan."}
                  </div>
                </div>
              )}

              {/* Panel Aksi Approval (ADMIN / MANAGER_FINANCE / SEKRETARIS_OWNER) */}
              {viewer?.canApprove && (
                <div className="bg-white rounded-xl border border-sky-200 p-4 space-y-3">
                  <div className="flex items-center gap-2 text-xs font-bold text-[#0F1C2E]">
                    <ClipboardCheck className="w-4 h-4 text-[#00A8E8]" aria-hidden="true" />
                    <span>Panel Persetujuan &amp; Pencairan Budget</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Nominal Disetujui (Rp)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={approvalAmount}
                        onChange={(e) => setApprovalAmount(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border text-xs bg-white tabular-nums"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Catatan Approval (Wajib jika Revisi / Ditolak)
                      </label>
                      <input
                        type="text"
                        value={approvalNotes}
                        onChange={(e) => setApprovalNotes(e.target.value)}
                        placeholder="Catatan persetujuan, revisi, atau jadwal pencairan..."
                        className="w-full px-3 py-2 rounded-xl border text-xs bg-white"
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={savingApproval}
                      onClick={() => handleApprovalAction("Disetujui")}
                      className="px-3.5 py-2 rounded-xl bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
                    >
                      Setujui
                    </button>
                    <button
                      type="button"
                      disabled={savingApproval}
                      onClick={() => handleApprovalAction("Dicairkan")}
                      className="px-3.5 py-2 rounded-xl bg-indigo-700 text-white text-xs font-semibold hover:bg-indigo-800 disabled:opacity-50 cursor-pointer"
                    >
                      Tandai Dicairkan
                    </button>
                    <button
                      type="button"
                      disabled={savingApproval}
                      onClick={() => handleApprovalAction("Selesai")}
                      className="px-3.5 py-2 rounded-xl bg-teal-700 text-white text-xs font-semibold hover:bg-teal-800 disabled:opacity-50 cursor-pointer"
                    >
                      Tandai Selesai
                    </button>
                    <button
                      type="button"
                      disabled={savingApproval}
                      onClick={() => handleApprovalAction("Revisi")}
                      className="px-3.5 py-2 rounded-xl bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700 disabled:opacity-50 cursor-pointer"
                    >
                      Minta Revisi
                    </button>
                    <button
                      type="button"
                      disabled={savingApproval}
                      onClick={() => handleApprovalAction("Ditolak")}
                      className="px-3.5 py-2 rounded-xl bg-rose-700 text-white text-xs font-semibold hover:bg-rose-800 disabled:opacity-50 cursor-pointer"
                    >
                      Tolak
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Footer Detail */}
            <div className="px-5 py-3.5 bg-white border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {canDeleteProposal(detailProposal) && (
                  <button
                    type="button"
                    onClick={() => handleDeleteProposal(detailProposal)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-rose-200 bg-rose-50 text-rose-700 text-xs font-semibold hover:bg-rose-100 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" /> Hapus Draft
                  </button>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setDetailProposal(null)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Tutup
                </button>
                {canEditProposal(detailProposal) && (
                  <button
                    type="button"
                    onClick={() => {
                      const target = detailProposal;
                      setDetailProposal(null);
                      openEditModal(target);
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0F1C2E] text-white text-xs font-semibold hover:bg-[#1a2d47] cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" aria-hidden="true" /> Edit Pengajuan
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Lightbox Preview Bukti Nota */}
      {previewUrl && (
        <div
          className="fixed inset-0 z-[60] bg-black/70 flex items-center justify-center p-4"
          onClick={() => setPreviewUrl(null)}
          role="dialog"
          aria-modal="true"
          aria-label="Preview Bukti Nota"
        >
          <div
            className="bg-white rounded-2xl max-w-2xl w-full p-4 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b pb-2">
              <span className="font-bold text-sm text-[#0F1C2E]">Preview Bukti Nota</span>
              <button
                type="button"
                onClick={() => setPreviewUrl(null)}
                aria-label="Tutup preview"
                className="p-1 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            {previewUrl.toLowerCase().endsWith(".pdf") ? (
              <iframe src={previewUrl} className="w-full h-[70vh] rounded-xl border" title="Preview PDF Nota" />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={previewUrl} alt="Bukti Nota" className="max-h-[70vh] mx-auto rounded-xl object-contain" />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
