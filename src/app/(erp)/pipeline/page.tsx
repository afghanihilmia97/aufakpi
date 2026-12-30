"use client";

import { uploadFileDirectToSupabase } from "@/lib/client-upload";

import { NumericInput } from "@/components/ui/NumericInput";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ChevronDown, ChevronRight, ChevronUp, Database, Filter, FolderArchive, Inbox, Plus, Send, Trash2, X } from "lucide-react";
import { getCached, setCached, invalidateCache } from "@/lib/client-cache";
import type { SalesPipeline, TransactionCategory } from "@/types/database";
import { PipelineActivityDrawer, getReadinessBadge } from "@/components/sales/PipelineActivityDrawer";

const INBOUND_SOURCES = [
  "Web Acoid",
  "FJN",
  "ADVA",
  "SFJ",
  "JAKFOT",
  "RFSBY",
  "Web FID",
  "Website Lokal",
  "Website",
  "Meta - Facebook",
  "Meta - Instagram",
  "Meta Ads",
  "TikTok",
  "TikTok Ads",
  "YouTube",
  "Google Ads",
  "WhatsApp Direct",
  "Referral / Lainnya",
];
const OUTBOUND_SOURCES = ["Canvassing", "Cold Call", "Referensi", "Database Pribadi", "Pameran / Event", "Lainnya"];
const MONTH_NAMES = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember",
];
const isMediaOrWebSource = (src?: string | null) => {
  const s = (src || "").toLowerCase();
  return /ads|web|meta|tiktok|google|ig|fb|instagram|facebook|acoid/.test(s);
};

interface LeadSourceItem { id: string; name: string; }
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

