"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Send,
  Plus,
  Search,
  X,
  Download,
  Calendar,
  Image as ImageIcon,
  CheckCircle2,
  AlertTriangle,
} from "lucide-react";
import { YearMonthFilter, formatPeriodSuffix } from "@/components/teknisi/MonthPeriodFilter";
import { PageSizeSelect, TablePaginationBar } from "@/components/ui/TablePagination";
import { useTablePagination } from "@/hooks/useTablePagination";

interface BranchItem { id: string; code: string; name: string; }

interface ArInvoiceOption {
  id: string;
  invoice_number: string;
  client_name: string;
  branch_name: string;
  billing_period: string | null;
  status: string;
}

interface CourierOption {
  id: string;
  full_name: string;
  role: string;
  branches: string[];
}

interface DistributionRow {
  id: string;
  invoice_id: string | null;
  invoice_number: string;
  client_name: string;
  branch_name: string;
  location: string | null;
  billing_period: string | null;
  assigned_date: string;
  delivered_date: string | null;
  assigned_user_id: string | null;
  courier_name: string | null;
  recipient_name: string | null;
  pic_penerima?: string | null;
  status: "MENUNGGU_ANTAR" | "DIANTAR" | "DITERIMA_KLIEN" | "GAGAL_ANTAR";
  proof_photo_url: string | null;
  notes: string | null;
}

const STATUS_BADGE: Record<string, { label: string; cls: string }> = {
  MENUNGGU_ANTAR: { label: "Menunggu Antar", cls: "bg-amber-100 text-amber-900 border-amber-200" },
  DIANTAR: { label: "Sedang Diantar", cls: "bg-sky-100 text-sky-900 border-sky-200" },
  DITERIMA_KLIEN: { label: "Diterima Klien", cls: "bg-emerald-100 text-emerald-900 border-emerald-200" },
  GAGAL_ANTAR: { label: "Gagal Antar", cls: "bg-rose-100 text-rose-800 border-rose-200" },
};

