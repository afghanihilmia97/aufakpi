"use client";

import React, { useCallback, useEffect, useState } from "react";
import { FileOutput, Search, Upload, ExternalLink, Save, X, CheckCircle2 } from "lucide-react";
import { PageSizeSelect, TablePaginationBar } from "@/components/ui/TablePagination";
import { useTablePagination } from "@/hooks/useTablePagination";

interface PpnKeluaranRow {
  id: string;
  invoice_number: string;
  client_name: string;
  branch_name: string;
  tax_period: string;
  issue_date: string;
  subtotal: number;
  ppn_amount: number;
  total_amount: number;
  faktur_pajak_no: string | null;
  faktur_pajak_file_url: string | null;
  npwp: string;
}

const BRANCHES = [
  "Jakarta", "Bekasi", "Tangerang", "Bogor", "Bandung", "Semarang",
  "Surabaya", "Yogyakarta", "Malang", "Medan", "Palembang", "Makassar",
];

function formatRupiah(n: number) {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(n || 0);
}

export default function TaxPpnKeluaranPage() {
  const [period, setPeriod] = useState("");
  const [branch, setBranch] = useState("ALL");
  const [status, setStatus] = useState("ALL");
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<PpnKeluaranRow[]>([]);
  const [summary, setSummary] = useState({ totalDpp: 0, totalPpn: 0, totalRows: 0, belumFakturCount: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [editing, setEditing] = useState<PpnKeluaranRow | null>(null);
  const [fakturNo, setFakturNo] = useState("");
  const [fileUrl, setFileUrl] = useState("");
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
      const res = await fetch(`/api/tax/ppn-keluaran?${params.toString()}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal memuat PPN Keluaran");
      setRows(json.data || []);
      setSummary(json.summary || { totalDpp: 0, totalPpn: 0, totalRows: 0, belumFakturCount: 0 });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Terjadi kesalahan");
    } finally {
      setLoading(false);
    }
  }, [period, branch, status, q]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  function openEdit(row: PpnKeluaranRow) {
    setEditing(row);
    setFakturNo(row.faktur_pajak_no || "");
    setFileUrl(row.faktur_pajak_file_url || "");
  }

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/upload", { method: "POST", body: fd });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Upload gagal");
      setFileUrl(json.url);
    } catch (err) {
      alert(err instanceof Error ? err.message : "Gagal mengunggah PDF");
    } finally {
      setUploading(false);
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    setSaving(true);
    try {
      const res = await fetch("/api/tax/ppn-keluaran", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: editing.id,
          faktur_pajak_no: fakturNo,
          faktur_pajak_file_url: fileUrl,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal menyimpan");
      setEditing(null);
      loadData();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Gagal menyimpan data");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <div className="flex items-center gap-2 text-xs font-semibold text-sky-700 uppercase tracking-wider">
          <FileOutput className="w-4 h-4" />
          PPN Keluaran
        </div>
        <h1 className="text-2xl font-bold text-[#0B1F3A] mt-0.5">Faktur Pajak Keluaran</h1>
        <p className="text-sm text-slate-500">
          Otomatis menarik invoice ber-PPN dari modul AR untuk input Nomor Faktur Pajak dan unggah arsip PDF.
        </p>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <p className="text-xs font-semibold text-slate-500 uppercase">Total DPP</p>
          <p className="text-xl font-bold text-[#0B1F3A] mt-1 tabular-nums">{formatRupiah(summary.totalDpp)}</p>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <p className="text-xs font-semibold text-slate-500 uppercase">Total PPN Keluaran</p>
          <p className="text-xl font-bold text-sky-700 mt-1 tabular-nums">{formatRupiah(summary.totalPpn)}</p>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <p className="text-xs font-semibold text-slate-500 uppercase">Belum Ada No. Faktur</p>
          <p className="text-xl font-bold text-amber-600 mt-1 tabular-nums">{summary.belumFakturCount} Invoice</p>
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
            placeholder="Cari klien, no invoice, NPWP, no faktur..."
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
          aria-label="Filter Status Faktur"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
        >
          <option value="ALL">Semua Status</option>
          <option value="BELUM_FAKTUR">Belum Ada No. Faktur</option>
          <option value="SUDAH_FAKTUR">Sudah Ada No. Faktur</option>
        </select>
        <PageSizeSelect id="tax-keluaran-pagesize" value={pagination.pageSize} onChange={pagination.setPageSize} />
      </div>

      {error && <div className="p-3 rounded-xl bg-rose-50 text-rose-700 text-sm">{error}</div>}

      {/* Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-slate-600 text-xs uppercase border-b border-slate-200">
              <tr>
                <th className="px-4 py-3">Masa / Tgl</th>
                <th className="px-4 py-3">No. Invoice</th>
                <th className="px-4 py-3">Klien &amp; NPWP</th>
                <th className="px-4 py-3 text-right">DPP</th>
                <th className="px-4 py-3 text-right">PPN</th>
                <th className="px-4 py-3">No. Faktur Pajak</th>
                <th className="px-4 py-3 text-center">PDF</th>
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
                    Tidak ada invoice ber-PPN yang sesuai filter.
                  </td>
                </tr>
              ) : (
                pagination.paginatedItems.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 whitespace-nowrap">
                      <p className="font-semibold text-slate-700">{r.tax_period || "-"}</p>
                      <p className="text-xs text-slate-400">{r.issue_date}</p>
                    </td>
                    <td className="px-4 py-3 font-medium text-[#0B1F3A] whitespace-nowrap">
                      {r.invoice_number}
                      <p className="text-xs text-slate-400">{r.branch_name}</p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-800">{r.client_name}</p>
                      <p className="text-xs text-slate-500 font-mono">{r.npwp || "NPWP belum diisi di kontrak"}</p>
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">{formatRupiah(r.subtotal)}</td>
                    <td className="px-4 py-3 text-right tabular-nums font-semibold text-sky-700">
                      {formatRupiah(r.ppn_amount)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {r.faktur_pajak_no ? (
                        <span className="inline-flex items-center gap-1 font-mono text-xs bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-1 rounded-lg">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          {r.faktur_pajak_no}
                        </span>
                      ) : (
                        <span className="text-xs text-amber-600 font-medium">Belum diisi</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-center">
                      {r.faktur_pajak_file_url ? (
                        <a
                          href={r.faktur_pajak_file_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-semibold text-sky-600 hover:underline"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          PDF
                        </a>
                      ) : (
                        <span className="text-xs text-slate-400">-</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <button
                        type="button"
                        onClick={() => openEdit(r)}
                        className="px-3 py-1.5 rounded-lg bg-[#0B1F3A] hover:bg-[#122C52] text-white text-xs font-semibold cursor-pointer"
                      >
                        Input / Edit
                      </button>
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

      {/* Modal Input / Edit Faktur Pajak Keluaran */}
      {editing && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-[#0B1F3A]">Update Faktur Pajak Keluaran</h2>
              <button
                type="button"
                onClick={() => setEditing(null)}
                aria-label="Tutup"
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="mb-4 p-3 rounded-xl bg-slate-50 text-xs text-slate-600 space-y-1">
              <p><span className="font-semibold">Invoice:</span> {editing.invoice_number}</p>
              <p><span className="font-semibold">Klien:</span> {editing.client_name}</p>
              <p><span className="font-semibold">PPN:</span> {formatRupiah(editing.ppn_amount)}</p>
            </div>
            <form onSubmit={handleSave} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Nomor Faktur Pajak</label>
                <input
                  type="text"
                  value={fakturNo}
                  onChange={(e) => setFakturNo(e.target.value)}
                  placeholder="Contoh: 010.000-26.00001234"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-mono focus:ring-2 focus:ring-sky-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Upload PDF Faktur Pajak</label>
                <label className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-dashed border-slate-300 hover:border-sky-400 text-sm text-slate-600 cursor-pointer">
                  <Upload className="w-4 h-4 text-sky-600" />
                  {uploading ? "Mengunggah..." : fileUrl ? "Ganti File PDF" : "Pilih File PDF / Gambar"}
                  <input type="file" accept=".pdf,image/*" onChange={handleFileUpload} className="hidden" />
                </label>
                {fileUrl && (
                  <a
                    href={fileUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs text-sky-600 hover:underline mt-1.5"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Lihat file terunggah
                  </a>
                )}
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditing(null)}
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
