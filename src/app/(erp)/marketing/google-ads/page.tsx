"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { TablePaginationBar } from "@/components/ui/TablePagination";
import { useTablePagination } from "@/hooks/useTablePagination";
import {
  BarChart3,
  Plus,
  Upload,
  X,
  Calendar,
  Wallet,
  MapPin,
  MousePointerClick,
  Coins,
  Eye,
} from "lucide-react";
import {
  ResponsiveContainer,
  ComposedChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  AreaChart,
  Area,
} from "recharts";

interface SalesOption {
  id: string;
  name: string;
  sales_code: string;
}

interface GoogleAdRow {
  id: string;
  ad_date: string;
  campaign_name: string;
  sales_id: string | null;
  sales_name: string;
  marketing_user_id: string | null;
  marketing_name: string;
  daily_budget: number;
  remaining_budget: number;
  ad_locations: string | null;
  impressions: number;
  clicks: number;
  cost: number;
  cpc: number;
  status: "AKTIF" | "TERBATAS" | "PAUSED";
  notes: string | null;
}

interface DailyTrendPoint {
  date: string;
  label: string;
  impressions: number;
  clicks: number;
  cost: number;
  cpc: number;
}

interface ParsedImportRow {
  ad_date: string;
  campaign_name: string;
  daily_budget: number;
  remaining_budget: number;
  ad_locations: string;
  impressions: number;
  clicks: number;
  cost: number;
  cpc: number;
  status: "AKTIF" | "TERBATAS" | "PAUSED";
}

function getCurrentYm() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function formatRp(val: number): string {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(Number(val || 0));
}

function parseNumericCell(raw: unknown): number {
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : 0;
  let s = String(raw ?? "").trim();
  if (!s || s === "--" || s === "-") return 0;
  s = s.replace(/rp|idr|\s/gi, "");
  // Jika ada titik ribuan + koma desimal (format ID) misal 150.000,50
  if (/\d\.\d{3}/.test(s) && s.includes(",")) {
    s = s.replace(/\./g, "").replace(",", ".");
  } else if (/\d,\d{3}/.test(s) && s.includes(".")) {
    // Format EN: 150,000.50
    s = s.replace(/,/g, "");
  } else if (/^\d{1,3}(\.\d{3})+$/.test(s)) {
    s = s.replace(/\./g, "");
  } else if (/^\d{1,3}(,\d{3})+$/.test(s)) {
    s = s.replace(/,/g, "");
  } else {
    s = s.replace(",", ".");
  }
  const n = Number(s.replace(/[^\d.-]/g, ""));
  return Number.isFinite(n) ? Math.max(0, n) : 0;
}

function parseDateCell(raw: unknown, fallbackIso: string): string {
  if (typeof raw === "number" && raw > 20000 && raw < 80000) {
    const dt = new Date(Date.UTC(1899, 11, 30) + raw * 86400000);
    if (!Number.isNaN(dt.getTime())) return dt.toISOString().slice(0, 10);
  }
  const s = String(raw ?? "").trim();
  if (!s) return fallbackIso;
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const dmy = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (dmy) {
    return `${dmy[3]}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}`;
  }
  const parsed = new Date(s);
  if (!Number.isNaN(parsed.getTime())) return parsed.toISOString().slice(0, 10);
  return fallbackIso;
}

