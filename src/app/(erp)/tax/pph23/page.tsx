"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  FileCheck,
  Search,
  RefreshCw,
  Plus,
  MessageCircle,
  Upload,
  ExternalLink,
  Trash2,
  X,
  Save,
} from "lucide-react";
import { PageSizeSelect, TablePaginationBar } from "@/components/ui/TablePagination";
import { useTablePagination } from "@/hooks/useTablePagination";

interface BupotRow {
  id: string;
  invoice_id: string | null;
  client_name: string;
  branch_name: string | null;
  invoice_number: string | null;
  tax_period: string;
  dpp_amount: number;
  pph23_amount: number;
  bupot_number: string | null;
  status: string;
  file_url: string | null;
  notes: string | null;
  pic_finance_name?: string;
  pic_finance_phone?: string;
}

const BRANCHES = [
  "Pusat", "Jakarta", "Bekasi", "Tangerang", "Bogor", "Bandung", "Semarang",
  "Surabaya", "Yogyakarta", "Malang", "Medan", "Palembang", "Makassar",
];

function formatRupiah(n: number) {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(n || 0);
}

function getDefaultPeriod() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function buildWaLink(row: BupotRow) {
  const digits = String(row.pic_finance_phone || "").replace(/\D/g, "");
  const normalized = digits.startsWith("0") ? `62${digits.slice(1)}` : digits;
  const msg = encodeURIComponent(
    `Halo Tim Finance ${row.client_name}, kami dari Divisi Tax PT Aufa Jaya Indonesia. Mohon bantuannya untuk mengirimkan Bukti Potong PPh 23 atas Invoice ${row.invoice_number || "-"} (Masa Pajak ${row.tax_period}, nominal PPh 23: ${formatRupiah(row.pph23_amount)}). Terima kasih.`
  );
  return normalized ? `https://wa.me/${normalized}?text=${msg}` : `https://wa.me/?text=${msg}`;
}

