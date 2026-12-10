"use client";

import { NumericInput } from "@/components/ui/NumericInput";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { parseArInvoiceSpreadsheet } from "@/lib/ar-invoice-import";
import { FileText, Plus, Search, X, Printer, Download, Upload, AlertTriangle, Trash2 } from "lucide-react";
import { formatRupiahAr } from "@/lib/ar-helpers";
import { PageSizeSelect, TablePaginationBar } from "@/components/ui/TablePagination";
import { useTablePagination } from "@/hooks/useTablePagination";

interface BranchItem { id: string; code: string; name: string; }
interface ContractOpt {
  id: string;
  client_name: string;
  branch_name: string;
  monthly_fee: number;
  top_days: number;
  npwp: string | null;
}

interface ArInvoice {
  id: string;
  invoice_number: string;
  contract_id: string | null;
  client_name: string;
  branch_name: string;
  category: "SEWA" | "JUAL_MESIN" | "SPAREPART";
  billing_period: string | null;
  issue_date: string;
  due_date: string;
  subtotal: number;
  ppn_amount: number;
  total_amount: number;
  paid_amount: number;
  pph23_amount: number;
  faktur_pajak_no: string | null;
  status: string;
  effective_status: "DRAFT" | "TERKIRIM" | "PARSIAL" | "LUNAS" | "JATUH_TEMPO";
  remaining_amount: number;
  days_overdue: number;
  notes: string | null;
  npwp?: string | null;
  machine_type?: string | null;
  sn?: string | null;
}

