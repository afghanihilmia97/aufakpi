"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { BookUser, Download, Lock, Phone, RotateCcw, Search, Upload } from "lucide-react";
import { getCached, setCached, invalidateCache } from "@/lib/client-cache";
import { TablePaginationBar } from "@/components/ui/TablePagination";
import { useTablePagination } from "@/hooks/useTablePagination";

interface DatabaseItem {
  id: string;
  sales_id: string;
  input_date: string;
  contact_name: string;
  company_name: string;
  phone: string;
  address?: string | null;
  source_category: string;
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

const SOURCE_OPTIONS = [
  "Kunjungan / Canvassing",
  "Instagram",
  "Facebook",
  "TikTok",
  "WhatsApp",
  "Referensi / Relasi",
  "Telemarketing",
  "Pameran / Event",
  "Lainnya",
];

function formatWaLink(phone: string): string | null {
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 8) return null;
  if (digits.startsWith("0")) return `https://wa.me/62${digits.slice(1)}`;
  if (digits.startsWith("62")) return `https://wa.me/${digits}`;
  return `https://wa.me/${digits}`;
}

function normalizeExcelDate(raw: unknown): string {
  const today = new Date().toISOString().slice(0, 10);
  if (raw === null || raw === undefined || raw === "") return today;
  if (typeof raw === "number" && raw > 20000 && raw < 80000) {
    const utcDays = Math.floor(raw - 25569);
    const dt = new Date(utcDays * 86400 * 1000);
    if (!Number.isNaN(dt.getTime())) return dt.toISOString().slice(0, 10);
  }
  const s = String(raw).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const dmy = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);
  if (dmy) {
    const dd = dmy[1].padStart(2, "0");
    const mm = dmy[2].padStart(2, "0");
    const yyyy = dmy[3].length === 2 ? `20${dmy[3]}` : dmy[3];
    return `${yyyy}-${mm}-${dd}`;
  }
  const parsed = new Date(s);
  if (!Number.isNaN(parsed.getTime())) return parsed.toISOString().slice(0, 10);
  return today;
}

function pickCell(row: Record<string, unknown>, keys: string[]): string {
  const entries = Object.entries(row);
  for (const key of keys) {
    for (const [k, v] of entries) {
      const norm = k.toLowerCase().replace(/[^a-z0-9]/g, "");
      if (norm === key && v !== null && v !== undefined && String(v).trim() !== "") {
        return String(v).trim();
      }
    }
  }
  for (const key of keys) {
    for (const [k, v] of entries) {
      const norm = k.toLowerCase().replace(/[^a-z0-9]/g, "");
      if (norm.includes(key) && v !== null && v !== undefined && String(v).trim() !== "") {
        return String(v).trim();
      }
    }
  }
  return "";
}