export default function TaxPph23Page() {
  const [period, setPeriod] = useState("");
  const [branch, setBranch] = useState("ALL");
  const [status, setStatus] = useState("ALL");
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<BupotRow[]>([]);
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const [summary, setSummary] = useState({ totalPph23: 0, belumMasukCount: 0, belumMasukAmount: 0, totalRows: 0 });
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState("");

  // Modal Create / Edit
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<BupotRow | null>(null);
  const [form, setForm] = useState({
    client_name: "",
    branch_name: "Jakarta",
    invoice_number: "",
    tax_period: getDefaultPeriod(),
    dpp_amount: 0,
    pph23_amount: 0,
    bupot_number: "",
    status: "BELUM_MASUK",
    file_url: "",
    notes: "",
  });
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);

  const pagination = useTablePagination(rows, 20);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams();
      if (period) params.set("period", period);
      if (branch !== "ALL") params.set("branch", branch);
      if (status !== "ALL") params.set("status", status);
      if (q.trim()) params.set("q", q.trim());
      const res = await fetch(`/api/tax/pph23?${params.toString()}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal memuat data PPh 23");
      setRows(json.data || []);
      setPendingSyncCount(json.pendingSyncCount || 0);
      setSummary(json.summary || { totalPph23: 0, belumMasukCount: 0, belumMasukAmount: 0, totalRows: 0 });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Terjadi kesalahan");
    } finally {
      setLoading(false);
    }
  }, [period, branch, status, q]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleSyncFromAr() {
    setSyncing(true);
    try {
      const res = await fetch("/api/tax/pph23", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "sync_from_ar" }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal sinkronisasi");
      alert(json.message || "Sinkronisasi selesai");
      loadData();
    } catch (e) {
      alert(e instanceof Error ? e.message : "Gagal sinkronisasi");
    } finally {
      setSyncing(false);
    }
  }

  function openCreate() {
    setEditing(null);
    setForm({
      client_name: "",
      branch_name: "Jakarta",
      invoice_number: "",
      tax_period: period || getDefaultPeriod(),
      dpp_amount: 0,
      pph23_amount: 0,
      bupot_number: "",
      status: "BELUM_MASUK",
      file_url: "",
      notes: "",
    });
    setModalOpen(true);
  }

  function openEdit(row: BupotRow) {
    setEditing(row);
    setForm({
      client_name: row.client_name,
      branch_name: row.branch_name || "Jakarta",
      invoice_number: row.invoice_number || "",
      tax_period: row.tax_period,
      dpp_amount: Number(row.dpp_amount || 0),
      pph23_amount: Number(row.pph23_amount || 0),
      bupot_number: row.bupot_number || "",
      status: row.status || "BELUM_MASUK",
      file_url: row.file_url || "",
      notes: row.notes || "",
    });
    setModalOpen(true);
  }

  async function handleUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/upload", { method: "POST", body: fd });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Upload gagal");
      setForm((prev) => ({ ...prev, file_url: json.url, status: "DITERIMA" }));
    } catch (err) {
      alert(err instanceof Error ? err.message : "Gagal upload PDF Bupot");
    } finally {
      setUploading(false);
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/tax/pph23", {
        method: editing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(editing ? { id: editing.id, ...form } : form),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal menyimpan");
      setModalOpen(false);
      loadData();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Gagal menyimpan data");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: string) {
    if (!confirm("Hapus catatan Bukti Potong PPh 23 ini?")) return;
    const res = await fetch(`/api/tax/pph23?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    if (res.ok) loadData();
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-amber-700 uppercase tracking-wider">
            <FileCheck className="w-4 h-4" />
            Kredit Pajak PPh 23
          </div>
          <h1 className="text-2xl font-bold text-[#0B1F3A] mt-0.5">Bukti Potong PPh 23</h1>
          <p className="text-sm text-slate-500">
            Tarik otomatis dari invoice AR ber-PPh 23, catat nomor Bupot, unggah PDF, dan tagih klien via WhatsApp.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleSyncFromAr}
            disabled={syncing}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-4 h-4 ${syncing ? "animate-spin" : ""}`} />
            Tarik dari AR
            {pendingSyncCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-white text-sky-700 text-[11px] font-bold">
                {pendingSyncCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B1F3A] hover:bg-[#122C52] text-white text-sm font-semibold cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Tambah Manual
          </button>
        </div>
      </div>

      {/* Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <p className="text-xs font-semibold text-slate-500 uppercase">Total PPh 23 Tercatat</p>
          <p className="text-xl font-bold text-[#0B1F3A] mt-1 tabular-nums">{formatRupiah(summary.totalPph23)}</p>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <p className="text-xs font-semibold text-slate-500 uppercase">Bupot Belum Masuk</p>
          <p className="text-xl font-bold text-amber-600 mt-1 tabular-nums">{summary.belumMasukCount} Dokumen</p>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <p className="text-xs font-semibold text-slate-500 uppercase">Nilai Belum Masuk</p>
          <p className="text-xl font-bold text-rose-600 mt-1 tabular-nums">{formatRupiah(summary.belumMasukAmount)}</p>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Cari klien, no invoice, no bupot..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 text-sm focus:ring-2 focus:ring-sky-500 focus:outline-none"
          />
        </div>
        <input
          type="month"
          aria-label="Filter Masa Pajak"
          value={period}
          onChange={(e) => setPeriod(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
        />
        <select
          aria-label="Filter Cabang"
          value={branch}
          onChange={(e) => setBranch(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
        >
          <option value="ALL">Semua Cabang</option>
          {BRANCHES.map((b) => (
            <option key={b} value={b}>{b}</option>
          ))}
        </select>
        <select
          aria-label="Filter Status"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
        >
          <option value="ALL">Semua Status</option>
          <option value="BELUM_MASUK">Belum Masuk</option>
          <option value="DITERIMA">Diterima</option>
        </select>
        <PageSizeSelect id="tax-pph23-pagesize" value={pagination.pageSize} onChange={pagination.setPageSize} />
      </div>

      {error && <div className="p-3 rounded-xl bg-rose-50 text-rose-700 text-sm">{error}</div>}

      {/* Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-slate-600 text-xs uppercase border-b border-slate-200">
              <tr>
                <th className="px-4 py-3">Masa</th>
                <th className="px-4 py-3">Klien &amp; Cabang</th>
                <th className="px-4 py-3">No. Invoice</th>
                <th className="px-4 py-3 text-right">DPP</th>
                <th className="px-4 py-3 text-right">PPh 23</th>
                <th className="px-4 py-3">No. Bupot &amp; PDF</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-center">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-slate-400">Memuat data...</td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-slate-400">
                    Belum ada data Bukti Potong PPh 23. Klik &quot;Tarik dari AR&quot; atau &quot;Tambah Manual&quot;.
                  </td>
                </tr>
              ) : (
                pagination.paginatedItems.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-semibold text-slate-700 whitespace-nowrap">{r.tax_period}</td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-800">{r.client_name}</p>
                      <p className="text-xs text-slate-500">{r.branch_name || "-"}</p>
                    </td>
                    <td className="px-4 py-3 font-medium text-[#0B1F3A] whitespace-nowrap">
                      {r.invoice_number || "-"}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">{formatRupiah(r.dpp_amount)}</td>
                    <td className="px-4 py-3 text-right tabular-nums font-semibold text-amber-700">
                      {formatRupiah(r.pph23_amount)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {r.bupot_number ? (
                        <span className="font-mono text-xs bg-slate-100 px-2 py-1 rounded text-slate-700">
                          {r.bupot_number}
                        </span>
                      ) : (
                        <span className="text-xs text-slate-400">Belum ada nomor</span>
                      )}
                      {r.file_url && (
                        <a
                          href={r.file_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-0.5 ml-2 text-xs text-sky-600 hover:underline"
                        >
                          <ExternalLink className="w-3 h-3" />
                          PDF
                        </a>
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {r.status === "DITERIMA" ? (
                        <span className="inline-flex px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-700">
                          Diterima
                        </span>
                      ) : (
                        <span className="inline-flex px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-700">
                          Belum Masuk
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="flex items-center justify-center gap-1.5">
                        <a
                          href={buildWaLink(r)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          Tagih WA
                        </a>
                        <button
                          type="button"
                          onClick={() => openEdit(r)}
                          className="px-2.5 py-1.5 rounded-lg bg-[#0B1F3A] hover:bg-[#122C52] text-white text-xs font-semibold cursor-pointer"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(r.id)}
                          aria-label="Hapus"
                          className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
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
          />
        )}
      </div>

      {/* Modal Create/Edit */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg p-6 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-[#0B1F3A]">
                {editing ? "Update Bukti Potong PPh 23" : "Tambah Bukti Potong PPh 23"}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Tutup"
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSave} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Nama Klien *</label>
                  <input
                    type="text"
                    required
                    disabled={Boolean(editing)}
                    value={form.client_name}
                    onChange={(e) => setForm({ ...form, client_name: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Cabang</label>
                  <select
                    disabled={Boolean(editing)}
                    value={form.branch_name}
                    onChange={(e) => setForm({ ...form, branch_name: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm disabled:bg-slate-100"
                  >
                    {BRANCHES.map((b) => (
                      <option key={b} value={b}>{b}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">No. Invoice</label>
                  <input
                    type="text"
                    disabled={Boolean(editing)}
                    value={form.invoice_number}
                    onChange={(e) => setForm({ ...form, invoice_number: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Masa Pajak (YYYY-MM) *</label>
                  <input
                    type="month"
                    required
                    disabled={Boolean(editing)}
                    value={form.tax_period}
                    onChange={(e) => setForm({ ...form, tax_period: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm disabled:bg-slate-100"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">DPP (Rp)</label>
                  <input
                    type="number"
                    min={0}
                    value={form.dpp_amount}
                    onChange={(e) => {
                      const dpp = Number(e.target.value || 0);
                      setForm({ ...form, dpp_amount: dpp, pph23_amount: Math.round(dpp * 0.02) });
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">PPh 23 (2%)</label>
                  <input
                    type="number"
                    min={0}
                    value={form.pph23_amount}
                    onChange={(e) => setForm({ ...form, pph23_amount: Number(e.target.value || 0) })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Nomor Bukti Potong</label>
                  <input
                    type="text"
                    value={form.bupot_number}
                    onChange={(e) => setForm({ ...form, bupot_number: e.target.value })}
                    placeholder="Contoh: 2000012345"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Status</label>
                  <select
                    value={form.status}
                    onChange={(e) => setForm({ ...form, status: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  >
                    <option value="BELUM_MASUK">Belum Masuk</option>
                    <option value="DITERIMA">Diterima</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Upload PDF Bukti Potong</label>
                <label className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-dashed border-slate-300 hover:border-sky-400 text-sm text-slate-600 cursor-pointer">
                  <Upload className="w-4 h-4 text-sky-600" />
                  {uploading ? "Mengunggah..." : form.file_url ? "Ganti PDF Bupot" : "Pilih PDF / Gambar Bupot"}
                  <input type="file" accept=".pdf,image/*" onChange={handleUpload} className="hidden" />
                </label>
                {form.file_url && (
                  <a
                    href={form.file_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs text-sky-600 hover:underline mt-1"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Lihat dokumen terunggah
                  </a>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Catatan</label>
                <textarea
                  rows={2}
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-sm font-medium text-slate-700 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving || uploading}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B1F3A] hover:bg-[#122C52] text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
                >
                  <Save className="w-4 h-4" />
                  {saving ? "Menyimpan..." : "Simpan"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