function addDaysIso(baseIso: string, days: number) {
  const d = new Date(`${baseIso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

const STATUS_BADGE: Record<string, string> = {
  DRAFT: "bg-slate-100 text-slate-700 border-slate-200",
  TERKIRIM: "bg-sky-100 text-sky-900 border-sky-200",
  PARSIAL: "bg-amber-100 text-amber-900 border-amber-200",
  LUNAS: "bg-emerald-100 text-emerald-900 border-emerald-200",
  JATUH_TEMPO: "bg-rose-100 text-rose-800 border-rose-200",
};

export default function ArInvoicePage() {
  const [branches, setBranches] = useState<BranchItem[]>([]);
  const [contracts, setContracts] = useState<ContractOpt[]>([]);
  const [invoices, setInvoices] = useState<ArInvoice[]>([]);
  const [nextInvNum, setNextInvNum] = useState("");
  const [viewerRole, setViewerRole] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  const [branchFilter, setBranchFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [search, setSearch] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [printInvoice, setPrintInvoice] = useState<ArInvoice | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [deletingBulk, setDeletingBulk] = useState(false);
  const [deleteAllModalOpen, setDeleteAllModalOpen] = useState(false);
  const [importProgress, setImportProgress] = useState<{
    active: boolean;
    processed: number;
    total: number;
    formatLabel: string;
  } | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);

  const todayIso = new Date().toISOString().slice(0, 10);
  const [form, setForm] = useState({
    invoice_number: "",
    contract_id: "",
    client_name: "",
    branch_name: "",
    category: "SEWA" as "SEWA" | "JUAL_MESIN" | "SPAREPART",
    billing_period: todayIso.slice(0, 7),
    issue_date: todayIso,
    due_date: addDaysIso(todayIso, 30),
    subtotal: 0,
    include_ppn: true,
    faktur_pajak_no: "",
    status: "TERKIRIM" as "DRAFT" | "TERKIRIM" | "PARSIAL" | "LUNAS" | "JATUH_TEMPO",
    notes: "",
  });

  async function loadAll() {
    setLoading(true);
    setErrorMsg("");
    try {
      const qs = new URLSearchParams();
      if (branchFilter !== "ALL") qs.set("branch", branchFilter);
      if (statusFilter !== "ALL") qs.set("status", statusFilter);
      const res = await fetch(`/api/ar/invoices?${qs.toString()}`);
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error || "Gagal memuat daftar invoice.");
      } else {
        const br: BranchItem[] = json.branches || [];
        setBranches(br);
        setContracts(json.contracts || []);
        setInvoices(json.invoices || []);
        setNextInvNum(json.nextInvoiceNumber || "");
        if (json.viewer?.role) setViewerRole(json.viewer.role);
        if (br.length === 1) {
          setForm((prev) => ({ ...prev, branch_name: br[0].name }));
        }
      }
    } catch {
      setErrorMsg("Koneksi terganggu saat memuat invoice.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [branchFilter, statusFilter]);

  const canDelete = viewerRole === "ADMIN" || viewerRole === "MANAGER_AR";
  const hasNoBranch = !loading && viewerRole === "STAFF_AR" && branches.length === 0;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return invoices;
    return invoices.filter((i) =>
      `${i.invoice_number} ${i.client_name} ${i.branch_name} ${i.faktur_pajak_no || ""} ${i.category}`
        .toLowerCase()
        .includes(q)
    );
  }, [invoices, search]);

  const pagination = useTablePagination(filtered, 20);

  const previewPpn = form.include_ppn ? Math.round(Number(form.subtotal || 0) * 0.11) : 0;
  const previewTotal = Number(form.subtotal || 0) + previewPpn;

  function openNewForm() {
    setEditingId(null);
    setForm({
      invoice_number: nextInvNum,
      contract_id: "",
      client_name: "",
      branch_name: branches[0]?.name || "",
      category: "SEWA",
      billing_period: todayIso.slice(0, 7),
      issue_date: todayIso,
      due_date: addDaysIso(todayIso, 30),
      subtotal: 0,
      include_ppn: true,
      faktur_pajak_no: "",
      status: "TERKIRIM",
      notes: "",
    });
    setShowForm(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setStatusMsg("");
    setErrorMsg("");
    try {
      const method = editingId ? "PATCH" : "POST";
      const body = editingId ? { id: editingId, ...form } : form;
      const res = await fetch("/api/ar/invoices", {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (res.ok) {
        setStatusMsg(editingId ? "Invoice berhasil diperbarui." : `Invoice ${json.data?.invoice_number || ""} berhasil dibuat.`);
        setShowForm(false);
        setEditingId(null);
        loadAll();
      } else {
        setErrorMsg(json.error || "Gagal menyimpan invoice.");
      }
    } catch {
      setErrorMsg("Kesalahan jaringan saat menyimpan invoice.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(inv: ArInvoice) {
    if (!window.confirm(`Hapus invoice ${inv.invoice_number} (${inv.client_name})?`)) return;
    const res = await fetch(`/api/ar/invoices?id=${encodeURIComponent(inv.id)}`, { method: "DELETE" });
    const json = await res.json().catch(() => ({}));
    if (res.ok) {
      setStatusMsg(`Invoice ${inv.invoice_number} dihapus.`);
      setSelectedIds((prev) => {
        const next = new Set(prev);
        next.delete(inv.id);
        return next;
      });
      loadAll();
    } else {
      setErrorMsg(json.error || "Gagal menghapus invoice.");
    }
  }

  function toggleSelectRow(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleSelectVisiblePage() {
    const visibleIds = pagination.paginatedItems.map((i) => i.id);
    if (visibleIds.length === 0) return;
    setSelectedIds((prev) => {
      const allSelected = visibleIds.every((id) => prev.has(id));
      const next = new Set(prev);
      if (allSelected) {
        visibleIds.forEach((id) => next.delete(id));
      } else {
        visibleIds.forEach((id) => next.add(id));
      }
      return next;
    });
  }

  async function handleBulkDeleteSelected() {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    if (!window.confirm(`Yakin ingin menghapus ${ids.length} invoice AR yang dicentang secara permanen?`)) return;
    setDeletingBulk(true);
    setErrorMsg("");
    setStatusMsg("");
    try {
      const res = await fetch("/api/ar/invoices", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Gagal menghapus invoice terpilih.");
      setSelectedIds(new Set());
      setStatusMsg(`Berhasil menghapus ${json.deletedCount ?? ids.length} invoice terpilih.`);
      await loadAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Gagal menghapus invoice terpilih.");
    } finally {
      setDeletingBulk(false);
    }
  }

  async function handleDeleteAllInvoices() {
    setDeletingBulk(true);
    setErrorMsg("");
    setStatusMsg("");
    try {
      const res = await fetch("/api/ar/invoices", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ deleteAll: true }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Gagal menghapus semua data invoice AR.");
      setDeleteAllModalOpen(false);
      setSelectedIds(new Set());
      setStatusMsg(`Berhasil menghapus seluruh data Invoice AR (${json.deletedCount ?? invoices.length} data).`);
      await loadAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Gagal menghapus semua data invoice AR.");
    } finally {
      setDeletingBulk(false);
    }
  }

  function handleExportCsv() {
    const headers = ["No Invoice", "Klien", "Cabang", "Kategori", "Periode", "Tgl Terbit", "Jatuh Tempo", "Subtotal", "PPN", "Total", "Terbayar", "PPh 23", "Sisa", "Status", "No Faktur Pajak"];
    const lines = [
      headers.join(","),
      ...filtered.map((i) =>
        [
          i.invoice_number,
          `"${String(i.client_name).replace(/"/g, '""')}"`,
          i.branch_name,
          i.category,
          i.billing_period || "",
          i.issue_date,
          i.due_date,
          i.subtotal,
          i.ppn_amount,
          i.total_amount,
          i.paid_amount,
          i.pph23_amount,
          i.remaining_amount,
          i.effective_status,
          i.faktur_pajak_no || "",
        ].join(",")
      ),
    ];
    const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `daftar-invoice-ar-${todayIso}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleImportFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg("");
    setStatusMsg("");
    setImportProgress({ active: true, processed: 0, total: 0, formatLabel: "Membaca file..." });
    try {
      const parsed = await parseArInvoiceSpreadsheet(file, branches[0]?.name || "Jakarta", todayIso);
      const rows = parsed.rows;
      if (rows.length === 0) {
        setErrorMsg("Tidak ditemukan baris invoice yang valid pada file tersebut.");
        return;
      }

      const formatLabel =
        parsed.format === "LAPORAN_ANALISA_PIUTANG"
          ? "Laporan Analisa Piutang"
          : "Tabel Datar CSV/Excel";

      const BATCH_SIZE = 100;
      let totalInserted = 0;
      let totalUpdated = 0;
      let totalFailed = 0;

      setImportProgress({ active: true, processed: 0, total: rows.length, formatLabel });

      for (let offset = 0; offset < rows.length; offset += BATCH_SIZE) {
        const chunk = rows.slice(offset, offset + BATCH_SIZE);
        const res = await fetch("/api/ar/invoices", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "BULK_IMPORT", rows: chunk }),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(json.error || `Gagal menyimpan batch baris ${offset + 1}-${offset + chunk.length}.`);
        }
        totalInserted += Number(json.inserted || 0);
        totalUpdated += Number(json.updated || 0);
        totalFailed += Number(json.failed || 0);

        setImportProgress({
          active: true,
          processed: Math.min(rows.length, offset + chunk.length),
          total: rows.length,
          formatLabel,
        });
      }

      setStatusMsg(
        `Import selesai (${formatLabel}): Berhasil mengimpor ${totalInserted.toLocaleString("id-ID")} invoice baru, ${totalUpdated.toLocaleString("id-ID")} diperbarui/dilewati${totalFailed > 0 ? `, ${totalFailed} gagal` : ""}.`
      );
      await loadAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Gagal membaca atau mengimpor file Excel/CSV.");
    } finally {
      setImportProgress(null);
      if (importInputRef.current) importInputRef.current.value = "";
    }
  }

  function handlePrintBrowser() {
    window.print();
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3 print:hidden">
        <div>
          <h1 className="text-2xl font-bold text-[#0B1F3A] flex items-center gap-2">
            <FileText className="w-6 h-6 text-sky-600" aria-hidden="true" /> Daftar Invoice AR
          </h1>
          <p className="text-sm text-slate-600">
            Kelola penerbitan invoice, PPN 11%, nomor Faktur Pajak, cetak invoice resmi, serta export/import data.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={handleExportCsv} disabled={filtered.length === 0} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-[#0B1F3A] hover:bg-slate-50 disabled:opacity-50 cursor-pointer">
            <Download className="w-3.5 h-3.5" aria-hidden="true" /> Export CSV
          </button>
          <input ref={importInputRef} type="file" accept=".xlsx,.xls,.csv" onChange={handleImportFile} className="hidden" />
          <button
            type="button"
            disabled={Boolean(importProgress?.active)}
            onClick={() => importInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-emerald-300 bg-emerald-50 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 disabled:opacity-50 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" aria-hidden="true" />
            {importProgress?.active ? "Mengimpor..." : "Import Excel/CSV"}
          </button>
          {canDelete && (
            <button
              type="button"
              disabled={deletingBulk || invoices.length === 0}
              onClick={() => {
                if (selectedIds.size > 0) handleBulkDeleteSelected();
                else setDeleteAllModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              {deletingBulk
                ? "Menghapus..."
                : selectedIds.size > 0
                  ? `Hapus Terpilih (${selectedIds.size})`
                  : "Hapus Data"}
            </button>
          )}
          <button type="button" onClick={openNewForm} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#122C52] cursor-pointer">
            <Plus className="w-3.5 h-3.5" aria-hidden="true" /> Buat Invoice
          </button>
        </div>
      </div>

      {importProgress?.active && (
        <div className="rounded-2xl border border-sky-200 bg-sky-50 px-4 py-3 space-y-2 print:hidden">
          <div className="flex items-center justify-between text-xs font-bold text-[#0F1C2E]">
            <span>
              {importProgress.total > 0
                ? `Mengimpor ${importProgress.processed.toLocaleString("id-ID")} / ${importProgress.total.toLocaleString("id-ID")} invoice (${importProgress.formatLabel})...`
                : `${importProgress.formatLabel}`}
            </span>
            {importProgress.total > 0 && (
              <span className="text-sky-800">
                {Math.round((importProgress.processed / importProgress.total) * 100)}%
              </span>
            )}
          </div>
          {importProgress.total > 0 && (
            <div className="w-full h-2 rounded-full bg-sky-200 overflow-hidden">
              <div
                className="h-full bg-[#00A8E8] transition-all duration-200"
                style={{ width: `${Math.min(100, Math.round((importProgress.processed / importProgress.total) * 100))}%` }}
              />
            </div>
          )}
        </div>
      )}

      {hasNoBranch && (
        <div role="alert" className="rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-900 flex items-start gap-2 print:hidden">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" aria-hidden="true" />
          <span>Wilayah cabang akun Staff AR Anda belum diatur. Hubungi Manager AR untuk mengatur cabang di menu Users &amp; Akses AR.</span>
        </div>
      )}

      {(statusMsg || errorMsg) && (
        <div className="space-y-2 print:hidden">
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

      {/* Form Tambah / Edit Invoice */}
      {showForm && (
        <form onSubmit={handleSubmit} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 print:hidden">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#0B1F3A]">{editingId ? "Edit Invoice" : "Buat Invoice Baru"}</h2>
            <button type="button" onClick={() => setShowForm(false)} className="p-1 cursor-pointer"><X className="w-4 h-4 text-slate-600" /></button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Nomor Invoice</label>
              <input type="text" value={form.invoice_number} onChange={(e) => setForm({ ...form, invoice_number: e.target.value })} placeholder="Otomatis INV/AJI/..." className="w-full px-3 py-2 rounded-xl border text-xs font-mono" />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Ambil dari Kontrak (Opsional)</label>
              <select
                value={form.contract_id}
                onChange={(e) => {
                  const cid = e.target.value;
                  const c = contracts.find((x) => x.id === cid);
                  if (!c) {
                    setForm((p) => ({ ...p, contract_id: "" }));
                    return;
                  }
                  setForm((p) => ({
                    ...p,
                    contract_id: c.id,
                    client_name: c.client_name,
                    branch_name: c.branch_name,
                    subtotal: c.monthly_fee,
                    due_date: addDaysIso(p.issue_date, c.top_days || 30),
                  }));
                }}
                className="w-full px-3 py-2 rounded-xl border text-xs bg-white cursor-pointer"
              >
                <option value="">-- Isi manual --</option>
                {contracts.map((c) => <option key={c.id} value={c.id}>{c.client_name} ({c.branch_name})</option>)}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Nama Klien / PT *</label>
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
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Kategori</label>
              <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value as "SEWA" | "JUAL_MESIN" | "SPAREPART" })} className="w-full px-3 py-2 rounded-xl border text-xs bg-white cursor-pointer">
                <option value="SEWA">SEWA</option>
                <option value="JUAL_MESIN">JUAL MESIN</option>
                <option value="SPAREPART">SPAREPART</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Tanggal Terbit *</label>
              <input type="date" required value={form.issue_date} onChange={(e) => setForm({ ...form, issue_date: e.target.value, billing_period: e.target.value.slice(0, 7) })} className="w-full px-3 py-2 rounded-xl border text-xs" />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Tanggal Jatuh Tempo *</label>
              <input type="date" required value={form.due_date} onChange={(e) => setForm({ ...form, due_date: e.target.value })} className="w-full px-3 py-2 rounded-xl border text-xs" />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">No. Faktur Pajak</label>
              <input type="text" value={form.faktur_pajak_no} onChange={(e) => setForm({ ...form, faktur_pajak_no: e.target.value })} placeholder="010.000-26..." className="w-full px-3 py-2 rounded-xl border text-xs font-mono" />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Subtotal (Rp) *</label>
              <NumericInput required min={0} value={form.subtotal} onValueChange={(v) => setForm({ ...form, subtotal: v })} className="w-full px-3 py-2 rounded-xl border text-xs tabular-nums" />
            </div>
            <div className="flex items-center pt-4">
              <label className="flex items-center gap-2 text-xs font-semibold text-[#0B1F3A] cursor-pointer">
                <input type="checkbox" checked={form.include_ppn} onChange={(e) => setForm({ ...form, include_ppn: e.target.checked })} className="w-4 h-4 accent-sky-600 cursor-pointer" />
                <span>Kenakan PPN 11% ({formatRupiahAr(previewPpn)})</span>
              </label>
            </div>
            <div className="rounded-xl bg-sky-50 border border-sky-200 px-3 py-2">
              <div className="text-[10px] text-sky-800 font-semibold">Total Tagihan</div>
              <div className="text-sm font-extrabold text-[#0B1F3A]">{formatRupiahAr(previewTotal)}</div>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Status Awal</label>
              <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as "DRAFT" | "TERKIRIM" })} className="w-full px-3 py-2 rounded-xl border text-xs bg-white cursor-pointer">
                <option value="TERKIRIM">TERKIRIM</option>
                <option value="DRAFT">DRAFT</option>
              </select>
            </div>

            <div className="sm:col-span-2 lg:col-span-4">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Keterangan / Rincian Tagihan</label>
              <textarea rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Detail periode sewa, mesin, atau catatan tagihan..." className="w-full px-3 py-2 rounded-xl border text-xs" />
            </div>
          </div>

          <div className="flex gap-2">
            <button type="submit" disabled={saving || hasNoBranch} className="px-5 py-2 rounded-xl bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#122C52] disabled:opacity-50 cursor-pointer">
              {saving ? "Menyimpan..." : editingId ? "Simpan Perubahan" : "Terbitkan Invoice"}
            </button>
            <button type="button" onClick={() => setShowForm(false)} className="px-4 py-2 rounded-xl border text-xs cursor-pointer">Batal</button>
          </div>
        </form>
      )}

      {/* Tabel Invoice */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[200px] max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" aria-hidden="true" />
            <input type="text" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Cari no invoice, klien, faktur pajak..." className="w-full pl-9 pr-3 py-2 rounded-xl border text-xs" />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select aria-label="Filter status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="px-3 py-2 rounded-xl border text-xs bg-white font-semibold cursor-pointer">
              <option value="ALL">Semua Status</option>
              <option value="DRAFT">DRAFT</option>
              <option value="TERKIRIM">TERKIRIM</option>
              <option value="PARSIAL">PARSIAL</option>
              <option value="JATUH_TEMPO">JATUH TEMPO</option>
              <option value="LUNAS">LUNAS</option>
            </select>
            <select aria-label="Filter cabang" value={branchFilter} onChange={(e) => setBranchFilter(e.target.value)} className="px-3 py-2 rounded-xl border text-xs bg-white font-semibold cursor-pointer">
              <option value="ALL">Semua Cabang ({branches.length})</option>
              {branches.map((b) => <option key={b.id} value={b.name}>{b.name} ({b.code})</option>)}
            </select>
            <PageSizeSelect id="ar-invoice-pagesize" value={pagination.pageSize} onChange={pagination.setPageSize} />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left whitespace-nowrap">
            <thead className="bg-[#0B1F3A] text-white">
              <tr>
                {canDelete && (
                  <th className="p-2.5 w-9 text-center">
                    <input
                      type="checkbox"
                      aria-label="Pilih semua invoice di halaman ini"
                      checked={
                        pagination.paginatedItems.length > 0 &&
                        pagination.paginatedItems.every((i) => selectedIds.has(i.id))
                      }
                      onChange={toggleSelectVisiblePage}
                      className="w-3.5 h-3.5 rounded accent-[#00A8E8] cursor-pointer"
                    />
                  </th>
                )}
                <th className="p-2.5">No. Invoice</th>
                <th className="p-2.5">Klien / PT</th>
                <th className="p-2.5">Cabang</th>
                <th className="p-2.5">Jatuh Tempo</th>
                <th className="p-2.5 text-right">Total Tagihan</th>
                <th className="p-2.5 text-right">Sisa Piutang</th>
                <th className="p-2.5 text-center">Status</th>
                <th className="p-2.5 text-center">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={canDelete ? 9 : 8} className="p-6 text-center text-slate-500">Memuat daftar invoice...</td></tr>
              ) : filtered.length === 0 ? (
                <tr><td colSpan={canDelete ? 9 : 8} className="p-6 text-center text-slate-500">Belum ada invoice sesuai filter.</td></tr>
              ) : (
                pagination.paginatedItems.map((inv) => {
                  const isChecked = selectedIds.has(inv.id);
                  return (
                  <tr key={inv.id} className={`border-b ${isChecked ? "bg-sky-50/80" : "hover:bg-slate-50/70"}`}>
                    {canDelete && (
                      <td className="p-2.5 text-center">
                        <input
                          type="checkbox"
                          aria-label={`Pilih ${inv.invoice_number}`}
                          checked={isChecked}
                          onChange={() => toggleSelectRow(inv.id)}
                          className="w-3.5 h-3.5 rounded accent-[#0F1C2E] cursor-pointer"
                        />
                      </td>
                    )}
                    <td className="p-2.5">
                      <div className="font-mono font-bold text-[#0B1F3A]">{inv.invoice_number}</div>
                      <div className="text-[10px] text-slate-500">{inv.category} {inv.faktur_pajak_no ? `| FP: ${inv.faktur_pajak_no}` : ""}</div>
                    </td>
                    <td className="p-2.5 font-semibold text-[#0B1F3A]">{inv.client_name}</td>
                    <td className="p-2.5">{inv.branch_name}</td>
                    <td className="p-2.5">
                      <div>{inv.due_date}</div>
                      {inv.days_overdue > 0 && (
                        <div className="text-[10px] font-bold text-rose-700">Telat {inv.days_overdue} hari</div>
                      )}
                    </td>
                    <td className="p-2.5 text-right font-bold text-[#0B1F3A]">{formatRupiahAr(inv.total_amount)}</td>
                    <td className="p-2.5 text-right font-bold text-rose-700">{formatRupiahAr(inv.remaining_amount)}</td>
                    <td className="p-2.5 text-center">
                      <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${STATUS_BADGE[inv.effective_status] || STATUS_BADGE.TERKIRIM}`}>
                        {inv.effective_status.replace("_", " ")}
                      </span>
                    </td>
                    <td className="p-2.5 text-center space-x-1">
                      <button type="button" onClick={() => setPrintInvoice(inv)} className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-50 text-emerald-800 font-semibold hover:bg-emerald-100 cursor-pointer">
                        <Printer className="w-3 h-3" aria-hidden="true" /> Cetak
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(inv.id);
                          setForm({
                            invoice_number: inv.invoice_number,
                            contract_id: inv.contract_id || "",
                            client_name: inv.client_name,
                            branch_name: inv.branch_name,
                            category: inv.category,
                            billing_period: inv.billing_period || (inv.issue_date || "").slice(0, 7),
                            issue_date: inv.issue_date,
                            due_date: inv.due_date,
                            subtotal: inv.subtotal,
                            include_ppn: inv.ppn_amount > 0,
                            faktur_pajak_no: inv.faktur_pajak_no || "",
                            status: inv.effective_status,
                            notes: inv.notes || "",
                          });
                          setShowForm(true);
                          window.scrollTo({ top: 0, behavior: "smooth" });
                        }}
                        className="px-2 py-1 rounded bg-sky-50 text-[#0B1F3A] font-semibold hover:bg-sky-100 cursor-pointer"
                      >
                        Edit
                      </button>
                      {canDelete && (
                        <button type="button" onClick={() => handleDelete(inv)} className="px-2 py-1 rounded bg-rose-50 text-rose-800 font-semibold hover:bg-rose-100 cursor-pointer">
                          Hapus
                        </button>
                      )}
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

      {/* Modal Cetak Invoice Resmi PT Aufa Jaya Indonesia */}
      {printInvoice && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4 print:static print:bg-white print:p-0">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-6 space-y-5 shadow-2xl print:shadow-none print:max-w-none print:rounded-none">
            <div className="flex items-center justify-between border-b pb-3 print:hidden">
              <span className="text-sm font-bold text-[#0B1F3A]">Preview Cetak Invoice</span>
              <div className="flex items-center gap-2">
                <button type="button" onClick={handlePrintBrowser} className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#0B1F3A] text-white text-xs font-semibold cursor-pointer">
                  <Printer className="w-3.5 h-3.5" aria-hidden="true" /> Cetak / Simpan PDF
                </button>
                <button type="button" onClick={() => setPrintInvoice(null)} className="p-1.5 rounded-lg border cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Kop Surat PT Aufa Jaya Indonesia */}
            <div className="flex items-start justify-between border-b-2 border-[#0B1F3A] pb-4">
              <div className="flex items-center gap-3">
                <img src="/logo-aufa.png" alt="PT Aufa Jaya Indonesia" className="w-12 h-12 object-contain" />
                <div>
                  <h2 className="text-lg font-extrabold text-[#0B1F3A]">PT AUFA JAYA INDONESIA</h2>
                  <p className="text-xs text-slate-600">Rental &amp; Penjualan Mesin Fotocopy | 11 Cabang Nasional</p>
                  <p className="text-[11px] text-slate-500">Divisi Finance &amp; Account Receivable ({printInvoice.branch_name})</p>
                </div>
              </div>
              <div className="text-right">
                <div className="text-xl font-extrabold text-[#0B1F3A] tracking-wide">INVOICE</div>
                <div className="text-xs font-mono font-bold text-sky-700">{printInvoice.invoice_number}</div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4 text-xs">
              <div>
                <div className="text-slate-500 font-semibold">Ditagihkan Kepada:</div>
                <div className="text-sm font-bold text-[#0B1F3A] mt-0.5">{printInvoice.client_name}</div>
                {printInvoice.npwp && <div className="text-slate-600">NPWP: {printInvoice.npwp}</div>}
                {printInvoice.machine_type && <div className="text-slate-600">Unit: {printInvoice.machine_type} {printInvoice.sn ? `(SN: ${printInvoice.sn})` : ""}</div>}
              </div>
              <div className="text-right space-y-1">
                <div><span className="text-slate-500">Tanggal Terbit:</span> <span className="font-semibold">{printInvoice.issue_date}</span></div>
                <div><span className="text-slate-500">Jatuh Tempo:</span> <span className="font-bold text-rose-700">{printInvoice.due_date}</span></div>
                {printInvoice.faktur_pajak_no && <div><span className="text-slate-500">No. Faktur Pajak:</span> <span className="font-mono font-semibold">{printInvoice.faktur_pajak_no}</span></div>}
              </div>
            </div>

            <table className="w-full text-xs border border-slate-200">
              <thead className="bg-slate-100 text-[#0B1F3A]">
                <tr>
                  <th className="p-2.5 text-left border-b">Deskripsi Tagihan</th>
                  <th className="p-2.5 text-right border-b">Nominal</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="p-3 border-b">
                    <div className="font-semibold text-[#0B1F3A]">Tagihan {printInvoice.category} {printInvoice.billing_period ? `Periode ${printInvoice.billing_period}` : ""}</div>
                    {printInvoice.notes && <div className="text-slate-600 mt-1 whitespace-pre-line">{printInvoice.notes}</div>}
                  </td>
                  <td className="p-3 text-right font-semibold border-b">{formatRupiahAr(printInvoice.subtotal)}</td>
                </tr>
                <tr>
                  <td className="p-2.5 text-right text-slate-600 border-b">PPN 11%</td>
                  <td className="p-2.5 text-right font-semibold border-b">{formatRupiahAr(printInvoice.ppn_amount)}</td>
                </tr>
                <tr className="bg-[#F4F8FC]">
                  <td className="p-3 text-right font-bold text-[#0B1F3A]">TOTAL TAGIHAN</td>
                  <td className="p-3 text-right text-base font-extrabold text-[#0B1F3A]">{formatRupiahAr(printInvoice.total_amount)}</td>
                </tr>
              </tbody>
            </table>

            <div className="flex justify-between items-end pt-4 text-xs">
              <div className="text-slate-600 max-w-xs">
                <p className="font-semibold text-[#0B1F3A]">Catatan Pembayaran:</p>
                <p>Mohon mencantumkan nomor invoice pada berita transfer dan mengirimkan bukti transfer ke tim Finance PT Aufa Jaya Indonesia.</p>
              </div>
              <div className="text-center">
                <p className="text-slate-500">Hormat kami,</p>
                <div className="h-14" />
                <p className="font-bold text-[#0B1F3A] border-t border-slate-400 pt-1 px-4">Finance &amp; AR PT Aufa Jaya Indonesia</p>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* Modal Konfirmasi Hapus Semua Data Invoice AR */}
      {deleteAllModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4 print:hidden"
          onClick={() => !deletingBulk && setDeleteAllModalOpen(false)}
        >
          <div
            className="bg-white rounded-2xl max-w-md w-full p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-xl bg-rose-100 text-rose-700 shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-bold text-[#0F1C2E] text-base">Hapus Semua Data Invoice AR?</h3>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  Anda belum mencentang baris tertentu. Jika melanjutkan, seluruh{" "}
                  <strong className="text-rose-700">{invoices.length.toLocaleString("id-ID")} data Invoice AR</strong>{" "}
                  akan dihapus permanen dari database. Untuk menghapus sebagian data saja, tutup dialog ini lalu centang checkbox di kolom paling kiri tabel.
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={deletingBulk}
                onClick={() => setDeleteAllModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={deletingBulk}
                onClick={handleDeleteAllInvoices}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
              >
                {deletingBulk
                  ? "Menghapus..."
                  : `Hapus Semua (${invoices.length.toLocaleString("id-ID")} Data)`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