function getCurrentYm() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export default function TeknisiDistribusiInvoicePage() {
  const [rows, setRows] = useState<DistributionRow[]>([]);
  const [branches, setBranches] = useState<BranchItem[]>([]);
  const [arInvoices, setArInvoices] = useState<ArInvoiceOption[]>([]);
  const [couriers, setCouriers] = useState<CourierOption[]>([]);
  const [technicianSuggestions, setTechnicianSuggestions] = useState<string[]>([]);
  const [viewer, setViewer] = useState<{ id: string; role: string; full_name: string; canDelete: boolean } | null>(null);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const [branchFilter, setBranchFilter] = useState("ALL");
  const [yearFilter, setYearFilter] = useState("");
  const [monthFilter, setMonthFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [search, setSearch] = useState("");

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [invoiceSearch, setInvoiceSearch] = useState("");

  const todayIso = new Date().toISOString().slice(0, 10);
  const [form, setForm] = useState({
    invoice_id: "",
    invoice_number: "",
    client_name: "",
    branch_name: "",
    location: "",
    billing_period: todayIso.slice(0, 7),
    assigned_date: todayIso,
    assigned_user_id: "",
    courier_name: "",
    pic_penerima: "",
    status: "MENUNGGU_ANTAR" as DistributionRow["status"],
    notes: "",
  });

  // Modal Serah Terima (ramah mobile)
  const [handoverRow, setHandoverRow] = useState<DistributionRow | null>(null);
  const [handoverForm, setHandoverForm] = useState({
    delivered_date: todayIso,
    recipient_name: "",
    proof_photo_url: "",
    notes: "",
  });

  async function loadAll() {
    setLoading(true);
    setErrorMsg("");
    try {
      const qs = new URLSearchParams();
      if (branchFilter !== "ALL") qs.set("branch", branchFilter);
      if (yearFilter) qs.set("year", yearFilter);
      if (monthFilter) qs.set("month", monthFilter);
      if (statusFilter !== "ALL") qs.set("status", statusFilter);
      const res = await fetch(`/api/teknisi/distribusi-invoice?${qs.toString()}`);
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error || "Gagal memuat data distribusi invoice.");
      } else {
        setRows(json.data || []);
        const br: BranchItem[] = json.branches || [];
        setBranches(br);
        setArInvoices(json.arInvoices || []);
        setCouriers(json.couriers || []);
        setTechnicianSuggestions(json.technicianSuggestions || []);
        if (json.viewer) {
          setViewer(json.viewer);
          setForm((prev) => ({
            ...prev,
            branch_name: br.length === 1 ? br[0].name : prev.branch_name || br[0]?.name || "",
            ...(json.viewer.role === "TEKNISI"
              ? { assigned_user_id: json.viewer.id, courier_name: json.viewer.full_name }
              : {}),
          }));
        }
      }
    } catch {
      setErrorMsg("Koneksi terganggu saat memuat data distribusi invoice.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [branchFilter, yearFilter, monthFilter, statusFilter]);

  const isScopedRole =
    viewer?.role === "TEKNISI" || viewer?.role === "KEPALA_TEKNISI" || viewer?.role === "STAFF_AR";
  const hasNoBranch = !loading && isScopedRole && branches.length === 0;

  const resolveCourierDisplay = (r: DistributionRow) => {
    if (r.courier_name && r.courier_name.trim()) return r.courier_name.trim();
    if (r.assigned_user_id) {
      const matched = couriers.find((c) => c.id === r.assigned_user_id);
      if (matched?.full_name) return matched.full_name;
    }
    return "";
  };

  const resolvePicPenerima = (r: DistributionRow) => (r.pic_penerima ?? r.recipient_name ?? "").trim();

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) =>
      `${r.invoice_number} ${r.client_name} ${r.branch_name} ${r.location || ""} ${resolveCourierDisplay(r)} ${resolvePicPenerima(r)}`
        .toLowerCase()
        .includes(q)
    );
  }, [rows, search, couriers]);

  const kpi = useMemo(() => {
    const total = filtered.length;
    const menunggu = filtered.filter((r) => r.status === "MENUNGGU_ANTAR").length;
    const diantar = filtered.filter((r) => r.status === "DIANTAR").length;
    const diterima = filtered.filter((r) => r.status === "DITERIMA_KLIEN").length;
    return { total, menunggu, diantar, diterima };
  }, [filtered]);

  const pagination = useTablePagination(filtered, 20);

  function resetForm() {
    setEditingId(null);
    setInvoiceSearch("");
    setForm({
      invoice_id: "",
      invoice_number: "",
      client_name: "",
      branch_name: branches[0]?.name || "",
      location: "",
      billing_period: todayIso.slice(0, 7),
      assigned_date: todayIso,
      assigned_user_id: viewer?.role === "TEKNISI" ? viewer.id : "",
      courier_name: viewer?.role === "TEKNISI" ? viewer.full_name : "",
      pic_penerima: "",
      status: "MENUNGGU_ANTAR",
      notes: "",
    });
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setStatusMsg("");
    setErrorMsg("");
    try {
      const url = editingId ? `/api/teknisi/distribusi-invoice/${editingId}` : "/api/teknisi/distribusi-invoice";
      const method = editingId ? "PATCH" : "POST";
      const cleanCourier = form.courier_name.trim();
      const matchedCourier = cleanCourier
        ? couriers.find((c) => c.full_name.trim().toLowerCase() === cleanCourier.toLowerCase())
        : null;
      const cleanPic = form.pic_penerima.trim();
      const payload = {
        ...form,
        invoice_id: form.invoice_id || null,
        assigned_user_id: matchedCourier ? matchedCourier.id : null,
        location: form.location || null,
        courier_name: cleanCourier || null,
        pic_penerima: cleanPic || null,
        recipient_name: cleanPic || null,
        notes: form.notes || null,
      };
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (res.ok) {
        setStatusMsg(editingId ? "Tugas distribusi diperbarui." : "Tugas distribusi invoice berhasil ditambahkan.");
        resetForm();
        setShowForm(false);
        loadAll();
      } else {
        setErrorMsg(json.error || "Gagal menyimpan tugas distribusi.");
      }
    } catch {
      setErrorMsg("Kesalahan jaringan saat menyimpan tugas.");
    } finally {
      setSaving(false);
    }
  }

  async function handleUploadHandoverPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setErrorMsg("");
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/upload", { method: "POST", body: fd });
      const json = await res.json();
      if (res.ok && json.url) {
        setHandoverForm((p) => ({ ...p, proof_photo_url: json.url }));
      } else {
        setErrorMsg(json.error || "Gagal mengunggah foto tanda terima.");
      }
    } catch {
      setErrorMsg("Gagal mengunggah foto tanda terima.");
    } finally {
      setUploading(false);
    }
  }

  async function handleConfirmHandover(e: React.FormEvent) {
    e.preventDefault();
    if (!handoverRow) return;
    setSaving(true);
    setStatusMsg("");
    setErrorMsg("");
    try {
      const res = await fetch(`/api/teknisi/distribusi-invoice/${handoverRow.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: "DITERIMA_KLIEN",
          delivered_date: handoverForm.delivered_date,
          pic_penerima: handoverForm.recipient_name,
          recipient_name: handoverForm.recipient_name,
          proof_photo_url: handoverForm.proof_photo_url || null,
          notes: handoverForm.notes || handoverRow.notes || null,
        }),
      });
      const json = await res.json();
      if (res.ok) {
        setStatusMsg(`Invoice ${handoverRow.invoice_number} dikonfirmasi Diterima Klien (${handoverForm.recipient_name}).`);
        setHandoverRow(null);
        loadAll();
      } else {
        setErrorMsg(json.error || "Gagal menyimpan konfirmasi serah terima.");
      }
    } catch {
      setErrorMsg("Kesalahan jaringan saat konfirmasi serah terima.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(r: DistributionRow) {
    if (!window.confirm(`Hapus tugas distribusi invoice ${r.invoice_number} (${r.client_name})?`)) return;
    const res = await fetch(`/api/teknisi/distribusi-invoice/${r.id}`, { method: "DELETE" });
    const json = await res.json().catch(() => ({}));
    if (res.ok) {
      setStatusMsg("Tugas distribusi dihapus.");
      loadAll();
    } else {
      setErrorMsg(json.error || "Gagal menghapus tugas.");
    }
  }

  function handleExportCsv() {
    const headers = ["No", "Tgl Tugas", "No Invoice", "Klien / PT", "Cabang", "Lokasi", "Periode", "Teknisi Pengantar", "Status", "PIC Penerima", "Tgl Terima", "Catatan"];
    const lines = [
      headers.join(","),
      ...filtered.map((r, idx) =>
        [
          idx + 1,
          r.assigned_date,
          r.invoice_number,
          `"${String(r.client_name).replace(/"/g, '""')}"`,
          r.branch_name,
          `"${String(r.location || "").replace(/"/g, '""')}"`,
          r.billing_period || "",
          `"${String(resolveCourierDisplay(r)).replace(/"/g, '""')}"`,
          r.status,
          `"${String(resolvePicPenerima(r)).replace(/"/g, '""')}"`,
          r.delivered_date || "",
          `"${String(r.notes || "").replace(/"/g, '""')}"`,
        ].join(",")
      ),
    ];
    const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `distribusi-invoice-${formatPeriodSuffix(yearFilter, monthFilter)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#0B1F3A] flex items-center gap-2">
            <Send className="w-6 h-6 text-sky-600" aria-hidden="true" /> Distribusi Invoice
          </h1>
          <p className="text-sm text-slate-600">
            Penugasan antar fisik invoice oleh teknisi ke klien lengkap dengan bukti foto tanda terima dan sinkronisasi status AR.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-[#0B1F3A] hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" /> Export CSV
          </button>
          <button
            type="button"
            onClick={() => {
              if (showForm && !editingId) setShowForm(false);
              else {
                resetForm();
                setShowForm(true);
              }
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#122C52] cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" /> Tambah Tugas Distribusi
          </button>
        </div>
      </div>

      {hasNoBranch && (
        <div role="alert" className="rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-900 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" aria-hidden="true" />
          <span>Wilayah cabang akun Anda belum diatur. Hubungi Manager untuk mengatur cabang di menu Users &amp; Akses.</span>
        </div>
      )}

      {/* 4 Kartu KPI */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <div className="text-xs font-semibold text-slate-600">Total Distribusi</div>
          <div className="text-2xl font-extrabold text-[#0B1F3A] mt-0.5">{kpi.total}</div>
        </div>
        <div className="bg-white rounded-2xl border border-amber-200 p-4">
          <div className="text-xs font-semibold text-amber-800">Menunggu Antar</div>
          <div className="text-2xl font-extrabold text-amber-800 mt-0.5">{kpi.menunggu}</div>
        </div>
        <div className="bg-white rounded-2xl border border-sky-200 p-4">
          <div className="text-xs font-semibold text-sky-800">Sedang Diantar</div>
          <div className="text-2xl font-extrabold text-sky-800 mt-0.5">{kpi.diantar}</div>
        </div>
        <div className="bg-white rounded-2xl border border-emerald-200 p-4">
          <div className="text-xs font-semibold text-emerald-800">Diterima Klien</div>
          <div className="text-2xl font-extrabold text-emerald-800 mt-0.5">{kpi.diterima}</div>
        </div>
      </div>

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

      {/* Form Tambah / Edit Tugas Distribusi */}
      {showForm && (
        <form onSubmit={handleSubmit} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#0B1F3A]">
              {editingId ? "Edit Tugas Distribusi Invoice" : "Tambah Tugas Distribusi Invoice"}
            </h2>
            <button type="button" onClick={() => setShowForm(false)} className="p-1 cursor-pointer"><X className="w-4 h-4 text-slate-600" /></button>
          </div>

          {/* Shortcut Pilih dari Daftar Invoice AR */}
          <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-3.5 space-y-2">
            <label htmlFor="dist-ar-search" className="block text-[11px] font-bold text-[#0B1F3A]">
              Pilih dari Daftar Invoice AR (Opsional, Auto-Fill)
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                id="dist-ar-search"
                type="text"
                value={invoiceSearch}
                onChange={(e) => setInvoiceSearch(e.target.value)}
                placeholder="Cari No. Invoice, Klien / PT, Cabang..."
                className="w-full px-3 py-2 rounded-xl border border-indigo-200 text-xs bg-white"
              />
              <select
                aria-label="Pilih invoice AR"
                value={form.invoice_id}
                onChange={(e) => {
                  const iid = e.target.value;
                  const inv = arInvoices.find((x) => x.id === iid);
                  if (!inv) {
                    setForm((p) => ({ ...p, invoice_id: "" }));
                    return;
                  }
                  setForm((p) => ({
                    ...p,
                    invoice_id: inv.id,
                    invoice_number: inv.invoice_number,
                    client_name: inv.client_name,
                    branch_name: inv.branch_name,
                    billing_period: inv.billing_period || p.billing_period,
                  }));
                }}
                className="w-full px-3 py-2 rounded-xl border border-indigo-200 text-xs bg-white cursor-pointer"
              >
                <option value="">-- Pilih Invoice AR (atau isi manual) --</option>
                {arInvoices
                  .filter((inv) => {
                    const q = invoiceSearch.trim().toLowerCase();
                    if (!q) return true;
                    return `${inv.invoice_number} ${inv.client_name} ${inv.branch_name}`.toLowerCase().includes(q);
                  })
                  .slice(0, 60)
                  .map((inv) => (
                    <option key={inv.id} value={inv.id}>
                      {inv.invoice_number} | {inv.client_name} ({inv.branch_name})
                    </option>
                  ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">No. Invoice *</label>
              <input type="text" required value={form.invoice_number} onChange={(e) => setForm({ ...form, invoice_number: e.target.value })} placeholder="INV/AJI/202612/001" className="w-full px-3 py-2 rounded-xl border text-xs font-mono" />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Klien / PT *</label>
              <input type="text" required value={form.client_name} onChange={(e) => setForm({ ...form, client_name: e.target.value })} className="w-full px-3 py-2 rounded-xl border text-xs" />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Cabang *</label>
              <select required value={form.branch_name} onChange={(e) => setForm({ ...form, branch_name: e.target.value })} className="w-full px-3 py-2 rounded-xl border text-xs bg-white cursor-pointer">
                <option value="">Pilih Cabang</option>
                {branches.map((b) => <option key={b.id} value={b.name}>{b.name} ({b.code})</option>)}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Lokasi Klien</label>
              <input type="text" value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} placeholder="Alamat / Kawasan" className="w-full px-3 py-2 rounded-xl border text-xs" />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Periode Tagihan</label>
              <input type="month" value={form.billing_period} onChange={(e) => setForm({ ...form, billing_period: e.target.value })} className="w-full px-3 py-2 rounded-xl border text-xs" />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Tanggal Tugas</label>
              <input type="date" required value={form.assigned_date} onChange={(e) => setForm({ ...form, assigned_date: e.target.value })} className="w-full px-3 py-2 rounded-xl border text-xs" />
            </div>
            <div>
              <label htmlFor="dist-courier-input" className="block text-[11px] font-semibold text-slate-600 mb-1">
                Teknisi Pengantar
              </label>
              <input
                id="dist-courier-input"
                type="text"
                list="dist-courier-suggestions"
                value={form.courier_name}
                onChange={(e) => {
                  const text = e.target.value;
                  const matched = couriers.find(
                    (c) => c.full_name.trim().toLowerCase() === text.trim().toLowerCase()
                  );
                  setForm((p) => ({
                    ...p,
                    courier_name: text,
                    assigned_user_id: matched ? matched.id : "",
                  }));
                }}
                placeholder="Ketik nama teknisi pengantar atau pilih..."
                className="w-full px-3 py-2 rounded-xl border text-xs bg-white"
              />
              <datalist id="dist-courier-suggestions">
                {technicianSuggestions.map((name) => (
                  <option key={name} value={name} />
                ))}
              </datalist>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Status</label>
              <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as DistributionRow["status"] })} className="w-full px-3 py-2 rounded-xl border text-xs bg-white cursor-pointer">
                <option value="MENUNGGU_ANTAR">Menunggu Antar</option>
                <option value="DIANTAR">Sedang Diantar</option>
                <option value="DITERIMA_KLIEN">Diterima Klien</option>
                <option value="GAGAL_ANTAR">Gagal Antar</option>
              </select>
            </div>

            <div>
              <label htmlFor="dist-pic-penerima" className="block text-[11px] font-semibold text-slate-600 mb-1">
                PIC Penerima
              </label>
              <input
                id="dist-pic-penerima"
                type="text"
                value={form.pic_penerima}
                onChange={(e) => setForm({ ...form, pic_penerima: e.target.value })}
                placeholder="Nama penerima / bagian finance / resepsionis"
                className="w-full px-3 py-2 rounded-xl border text-xs"
              />
            </div>

            <div className="sm:col-span-1 lg:col-span-3">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Catatan</label>
              <input type="text" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Contoh: Titip ke resepsionis / serahkan langsung ke bagian finance" className="w-full px-3 py-2 rounded-xl border text-xs" />
            </div>
          </div>

          <div className="flex gap-2">
            <button type="submit" disabled={saving || hasNoBranch} className="px-5 py-2 rounded-xl bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#122C52] disabled:opacity-50 cursor-pointer">
              {saving ? "Menyimpan..." : editingId ? "Simpan Perubahan" : "Simpan Tugas"}
            </button>
            <button type="button" onClick={() => setShowForm(false)} className="px-4 py-2 rounded-xl border text-xs cursor-pointer">Batal</button>
          </div>
        </form>
      )}

      {/* Filter & Tabel */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[200px] max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" aria-hidden="true" />
            <input type="text" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Cari No. Invoice, Klien, Penerima..." className="w-full pl-9 pr-3 py-2 rounded-xl border text-xs" />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <YearMonthFilter
              idPrefix="distribusi-invoice"
              year={yearFilter}
              month={monthFilter}
              onYearChange={setYearFilter}
              onMonthChange={setMonthFilter}
            />
            <select aria-label="Filter status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="px-3 py-2 rounded-xl border text-xs bg-white font-semibold cursor-pointer">
              <option value="ALL">Semua Status</option>
              <option value="MENUNGGU_ANTAR">Menunggu Antar</option>
              <option value="DIANTAR">Sedang Diantar</option>
              <option value="DITERIMA_KLIEN">Diterima Klien</option>
              <option value="GAGAL_ANTAR">Gagal Antar</option>
            </select>
            <select aria-label="Filter cabang" value={branchFilter} onChange={(e) => setBranchFilter(e.target.value)} className="px-3 py-2 rounded-xl border text-xs bg-white font-semibold cursor-pointer">
              <option value="ALL">Semua Cabang ({branches.length})</option>
              {branches.map((b) => <option key={b.id} value={b.name}>{b.name} ({b.code})</option>)}
            </select>
            <PageSizeSelect id="distribusi-invoice-pagesize" value={pagination.pageSize} onChange={pagination.setPageSize} />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left whitespace-nowrap">
            <thead className="bg-[#0B1F3A] text-white">
              <tr>
                <th className="p-2.5">No</th>
                <th className="p-2.5">Tgl Tugas</th>
                <th className="p-2.5">No. Invoice</th>
                <th className="p-2.5">Klien / PT</th>
                <th className="p-2.5">Cabang &amp; Lokasi</th>
                <th className="p-2.5">Teknisi Pengantar</th>
                <th className="p-2.5 text-center">Status</th>
                <th className="p-2.5">PIC Penerima</th>
                <th className="p-2.5 text-center">Bukti Foto</th>
                <th className="p-2.5 text-center">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={10} className="p-6 text-center text-slate-500">Memuat daftar distribusi invoice...</td></tr>
              ) : filtered.length === 0 ? (
                <tr><td colSpan={10} className="p-6 text-center text-slate-500">Belum ada tugas distribusi pada filter ini.</td></tr>
              ) : (
                pagination.paginatedItems.map((r, idx) => {
                  const badge = STATUS_BADGE[r.status] || STATUS_BADGE.MENUNGGU_ANTAR;
                  return (
                    <tr key={r.id} className="border-b hover:bg-slate-50/70 align-top">
                      <td className="p-2.5">{pagination.startIndex + idx + 1}</td>
                      <td className="p-2.5 font-semibold">{r.assigned_date}</td>
                      <td className="p-2.5">
                        <div className="font-mono font-bold text-[#0B1F3A]">{r.invoice_number}</div>
                        {r.billing_period && <div className="text-[10px] text-slate-500">Periode: {r.billing_period}</div>}
                      </td>
                      <td className="p-2.5 font-semibold text-[#0B1F3A]">{r.client_name}</td>
                      <td className="p-2.5 whitespace-normal max-w-[180px]">
                        <div className="font-semibold">{r.branch_name}</div>
                        {r.location && <div className="text-[10px] text-slate-500">{r.location}</div>}
                      </td>
                      <td className="p-2.5">{resolveCourierDisplay(r) || "-"}</td>
                      <td className="p-2.5 text-center">
                        <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${badge.cls}`}>
                          {badge.label}
                        </span>
                      </td>
                      <td className="p-2.5">
                        {resolvePicPenerima(r) ? (
                          <div>
                            <div className="font-semibold text-emerald-800">{resolvePicPenerima(r)}</div>
                            {r.delivered_date && <div className="text-[10px] text-slate-500">{r.delivered_date}</div>}
                          </div>
                        ) : (
                          <span className="text-slate-400">-</span>
                        )}
                      </td>
                      <td className="p-2.5 text-center">
                        {r.proof_photo_url ? (
                          <button type="button" onClick={() => setPreviewUrl(r.proof_photo_url)} className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 font-semibold hover:bg-emerald-100 cursor-pointer">
                            <ImageIcon className="w-3 h-3" aria-hidden="true" /> Lihat
                          </button>
                        ) : (
                          <span className="text-slate-400">-</span>
                        )}
                      </td>
                      <td className="p-2.5 text-center">
                        <div className="flex items-center justify-center gap-1">
                          {r.status !== "DITERIMA_KLIEN" && (
                            <button
                              type="button"
                              onClick={() => {
                                setHandoverRow(r);
                                setHandoverForm({
                                  delivered_date: todayIso,
                                  recipient_name: resolvePicPenerima(r),
                                  proof_photo_url: r.proof_photo_url || "",
                                  notes: r.notes || "",
                                });
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-semibold hover:bg-emerald-700 cursor-pointer"
                            >
                              <CheckCircle2 className="w-3 h-3" aria-hidden="true" /> Serah Terima
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(r.id);
                              setForm({
                                invoice_id: r.invoice_id || "",
                                invoice_number: r.invoice_number,
                                client_name: r.client_name,
                                branch_name: r.branch_name,
                                location: r.location || "",
                                billing_period: r.billing_period || todayIso.slice(0, 7),
                                assigned_date: r.assigned_date,
                                assigned_user_id: r.assigned_user_id || "",
                                courier_name: resolveCourierDisplay(r),
                                pic_penerima: resolvePicPenerima(r),
                                status: r.status,
                                notes: r.notes || "",
                              });
                              setShowForm(true);
                              window.scrollTo({ top: 0, behavior: "smooth" });
                            }}
                            className="px-2 py-1 rounded bg-sky-50 text-[#0B1F3A] font-semibold hover:bg-sky-100 cursor-pointer"
                          >
                            Edit
                          </button>
                          {viewer?.canDelete && (
                            <button type="button" onClick={() => handleDelete(r)} className="px-2 py-1 rounded bg-rose-50 text-rose-800 font-semibold hover:bg-rose-100 cursor-pointer">
                              Hapus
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
        {!loading && (
          <TablePaginationBar
            currentPage={pagination.currentPage}
            totalPages={pagination.totalPages}
            totalItems={pagination.totalItems}
            startIndex={pagination.startIndex}
            endIndex={pagination.endIndex}
            pageSize={pagination.pageSize}
            onPageChange={pagination.setCurrentPage}
            className="px-0 pb-0"
          />
        )}
      </div>

      {/* Modal Serah Terima (Ramah Mobile untuk Teknisi Lapangan) */}
      {handoverRow && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4" onClick={() => setHandoverRow(null)}>
          <form onSubmit={handleConfirmHandover} className="bg-white rounded-2xl max-w-md w-full p-5 space-y-4 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between border-b pb-3">
              <div>
                <h2 className="text-sm font-bold text-[#0B1F3A]">Konfirmasi Serah Terima Invoice</h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  <span className="font-mono font-bold">{handoverRow.invoice_number}</span> | {handoverRow.client_name}
                </p>
              </div>
              <button type="button" onClick={() => setHandoverRow(null)} className="p-1 cursor-pointer"><X className="w-4 h-4" /></button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Tanggal Diterima *</label>
                <input type="date" required value={handoverForm.delivered_date} onChange={(e) => setHandoverForm({ ...handoverForm, delivered_date: e.target.value })} className="w-full px-3 py-2.5 rounded-xl border text-xs" />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">PIC Penerima *</label>
                <input type="text" required minLength={2} value={handoverForm.recipient_name} onChange={(e) => setHandoverForm({ ...handoverForm, recipient_name: e.target.value })} placeholder="Nama penerima / bagian finance / resepsionis" className="w-full px-3 py-2.5 rounded-xl border text-xs" />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Foto Bukti Tanda Terima / Stempel</label>
                <input type="file" accept="image/jpeg,image/png,image/webp,.pdf" capture="environment" onChange={handleUploadHandoverPhoto} className="w-full text-xs border rounded-xl p-2" />
                {uploading && <p className="text-[11px] text-sky-700 mt-1">Mengunggah foto...</p>}
                {handoverForm.proof_photo_url && (
                  <p className="text-[11px] text-emerald-700 font-semibold mt-1">Foto tanda terima berhasil diunggah.</p>
                )}
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Catatan (Opsional)</label>
                <textarea rows={2} value={handoverForm.notes} onChange={(e) => setHandoverForm({ ...handoverForm, notes: e.target.value })} placeholder="Catatan serah terima di lokasi..." className="w-full px-3 py-2 rounded-xl border text-xs" />
              </div>
            </div>

            <div className="flex gap-2 pt-1">
              <button type="submit" disabled={saving || uploading} className="flex-1 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 disabled:opacity-50 cursor-pointer">
                {saving ? "Menyimpan..." : "Konfirmasi Diterima Klien"}
              </button>
              <button type="button" onClick={() => setHandoverRow(null)} className="px-4 py-2.5 rounded-xl border text-xs cursor-pointer">
                Batal
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Preview Bukti Foto */}
      {previewUrl && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4" onClick={() => setPreviewUrl(null)}>
          <div className="bg-white rounded-2xl max-w-2xl w-full p-4 space-y-3" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b pb-2">
              <span className="font-bold text-sm text-[#0B1F3A]">Bukti Tanda Terima Invoice</span>
              <button type="button" onClick={() => setPreviewUrl(null)} className="p-1 cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            {previewUrl.toLowerCase().endsWith(".pdf") ? (
              <iframe src={previewUrl} className="w-full h-[70vh] rounded-xl border" title="Preview PDF" />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={previewUrl} alt="Bukti tanda terima invoice" className="max-h-[70vh] mx-auto rounded-xl object-contain" />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