export default function DatabasePage() {
  const [items, setItems] = useState<DatabaseItem[]>([]);
  const [salesList, setSalesList] = useState<SalesOption[]>([]);
  const [viewer, setViewer] = useState<ViewerInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState("");

  const [filterSalesId, setFilterSalesId] = useState<string>("ALL");
  const [filterSource, setFilterSource] = useState<string>("ALL");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");

  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [importing, setImporting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const emptyForm = {
    sales_id: "",
    input_date: new Date().toISOString().slice(0, 10),
    contact_name: "",
    company_name: "",
    phone: "",
    address: "",
    source_category: SOURCE_OPTIONS[0],
    notes: "",
  };
  const [form, setForm] = useState(emptyForm);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search), 200);
    return () => clearTimeout(timer);
  }, [search]);

  async function loadData(bypass = false) {
    const cacheKey = `sales-db:${filterSalesId}:${filterSource}`;
    setFetchError("");

    if (!bypass) {
      const cached = getCached<{
        data: DatabaseItem[];
        viewer?: ViewerInfo;
        sales_options?: SalesOption[];
      }>(cacheKey);
      if (cached) {
        setItems(cached.data || []);
        if (cached.viewer) setViewer(cached.viewer);
        if (cached.sales_options) setSalesList(cached.sales_options);
        setLoading(false);
      } else {
        setLoading(true);
      }
    } else {
      invalidateCache("sales-db:");
      setLoading(true);
    }

    try {
      const qs = new URLSearchParams();
      if (filterSalesId !== "ALL") qs.set("salesId", filterSalesId);
      if (filterSource !== "ALL") qs.set("source", filterSource);

      const res = await fetch(`/api/database${qs.toString() ? `?${qs.toString()}` : ""}`);
      const json = await res.json();

      if (!res.ok) {
        if (json.viewer) setViewer(json.viewer);
        setFetchError(json.error || "Gagal memuat data database.");
        setLoading(false);
        return;
      }

      const loadedItems: DatabaseItem[] = json.data || [];
      const loadedSales: SalesOption[] = json.sales_options || [];

      setItems(loadedItems);
      if (json.viewer) setViewer(json.viewer);
      setSalesList(loadedSales);
      if (!form.sales_id && loadedSales[0]?.id) {
        setForm((prev) => ({ ...prev, sales_id: loadedSales[0].id }));
      }
      setCached(cacheKey, {
        data: loadedItems,
        viewer: json.viewer,
        sales_options: loadedSales,
      });
    } catch {
      setFetchError("Koneksi bermasalah saat memuat data database.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterSalesId, filterSource]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);

    const url = editingId ? `/api/database/${editingId}` : "/api/database";
    const method = editingId ? "PATCH" : "POST";
    const payload = {
      input_date: form.input_date,
      contact_name: form.contact_name,
      company_name: form.company_name,
      phone: form.phone,
      address: form.address || null,
      source_category: form.source_category,
      notes: form.notes || null,
      ...(viewer?.role === "ADMIN" && form.sales_id ? { sales_id: form.sales_id } : {}),
    };

    try {
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();

      if (res.ok) {
        setFeedback({
          type: "success",
          text: editingId ? "Data database berhasil diperbarui." : "Data baru berhasil disimpan ke database.",
        });
        setEditingId(null);
        setForm({ ...emptyForm, sales_id: form.sales_id });
        loadData(true);
      } else {
        setFeedback({
          type: "error",
          text: json.error || "Gagal menyimpan data.",
        });
      }
    } catch {
      setFeedback({
        type: "error",
        text: "Terjadi gangguan jaringan saat menyimpan data.",
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleImportFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setImporting(true);
    setFeedback(null);

    try {
      const { readSpreadsheetToObjects } = await import("@/lib/spreadsheet");
      const rawRows = await readSpreadsheetToObjects(file);
      if (rawRows.length === 0) {
        setFeedback({ type: "error", text: "File tidak memiliki data yang dapat dibaca." });
        return;
      }

      const mappedRows = rawRows
        .map((row) => {
          const rawDate =
            Object.entries(row).find(([k]) => {
              const norm = k.toLowerCase().replace(/[^a-z0-9]/g, "");
              return norm.includes("tanggal") || norm.includes("tgl") || norm === "date" || norm === "inputdate";
            })?.[1] ?? "";

          const contactName = pickCell(row, [
            "namakontakpic",
            "namakontak",
            "contactname",
            "pic",
            "kontak",
            "nama",
            "name",
          ]);
          const companyName = pickCell(row, [
            "instansiperusahaan",
            "instansi",
            "perusahaan",
            "companyname",
            "company",
            "kantor",
          ]);
          const phone = pickCell(row, [
            "nowatelepon",
            "nowa",
            "nowha",
            "whatsapp",
            "telepon",
            "notelepon",
            "notelp",
            "telp",
            "nohp",
            "phone",
            "hp",
            "wa",
          ]);
          const address = pickCell(row, ["alamatkota", "alamat", "kota", "address", "city", "lokasi", "wilayah"]);
          const sourceCategory = pickCell(row, [
            "sumberkategori",
            "sourcecategory",
            "sumberlead",
            "sumber",
            "kategori",
            "source",
            "category",
          ]);
          const notes = pickCell(row, ["catatan", "keterangan", "notes", "note", "ket"]);

          return {
            input_date: normalizeExcelDate(rawDate),
            contact_name: contactName,
            company_name: companyName || "Pribadi",
            phone: phone || "-",
            address: address || null,
            source_category: sourceCategory || SOURCE_OPTIONS[0],
            notes: notes || null,
          };
        })
        .filter((r) => r.contact_name.length > 0);

      if (mappedRows.length === 0) {
        setFeedback({
          type: "error",
          text: "Tidak ditemukan baris valid. Pastikan kolom Nama Kontak / PIC terisi pada file Excel atau CSV.",
        });
        return;
      }

      const res = await fetch("/api/database/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rows: mappedRows,
          ...(viewer?.role === "ADMIN" && form.sales_id ? { sales_id: form.sales_id } : {}),
        }),
      });
      const json = await res.json();

      if (res.ok) {
        setFeedback({
          type: "success",
          text: `Berhasil mengimpor ${json.imported ?? mappedRows.length} data ke database.`,
        });
        loadData(true);
      } else {
        setFeedback({
          type: "error",
          text: json.error || "Gagal mengimpor file.",
        });
      }
    } catch {
      setFeedback({
        type: "error",
        text: "File tidak dapat dibaca. Gunakan format .xlsx, .xls, atau .csv yang valid.",
      });
    } finally {
      setImporting(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  async function handleDownloadTemplate() {
    const { exportObjectsToExcel } = await import("@/lib/spreadsheet");
    const sample = [
      {
        "Tanggal Input": new Date().toISOString().slice(0, 10),
        "Nama Kontak / PIC": "Budi Santoso",
        "Instansi / Perusahaan": "PT Maju Bersama",
        "No. WA / Telepon": "081234567890",
        "Alamat / Kota": "Jakarta Selatan",
        "Sumber / Kategori": "Kunjungan / Canvassing",
        Catatan: "Butuh penawaran mesin fotocopy",
      },
    ];
    await exportObjectsToExcel("template-database-sales.xlsx", sample, "Template Database");
  }

  async function handleDelete(id: string) {
    if (!window.confirm("Hapus data kontak ini dari database?")) return;
    setDeletingId(id);
    setFeedback(null);
    try {
      const res = await fetch(`/api/database/${id}`, { method: "DELETE" });
      const json = await res.json();
      if (res.ok) {
        if (editingId === id) {
          setEditingId(null);
          setForm({ ...emptyForm, sales_id: form.sales_id });
        }
        setFeedback({ type: "success", text: "Data berhasil dihapus." });
        loadData(true);
      } else {
        setFeedback({ type: "error", text: json.error || "Gagal menghapus data." });
      }
    } catch {
      setFeedback({ type: "error", text: "Terjadi gangguan jaringan saat menghapus data." });
    } finally {
      setDeletingId(null);
    }
  }

  const currentMonthPrefix = new Date().toISOString().slice(0, 7);

  const summary = useMemo(() => {
    let thisMonth = 0;
    const uniqueSales = new Set<string>();
    for (const item of items) {
      if (item.input_date.startsWith(currentMonthPrefix)) thisMonth++;
      uniqueSales.add(item.sales_id);
    }
    return {
      total: items.length,
      thisMonth,
      salesCount: uniqueSales.size,
    };
  }, [items, currentMonthPrefix]);

  const filtered = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    if (!q) return items;
    return items.filter((it) =>
      `${it.contact_name} ${it.company_name} ${it.phone} ${it.address || ""} ${it.source_category} ${it.notes || ""} ${it.sales?.name || ""}`
        .toLowerCase()
        .includes(q)
    );
  }, [items, debouncedSearch]);

  const isSalesRole = viewer?.role === "SALES";
  const canEdit = viewer?.role === "SALES" || viewer?.role === "ADMIN";
  const pagination = useTablePagination(filtered, 20);
  const hasActiveFilter = filterSalesId !== "ALL" || filterSource !== "ALL" || search.trim() !== "";

  function resetFilters() {
    setFilterSalesId("ALL");
    setFilterSource("ALL");
    setSearch("");
  }

  const inputClass =
    "w-full min-h-[40px] px-3 py-2 rounded-xl border border-slate-300 text-xs text-slate-900 bg-white placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B1F3A] focus-visible:border-[#0B1F3A]";

  return (
    <div className="space-y-6">
      <div className="bg-sky-50 border border-sky-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <p className="text-sm font-bold text-[#0F1C2E]">
            Menu Database &amp; Pipeline Kini Tergabung di &ldquo;Data Leads &amp; Pipeline&rdquo;
          </p>
          <p className="text-xs text-slate-600 mt-0.5">
            Input leads Inbound &amp; Outbound baru dilakukan di halaman Data Leads &amp; Pipeline. Data arsip database lama tetap aman dan dapat dilihat di halaman ini.
          </p>
        </div>
        <Link
          href="/pipeline"
          className="inline-flex items-center justify-center px-4 py-2 rounded-xl bg-[#0F1C2E] hover:bg-[#173252] text-white text-xs font-bold shrink-0"
        >
          Buka Data Leads &amp; Pipeline →
        </Link>
      </div>

      {/* Header & Ringkasan */}
      <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#0B1F3A] flex items-center gap-2">
            <BookUser className="w-6 h-6 text-sky-600 shrink-0" aria-hidden="true" />
            <span>Database Kontak Sales</span>
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            {isSalesRole
              ? "Simpan dan kelola database kontak prospek Anda. Data ini bersifat privat dan hanya dapat dilihat oleh Manager Sales."
              : "Pantau seluruh database kontak yang diinput tim Sales secara terpusat."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="bg-white rounded-xl border border-slate-200 px-4 py-2.5 min-w-[130px]">
            <div className="text-[11px] font-medium text-slate-500">Total Database</div>
            <div className="text-xl font-extrabold text-[#0B1F3A]">{summary.total}</div>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 px-4 py-2.5 min-w-[130px]">
            <div className="text-[11px] font-medium text-slate-500">Input Bulan Ini</div>
            <div className="text-xl font-extrabold text-sky-700">{summary.thisMonth}</div>
          </div>
          {!isSalesRole && (
            <div className="bg-white rounded-xl border border-slate-200 px-4 py-2.5 min-w-[130px]">
              <div className="text-[11px] font-medium text-slate-500">Sales Aktif Input</div>
              <div className="text-xl font-extrabold text-slate-800">{summary.salesCount}</div>
            </div>
          )}
        </div>
      </div>

      {/* Informasi Privasi khusus Sales */}
      {isSalesRole && (
        <div className="flex items-start gap-2.5 rounded-xl border border-sky-200 bg-sky-50/70 px-4 py-3 text-xs text-slate-700">
          <Lock className="w-4 h-4 text-sky-700 shrink-0 mt-0.5" aria-hidden="true" />
          <p>
            Setiap data yang Anda simpan di halaman ini hanya tampil pada akun Anda serta dapat dilihat oleh{" "}
            <span className="font-semibold text-[#0B1F3A]">Manager Sales</span>. Sales lain dan tim Marketing tidak memiliki akses ke database Anda.
          </p>
        </div>
      )}

      {/* Form Input Database (Sales & Admin) */}
      {canEdit && (
        <form onSubmit={handleSubmit} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-[#0B1F3A]">
              {editingId ? "Edit Data Kontak" : "Input Data Database Baru"}
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={handleImportFile}
                className="sr-only"
                aria-label="Pilih file Excel atau CSV untuk diimpor"
              />
              <button
                type="button"
                onClick={handleDownloadTemplate}
                className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B1F3A]"
              >
                <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Unduh Template</span>
              </button>
              <button
                type="button"
                disabled={importing}
                onClick={() => fileInputRef.current?.click()}
                className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-sky-700 text-white text-xs font-semibold hover:bg-sky-800 disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-700 focus-visible:ring-offset-1"
              >
                <Upload className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{importing ? "Mengimpor..." : "Import Excel / CSV"}</span>
              </button>
            </div>
          </div>

          {feedback && (
            <div
              role="status"
              className={`rounded-xl border px-3.5 py-2.5 text-xs font-semibold ${
                feedback.type === "success"
                  ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                  : "border-rose-200 bg-rose-50 text-rose-800"
              }`}
            >
              {feedback.text}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {!isSalesRole && (
              <div>
                <label htmlFor="db-sales" className="block text-xs font-semibold text-slate-700 mb-1">
                  Sales Pemilik Data
                </label>
                <select
                  id="db-sales"
                  value={form.sales_id}
                  onChange={(e) => setForm({ ...form, sales_id: e.target.value })}
                  required
                  className={inputClass}
                >
                  {salesList.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.sales_code})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label htmlFor="db-date" className="block text-xs font-semibold text-slate-700 mb-1">
                Tanggal Input
              </label>
              <input
                id="db-date"
                type="date"
                required
                value={form.input_date}
                onChange={(e) => setForm({ ...form, input_date: e.target.value })}
                className={inputClass}
              />
            </div>

            <div>
              <label htmlFor="db-contact" className="block text-xs font-semibold text-slate-700 mb-1">
                Nama Kontak / PIC
              </label>
              <input
                id="db-contact"
                type="text"
                required
                placeholder="Contoh: Budi Santoso"
                value={form.contact_name}
                onChange={(e) => setForm({ ...form, contact_name: e.target.value })}
                className={inputClass}
              />
            </div>

            <div>
              <label htmlFor="db-company" className="block text-xs font-semibold text-slate-700 mb-1">
                Instansi / Perusahaan
              </label>
              <input
                id="db-company"
                type="text"
                required
                placeholder="Contoh: PT Maju Bersama / SMAN 1"
                value={form.company_name}
                onChange={(e) => setForm({ ...form, company_name: e.target.value })}
                className={inputClass}
              />
            </div>

            <div>
              <label htmlFor="db-phone" className="block text-xs font-semibold text-slate-700 mb-1">
                No. WA / Telepon
              </label>
              <input
                id="db-phone"
                type="tel"
                required
                placeholder="Contoh: 081234567890"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className={inputClass}
              />
            </div>

            <div>
              <label htmlFor="db-address" className="block text-xs font-semibold text-slate-700 mb-1">
                Alamat / Kota
              </label>
              <input
                id="db-address"
                type="text"
                placeholder="Contoh: Jl. Sudirman No. 12, Jakarta"
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                className={inputClass}
              />
            </div>

            <div>
              <label htmlFor="db-source" className="block text-xs font-semibold text-slate-700 mb-1">
                Sumber / Kategori
              </label>
              <select
                id="db-source"
                value={form.source_category}
                onChange={(e) => setForm({ ...form, source_category: e.target.value })}
                className={inputClass}
              >
                {SOURCE_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2 lg:col-span-2">
              <label htmlFor="db-notes" className="block text-xs font-semibold text-slate-700 mb-1">
                Catatan (Opsional)
              </label>
              <input
                id="db-notes"
                type="text"
                placeholder="Kebutuhan mesin, waktu follow up, atau keterangan tambahan"
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                className={inputClass}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="submit"
              disabled={saving}
              className="min-h-[42px] px-5 py-2 rounded-xl bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#122C52] active:bg-[#08162A] disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B1F3A] focus-visible:ring-offset-2"
            >
              {saving ? "Menyimpan..." : editingId ? "Simpan Perubahan" : "Simpan Data"}
            </button>
            {editingId && (
              <button
                type="button"
                onClick={() => {
                  setEditingId(null);
                  setForm({ ...emptyForm, sales_id: form.sales_id });
                  setFeedback(null);
                }}
                className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-50 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B1F3A] focus-visible:ring-offset-1"
              >
                Batal Edit
              </button>
            )}
          </div>
        </form>
      )}

      {/* Daftar Database */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {!isSalesRole && (
              <div>
                <label htmlFor="filter-sales" className="sr-only">
                  Filter berdasarkan Sales
                </label>
                <select
                  id="filter-sales"
                  value={filterSalesId}
                  onChange={(e) => setFilterSalesId(e.target.value)}
                  className="min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-300 text-xs text-slate-800 bg-white cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B1F3A]"
                >
                  <option value="ALL">Semua Sales</option>
                  {salesList.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} (R{s.regional_id})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label htmlFor="filter-source" className="sr-only">
                Filter berdasarkan Sumber atau Kategori
              </label>
              <select
                id="filter-source"
                value={filterSource}
                onChange={(e) => setFilterSource(e.target.value)}
                className="min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-300 text-xs text-slate-800 bg-white cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B1F3A]"
              >
                <option value="ALL">Semua Sumber / Kategori</option>
                {SOURCE_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>

            {hasActiveFilter && (
              <button
                type="button"
                onClick={resetFilters}
                className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B1F3A]"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Reset Filter</span>
              </button>
            )}
          </div>

          <div className="relative w-full sm:w-64">
            <label htmlFor="search-database" className="sr-only">
              Cari data kontak
            </label>
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              id="search-database"
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama, instansi, WA, kota..."
              className="w-full min-h-[40px] pl-9 pr-3 py-1.5 rounded-xl border border-slate-300 text-xs text-slate-900 bg-white placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B1F3A]"
            />
          </div>
        </div>

        {/* Error State */}
        {fetchError && (
          <div
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-rose-800"
          >
            <span>{fetchError}</span>
            <button
              type="button"
              onClick={() => loadData(true)}
              className="min-h-[36px] px-3 py-1.5 rounded-lg bg-rose-700 text-white font-semibold hover:bg-rose-800 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-700 focus-visible:ring-offset-1"
            >
              Coba Lagi
            </button>
          </div>
        )}

        {/* Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left whitespace-nowrap">
            <thead className="bg-[#0B1F3A] text-white">
              <tr>
                <th className="p-3 font-semibold">No</th>
                <th className="p-3 font-semibold">Tanggal Input</th>
                {!isSalesRole && <th className="p-3 font-semibold">Sales</th>}
                <th className="p-3 font-semibold">Nama Kontak / PIC</th>
                <th className="p-3 font-semibold">Instansi / Perusahaan</th>
                <th className="p-3 font-semibold">No. WA / Telepon</th>
                <th className="p-3 font-semibold">Alamat / Kota</th>
                <th className="p-3 font-semibold">Sumber / Kategori</th>
                <th className="p-3 font-semibold">Catatan</th>
                {canEdit && <th className="p-3 font-semibold text-center">Aksi</th>}
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={canEdit ? (isSalesRole ? 9 : 10) : 9} className="p-8 text-center text-slate-500">
                    Memuat data database...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={canEdit ? (isSalesRole ? 9 : 10) : 9} className="p-8 text-center text-slate-500">
                    {hasActiveFilter
                      ? "Tidak ada data yang cocok dengan filter atau kata kunci pencarian."
                      : "Belum ada data kontak yang tersimpan di database."}
                  </td>
                </tr>
              ) : (
                pagination.paginatedItems.map((it, idx) => {
                  const waHref = formatWaLink(it.phone);
                  return (
                    <tr key={it.id} className="border-b border-slate-200/80 hover:bg-slate-50/80">
                      <td className="p-3 text-slate-600">{pagination.startIndex + idx + 1}</td>
                      <td className="p-3 text-slate-700">{it.input_date}</td>
                      {!isSalesRole && (
                        <td className="p-3 font-semibold text-[#0B1F3A]">{it.sales?.name || "-"}</td>
                      )}
                      <td className="p-3 font-semibold text-[#0B1F3A]">{it.contact_name}</td>
                      <td className="p-3 text-slate-800">{it.company_name}</td>
                      <td className="p-3">
                        {waHref ? (
                          <a
                            href={waHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-sky-700 font-semibold hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B1F3A] rounded"
                          >
                            <Phone className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <span>{it.phone}</span>
                          </a>
                        ) : (
                          <span className="text-slate-700">{it.phone}</span>
                        )}
                      </td>
                      <td className="p-3 min-w-[160px] max-w-[240px] whitespace-normal break-words text-slate-700">
                        {it.address || "-"}
                      </td>
                      <td className="p-3">
                        <span className="inline-block px-2.5 py-0.5 rounded-md bg-slate-100 text-slate-800 border border-slate-200 font-medium">
                          {it.source_category}
                        </span>
                      </td>
                      <td className="p-3 min-w-[160px] max-w-[260px] whitespace-normal break-words text-slate-600">
                        {it.notes || "-"}
                      </td>
                      {canEdit && (
                        <td className="p-3 text-center">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingId(it.id);
                                setFeedback(null);
                                setForm({
                                  sales_id: it.sales_id,
                                  input_date: it.input_date,
                                  contact_name: it.contact_name,
                                  company_name: it.company_name,
                                  phone: it.phone,
                                  address: it.address || "",
                                  source_category: it.source_category,
                                  notes: it.notes || "",
                                });
                                window.scrollTo({ top: 0, behavior: "smooth" });
                              }}
                              className="min-h-[34px] px-2.5 py-1 rounded-lg bg-sky-50 text-[#0B1F3A] font-semibold hover:bg-sky-100 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B1F3A]"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              disabled={deletingId === it.id}
                              onClick={() => handleDelete(it.id)}
                              className="min-h-[34px] px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 font-semibold hover:bg-rose-100 disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-700"
                            >
                              {deletingId === it.id ? "..." : "Hapus"}
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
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
    </div>
  );
}