export default function PipelinePage() {
  const [rows, setRows] = useState<SalesPipeline[]>([]);
  const [sources, setSources] = useState<LeadSourceItem[]>([]);
  const [salesList, setSalesList] = useState<SalesOption[]>([]);
  const [salesCounts, setSalesCounts] = useState<Record<string, number>>({});
  const [viewer, setViewer] = useState<ViewerInfo | null>(null);
  const [selectedRegional, setSelectedRegional] = useState<"ALL" | "1" | "2">("ALL");
  const [selectedSalesId, setSelectedSalesId] = useState<string>("");
  const [loadingRows, setLoadingRows] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [showFormModal, setShowFormModal] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [showSrcMgr, setShowSrcMgr] = useState(false);
  const [newSrc, setNewSrc] = useState("");
  const [uploading, setUploading] = useState(false);

  // Filter spesifik untuk 1 Sales yang sedang aktif
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [filterSumber, setFilterSumber] = useState("ALL");
  const [filterMinat, setFilterMinat] = useState("ALL");
  const [filterProsp, setFilterProsp] = useState("ALL");
  const [filterKual, setFilterKual] = useState("ALL");
  const [filterNurt, setFilterNurt] = useState("ALL");
  const [filterStart, setFilterStart] = useState("");
  const [filterEnd, setFilterEnd] = useState("");
  const [sortBy, setSortBy] = useState<"date_desc" | "date_asc" | "name_asc">("date_desc");
  const [quickTab, setQuickTab] = useState<"ALL" | "INBOUND" | "OUTBOUND" | "HOT_MONTH" | "STALE_7D">("ALL");
  const [selectedYear, setSelectedYear] = useState<string>(() => String(new Date().getFullYear()));
  const [openMonths, setOpenMonths] = useState<Set<number>>(() => new Set());
  const [activityLead, setActivityLead] = useState<SalesPipeline | null>(null);
  const [closingToast, setClosingToast] = useState<{ type: "success" | "error"; message: string; soNumber?: string } | null>(null);
  const [importMsg, setImportMsg] = useState("");
  const [deletingAll, setDeletingAll] = useState(false);

  const emptyForm = {
    tanggal_masuk: new Date().toISOString().slice(0, 10),
    waktu: new Date().toTimeString().slice(0, 5),
    nama: "",
    instansi: "Pribadi",
    no_wha: "",
    sumber_lead: "Google Ads",
    database_type: "INBOUND" as "INBOUND" | "OUTBOUND",
    acquisition_type: "ADS" as "ADS" | "ORGANIC",
    account_name: "",
    target_closing_month: new Date().toISOString().slice(0, 7),
    next_followup_date: "",
    blocking_reason: "",
    minat: "Beli" as "Beli" | "Sewa",
    prospektif: "Prospek" as "Prospek" | "Non Prospek",
    kualifikasi: "COLD" as "COLD" | "WARM" | "HOT",
    nurturing: "Kirim Penawaran" as SalesPipeline["nurturing"],
    pain_poin: "",
    closing_category: "JUAL_BARU" as TransactionCategory,
    closing_unit: 1,
    proof_url: "",
  };
  const [form, setForm] = useState(emptyForm);

  async function fetchPipelineForSales(targetSalesId?: string, includeCounts = false, bypassCache = false) {
    const cacheKey = `pipeline:${targetSalesId || "self"}`;
    if (!bypassCache) {
      const cached = getCached<{ data: SalesPipeline[]; viewer?: ViewerInfo; salesCounts?: Record<string, number> }>(cacheKey);
      if (cached) {
        setRows(cached.data || []);
        if (cached.viewer) setViewer(cached.viewer);
        if (cached.salesCounts) setSalesCounts(cached.salesCounts);
        setLoadingRows(false);
      } else {
        setLoadingRows(true);
      }
    } else {
      invalidateCache("pipeline:");
      invalidateCache("dashboard:");
      setLoadingRows(true);
    }
    const qs = new URLSearchParams();
    if (targetSalesId) qs.set("salesId", targetSalesId);
    if (includeCounts) qs.set("includeCounts", "1");
    const url = qs.toString() ? `/api/pipeline?${qs.toString()}` : "/api/pipeline";
    const pRes = await fetch(url);
    const pJson = await pRes.json();
    setCached(cacheKey, pJson);
    setRows(pJson.data || []);
    if (pJson.viewer) setViewer(pJson.viewer);
    if (pJson.salesCounts) setSalesCounts(pJson.salesCounts);
    setLoadingRows(false);
    return pJson;
  }

  async function loadInitial() {
    const cachedInit = getCached<{ rows: SalesPipeline[]; sources: LeadSourceItem[]; sales: SalesOption[]; viewer: ViewerInfo | null; counts: Record<string, number>; selectedId: string }>("pipeline:init");
    if (cachedInit) {
      setRows(cachedInit.rows);
      setSources(cachedInit.sources);
      setSalesList(cachedInit.sales);
      setViewer(cachedInit.viewer);
      setSalesCounts(cachedInit.counts);
      setSelectedSalesId(cachedInit.selectedId);
      setLoadingRows(false);
    } else {
      setLoadingRows(true);
    }
    const [pRes, sRes, salesRes] = await Promise.all([
      fetch("/api/pipeline?includeCounts=1"),
      fetch("/api/lead-sources"),
      fetch("/api/sales"),
    ]);
    const pJson = await pRes.json();
    const sJson = await sRes.json();
    const salesJson = await salesRes.json();

    const loadedSales: SalesOption[] = salesJson.data || [];
    const loadedViewer: ViewerInfo | null = pJson.viewer || null;
    const loadedCounts: Record<string, number> = pJson.salesCounts || {};

    setSources(sJson.data || []);
    setSalesList(loadedSales);
    setViewer(loadedViewer);
    setSalesCounts(loadedCounts);

    if (loadedViewer?.role === "SALES") {
      const sid = loadedViewer.sales_id || "";
      setSelectedSalesId(sid);
      setRows(pJson.data || []);
      setCached("pipeline:init", { rows: pJson.data || [], sources: sJson.data || [], sales: loadedSales, viewer: loadedViewer, counts: loadedCounts, selectedId: sid });
      setLoadingRows(false);
    } else {
      // Default Semua Sales (All Sales) untuk MANAGER_SALES, ADMIN, MANAGER_MARKETING, REGIONAL, dll
      setSelectedSalesId("");
      setRows(pJson.data || []);
      setCached("pipeline:init", { rows: pJson.data || [], sources: sJson.data || [], sales: loadedSales, viewer: loadedViewer, counts: loadedCounts, selectedId: "" });
      setLoadingRows(false);
    }
  }

  useEffect(() => {
    loadInitial();
  }, []);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search), 200);
    return () => clearTimeout(t);
  }, [search]);

  function resetSubFilters() {
    setSearch("");
    setFilterSumber("ALL");
    setFilterMinat("ALL");
    setFilterProsp("ALL");
    setFilterKual("ALL");
    setFilterNurt("ALL");
    setFilterStart("");
    setFilterEnd("");
    setSortBy("date_desc");
  }

  function handleSwitchDbTab(tab: "ALL" | "INBOUND" | "OUTBOUND") {
    setQuickTab(tab);
    if (!editingId) {
      if (tab === "INBOUND") {
        setForm((prev) => ({
          ...prev,
          database_type: "INBOUND",
          acquisition_type: "ADS",
          sumber_lead: INBOUND_SOURCES.includes(prev.sumber_lead) ? prev.sumber_lead : "Google Ads",
        }));
      } else if (tab === "OUTBOUND") {
        setForm((prev) => ({
          ...prev,
          database_type: "OUTBOUND",
          acquisition_type: "ORGANIC",
          account_name: "",
          sumber_lead: OUTBOUND_SOURCES.includes(prev.sumber_lead) ? prev.sumber_lead : "Canvassing",
        }));
      }
    }
  }

  function toggleMonth(monthIdx: number) {
    setOpenMonths((prev) => {
      const next = new Set(prev);
      if (next.has(monthIdx)) next.delete(monthIdx);
      else next.add(monthIdx);
      return next;
    });
  }

  function expandAllMonths() {
    setOpenMonths(new Set([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]));
  }

  function collapseAllMonths() {
    setOpenMonths(new Set());
  }

  async function handleSelectSales(salesId: string) {
    setSelectedSalesId(salesId);
    setSelectedIds(new Set());
    resetSubFilters();
    setImportMsg("");
    await fetchPipelineForSales(salesId);
  }

  function openNewLeadModal() {
    setEditingId(null);
    const defaultDbType = quickTab === "OUTBOUND" ? "OUTBOUND" : "INBOUND";
    setForm({
      ...emptyForm,
      database_type: defaultDbType,
      acquisition_type: defaultDbType === "OUTBOUND" ? "ORGANIC" : "ADS",
      sumber_lead: defaultDbType === "OUTBOUND" ? "Canvassing" : "Google Ads",
    });
    setShowSrcMgr(false);
    setShowFormModal(true);
  }

  function toggleSelectRow(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleSelectMonthRows(items: SalesPipeline[]) {
    const ids = items.map((r) => r.id);
    if (ids.length === 0) return;
    setSelectedIds((prev) => {
      const allSelected = ids.every((id) => prev.has(id));
      const next = new Set(prev);
      if (allSelected) {
        ids.forEach((id) => next.delete(id));
      } else {
        ids.forEach((id) => next.add(id));
      }
      return next;
    });
  }

  async function handleBulkDeleteSelected() {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    if (!window.confirm(`Yakin ingin menghapus ${ids.length} data leads yang dipilih secara permanen?`)) return;
    setDeletingAll(true);
    try {
      // Hapus dalam batch 50 ID per request agar aman terhadap batas panjang URL
      for (let i = 0; i < ids.length; i += 50) {
        const chunk = ids.slice(i, i + 50);
        const res = await fetch(`/api/pipeline?ids=${encodeURIComponent(chunk.join(","))}`, {
          method: "DELETE",
        });
        if (!res.ok) {
          const j = await res.json().catch(() => ({}));
          throw new Error(j.error || "Gagal menghapus data terpilih.");
        }
      }
      setSelectedIds(new Set());
      setClosingToast({
        type: "success",
        message: `Berhasil menghapus ${ids.length} data leads terpilih.`,
      });
      await fetchPipelineForSales(selectedSalesId || undefined, true, true);
    } catch (err) {
      setClosingToast({
        type: "error",
        message: err instanceof Error ? err.message : "Gagal menghapus data terpilih.",
      });
    } finally {
      setDeletingAll(false);
    }
  }

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const url = await uploadFileDirectToSupabase(file, "transaction-proofs", "pipeline");
      setForm((prev) => ({ ...prev, proof_url: url }));
    } catch {
      // Abaikan error upload sementara
    } finally {
      setUploading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setClosingToast(null);
    const payload = editingId
      ? { id: editingId, ...form }
      : { ...form, ...(viewer?.role === "ADMIN" && selectedSalesId ? { sales_id: selectedSalesId } : {}) };
    const res = await fetch("/api/pipeline", {
      method: editingId ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const json = await res.json().catch(() => ({}));
    if (res.ok) {
      if (form.nurturing === "Closing") {
        const soNo = json.closing?.so_number || "";
        setClosingToast({
          type: "success",
          message: soNo
            ? `Berhasil dipindahkan ke Data Closing (${soNo}) untuk periode bulan berjalan.`
            : "Berhasil dipindahkan ke Data Closing untuk periode bulan berjalan.",
          soNumber: soNo,
        });
      }
      setEditingId(null);
      setForm(emptyForm);
      setShowFormModal(false);
      await fetchPipelineForSales(selectedSalesId || undefined, true, true);
    } else {
      setClosingToast({
        type: "error",
        message: json.error || "Gagal menyimpan data pipeline.",
      });
    }
  }

  async function handleExcelImport(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (viewer?.role === "ADMIN" && !selectedSalesId) {
      setImportMsg("Pilih 1 Sales terlebih dahulu sebelum mengimpor file Excel/CSV.");
      return;
    }
    setImportMsg("Membaca file spreadsheet...");
    try {
      const { readSpreadsheetTo2D } = await import("@/lib/spreadsheet");
      const sheets = await readSpreadsheetTo2D(file);
      const today = new Date().toISOString().slice(0, 10);
      const parseExcelDate = (val: unknown): string => {
        const s = String(val ?? "").trim();
        if (!s) return today;
        if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
        const slash = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/);
        if (slash) {
          const a = Number(slash[1]);
          const b = Number(slash[2]);
          let y = Number(slash[3]);
          if (y < 100) y += 2000;
          const month = a > 12 ? b : a;
          const day = a > 12 ? a : b;
          if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
            return `${y}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
          }
        }
        return today;
      };
      const parseExcelTime = (val: unknown): string => {
        const s = String(val ?? "").trim().replace(/[.;]/g, ":");
        const m = s.match(/(\d{1,2}):(\d{1,2})/);
        if (m) return `${m[1].padStart(2, "0")}:${m[2].padStart(2, "0")}`;
        return "09:00";
      };
      const cleanPhone = (val: unknown): string => {
        const rawStr = String(val ?? "").trim().replace(/['`]/g, "");
        if (!rawStr || rawStr === "-") return "-";
        const digits = rawStr.replace(/\D/g, "");
        if (digits.startsWith("8") && digits.length >= 9) return `0${digits}`;
        return rawStr.slice(0, 40);
      };
      const SKIP_NAMES = new Set(["kosong", "tidak ada call", "januari", "februari", "maret", "april", "mei", "juni", "juli", "agustus", "september", "oktober", "november", "desember"]);
      const rowsToImport: Record<string, unknown>[] = [];

      for (const sn of Object.keys(sheets)) {
        const matrix = sheets[sn] || [];
        if (matrix.length < 2) continue;

        const headers = (matrix[0] || []).map((h) =>
          String(h ?? "")
            .trim()
            .toLowerCase()
            .replace(/[^a-z0-9]/g, "")
        );
        const findCol = (names: string[]): number => {
          for (const n of names) {
            const target = n.toLowerCase().replace(/[^a-z0-9]/g, "");
            const idx = headers.findIndex((h) => h === target);
            if (idx >= 0) return idx;
          }
          return -1;
        };

        const tglIdx = findCol(["tanggalmasuk", "tglmasuk", "tanggal"]);
        const waktuIdx = findCol(["waktu", "jam"]);
        const namaIdx = findCol(["nama", "namaprospek"]);
        const instansiIdx = findCol(["instansi", "perusahaan"]);
        const waIdx = findCol(["nowhatsapp", "nowha", "nowa", "whatsapp", "nohp"]);
        const sumberIdx = findCol(["sumberlead", "sumber"]);
        const minatIdx = findCol(["minat"]);
        const kualIdx = findCol(["kualifikasi"]);
        const nurtIdx = findCol(["nurturing"]);
        const closingIdx = findCol(["closing"]);
        const painIdx = findCol(["painpoin", "painpoint", "keterangan"]);

        let prospIdx = findCol(["prospektif", "prospek", "statusprospek"]);
        if (prospIdx === -1) {
          const sample = matrix.slice(1, 51);
          const colCounts = new Map<number, number>();
          for (const row of sample) {
            if (!Array.isArray(row)) continue;
            for (let c = 0; c < row.length; c++) {
              const v = String(row[c] ?? "").trim();
              if (v && /non\s*pros|prospek/i.test(v)) {
                colCounts.set(c, (colCounts.get(c) || 0) + 1);
              }
            }
          }
          let bestIdx = -1;
          let bestCount = 0;
          colCounts.forEach((cnt, c) => {
            if (cnt > bestCount) {
              bestCount = cnt;
              bestIdx = c;
            }
          });
          prospIdx = bestIdx >= 0 ? bestIdx : minatIdx >= 0 ? minatIdx + 1 : -1;
        }

        for (let rIdx = 1; rIdx < matrix.length; rIdx++) {
          const row = matrix[rIdx];
          if (!Array.isArray(row)) continue;
          const cell = (idx: number) => (idx >= 0 ? String(row[idx] ?? "").trim() : "");

          let nama = cell(namaIdx);
          if (nama && (SKIP_NAMES.has(nama.toLowerCase()) || /tidak ada call/i.test(nama))) {
            continue;
          }

          const instansi = cell(instansiIdx) || "Pribadi";
          const rawWa = cell(waIdx);
          const rawProsp = cell(prospIdx);

          if (!nama) {
            const hasWa = Boolean(rawWa && rawWa !== "-");
            const hasProsp = Boolean(rawProsp);
            if (!hasWa && !hasProsp) continue;
            nama = instansi && instansi !== "Pribadi" ? instansi : "Tanpa Nama";
          }

          const rawMinat = (cell(minatIdx) || "Beli").toLowerCase();
          const rawKual = (cell(kualIdx) || "COLD").toUpperCase();
          const rawNurt = (cell(nurtIdx) || "Edukasi").toLowerCase();
          const rawClosing = cell(closingIdx).toLowerCase();
          const nurturing =
            rawClosing === "deal"
              ? "Closing"
              : rawNurt.includes("final")
                ? "Penawaran Final"
                : rawNurt.includes("kirim") && rawNurt.includes("penawaran")
                  ? "Kirim Penawaran"
                  : rawNurt.includes("closing")
                    ? "Closing"
                    : rawNurt.includes("follow") || rawNurt.includes("promo")
                      ? "Follow Up"
                      : "Edukasi";

          rowsToImport.push({
            tanggal_masuk: parseExcelDate(cell(tglIdx)),
            waktu: parseExcelTime(cell(waktuIdx)),
            nama: nama.slice(0, 160),
            instansi: instansi.slice(0, 160),
            no_wha: cleanPhone(rawWa),
            sumber_lead: (cell(sumberIdx) || "-").slice(0, 120),
            minat: rawMinat.includes("sewa") ? "Sewa" : "Beli",
            prospektif: /non|tidak/i.test(rawProsp) ? "Non Prospek" : "Prospek",
            kualifikasi: rawKual.includes("HOT") ? "HOT" : rawKual.includes("WARM") ? "WARM" : "COLD",
            nurturing,
            pain_poin: cell(painIdx).slice(0, 2000),
          });
        }
      }

      if (rowsToImport.length === 0) { setImportMsg("Tidak ada baris valid untuk diimpor."); return; }
      const res = await fetch("/api/pipeline/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(viewer?.role === "ADMIN" && selectedSalesId ? { sales_id: selectedSalesId } : {}),
          rows: rowsToImport,
        }),
      });
      const json = await res.json();
      if (res.ok) {
        setImportMsg(`Berhasil mengimpor ${json.imported} data pipeline ke database!`);
        await fetchPipelineForSales(selectedSalesId || undefined, true, true);
      } else {
        setImportMsg(json.error || "Gagal mengimpor file.");
      }
    } catch {
      setImportMsg("Gagal membaca file Excel/CSV.");
    }
  }

  async function handleDelete(id: string) {
    const res = await fetch(`/api/pipeline?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    if (res.ok) await fetchPipelineForSales(selectedSalesId || undefined, true, true);
  }

  async function handleClearAllData() {
    if (rows.length === 0) return;
    const labelSales = activeSalesObj?.name || viewer?.full_name || "sales ini";
    const ok = window.confirm(`Yakin ingin menghapus SEMUA ${rows.length} data pipeline milik ${labelSales}? Tindakan ini tidak bisa dibatalkan.`);
    if (!ok) return;
    setDeletingAll(true);
    setImportMsg("Menghapus data pipeline...");
    const qs = new URLSearchParams({ clearAll: "true" });
    if (!isSalesRole && selectedSalesId) qs.set("salesId", selectedSalesId);
    const res = await fetch(`/api/pipeline?${qs.toString()}`, { method: "DELETE" });
    const json = await res.json();
    setDeletingAll(false);
    if (res.ok) {
      setImportMsg(`Semua data pipeline milik ${labelSales} berhasil dihapus.`);
      await fetchPipelineForSales(selectedSalesId || undefined, true, true);
    } else {
      setImportMsg(json.error || "Gagal menghapus data pipeline.");
    }
  }

  async function addSource() {
    if (!newSrc.trim()) return;
    const res = await fetch("/api/lead-sources", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: newSrc.trim() }),
    });
    if (res.ok) {
      setForm({ ...form, sumber_lead: newSrc.trim() });
      setNewSrc("");
      const sRes = await fetch("/api/lead-sources");
      const sJson = await sRes.json();
      setSources(sJson.data || []);
    }
  }

  async function deleteSource(id: string) {
    const res = await fetch(`/api/lead-sources?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    if (res.ok) {
      const sRes = await fetch("/api/lead-sources");
      const sJson = await sRes.json();
      setSources(sJson.data || []);
    }
  }

  const isSalesRole = viewer?.role === "SALES";
  const activeSalesObj = salesList.find((s) => s.id === selectedSalesId) || null;
  const visibleSalesTabs = salesList.filter((s) => selectedRegional === "ALL" || String(s.regional_id) === selectedRegional);

  // Memoize hitungan opsi filter & hasil filter/sort agar mengetik di form/pencarian bebas lag
  const { sumberCounts, minatCounts, prospCounts, kualCounts, nurtCounts, salesSpecificSources } = useMemo(() => {
    const sumberCounts: Record<string, number> = {};
    const minatCounts: Record<string, number> = {};
    const prospCounts: Record<string, number> = {};
    const kualCounts: Record<string, number> = {};
    const nurtCounts: Record<string, number> = {};
    for (const r of rows) {
      const s = r.sumber_lead || "-";
      sumberCounts[s] = (sumberCounts[s] || 0) + 1;
      if (r.minat) minatCounts[r.minat] = (minatCounts[r.minat] || 0) + 1;
      if (r.prospektif) prospCounts[r.prospektif] = (prospCounts[r.prospektif] || 0) + 1;
      if (r.kualifikasi) kualCounts[r.kualifikasi] = (kualCounts[r.kualifikasi] || 0) + 1;
      if (r.nurturing) nurtCounts[r.nurturing] = (nurtCounts[r.nurturing] || 0) + 1;
    }
    const salesSpecificSources = Object.keys(sumberCounts).sort((a, b) => (sumberCounts[b] || 0) - (sumberCounts[a] || 0));
    return { sumberCounts, minatCounts, prospCounts, kualCounts, nurtCounts, salesSpecificSources };
  }, [rows]);

  const availableYears = useMemo(() => {
    const s = new Set<string>(["2025", "2026", "2027", String(new Date().getFullYear())]);
    for (const r of rows) {
      const y = String(r.tanggal_masuk || "").slice(0, 4);
      if (/^\d{4}$/.test(y)) s.add(y);
    }
    return Array.from(s).sort((a, b) => Number(b) - Number(a));
  }, [rows]);

  const dbTypeCounts = useMemo(() => {
    let inbound = 0;
    let outbound = 0;
    for (const r of rows) {
      if (selectedYear !== "ALL" && String(r.tanggal_masuk || "").slice(0, 4) !== selectedYear) continue;
      if (r.database_type === "OUTBOUND") outbound++;
      else inbound++;
    }
    return { total: inbound + outbound, inbound, outbound };
  }, [rows, selectedYear]);

  const filtered = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    return rows
      .filter((r) => {
        if (selectedYear !== "ALL" && String(r.tanggal_masuk || "").slice(0, 4) !== selectedYear) return false;
        if (filterSumber !== "ALL" && r.sumber_lead !== filterSumber) return false;
        if (filterMinat !== "ALL" && r.minat !== filterMinat) return false;
        if (filterProsp !== "ALL" && r.prospektif !== filterProsp) return false;
        if (filterKual !== "ALL" && r.kualifikasi !== filterKual) return false;
        if (filterNurt !== "ALL" && r.nurturing !== filterNurt) return false;
        if (filterStart && r.tanggal_masuk < filterStart) return false;
        if (filterEnd && r.tanggal_masuk > filterEnd) return false;
        if (q) {
          const matchQ =
            (r.nama || "").toLowerCase().includes(q) ||
            (r.instansi || "").toLowerCase().includes(q) ||
            (r.no_wha || "").toLowerCase().includes(q) ||
            (r.sumber_lead || "").toLowerCase().includes(q) ||
            (r.pain_poin || "").toLowerCase().includes(q);
          if (!matchQ) return false;
        }
        if (quickTab === "INBOUND" && (r.database_type || "INBOUND") !== "INBOUND") return false;
        if (quickTab === "OUTBOUND" && r.database_type !== "OUTBOUND") return false;
        if (quickTab === "HOT_MONTH") {
          const curYm = new Date().toISOString().slice(0, 7);
          const isHot = Number(r.readiness_score || 0) >= 70 || r.kualifikasi === "HOT";
          const isCurMonth = !r.target_closing_month || r.target_closing_month === curYm;
          if (!isHot || !isCurMonth || r.nurturing === "Closing") return false;
        }
        if (quickTab === "STALE_7D") {
          if (r.prospektif !== "Prospek" || r.nurturing === "Closing") return false;
          const refDate = r.last_activity_at ? new Date(r.last_activity_at).getTime() : new Date(`${r.tanggal_masuk}T00:00:00`).getTime();
          const diffDays = (Date.now() - refDate) / 86400000;
          const overdueFu = r.next_followup_date && r.next_followup_date < new Date().toISOString().slice(0, 10);
          if (diffDays <= 7 && !overdueFu) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === "date_asc") return `${a.tanggal_masuk} ${a.waktu}`.localeCompare(`${b.tanggal_masuk} ${b.waktu}`);
        if (sortBy === "name_asc") return (a.nama || "").localeCompare(b.nama || "");
        return `${b.tanggal_masuk} ${b.waktu}`.localeCompare(`${a.tanggal_masuk} ${a.waktu}`);
      });
  }, [rows, selectedYear, filterSumber, filterMinat, filterProsp, filterKual, filterNurt, filterStart, filterEnd, debouncedSearch, sortBy, quickTab]);

  // Kelompokkan leads per bulan (0 = Januari ... 11 = Desember)
  const monthlyGroups = useMemo(() => {
    const buckets: SalesPipeline[][] = Array.from({ length: 12 }, () => []);
    for (const r of filtered) {
      const mStr = String(r.tanggal_masuk || "").slice(5, 7);
      const mIdx = Number(mStr) - 1;
      if (mIdx >= 0 && mIdx <= 11) {
        buckets[mIdx].push(r);
      }
    }
    return MONTH_NAMES.map((monthName, idx) => {
      const items = buckets[idx];
      const prospek = items.filter((r) => r.prospektif === "Prospek").length;
      const hot = items.filter((r) => r.kualifikasi === "HOT" || Number(r.readiness_score || 0) >= 70).length;
      const closing = items.filter((r) => r.nurturing === "Closing").length;
      return {
        monthIdx: idx,
        monthName,
        items,
        total: items.length,
        prospek,
        hot,
        closing,
      };
    });
  }, [filtered]);

  const canEdit = viewer?.role === "ADMIN" || viewer?.role === "SALES";

  const formSourceOptions = useMemo(() => {
    const base = form.database_type === "OUTBOUND" ? OUTBOUND_SOURCES : INBOUND_SOURCES;
    const merged = new Set<string>([...base, ...sources.map((s) => s.name)]);
    return Array.from(merged);
  }, [form.database_type, sources]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#0F1C2E]">Data Leads &amp; Pipeline</h1>
          <p className="text-sm text-slate-500">
            Satu pusat pengelolaan Database Inbound, Database Outbound, dan Pipeline Prospek Sales per bulan.
          </p>
        </div>
        <Link
          href="/database"
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-600 self-start sm:self-auto"
        >
          <FolderArchive className="w-3.5 h-3.5" />
          Arsip Database Lama
        </Link>
      </div>

      {/* PANEL FILTER 1 SALES = 1 FILTER */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-[#0B1F3A]">Filter Sales:</span>
            {activeSalesObj ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#0B1F3A] text-white text-xs font-semibold">
                {activeSalesObj.name} ({activeSalesObj.sales_code}) &middot; {rows.length} data
              </span>
            ) : !isSalesRole ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#00A8E8] text-white text-xs font-semibold">
                Semua Sales (All Sales) &middot; {rows.length} data
              </span>
            ) : (
              <span className="text-xs text-slate-500">{viewer?.full_name || "Memuat sales..."}</span>
            )}
          </div>

          {!isSalesRole && (
            <div className="flex items-center gap-1.5 text-xs">
              {(["ALL", "1", "2"] as const).map((reg) => (
                <button
                  key={reg}
                  type="button"
                  onClick={() => setSelectedRegional(reg)}
                  className={`px-2.5 py-1 rounded-lg border font-semibold ${
                    selectedRegional === reg
                      ? "bg-[#0B1F3A] text-white border-[#0B1F3A]"
                      : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  {reg === "ALL" ? "Semua Reg" : `Regional ${reg}`}
                </button>
              ))}
            </div>
          )}
        </div>

        {!isSalesRole && salesList.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => handleSelectSales("")}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                selectedSalesId === ""
                  ? "bg-[#00A8E8] text-white border-[#00A8E8] shadow-sm"
                  : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-sky-50 hover:border-sky-300"
              }`}
            >
              Semua Sales (All Sales)
              <span
                className={`ml-1.5 px-1.5 py-0.5 rounded-md text-[10px] ${
                  selectedSalesId === ""
                    ? "bg-white/20 text-white"
                    : "bg-white text-slate-500 border border-slate-200"
                }`}
              >
                {Object.values(salesCounts).reduce((a, b) => a + b, 0)}
              </span>
            </button>
            {visibleSalesTabs.map((s) => {
              const active = s.id === selectedSalesId;
              const cnt = salesCounts[s.id] || 0;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => handleSelectSales(s.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition ${
                    active
                      ? "bg-sky-600 text-white border-sky-600 shadow-sm"
                      : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-sky-50 hover:border-sky-300"
                  }`}
                >
                  {s.name}
                  <span className={`ml-1.5 px-1.5 py-0.5 rounded-md text-[10px] ${active ? "bg-white/20 text-white" : "bg-white text-slate-500 border border-slate-200"}`}>
                    {cnt}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* PEMILIH BESAR JENIS DATABASE (Semua / Inbound / Outbound) */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <button
          type="button"
          onClick={() => handleSwitchDbTab("ALL")}
          className={`p-4 rounded-2xl border text-left transition cursor-pointer flex items-start gap-3 ${
            quickTab === "ALL"
              ? "bg-[#0F1C2E] text-white border-[#0F1C2E] shadow-md"
              : "bg-white text-[#0F1C2E] border-slate-200 hover:border-[#00A8E8]"
          }`}
        >
          <div className={`p-2.5 rounded-xl shrink-0 ${quickTab === "ALL" ? "bg-white/10 text-[#00A8E8]" : "bg-[#F5F7FA] text-[#0F1C2E]"}`}>
            <Database className="w-5 h-5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-sm">Semua Leads</span>
              <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${quickTab === "ALL" ? "bg-[#00A8E8] text-white" : "bg-slate-100 text-slate-700"}`}>
                {dbTypeCounts.total}
              </span>
            </div>
            <p className={`text-[11px] mt-1 ${quickTab === "ALL" ? "text-slate-300" : "text-slate-500"}`}>
              Gabungan seluruh leads Inbound &amp; Outbound tahun {selectedYear === "ALL" ? "semua" : selectedYear}.
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => handleSwitchDbTab("INBOUND")}
          className={`p-4 rounded-2xl border text-left transition cursor-pointer flex items-start gap-3 ${
            quickTab === "INBOUND"
              ? "bg-[#0F1C2E] text-white border-[#0F1C2E] shadow-md"
              : "bg-white text-[#0F1C2E] border-slate-200 hover:border-[#00A8E8]"
          }`}
        >
          <div className={`p-2.5 rounded-xl shrink-0 ${quickTab === "INBOUND" ? "bg-white/10 text-[#00A8E8]" : "bg-sky-50 text-sky-600"}`}>
            <Inbox className="w-5 h-5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-sm">Database Inbound</span>
              <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${quickTab === "INBOUND" ? "bg-[#00A8E8] text-white" : "bg-sky-100 text-sky-800"}`}>
                {dbTypeCounts.inbound}
              </span>
            </div>
            <p className={`text-[11px] mt-1 ${quickTab === "INBOUND" ? "text-slate-300" : "text-slate-500"}`}>
              Ads (Google/Meta/TikTok), Web, atau leads yang menghubungi duluan.
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => handleSwitchDbTab("OUTBOUND")}
          className={`p-4 rounded-2xl border text-left transition cursor-pointer flex items-start gap-3 ${
            quickTab === "OUTBOUND"
              ? "bg-[#0F1C2E] text-white border-[#0F1C2E] shadow-md"
              : "bg-white text-[#0F1C2E] border-slate-200 hover:border-[#00A8E8]"
          }`}
        >
          <div className={`p-2.5 rounded-xl shrink-0 ${quickTab === "OUTBOUND" ? "bg-white/10 text-[#00A8E8]" : "bg-indigo-50 text-indigo-600"}`}>
            <Send className="w-5 h-5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-sm">Database Outbound</span>
              <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${quickTab === "OUTBOUND" ? "bg-[#00A8E8] text-white" : "bg-indigo-100 text-indigo-800"}`}>
                {dbTypeCounts.outbound}
              </span>
            </div>
            <p className={`text-[11px] mt-1 ${quickTab === "OUTBOUND" ? "text-slate-300" : "text-slate-500"}`}>
              Prospecting mandiri sales: Canvassing, Cold Call, Referensi.
            </p>
          </div>
        </button>
      </div>

      {canEdit && showFormModal && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[1px] flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
          onClick={() => { setShowFormModal(false); setEditingId(null); }}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-4xl max-h-[92vh] overflow-y-auto my-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sticky top-0 z-10 px-5 py-4 bg-[#0F1C2E] text-white flex items-center justify-between rounded-t-2xl">
              <h2 className="text-sm sm:text-base font-bold">
                {editingId ? "Edit Data Leads" : "Input Leads Baru"}
                {activeSalesObj ? ` — ${activeSalesObj.name}` : ""}
              </h2>
              <button
                type="button"
                onClick={() => { setShowFormModal(false); setEditingId(null); }}
                aria-label="Tutup modal"
                className="p-1.5 rounded-lg hover:bg-white/10 text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="p-5 space-y-4">

          {/* Langkah 1: Pilih Jenis Database (Inbound vs Outbound) */}
          <div className="p-3.5 rounded-xl bg-[#F5F7FA] border border-slate-200 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#0F1C2E]">
                1. Pilih Jenis Database:
              </span>
              <div className="inline-flex rounded-xl bg-white p-1 border border-slate-200 gap-1">
                <button
                  type="button"
                  onClick={() =>
                    setForm((prev) => ({
                      ...prev,
                      database_type: "INBOUND",
                      acquisition_type: "ADS",
                      sumber_lead: INBOUND_SOURCES.includes(prev.sumber_lead) ? prev.sumber_lead : "Google Ads",
                    }))
                  }
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                    form.database_type === "INBOUND"
                      ? "bg-[#0F1C2E] text-white shadow-sm"
                      : "text-slate-600 hover:bg-slate-100"
                  }`}
                >
                  Inbound (Ads / Web)
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setForm((prev) => ({
                      ...prev,
                      database_type: "OUTBOUND",
                      acquisition_type: "ORGANIC",
                      account_name: "",
                      sumber_lead: OUTBOUND_SOURCES.includes(prev.sumber_lead) ? prev.sumber_lead : "Canvassing",
                    }))
                  }
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                    form.database_type === "OUTBOUND"
                      ? "bg-indigo-600 text-white shadow-sm"
                      : "text-slate-600 hover:bg-slate-100"
                  }`}
                >
                  Outbound (Canvassing / Cold Call)
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {form.database_type === "INBOUND" ? (
                <>
                  <div>
                    <label className="block text-[11px] font-bold text-[#0F1C2E] mb-1">Tipe Akuisisi Inbound</label>
                    <select
                      value={form.acquisition_type}
                      onChange={(e) => setForm({ ...form, acquisition_type: e.target.value as "ADS" | "ORGANIC" })}
                      className="w-full px-3 py-2 rounded-xl border text-xs bg-white cursor-pointer"
                    >
                      <option value="ADS">ADS (Google / Meta / TikTok)</option>
                      <option value="ORGANIC">ORGANIC (Web Lokal / SEO / WA)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-[#0F1C2E] mb-1">Sumber Platform</label>
                    <div className="flex gap-1.5">
                      <select
                        value={form.sumber_lead}
                        onChange={(e) => setForm({ ...form, sumber_lead: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border text-xs bg-white"
                      >
                        {formSourceOptions.map((s) => (
                          <option key={s} value={s}>{s}</option>
                        ))}
                      </select>
                      <button type="button" onClick={() => setShowSrcMgr(!showSrcMgr)} className="px-2.5 py-2 rounded-xl bg-sky-100 text-[#0B1F3A] text-xs font-bold shrink-0">Kelola</button>
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-[#0F1C2E] mb-1">
                      Nama Akun {isMediaOrWebSource(form.sumber_lead) ? "(Media / Web)" : "(Opsional)"}
                    </label>
                    <input
                      type="text"
                      value={form.account_name}
                      onChange={(e) => setForm({ ...form, account_name: e.target.value })}
                      placeholder="Contoh: FJN / Web Acoid"
                      className="w-full px-3 py-2 rounded-xl border text-xs bg-white"
                    />
                  </div>
                </>
              ) : (
                <>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-bold text-[#0F1C2E] mb-1">Sumber Outbound</label>
                    <div className="flex gap-1.5">
                      <select
                        value={form.sumber_lead}
                        onChange={(e) => setForm({ ...form, sumber_lead: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border text-xs bg-white"
                      >
                        {formSourceOptions.map((s) => (
                          <option key={s} value={s}>{s}</option>
                        ))}
                      </select>
                      <button type="button" onClick={() => setShowSrcMgr(!showSrcMgr)} className="px-2.5 py-2 rounded-xl bg-sky-100 text-[#0B1F3A] text-xs font-bold shrink-0">Kelola</button>
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-[#0F1C2E] mb-1">Keterangan Sumber (Opsional)</label>
                    <input
                      type="text"
                      value={form.account_name}
                      onChange={(e) => setForm({ ...form, account_name: e.target.value })}
                      placeholder="Contoh: Area Sudirman / Referensi Pak Budi"
                      className="w-full px-3 py-2 rounded-xl border text-xs bg-white"
                    />
                  </div>
                </>
              )}
              <div>
                <label className="block text-[11px] font-bold text-[#0F1C2E] mb-1">Jadwal FU &amp; Target Closing</label>
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    type="date"
                    title="Jadwal Follow-Up Berikutnya"
                    value={form.next_followup_date}
                    onChange={(e) => setForm({ ...form, next_followup_date: e.target.value })}
                    className="px-2 py-2 rounded-xl border text-[11px] bg-white"
                  />
                  <input
                    type="month"
                    title="Target Bulan Closing"
                    value={form.target_closing_month}
                    onChange={(e) => setForm({ ...form, target_closing_month: e.target.value })}
                    className="px-2 py-2 rounded-xl border text-[11px] bg-white"
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <input type="date" required value={form.tanggal_masuk} onChange={(e) => setForm({ ...form, tanggal_masuk: e.target.value })} className="px-3 py-2 rounded-xl border text-xs" />
            <input type="time" required value={form.waktu} onChange={(e) => setForm({ ...form, waktu: e.target.value })} className="px-3 py-2 rounded-xl border text-xs" />
            <input type="text" required placeholder="Nama Prospek" value={form.nama} onChange={(e) => setForm({ ...form, nama: e.target.value })} className="px-3 py-2 rounded-xl border text-xs" />
            <input type="text" required placeholder="Instansi" value={form.instansi} onChange={(e) => setForm({ ...form, instansi: e.target.value })} className="px-3 py-2 rounded-xl border text-xs" />
            <input type="text" required placeholder="No. Wha" value={form.no_wha} onChange={(e) => setForm({ ...form, no_wha: e.target.value })} className="px-3 py-2 rounded-xl border text-xs" />
            <select value={form.minat} onChange={(e) => setForm({ ...form, minat: e.target.value as "Beli" | "Sewa" })} className="px-3 py-2 rounded-xl border text-xs bg-white">
              <option value="Beli">Beli</option><option value="Sewa">Sewa</option>
            </select>
            <select value={form.prospektif} onChange={(e) => setForm({ ...form, prospektif: e.target.value as "Prospek" | "Non Prospek" })} className="px-3 py-2 rounded-xl border text-xs bg-white">
              <option value="Prospek">Prospek</option><option value="Non Prospek">Non Prospek</option>
            </select>
            <select value={form.kualifikasi} onChange={(e) => setForm({ ...form, kualifikasi: e.target.value as "COLD" | "WARM" | "HOT" })} className="px-3 py-2 rounded-xl border text-xs bg-white font-bold">
              <option value="COLD">COLD</option><option value="WARM">WARM</option><option value="HOT">HOT</option>
            </select>
            <select value={form.nurturing} onChange={(e) => setForm({ ...form, nurturing: e.target.value as SalesPipeline["nurturing"] })} className="px-3 py-2 rounded-xl border text-xs bg-white font-semibold">
              <option value="Edukasi">Edukasi</option><option value="Kirim Penawaran">Kirim Penawaran</option><option value="Penawaran Final">Penawaran Final</option><option value="Follow Up">Follow Up</option><option value="Closing">Closing</option>
            </select>
            <input type="text" required placeholder="Pain Poin" value={form.pain_poin} onChange={(e) => setForm({ ...form, pain_poin: e.target.value })} className="px-3 py-2 rounded-xl border text-xs sm:col-span-2" />
            <input
              type="text"
              value={form.blocking_reason}
              onChange={(e) => setForm({ ...form, blocking_reason: e.target.value })}
              placeholder="Alasan Belum Closing (opsional)"
              className="px-3 py-2 rounded-xl border text-xs bg-white"
            />
          </div>

          {form.nurturing === "Closing" && (
            <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-emerald-900 mb-1">Kategori Transaksi Closing</label>
                <select value={form.closing_category} onChange={(e) => setForm({ ...form, closing_category: e.target.value as TransactionCategory })} className="w-full px-3 py-2 rounded-xl border bg-white text-xs">
                  <option value="JUAL_BARU">Jual Baru</option><option value="JUAL_REKONDISI">Jual Rekondisi</option><option value="EX_KANTOR">Ex Kantor</option><option value="SEWA_BW">Sewa BW</option><option value="SEWA_COLOUR">Sewa Colour</option><option value="JUAL_HIGHSPEED">Jual Highspeed</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-emerald-900 mb-1">Jumlah Unit Closing</label>
                <NumericInput min={1} value={form.closing_unit} onValueChange={(v) => setForm({ ...form, closing_unit: v })} className="w-full px-3 py-2 rounded-xl border bg-white text-xs font-bold tabular-nums" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-emerald-900 mb-1">Upload Bukti Transaksi (Foto/PDF)</label>
                <input type="file" accept="image/*,.pdf" onChange={handleFileUpload} className="w-full text-xs" />
                {uploading && <span className="text-[11px] text-emerald-700">Mengunggah...</span>}
                {form.proof_url && <a href={form.proof_url} target="_blank" rel="noreferrer" className="text-[11px] underline text-emerald-800">Bukti terunggah</a>}
              </div>
            </div>
          )}

          {showSrcMgr && (
            <div className="p-4 rounded-xl bg-[#F4F8FC] border space-y-2">
              <div className="flex gap-2">
                <input type="text" value={newSrc} onChange={(e) => setNewSrc(e.target.value)} placeholder="Tambah Sumber Lead baru..." className="flex-1 px-3 py-1.5 rounded-lg border text-xs bg-white" />
                <button type="button" onClick={addSource} className="px-3 py-1.5 rounded-lg bg-[#0B1F3A] text-white text-xs font-semibold">+ Tambah</button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {sources.map((s) => (
                  <span key={s.id} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white border text-xs">
                    {s.name}
                    <button type="button" onClick={() => deleteSource(s.id)} className="text-rose-600 font-bold">&times;</button>
                  </span>
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => { setShowFormModal(false); setEditingId(null); setForm(emptyForm); }}
              className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-xl bg-[#0F1C2E] hover:bg-[#173252] text-white text-xs font-bold cursor-pointer"
            >
              {editingId ? "Simpan Edit Pipeline" : "Simpan Pipeline"}
            </button>
          </div>
            </form>
          </div>
        </div>
      )}

      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
        {closingToast && (
          <div
            role="alert"
            className={`rounded-xl border px-4 py-3 text-xs font-semibold flex flex-wrap items-center justify-between gap-2 ${
              closingToast.type === "success"
                ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                : "border-rose-200 bg-rose-50 text-rose-800"
            }`}
          >
            <div className="flex flex-wrap items-center gap-2">
              <span>{closingToast.message}</span>
              {closingToast.type === "success" && (
                <Link
                  href="/closing-mesin"
                  className="inline-flex items-center px-2.5 py-1 rounded-lg bg-emerald-700 text-white text-[11px] font-bold hover:bg-emerald-800"
                >
                  Buka Data Closing →
                </Link>
              )}
            </div>
            <button
              type="button"
              onClick={() => setClosingToast(null)}
              className="text-slate-500 hover:text-slate-800 font-bold cursor-pointer"
            >
              &times;
            </button>
          </div>
        )}
        {/* BAR AKSI UTAMA + KONTROL TAHUN, ACCORDION & TOGGLE FILTER COLLAPSIBLE */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            {canEdit && (
              <>
                <button
                  type="button"
                  onClick={openNewLeadModal}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0F1C2E] hover:bg-[#173252] text-white text-xs font-bold shadow-sm cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5 text-[#00A8E8]" />
                  Tambah Data
                </button>
                <label className="px-3.5 py-2 rounded-xl bg-sky-50 border border-sky-200 text-[#0F1C2E] text-xs font-semibold cursor-pointer hover:bg-sky-100">
                  Import Excel / CSV{!isSalesRole && activeSalesObj ? ` (${activeSalesObj.name})` : ""}
                  <input type="file" accept=".xlsx,.xls,.csv" onChange={handleExcelImport} className="hidden" />
                </label>
                <button
                  type="button"
                  onClick={selectedIds.size > 0 ? handleBulkDeleteSelected : handleClearAllData}
                  disabled={deletingAll || rows.length === 0}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {deletingAll
                    ? "Menghapus..."
                    : selectedIds.size > 0
                      ? `Hapus Terpilih (${selectedIds.size})`
                      : "Hapus Data"}
                </button>
              </>
            )}
            <span className="text-xs text-slate-500">
              {loadingRows
                ? "Memuat data pipeline..."
                : (
                  <>
                    Menampilkan <b className="text-[#0B1F3A]">{filtered.length}</b> dari <b>{rows.length}</b> data
                    {activeSalesObj ? <> milik <b className="text-sky-700">{activeSalesObj.name}</b></> : null}
                  </>
                )}
            </span>
            {importMsg && <span className="text-xs font-semibold text-sky-700">{importMsg}</span>}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(() => {
              const activeFilterCount = [
                search.trim() !== "",
                filterSumber !== "ALL",
                filterMinat !== "ALL",
                filterProsp !== "ALL",
                filterKual !== "ALL",
                filterNurt !== "ALL",
                filterStart !== "",
                filterEnd !== "",
                sortBy !== "date_desc",
              ].filter(Boolean).length;
              return (
                <button
                  type="button"
                  onClick={() => setShowFilters((v) => !v)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold transition cursor-pointer ${
                    showFilters || activeFilterCount > 0
                      ? "bg-sky-50 border-[#00A8E8] text-[#0F1C2E]"
                      : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  <Filter className="w-3.5 h-3.5 text-[#00A8E8]" />
                  <span>Filter &amp; Pencarian</span>
                  {activeFilterCount > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full bg-[#0F1C2E] text-white text-[10px] font-bold">
                      {activeFilterCount}
                    </span>
                  )}
                  {showFilters ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                </button>
              );
            })()}
            <select
              value={selectedYear}
              onChange={(e) => setSelectedYear(e.target.value)}
              aria-label="Filter Tahun"
              className="px-3 py-1.5 rounded-xl border border-slate-300 text-xs font-bold text-[#0F1C2E] bg-white cursor-pointer"
            >
              <option value="ALL">Semua Tahun</option>
              {availableYears.map((y) => (
                <option key={y} value={y}>Tahun {y}</option>
              ))}
            </select>
            <button
              type="button"
              onClick={expandAllMonths}
              className="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
            >
              Buka Semua
            </button>
            <button
              type="button"
              onClick={collapseAllMonths}
              className="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
            >
              Tutup Semua
            </button>
          </div>
        </div>

        {/* PANEL FILTER & PENCARIAN COLLAPSIBLE (DEFAULT TERTUTUP) */}
        {showFilters && (
          <div className="p-4 rounded-xl bg-[#F5F7FA] border border-slate-200 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-12 gap-3">
              <div className="md:col-span-4 min-w-0">
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">Cari Nama / Instansi / WA / Pain Poin</label>
                <input type="text" value={search} onChange={(e) => setSearch(e.target.value)} placeholder={`Cari di leads ${activeSalesObj?.name || "sales ini"}...`} className="w-full px-3 py-2 rounded-xl border text-xs bg-white" />
              </div>
              <div className="md:col-span-2 min-w-0">
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">Sumber Lead</label>
                <select value={filterSumber} onChange={(e) => setFilterSumber(e.target.value)} className="w-full px-2.5 py-2 rounded-xl border text-xs bg-white">
                  <option value="ALL">Semua Sumber ({rows.length})</option>
                  {salesSpecificSources.map((s) => (
                    <option key={s} value={s}>{s} ({sumberCounts[s] || 0})</option>
                  ))}
                </select>
              </div>
              <div className="md:col-span-2 min-w-0">
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">Minat</label>
                <select value={filterMinat} onChange={(e) => setFilterMinat(e.target.value)} className="w-full px-2.5 py-2 rounded-xl border text-xs bg-white">
                  <option value="ALL">Semua ({rows.length})</option>
                  <option value="Beli">Beli ({minatCounts["Beli"] || 0})</option>
                  <option value="Sewa">Sewa ({minatCounts["Sewa"] || 0})</option>
                </select>
              </div>
              <div className="md:col-span-2 min-w-0">
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">Prospektif</label>
                <select value={filterProsp} onChange={(e) => setFilterProsp(e.target.value)} className="w-full px-2.5 py-2 rounded-xl border text-xs bg-white">
                  <option value="ALL">Semua ({rows.length})</option>
                  <option value="Prospek">Prospek ({prospCounts["Prospek"] || 0})</option>
                  <option value="Non Prospek">Non Prospek ({prospCounts["Non Prospek"] || 0})</option>
                </select>
              </div>
              <div className="md:col-span-2 min-w-0">
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">Kualifikasi</label>
                <select value={filterKual} onChange={(e) => setFilterKual(e.target.value)} className="w-full px-2.5 py-2 rounded-xl border text-xs bg-white">
                  <option value="ALL">Semua ({rows.length})</option>
                  <option value="HOT">HOT ({kualCounts["HOT"] || 0})</option>
                  <option value="WARM">WARM ({kualCounts["WARM"] || 0})</option>
                  <option value="COLD">COLD ({kualCounts["COLD"] || 0})</option>
                </select>
              </div>

              <div className="md:col-span-3 min-w-0">
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">Nurturing</label>
                <select value={filterNurt} onChange={(e) => setFilterNurt(e.target.value)} className="w-full px-2.5 py-2 rounded-xl border text-xs bg-white">
                  <option value="ALL">Semua ({rows.length})</option>
                  <option value="Edukasi">Edukasi ({nurtCounts["Edukasi"] || 0})</option>
                  <option value="Kirim Penawaran">Kirim Penawaran ({nurtCounts["Kirim Penawaran"] || 0})</option>
                  <option value="Penawaran Final">Penawaran Final ({nurtCounts["Penawaran Final"] || 0})</option>
                  <option value="Follow Up">Follow Up ({nurtCounts["Follow Up"] || 0})</option>
                  <option value="Closing">Closing ({nurtCounts["Closing"] || 0})</option>
                </select>
              </div>
              <div className="md:col-span-3 min-w-0">
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">Dari Tanggal</label>
                <input type="date" value={filterStart} onChange={(e) => setFilterStart(e.target.value)} className="w-full px-2.5 py-2 rounded-xl border text-xs bg-white" />
              </div>
              <div className="md:col-span-3 min-w-0">
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">Sampai Tanggal</label>
                <input type="date" value={filterEnd} onChange={(e) => setFilterEnd(e.target.value)} className="w-full px-2.5 py-2 rounded-xl border text-xs bg-white" />
              </div>
              <div className="md:col-span-3 min-w-0">
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">Urutkan</label>
                <select value={sortBy} onChange={(e) => setSortBy(e.target.value as "date_desc" | "date_asc" | "name_asc")} className="w-full px-2.5 py-2 rounded-xl border text-xs bg-white">
                  <option value="date_desc">Tanggal Terbaru</option>
                  <option value="date_asc">Tanggal Terlama</option>
                  <option value="name_asc">Nama (A - Z)</option>
                </select>
              </div>
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={resetSubFilters}
                className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                Reset Filter {activeSalesObj ? activeSalesObj.name : ""}
              </button>
            </div>
          </div>
        )}

        {/* ACCORDION PER BULAN (JANUARI S/D DESEMBER — DEFAULT TERTUTUP) */}
        <div className="space-y-2.5">
          {loadingRows ? (
            <div className="rounded-xl border border-slate-200 p-8 text-center text-xs text-slate-400">
              Memuat data leads &amp; pipeline...
            </div>
          ) : (
            monthlyGroups.map((group) => {
              const isOpen = openMonths.has(group.monthIdx);
              const yearLabel = selectedYear === "ALL" ? "" : ` ${selectedYear}`;
              return (
                <div
                  key={group.monthIdx}
                  className="rounded-xl border border-slate-200 overflow-hidden bg-white"
                >
                  <button
                    type="button"
                    onClick={() => toggleMonth(group.monthIdx)}
                    className={`w-full px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-left transition cursor-pointer ${
                      isOpen
                        ? "bg-[#0F1C2E] text-white"
                        : "bg-[#F5F7FA] hover:bg-slate-100 text-[#0F1C2E]"
                    }`}
                  >
                    <div className="flex items-center gap-2 font-bold text-sm">
                      {isOpen ? (
                        <ChevronDown className="w-4 h-4 text-[#00A8E8] shrink-0" />
                      ) : (
                        <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                      )}
                      <span>
                        {group.monthName}
                        {yearLabel}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
                      <span
                        className={`px-2.5 py-0.5 rounded-full ${
                          isOpen ? "bg-white/15 text-white" : "bg-white border border-slate-200 text-slate-700"
                        }`}
                      >
                        Total Leads: {group.total}
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded-full ${
                          isOpen ? "bg-sky-500/25 text-sky-100" : "bg-sky-50 border border-sky-200 text-sky-800"
                        }`}
                      >
                        Prospek: {group.prospek}
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded-full ${
                          isOpen ? "bg-amber-500/25 text-amber-100" : "bg-amber-50 border border-amber-200 text-amber-800"
                        }`}
                      >
                        Hot: {group.hot}
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded-full ${
                          isOpen ? "bg-emerald-500/30 text-emerald-100" : "bg-emerald-50 border border-emerald-200 text-emerald-800"
                        }`}
                      >
                        Closing: {group.closing}
                      </span>
                    </div>
                  </button>

                  {isOpen && (
                    <div className="overflow-x-auto border-t border-slate-200">
                      <table className="w-full text-xs text-left whitespace-nowrap">
                        <thead className="bg-slate-100 text-[#0F1C2E] border-b border-slate-200">
                          <tr>
                            {canEdit && (
                              <th className="p-2.5 w-9 text-center">
                                <input
                                  type="checkbox"
                                  aria-label={`Pilih semua leads ${group.monthName}`}
                                  checked={
                                    group.items.length > 0 &&
                                    group.items.every((item) => selectedIds.has(item.id))
                                  }
                                  onChange={() => toggleSelectMonthRows(group.items)}
                                  className="w-3.5 h-3.5 rounded accent-[#0F1C2E] cursor-pointer"
                                />
                              </th>
                            )}
                            <th className="p-2.5">No</th>
                            <th className="p-2.5">Tanggal</th>
                            <th className="p-2.5">Nama &amp; Instansi</th>
                            <th className="p-2.5">No. Wha</th>
                            <th className="p-2.5">Sumber &amp; Tipe</th>
                            <th className="p-2.5">Minat</th>
                            <th className="p-2.5">Readiness</th>
                            <th className="p-2.5">Posisi / Nurturing</th>
                            <th className="p-2.5">Pain Poin &amp; Alasan Belum Closing</th>
                            <th className="p-2.5 text-center min-w-[240px]">Aksi</th>
                          </tr>
                        </thead>
                        <tbody>
                          {group.items.length === 0 ? (
                            <tr>
                              <td colSpan={canEdit ? 11 : 10} className="p-6 text-center text-slate-400">
                                Belum ada data leads pada bulan {group.monthName}{yearLabel}.
                              </td>
                            </tr>
                          ) : (
                            group.items.map((r, i) => {
                              const rBadge = getReadinessBadge(r.readiness_score);
                              const isChecked = selectedIds.has(r.id);
                              return (
                                <tr
                                  key={r.id}
                                  className={`border-b ${
                                    isChecked
                                      ? "bg-sky-50/80"
                                      : r.kualifikasi === "HOT" && r.nurturing === "Penawaran Final"
                                        ? "bg-emerald-100"
                                        : "hover:bg-slate-50/70"
                                  } align-top`}
                                >
                                  {canEdit && (
                                    <td className="p-2 text-center">
                                      <input
                                        type="checkbox"
                                        aria-label={`Pilih ${r.nama}`}
                                        checked={isChecked}
                                        onChange={() => toggleSelectRow(r.id)}
                                        className="w-3.5 h-3.5 rounded accent-[#0F1C2E] cursor-pointer mt-0.5"
                                      />
                                    </td>
                                  )}
                                  <td className="p-2">{i + 1}</td>
                                  <td className="p-2 tabular-nums">
                                    <div className="font-semibold">{r.tanggal_masuk}</div>
                                    <div className="text-[10px] text-slate-500">{r.waktu}</div>
                                  </td>
                                  <td className="p-2">
                                    <div className="font-bold text-[#0F1C2E]">{r.nama}</div>
                                    <div className="text-[11px] text-slate-600">{r.instansi}</div>
                                  </td>
                                  <td className="p-2 font-mono">{r.no_wha}</td>
                                  <td className="p-2">
                                    <div className="font-semibold">
                                      {r.sumber_lead}
                                      {r.account_name ? ` (${r.account_name})` : ""}
                                    </div>
                                    <div className="flex items-center gap-1 mt-0.5">
                                      <span
                                        className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                          r.database_type === "OUTBOUND"
                                            ? "bg-indigo-100 text-indigo-800"
                                            : "bg-sky-100 text-sky-900"
                                        }`}
                                      >
                                        {r.database_type || "INBOUND"}
                                      </span>
                                      <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-semibold">
                                        {r.acquisition_type || "ORGANIC"}
                                      </span>
                                    </div>
                                  </td>
                                  <td className="p-2">{r.minat}</td>
                                  <td className="p-2">
                                    <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${rBadge.cls}`}>
                                      {rBadge.label}
                                    </span>
                                    <div className="text-[10px] text-slate-500 mt-0.5">
                                      {r.prospektif} • {r.kualifikasi}
                                    </div>
                                  </td>
                                  <td className="p-2">
                                    <div className="font-semibold">
                                      {r.nurturing}
                                      {r.nurturing === "Closing" && r.closing_unit ? ` (${r.closing_unit} unit)` : ""}
                                    </div>
                                    {r.next_followup_date && (
                                      <div className="text-[10px] text-sky-700 font-semibold">
                                        Next FU: {r.next_followup_date}
                                      </div>
                                    )}
                                  </td>
                                  <td className="p-2 min-w-[220px] max-w-[300px] whitespace-normal break-words leading-relaxed">
                                    <div>{r.pain_poin}</div>
                                    {r.blocking_reason && (
                                      <div className="mt-1 text-[11px] font-semibold text-rose-700">
                                        Kendala: {r.blocking_reason}
                                      </div>
                                    )}
                                  </td>
                                  <td className="p-2 text-center min-w-[240px] whitespace-nowrap">
                                    <div className="inline-flex items-center justify-center gap-1">
                                      <button
                                        type="button"
                                        onClick={() => setActivityLead(r)}
                                        className="px-2 py-1 rounded bg-[#0F1C2E] text-white font-semibold hover:bg-[#192F4D] cursor-pointer"
                                      >
                                        Activity
                                      </button>
                                      {canEdit && r.nurturing !== "Closing" && (
                                        <button
                                          type="button"
                                          onClick={async () => {
                                            if (
                                              !window.confirm(
                                                `Pindahkan "${r.nama}" (${r.instansi}) ke Data Closing bulan ini?`
                                              )
                                            )
                                              return;
                                            setClosingToast(null);
                                            const cat: TransactionCategory =
                                              r.minat === "Sewa" ? "SEWA_BW" : "JUAL_BARU";
                                            try {
                                              const res = await fetch("/api/pipeline", {
                                                method: "PATCH",
                                                headers: { "Content-Type": "application/json" },
                                                body: JSON.stringify({
                                                  id: r.id,
                                                  nurturing: "Closing",
                                                  closing_category: cat,
                                                  closing_unit: 1,
                                                }),
                                              });
                                              const json = await res.json().catch(() => ({}));
                                              if (res.ok) {
                                                const soNo = json.closing?.so_number || "";
                                                setClosingToast({
                                                  type: "success",
                                                  message: soNo
                                                    ? `Berhasil dipindahkan ke Data Closing (${soNo}) untuk "${r.nama}".`
                                                    : `Berhasil dipindahkan ke Data Closing untuk "${r.nama}".`,
                                                  soNumber: soNo,
                                                });
                                                await fetchPipelineForSales(selectedSalesId || undefined, true, true);
                                              } else {
                                                setClosingToast({
                                                  type: "error",
                                                  message: json.error || "Gagal memindahkan ke Data Closing.",
                                                });
                                              }
                                            } catch {
                                              setClosingToast({
                                                type: "error",
                                                message: "Kesalahan jaringan saat memindahkan ke Data Closing.",
                                              });
                                            }
                                          }}
                                          className="px-2 py-1 rounded bg-emerald-600 text-white font-semibold hover:bg-emerald-700 cursor-pointer"
                                          title="Otomatis masuk ke Data Closing Mesin bulan ini"
                                        >
                                          Closing
                                        </button>
                                      )}
                                      {canEdit && (
                                        <>
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setEditingId(r.id);
                                              setForm({
                                                ...emptyForm,
                                                ...r,
                                                database_type: r.database_type || "INBOUND",
                                                acquisition_type: r.acquisition_type || "ORGANIC",
                                                account_name: r.account_name || "",
                                                target_closing_month:
                                                  r.target_closing_month || new Date().toISOString().slice(0, 7),
                                                next_followup_date: r.next_followup_date || "",
                                                blocking_reason: r.blocking_reason || "",
                                                closing_category: (r.closing_category || "JUAL_BARU") as TransactionCategory,
                                                closing_unit: r.closing_unit || 1,
                                                proof_url: r.proof_url || "",
                                              });
                                              setShowFormModal(true);
                                            }}
                                            className="px-2 py-1 rounded bg-sky-50 text-[#0B1F3A] font-semibold cursor-pointer"
                                          >
                                            Edit
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => handleDelete(r.id)}
                                            className="px-2 py-1 rounded bg-rose-50 text-rose-700 font-semibold cursor-pointer"
                                          >
                                            Hapus
                                          </button>
                                        </>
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
                  )}
                </div>
              );
            })
          )}
        </div>

        <PipelineActivityDrawer
          lead={activityLead}
          canEdit={canEdit}
          onClose={() => setActivityLead(null)}
          onUpdated={() => fetchPipelineForSales(selectedSalesId || undefined, false, true)}
        />
      </div>
    </div>
  );
}
