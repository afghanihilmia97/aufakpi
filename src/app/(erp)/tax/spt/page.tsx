"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Archive,
  Download,
  Plus,
  Upload,
  ExternalLink,
  Trash2,
  X,
  Save,
  CheckCircle2,
  Clock,
} from "lucide-react";
import { PageSizeSelect, TablePaginationBar } from "@/components/ui/TablePagination";
import { useTablePagination } from "@/hooks/useTablePagination";

interface SptRow {
  id: string;
  tax_period: string;
  tax_type: string;
  tax_amount: number;
  ntpn_code: string | null;
  filing_date: string | null;
  status: string;
  bpe_file_url: string | null;
  notes: string | null;
}

const TAX_TYPES = [
  { value: "PPN", label: "SPT Masa PPN" },
  { value: "PPH21", label: "SPT Masa PPh 21" },
  { value: "PPH23", label: "SPT Masa PPh 23" },
  { value: "PPH_BADAN", label: "SPT PPh Badan" },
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

export default function TaxSptPage() {
  const [period, setPeriod] = useState(getDefaultPeriod);
  const [filterPeriod, setFilterPeriod] = useState("");
  const [taxType, setTaxType] = useState("ALL");
  const [rows, setRows] = useState<SptRow[]>([]);
  const [summary, setSummary] = useState({ totalSetor: 0, sudahLapor: 0, belumLapor: 0, totalRows: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<SptRow | null>(null);
  const [form, setForm] = useState({
    tax_period: getDefaultPeriod(),
    tax_type: "PPN",
    tax_amount: 0,
    ntpn_code: "",
    filing_date: "",
    status: "TERJADWAL",
    bpe_file_url: "",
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
      if (filterPeriod) params.set("period", filterPeriod);
      if (taxType !== "ALL") params.set("tax_type", taxType);
      const res = await fetch(`/api/tax/spt?${params.toString()}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal memuat arsip SPT");
      setRows(json.data || []);
      setSummary(json.summary || { totalSetor: 0, sudahLapor: 0, belumLapor: 0, totalRows: 0 });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Terjadi kesalahan");
    } finally {
      setLoading(false);
    }
  }, [filterPeriod, taxType]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  function openCreate() {
    setEditing(null);
    setForm({
      tax_period: period || getDefaultPeriod(),
      tax_type: "PPN",
      tax_amount: 0,
      ntpn_code: "",
      filing_date: new Date().toISOString().slice(0, 10),
      status: "TERJADWAL",
      bpe_file_url: "",
      notes: "",
    });
    setModalOpen(true);
  }

  function openEdit(row: SptRow) {
    setEditing(row);
    setForm({
      tax_period: row.tax_period,
      tax_type: row.tax_type,
      tax_amount: Number(row.tax_amount || 0),
      ntpn_code: row.ntpn_code || "",
      filing_date: row.filing_date || "",
      status: row.status || "TERJADWAL",
      bpe_file_url: row.bpe_file_url || "",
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
      setForm((prev) => ({ ...prev, bpe_file_url: json.url }));
    } catch (err) {
      alert(err instanceof Error ? err.message : "Gagal mengunggah BPE");
    } finally {
      setUploading(false);
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/tax/spt", {
        method: editing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(editing ? { id: editing.id, ...form } : form),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal menyimpan");
      setModalOpen(false);
      loadData();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Gagal menyimpan data SPT");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: string) {
    if (!confirm("Hapus arsip pelaporan SPT ini?")) return;
    const res = await fetch(`/api/tax/spt?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    if (res.ok) loadData();
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-indigo-700 uppercase tracking-wider">
            <Archive className="w-4 h-4" />
            SPT Masa &amp; Coretax
          </div>
          <h1 className="text-2xl font-bold text-[#0B1F3A] mt-0.5">Rekap PPh 21, Arsip SPT &amp; Export Coretax</h1>
          <p className="text-sm text-slate-500">
            Catat penyetoran NTPN, unggah arsip BPE, serta ekspor CSV Faktur Pajak siap impor ke Coretax.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#0B1F3A] hover:bg-[#122C52] text-white text-sm font-semibold cursor-pointer self-start md:self-auto"
        >
          <Plus className="w-4 h-4" />
          Catat SPT / NTPN Baru
        </button>
      </div>

      {/* Export CSV Siap Coretax Panel */}
      <div className="bg-gradient-to-r from-[#0B1F3A] to-[#163868] text-white rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-sky-300 uppercase tracking-wider">Export CSV Siap Coretax</p>
          <h2 className="text-lg font-bold mt-0.5">Ekspor Data Faktur Pajak Keluaran &amp; Masukan</h2>
          <p className="text-xs text-slate-200 mt-1">
            Pilih masa pajak untuk mengunduh file CSV terstruktur dengan kolom Masa, Tahun, NPWP, DPP, dan PPN.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <input
            type="month"
            aria-label="Masa Pajak Export Coretax"
            value={period}
            onChange={(e) => setPeriod(e.target.value)}
            className="px-3 py-2 rounded-xl bg-white/10 border border-white/20 text-white text-sm focus:outline-none focus:ring-2 focus:ring-sky-400"
          />
          <a
            href={`/api/tax/spt?export=coretax_keluaran&period=${encodeURIComponent(period)}`}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-white text-sm font-semibold transition-colors cursor-pointer"
          >
            <Download className="w-4 h-4" />
            CSV PPN Keluaran
          </a>
          <a
            href={`/api/tax/spt?export=coretax_masukan&period=${encodeURIComponent(period)}`}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-white text-sm font-semibold transition-colors cursor-pointer"
          >
            <Download className="w-4 h-4" />
            CSV PPN Masukan
          </a>
        </div>
      </div>

      {/* Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <p className="text-xs font-semibold text-slate-500 uppercase">Total Pajak Disetor</p>
          <p className="text-xl font-bold text-[#0B1F3A] mt-1 tabular-nums">{formatRupiah(summary.totalSetor)}</p>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <p className="text-xs font-semibold text-slate-500 uppercase">SPT Sudah Lapor</p>
          <p className="text-xl font-bold text-emerald-700 mt-1 tabular-nums">{summary.sudahLapor} SPT</p>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <p className="text-xs font-semibold text-slate-500 uppercase">Belum Selesai Lapor</p>
          <p className="text-xl font-bold text-amber-600 mt-1 tabular-nums">{summary.belumLapor} SPT</p>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center gap-3">
        <input
          type="month"
          aria-label="Filter Masa Pajak Arsip"
          value={filterPeriod}
          onChange={(e) => setFilterPeriod(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
        />
        <select
          aria-label="Filter Jenis Pajak"
          value={taxType}
          onChange={(e) => setTaxType(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
        >
          <option value="ALL">Semua Jenis SPT</option>
          {TAX_TYPES.map((t) => (
            <option key={t.value} value={t.value}>{t.label}</option>
          ))}
        </select>
        <PageSizeSelect id="tax-spt-pagesize" value={pagination.pageSize} onChange={pagination.setPageSize} />
        {filterPeriod && (
          <button
            type="button"
            onClick={() => setFilterPeriod("")}
            className="text-xs font-semibold text-sky-600 hover:underline cursor-pointer"
          >
            Tampilkan Semua Masa
          </button>
        )}
      </div>

      {error && <div className="p-3 rounded-xl bg-rose-50 text-rose-700 text-sm">{error}</div>}

      {/* Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-slate-600 text-xs uppercase border-b border-slate-200">
              <tr>
                <th className="px-4 py-3">Masa Pajak</th>
                <th className="px-4 py-3">Jenis Pajak</th>
                <th className="px-4 py-3 text-right">Nominal Setor</th>
                <th className="px-4 py-3">Kode NTPN</th>
                <th className="px-4 py-3">Tgl Lapor</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-center">Arsip BPE</th>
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
                    Belum ada catatan pelaporan SPT.
                  </td>
                </tr>
              ) : (
                pagination.paginatedItems.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-semibold text-[#0B1F3A] whitespace-nowrap">{r.tax_period}</td>
                    <td className="px-4 py-3 font-medium text-slate-800 whitespace-nowrap">
                      {TAX_TYPES.find((t) => t.value === r.tax_type)?.label || r.tax_type}
                      {r.notes && <p className="text-xs text-slate-400 font-normal">{r.notes}</p>}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums font-semibold text-slate-800">
                      {formatRupiah(r.tax_amount)}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-700 whitespace-nowrap">
                      {r.ntpn_code || "-"}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-slate-600">{r.filing_date || "-"}</td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {r.status === "SUDAH_LAPOR" ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-700">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Sudah Lapor
                        </span>
                      ) : r.status === "SUDAH_SETOR" ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-sky-100 text-sky-700">
                          Sudah Setor
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-700">
                          <Clock className="w-3.5 h-3.5" />
                          Terjadwal
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-center whitespace-nowrap">
                      {r.bpe_file_url ? (
                        <a
                          href={r.bpe_file_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-semibold text-sky-600 hover:underline"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          BPE PDF
                        </a>
                      ) : (
                        <span className="text-xs text-slate-400">-</span>
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="flex items-center justify-center gap-1.5">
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

      {/* Modal Create / Edit */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg p-6 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-[#0B1F3A]">
                {editing ? "Edit Catatan SPT & NTPN" : "Catat Pelaporan SPT / NTPN"}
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
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Masa Pajak *</label>
                  <input
                    type="month"
                    required
                    value={form.tax_period}
                    onChange={(e) => setForm({ ...form, tax_period: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Jenis Pajak *</label>
                  <select
                    value={form.tax_type}
                    onChange={(e) => setForm({ ...form, tax_type: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  >
                    {TAX_TYPES.map((t) => (
                      <option key={t.value} value={t.value}>{t.label}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Nominal Pajak (Rp)</label>
                  <input
                    type="number"
                    min={0}
                    value={form.tax_amount}
                    onChange={(e) => setForm({ ...form, tax_amount: Number(e.target.value || 0) })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Kode NTPN</label>
                  <input
                    type="text"
                    value={form.ntpn_code}
                    onChange={(e) => setForm({ ...form, ntpn_code: e.target.value.toUpperCase() })}
                    placeholder="16 karakter NTPN"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Tanggal Lapor / Setor</label>
                  <input
                    type="date"
                    value={form.filing_date}
                    onChange={(e) => setForm({ ...form, filing_date: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Status</label>
                  <select
                    value={form.status}
                    onChange={(e) => setForm({ ...form, status: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  >
                    <option value="TERJADWAL">Terjadwal</option>
                    <option value="SUDAH_SETOR">Sudah Setor (NTPN)</option>
                    <option value="SUDAH_LAPOR">Sudah Lapor (BPE)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Upload Arsip BPE / NTPN (PDF)</label>
                <label className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-dashed border-slate-300 hover:border-sky-400 text-sm text-slate-600 cursor-pointer">
                  <Upload className="w-4 h-4 text-sky-600" />
                  {uploading ? "Mengunggah..." : form.bpe_file_url ? "Ganti File BPE" : "Pilih File BPE PDF / Gambar"}
                  <input type="file" accept=".pdf,image/*" onChange={handleUpload} className="hidden" />
                </label>
                {form.bpe_file_url && (
                  <a
                    href={form.bpe_file_url}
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