export default function MarketingGoogleAdsPage() {
  const [viewer, setViewer] = useState<{ id: string; role: string; full_name: string; isReadOnly: boolean } | null>(null);
  const [salesOptions, setSalesOptions] = useState<SalesOption[]>([]);
  const [rows, setRows] = useState<GoogleAdRow[]>([]);
  const pagination = useTablePagination(rows, 20);
  const [dailyTrend, setDailyTrend] = useState<DailyTrendPoint[]>([]);
  const [summary, setSummary] = useState({
    latestDailyBudget: 0,
    latestRemainingBudget: 0,
    latestLocations: "",
    latestStatus: "AKTIF",
    totalImpressions: 0,
    totalClicks: 0,
    totalCost: 0,
    avgCpc: 0,
  });

  const [period, setPeriod] = useState(getCurrentYm);
  const [salesFilter, setSalesFilter] = useState("ALL");
  const [chartTab, setChartTab] = useState<"IMPR_CLICKS" | "CPC">("IMPR_CLICKS");

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const todayIso = new Date().toISOString().slice(0, 10);
  const [form, setForm] = useState({
    ad_date: todayIso,
    sales_id: "",
    campaign_name: "Kampanye Utama",
    daily_budget: 0,
    remaining_budget: 0,
    ad_locations: "",
    impressions: 0,
    clicks: 0,
    cost: 0,
    cpc: 0,
    status: "AKTIF" as "AKTIF" | "TERBATAS" | "PAUSED",
    notes: "",
  });

  // Upload Excel/CSV Google Ads state
  const [showImport, setShowImport] = useState(false);
  const [parsedImportRows, setParsedImportRows] = useState<ParsedImportRow[]>([]);
  const [importFilename, setImportFilename] = useState("");
  const [importDefaults, setImportDefaults] = useState({
    sales_id: "",
    remaining_budget: 0,
    ad_locations: "",
  });
  const [importing, setImporting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  async function loadAll() {
    setLoading(true);
    setErrorMsg("");
    try {
      const qs = new URLSearchParams();
      if (period) qs.set("period", period);
      if (salesFilter !== "ALL") qs.set("salesId", salesFilter);
      const res = await fetch(`/api/marketing/google-ads?${qs.toString()}`);
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error || "Gagal memuat data performa Google Ads.");
      } else {
        setViewer(json.viewer || null);
        setSalesOptions(json.salesOptions || []);
        setRows(json.rows || []);
        setDailyTrend(json.dailyTrend || []);
        if (json.summary) setSummary(json.summary);
      }
    } catch {
      setErrorMsg("Koneksi terganggu saat memuat data iklan Google Ads.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [period, salesFilter]);

  const isReadOnly = Boolean(viewer?.isReadOnly);

  const locationBadges = useMemo(() => {
    return String(summary.latestLocations || "")
      .split(/[,;|]/)
      .map((s) => s.trim())
      .filter(Boolean);
  }, [summary.latestLocations]);

  const remainingTone = useMemo(() => {
    const rem = summary.latestRemainingBudget;
    const daily = summary.latestDailyBudget;
    if (rem <= 0) return { border: "border-rose-200", text: "text-rose-700", label: "Budget Habis" };
    if (daily > 0 && rem < daily) return { border: "border-rose-200", text: "text-rose-700", label: "Menipis (< 1 hari)" };
    if (daily > 0 && rem < daily * 3) return { border: "border-amber-200", text: "text-amber-700", label: "Perlu Top-Up Segera" };
    return { border: "border-emerald-200", text: "text-emerald-800", label: "Budget Aman" };
  }, [summary.latestRemainingBudget, summary.latestDailyBudget]);

  const previewAutoCpc =
    form.cpc > 0 ? form.cpc : form.clicks > 0 && form.cost > 0 ? Math.round(form.cost / form.clicks) : 0;

  function resetForm() {
    setEditingId(null);
    setForm({
      ad_date: todayIso,
      sales_id: "",
      campaign_name: "Kampanye Utama",
      daily_budget: summary.latestDailyBudget || 0,
      remaining_budget: summary.latestRemainingBudget || 0,
      ad_locations: summary.latestLocations || "",
      impressions: 0,
      clicks: 0,
      cost: 0,
      cpc: 0,
      status: "AKTIF",
      notes: "",
    });
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setStatusMsg("");
    setErrorMsg("");
    try {
      const method = editingId ? "PATCH" : "POST";
      const body = editingId ? { id: editingId, ...form } : form;
      const res = await fetch("/api/marketing/google-ads", {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (res.ok) {
        setStatusMsg(editingId ? "Data iklan berhasil diperbarui." : "Data performa Google Ads berhasil disimpan.");
        resetForm();
        setShowForm(false);
        loadAll();
      } else {
        setErrorMsg(json.error || "Gagal menyimpan data iklan.");
      }
    } catch {
      setErrorMsg("Kesalahan jaringan saat menyimpan data iklan.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(row: GoogleAdRow) {
    if (!window.confirm(`Hapus data iklan "${row.campaign_name}" tanggal ${row.ad_date}?`)) return;
    const res = await fetch(`/api/marketing/google-ads?id=${encodeURIComponent(row.id)}`, { method: "DELETE" });
    const json = await res.json().catch(() => ({}));
    if (res.ok) {
      setStatusMsg("Data iklan berhasil dihapus.");
      loadAll();
    } else {
      setErrorMsg(json.error || "Gagal menghapus data iklan.");
    }
  }

  async function handleParseGoogleAdsFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg("");
    setStatusMsg("");
    setImportFilename(file.name);

    try {
      const XLSX = await import("xlsx");
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: "array" });
      const sheet = wb.Sheets[wb.SheetNames[0]];
      const grid = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: "" });

      // Cari baris header tabel (export Google Ads sering punya 1-2 baris metadata di atasnya)
      let headerIdx = -1;
      for (let r = 0; r < Math.min(grid.length, 10); r++) {
        const rowCells = (grid[r] || []).map((c) => String(c ?? "").trim().toLowerCase());
        const matchScore = rowCells.filter((c) =>
          /^(day|date|tanggal|hari|campaign|kampanye|impr\.?|impressions|tayangan|impresi|clicks|klik|cost|biaya|avg\.?\s*cpc|cpc|bpk rata-rata|budget|daily budget|anggaran|budget harian)$/.test(
            c
          )
        ).length;
        if (matchScore >= 2) {
          headerIdx = r;
          break;
        }
      }

      if (headerIdx === -1) {
        setErrorMsg("Header kolom Google Ads tidak dikenali. Pastikan file memiliki kolom seperti Day/Tanggal, Campaign, Impr., Clicks, Cost.");
        setParsedImportRows([]);
        return;
      }

      const headers = (grid[headerIdx] || []).map((c) => String(c ?? "").trim().toLowerCase());
      const findCol = (patterns: RegExp[]) =>
        headers.findIndex((h) => patterns.some((re) => re.test(h)));

      const idxDate = findCol([/^day$/, /^date$/, /^tanggal$/, /^hari$/]);
      const idxCampaign = findCol([/^campaign$/, /^kampanye$/, /^nama kampanye$/]);
      const idxBudget = findCol([/^budget$/, /^daily budget$/, /^anggaran$/, /^budget harian$/]);
      const idxRemaining = findCol([/^remaining budget$/, /^sisa budget$/]);
      const idxLocation = findCol([/^location$/, /^targeted location$/, /^lokasi$/, /^lokasi iklan$/]);
      const idxImpr = findCol([/^impr\.?$/, /^impressions$/, /^tayangan$/, /^impresi$/]);
      const idxClicks = findCol([/^clicks$/, /^klik$/]);
      const idxCost = findCol([/^cost$/, /^biaya$/]);
      const idxCpc = findCol([/^avg\.?\s*cpc$/, /^cpc$/, /^bpk rata-rata$/]);

      const parsed: ParsedImportRow[] = [];
      for (let r = headerIdx + 1; r < grid.length; r++) {
        const row = grid[r] || [];
        const nonEmpty = row.some((c) => String(c ?? "").trim() !== "");
        if (!nonEmpty) continue;

        const firstCell = String(row[0] ?? "").trim().toLowerCase();
        if (firstCell.startsWith("total") || firstCell.startsWith("jumlah")) continue;

        const impressions = idxImpr >= 0 ? Math.round(parseNumericCell(row[idxImpr])) : 0;
        const clicks = idxClicks >= 0 ? Math.round(parseNumericCell(row[idxClicks])) : 0;
        const cost = idxCost >= 0 ? Math.round(parseNumericCell(row[idxCost])) : 0;
        const rawCpc = idxCpc >= 0 ? Math.round(parseNumericCell(row[idxCpc])) : 0;
        const cpc = rawCpc > 0 ? rawCpc : clicks > 0 && cost > 0 ? Math.round(cost / clicks) : 0;
        const dailyBudget = idxBudget >= 0 ? Math.round(parseNumericCell(row[idxBudget])) : 0;
        const remainingBudget = idxRemaining >= 0 ? Math.round(parseNumericCell(row[idxRemaining])) : 0;
        const campaignName =
          idxCampaign >= 0 && String(row[idxCampaign] ?? "").trim()
            ? String(row[idxCampaign]).trim()
            : "Kampanye Google Ads";
        const adLocations = idxLocation >= 0 ? String(row[idxLocation] ?? "").trim() : "";
        const adDate = idxDate >= 0 ? parseDateCell(row[idxDate], todayIso) : todayIso;

        if (impressions === 0 && clicks === 0 && cost === 0 && dailyBudget === 0) continue;

        parsed.push({
          ad_date: adDate,
          campaign_name: campaignName,
          daily_budget: dailyBudget,
          remaining_budget: remainingBudget,
          ad_locations: adLocations,
          impressions,
          clicks,
          cost,
          cpc,
          status: "AKTIF",
        });
      }

      if (parsed.length === 0) {
        setErrorMsg("Tidak ada baris performa iklan yang valid ditemukan pada file tersebut.");
      } else {
        setStatusMsg(`Berhasil membaca ${parsed.length} baris dari ${file.name}. Lengkapi opsi massal jika perlu lalu klik Import.`);
      }
      setParsedImportRows(parsed);
    } catch {
      setErrorMsg("Gagal membaca file Excel/CSV Google Ads.");
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  async function handleConfirmImport() {
    if (parsedImportRows.length === 0) return;
    setImporting(true);
    setErrorMsg("");
    setStatusMsg("");
    try {
      const rowsToSend = parsedImportRows.map((r) => ({
        ...r,
        sales_id: importDefaults.sales_id || null,
        remaining_budget: r.remaining_budget > 0 ? r.remaining_budget : Number(importDefaults.remaining_budget || 0),
        ad_locations: r.ad_locations || importDefaults.ad_locations.trim() || null,
      }));
      const res = await fetch("/api/marketing/google-ads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "BULK_IMPORT", rows: rowsToSend }),
      });
      const json = await res.json();
      if (res.ok) {
        setStatusMsg(`Import sukses: ${json.inserted} baris performa Google Ads tersimpan (${json.failed || 0} gagal).`);
        setParsedImportRows([]);
        setImportFilename("");
        setShowImport(false);
        loadAll();
      } else {
        setErrorMsg(json.error || "Gagal menyimpan hasil import Google Ads.");
      }
    } catch {
      setErrorMsg("Kesalahan jaringan saat import Google Ads.");
    } finally {
      setImporting(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#0B1F3A] flex items-center gap-2">
            <BarChart3 className="w-6 h-6 text-sky-600" aria-hidden="true" />
            {isReadOnly ? "Info Iklan Google Ads" : "Iklan Google Ads"}
          </h1>
          <p className="text-sm text-slate-600">
            {isReadOnly
              ? "Pantau budget harian, sisa budget, lokasi target, dan tren performa iklan Google Ads yang mendukung prospek Anda."
              : "Kelola performa harian Google Ads secara manual atau upload langsung file export CSV/Excel dari Google Ads."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 border border-slate-300 rounded-xl px-2.5 py-1.5 bg-white">
            <Calendar className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
            <input type="month" aria-label="Filter periode iklan" value={period} onChange={(e) => setPeriod(e.target.value)} className="text-xs font-semibold text-[#0B1F3A] bg-transparent focus:outline-none cursor-pointer" />
          </div>
          {!isReadOnly && (
            <>
              <select aria-label="Filter sales" value={salesFilter} onChange={(e) => setSalesFilter(e.target.value)} className="px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white font-semibold cursor-pointer">
                <option value="ALL">Semua Sales</option>
                <option value="SHARED">Semua Sales Dipegang (Umum)</option>
                {salesOptions.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
              <button
                type="button"
                onClick={() => {
                  setShowImport((v) => !v);
                  setShowForm(false);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-emerald-300 bg-emerald-50 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" aria-hidden="true" /> Upload CSV / Excel
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowImport(false);
                  if (showForm && !editingId) setShowForm(false);
                  else {
                    resetForm();
                    setShowForm(true);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#122C52] cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" /> Input Manual
              </button>
            </>
          )}
        </div>
      </div>

      {isReadOnly && (
        <div className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-2.5 text-xs font-semibold text-sky-900 flex items-center gap-2">
          <Eye className="w-4 h-4 text-sky-600 shrink-0" aria-hidden="true" />
          <span>Mode Read-Only: Data iklan diperbarui oleh tim Marketing yang memegang akun Sales Anda.</span>
        </div>
      )}

      {(statusMsg || errorMsg) && (
        <div className="space-y-2">
          {statusMsg && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-900 flex items-center justify-between">
              <span>{statusMsg}</span>
              <button type="button" onClick={() => setStatusMsg("")} className="cursor-pointer"><X className="w-3.5 h-3.5" /></button>
            </div>
          )}
          {errorMsg && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-800 flex items-center justify-between">
              <span>{errorMsg}</span>
              <button type="button" onClick={() => setErrorMsg("")} className="cursor-pointer"><X className="w-3.5 h-3.5" /></button>
            </div>
          )}
        </div>
      )}

      {/* 4 Kartu KPI Utama */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-600">Budget per Hari</span>
            <Coins className="w-4 h-4 text-sky-600" aria-hidden="true" />
          </div>
          <div className="text-2xl font-extrabold text-[#0B1F3A] mt-1.5">
            {loading ? "..." : formatRp(summary.latestDailyBudget)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">Status: <span className="font-bold text-[#0B1F3A]">{summary.latestStatus}</span></div>
        </div>

        <div className={`bg-white rounded-2xl border p-4 ${remainingTone.border}`}>
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-600">Sisa Budget</span>
            <Wallet className={`w-4 h-4 ${remainingTone.text}`} aria-hidden="true" />
          </div>
          <div className={`text-2xl font-extrabold mt-1.5 ${remainingTone.text}`}>
            {loading ? "..." : formatRp(summary.latestRemainingBudget)}
          </div>
          <div className={`text-[11px] font-semibold mt-1 ${remainingTone.text}`}>{remainingTone.label}</div>
        </div>

        <div className="bg-white rounded-2xl border border-indigo-200 p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-indigo-800">Lokasi Iklan</span>
            <MapPin className="w-4 h-4 text-indigo-600" aria-hidden="true" />
          </div>
          <div className="mt-2 flex flex-wrap gap-1">
            {locationBadges.length === 0 ? (
              <span className="text-xs text-slate-400">Belum diatur</span>
            ) : (
              locationBadges.slice(0, 6).map((loc) => (
                <span key={loc} className="px-2 py-0.5 rounded-full bg-indigo-50 border border-indigo-200 text-[#0B1F3A] text-[10px] font-semibold">
                  {loc}
                </span>
              ))
            )}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-sky-200 p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-sky-800">Impresi / Klik &amp; Avg CPC</span>
            <MousePointerClick className="w-4 h-4 text-sky-600" aria-hidden="true" />
          </div>
          <div className="text-xl font-extrabold text-[#0B1F3A] mt-1.5">
            {loading ? "..." : `${summary.totalClicks.toLocaleString("id-ID")} klik`}
          </div>
          <div className="text-[11px] text-slate-600 mt-1">
            Impresi: <strong>{summary.totalImpressions.toLocaleString("id-ID")}</strong> &bull; Avg CPC:{" "}
            <strong className="text-emerald-700">{formatRp(summary.avgCpc)}</strong>
          </div>
        </div>
      </div>

      {/* Panel Upload CSV / Excel Google Ads */}
      {showImport && !isReadOnly && (
        <div className="bg-white rounded-2xl border border-emerald-200 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-[#0B1F3A]">Upload File Export Google Ads (Excel / CSV)</h2>
              <p className="text-xs text-slate-500">
                Otomatis membaca format export Google Ads (EN/ID) termasuk baris header metadata di atas tabel.
              </p>
            </div>
            <button type="button" onClick={() => setShowImport(false)} className="p-1 cursor-pointer"><X className="w-4 h-4 text-slate-600" /></button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">File Google Ads (.csv / .xlsx)</label>
              <input ref={fileInputRef} type="file" accept=".csv,.xlsx,.xls" onChange={handleParseGoogleAdsFile} className="w-full text-xs" />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Pilih Sales Tujuan (Massal)</label>
              <select value={importDefaults.sales_id} onChange={(e) => setImportDefaults({ ...importDefaults, sales_id: e.target.value })} className="w-full px-3 py-2 rounded-xl border text-xs bg-white cursor-pointer">
                <option value="">Semua Sales yang Saya Pegang</option>
                {salesOptions.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Sisa Budget Saat Ini (Rp, opsional)</label>
              <input type="number" min={0} value={importDefaults.remaining_budget} onChange={(e) => setImportDefaults({ ...importDefaults, remaining_budget: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border text-xs" />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Lokasi Iklan (Massal, opsional)</label>
              <input type="text" value={importDefaults.ad_locations} onChange={(e) => setImportDefaults({ ...importDefaults, ad_locations: e.target.value })} placeholder="Jakarta, Bekasi, Cikarang" className="w-full px-3 py-2 rounded-xl border text-xs" />
            </div>
          </div>

          {parsedImportRows.length > 0 && (
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-emerald-900">
                <strong>{parsedImportRows.length} baris</strong> siap diimpor dari <span className="font-mono">{importFilename}</span>
              </div>
              <button
                type="button"
                disabled={importing}
                onClick={handleConfirmImport}
                className="px-4 py-2 rounded-xl bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
              >
                {importing ? "Mengimpor..." : "Import ke Database"}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Form Input Manual */}
      {showForm && !isReadOnly && (
        <form onSubmit={handleSubmit} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#0B1F3A]">
              {editingId ? "Edit Data Performa Google Ads" : "Input Manual Performa Google Ads"}
            </h2>
            <button type="button" onClick={() => setShowForm(false)} className="p-1 cursor-pointer"><X className="w-4 h-4 text-slate-600" /></button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Tanggal *</label>
              <input type="date" required value={form.ad_date} onChange={(e) => setForm({ ...form, ad_date: e.target.value })} className="w-full px-3 py-2 rounded-xl border text-xs" />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Target Sales</label>
              <select value={form.sales_id} onChange={(e) => setForm({ ...form, sales_id: e.target.value })} className="w-full px-3 py-2 rounded-xl border text-xs bg-white cursor-pointer">
                <option value="">Semua Sales yang Saya Pegang</option>
                {salesOptions.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Nama Kampanye *</label>
              <input type="text" required value={form.campaign_name} onChange={(e) => setForm({ ...form, campaign_name: e.target.value })} className="w-full px-3 py-2 rounded-xl border text-xs" />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Status Iklan</label>
              <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as "AKTIF" | "TERBATAS" | "PAUSED" })} className="w-full px-3 py-2 rounded-xl border text-xs bg-white cursor-pointer">
                <option value="AKTIF">AKTIF</option>
                <option value="TERBATAS">TERBATAS</option>
                <option value="PAUSED">PAUSED</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Budget per Hari (Rp)</label>
              <input type="number" min={0} value={form.daily_budget} onChange={(e) => setForm({ ...form, daily_budget: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border text-xs" />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Sisa Budget (Rp)</label>
              <input type="number" min={0} value={form.remaining_budget} onChange={(e) => setForm({ ...form, remaining_budget: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border text-xs" />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Lokasi Iklan (pisahkan koma)</label>
              <input type="text" value={form.ad_locations} onChange={(e) => setForm({ ...form, ad_locations: e.target.value })} placeholder="Jakarta, Bekasi, Cikarang, Tangerang" className="w-full px-3 py-2 rounded-xl border text-xs" />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Impresi</label>
              <input type="number" min={0} value={form.impressions} onChange={(e) => setForm({ ...form, impressions: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border text-xs" />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Klik</label>
              <input type="number" min={0} value={form.clicks} onChange={(e) => setForm({ ...form, clicks: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border text-xs" />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Biaya / Cost (Rp)</label>
              <input type="number" min={0} value={form.cost} onChange={(e) => setForm({ ...form, cost: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border text-xs" />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                CPC (Rp) <span className="text-emerald-700 font-normal">Auto: {formatRp(previewAutoCpc)}</span>
              </label>
              <input type="number" min={0} value={form.cpc} onChange={(e) => setForm({ ...form, cpc: Number(e.target.value) })} placeholder="0 = hitung otomatis" className="w-full px-3 py-2 rounded-xl border text-xs" />
            </div>
          </div>

          <div className="flex gap-2">
            <button type="submit" disabled={saving} className="px-5 py-2 rounded-xl bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#122C52] disabled:opacity-50 cursor-pointer">
              {saving ? "Menyimpan..." : editingId ? "Simpan Perubahan" : "Simpan Data Iklan"}
            </button>
            <button type="button" onClick={() => setShowForm(false)} className="px-4 py-2 rounded-xl border text-xs cursor-pointer">Batal</button>
          </div>
        </form>
      )}

      {/* Grafik Performa Iklan (Recharts) */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-[#0B1F3A]">Grafik Performa Harian Google Ads</h2>
            <p className="text-xs text-slate-500">Pantau perkembangan impresi, klik, dan biaya per klik (CPC)</p>
          </div>
          <div className="flex gap-1.5 bg-slate-100 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setChartTab("IMPR_CLICKS")}
              className={`px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer ${chartTab === "IMPR_CLICKS" ? "bg-[#0B1F3A] text-white" : "text-slate-600"}`}
            >
              Impresi &amp; Klik
            </button>
            <button
              type="button"
              onClick={() => setChartTab("CPC")}
              className={`px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer ${chartTab === "CPC" ? "bg-sky-600 text-white" : "text-slate-600"}`}
            >
              Tren CPC (Rp)
            </button>
          </div>
        </div>

        <div className="h-72 w-full">
          {loading ? (
            <div className="h-full flex items-center justify-center text-xs text-slate-500">Memuat grafik...</div>
          ) : dailyTrend.length === 0 ? (
            <div className="h-full flex items-center justify-center text-xs text-slate-500">Belum ada data performa iklan pada periode ini.</div>
          ) : chartTab === "IMPR_CLICKS" ? (
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={dailyTrend} margin={{ top: 8, right: 16, left: 4, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#334155" }} />
                <YAxis yAxisId="left" tick={{ fontSize: 11, fill: "#334155" }} />
                <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 11, fill: "#0284C7" }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar yAxisId="left" dataKey="impressions" name="Impresi" fill="#CBD5E1" radius={[4, 4, 0, 0]} />
                <Line yAxisId="right" type="monotone" dataKey="clicks" name="Klik" stroke="#0284C7" strokeWidth={2.5} dot={{ r: 3 }} />
              </ComposedChart>
            </ResponsiveContainer>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={dailyTrend} margin={{ top: 8, right: 16, left: 12, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#334155" }} />
                <YAxis tick={{ fontSize: 11, fill: "#334155" }} tickFormatter={(v) => `Rp${v}`} />
                <Tooltip formatter={(val: number) => [formatRp(val), "Avg CPC"]} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Area type="monotone" dataKey="cpc" name="CPC (Rp)" stroke="#10B981" fill="#D1FAE5" strokeWidth={2.5} />
              </AreaChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      {/* Tabel Riwayat Performa */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 overflow-x-auto">
        <table className="w-full text-xs text-left whitespace-nowrap">
          <thead className="bg-[#0B1F3A] text-white">
            <tr>
              <th className="p-2.5">Tanggal</th>
              <th className="p-2.5">Kampanye</th>
              <th className="p-2.5">Sales</th>
              <th className="p-2.5 text-right">Budget/Hari</th>
              <th className="p-2.5 text-right">Sisa Budget</th>
              <th className="p-2.5">Lokasi</th>
              <th className="p-2.5 text-right">Impresi</th>
              <th className="p-2.5 text-right">Klik</th>
              <th className="p-2.5 text-right">CPC</th>
              <th className="p-2.5 text-center">Status</th>
              {!isReadOnly && <th className="p-2.5 text-center">Aksi</th>}
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={isReadOnly ? 10 : 11} className="p-6 text-center text-slate-500">Memuat riwayat performa iklan...</td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={isReadOnly ? 10 : 11} className="p-6 text-center text-slate-500">Belum ada data iklan Google Ads pada periode ini.</td></tr>
            ) : (
              pagination.paginatedItems.map((r) => {
                const canEditRow =
                  !isReadOnly &&
                  (viewer?.role === "ADMIN" ||
                    viewer?.role === "MANAGER_MARKETING" ||
                    r.marketing_user_id === viewer?.id);
                const statusCls =
                  r.status === "AKTIF"
                    ? "bg-emerald-100 text-emerald-900 border-emerald-200"
                    : r.status === "TERBATAS"
                      ? "bg-amber-100 text-amber-900 border-amber-200"
                      : "bg-slate-100 text-slate-700 border-slate-200";
                return (
                  <tr key={r.id} className="border-b hover:bg-slate-50/70">
                    <td className="p-2.5 font-semibold">{r.ad_date}</td>
                    <td className="p-2.5 font-semibold text-[#0B1F3A]">{r.campaign_name}</td>
                    <td className="p-2.5">{r.sales_name}</td>
                    <td className="p-2.5 text-right">{formatRp(r.daily_budget)}</td>
                    <td className="p-2.5 text-right font-semibold">{formatRp(r.remaining_budget)}</td>
                    <td className="p-2.5 max-w-[180px] truncate">{r.ad_locations || "-"}</td>
                    <td className="p-2.5 text-right">{Number(r.impressions || 0).toLocaleString("id-ID")}</td>
                    <td className="p-2.5 text-right font-bold text-sky-700">{Number(r.clicks || 0).toLocaleString("id-ID")}</td>
                    <td className="p-2.5 text-right font-semibold text-emerald-800">{formatRp(r.cpc)}</td>
                    <td className="p-2.5 text-center">
                      <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${statusCls}`}>
                        {r.status}
                      </span>
                    </td>
                    {!isReadOnly && (
                      <td className="p-2.5 text-center space-x-1">
                        {canEditRow && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingId(r.id);
                                setForm({
                                  ad_date: r.ad_date,
                                  sales_id: r.sales_id || "",
                                  campaign_name: r.campaign_name,
                                  daily_budget: r.daily_budget,
                                  remaining_budget: r.remaining_budget,
                                  ad_locations: r.ad_locations || "",
                                  impressions: r.impressions,
                                  clicks: r.clicks,
                                  cost: r.cost,
                                  cpc: r.cpc,
                                  status: r.status,
                                  notes: r.notes || "",
                                });
                                setShowImport(false);
                                setShowForm(true);
                                window.scrollTo({ top: 0, behavior: "smooth" });
                              }}
                              className="px-2 py-1 rounded bg-sky-50 text-[#0B1F3A] font-semibold hover:bg-sky-100 cursor-pointer"
                            >
                              Edit
                            </button>
                            <button type="button" onClick={() => handleDelete(r)} className="px-2 py-1 rounded bg-rose-50 text-rose-800 font-semibold hover:bg-rose-100 cursor-pointer">
                              Hapus
                            </button>
                          </>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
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
    </div>
  );
}
