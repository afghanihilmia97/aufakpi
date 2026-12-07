"use client";

import React, { useCallback, useEffect, useState } from "react";
import { FileInput, Search, Upload, ExternalLink, Save, X } from "lucide-react";
import { PageSizeSelect, TablePaginationBar } from "@/components/ui/TablePagination";
import { useTablePagination } from "@/hooks/useTablePagination";

interface PpnMasukanRow {
  id: string;
  bill_number: string;
  vendor_name: string;
  category: string;
  branch_name: string;
  bill_date: string;
  tax_period: string;
  subtotal: number;
  ppn_amount: number;
  total_amount: number;
  faktur_pajak_masukan: string | null;
  tax_credit_status: string;
  faktur_pajak_file_url: string | null;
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

export default function TaxPpnMasukanPage() {
  const [period, setPeriod] = useState("");
  const [branch, setBranch] = useState("ALL");
  const [creditStatus, setCreditStatus] = useState("ALL");
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<PpnMasukanRow[]>([]);
  const [summary, setSummary] = useState({ totalDpp: 0, totalPpn: 0, dikreditkanPpn: 0, totalRows: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [editing, setEditing] = useState<PpnMasukanRow | null>(null);
  const [fakturNo, setFakturNo] = useState("");
  const [editCreditStatus, setEditCreditStatus] = useState("BELUM_DIKREDITKAN");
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
      if (creditStatus !== "ALL") params.set("credit_status", creditStatus);
      if (q.trim()) params.set("q", q.trim());
      const res = await fetch(`/api/tax/ppn-masukan?${params.toString()}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal memuat PPN Masukan");
      setRows(json.data || []);
      setSummary(json.summary || { totalDpp: 0, totalPpn: 0, dikreditkanPpn: 0, totalRows: 0 });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Terjadi kesalahan");
    } finally {
      setLoading(false);
    }
  }, [period, branch, creditStatus, q]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  function openEdit(row: PpnMasukanRow) {
    setEditing(row);
    setFakturNo(row.faktur_pajak_masukan || "");
    setEditCreditStatus(row.tax_credit_status || "BELUM_DIKREDITKAN");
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
      alert(err instanceof Error ? err.message : "Gagal mengunggah file");
    } finally {
      setUploading(false);
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    setSaving(true);
    try {
      const res = await fetch("/api/tax/ppn-masukan", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: editing.id,
          faktur_pajak_masukan: fakturNo,
          tax_credit_status: editCreditStatus,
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

  function renderCreditBadge(st: string) {
    if (st === "DIKREDITKAN") {
      return (
        <span className="inline-flex px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-700">
          Dikreditkan
        </span>
      );
    }
    if (st === "TIDAK_DAPAT_DIKREDITKAN") {
      return (
        <span className="inline-flex px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-100 text-rose-700">
          Tidak Dapat Dikreditkan
        </span>
      );
    }
    return (
      <span className="inline-flex px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-700">
        Belum Dikreditkan
      </span>
    );
  }

  return (
    <div className="space-y-5">
      <div>
        <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700 uppercase tracking-wider">
          <FileInput className="w-4 h-4" />
          PPN Masukan
        </div>
        <h1 className="text-2xl font-bold text-[#0B1F3A] mt-0.5">Faktur Pajak Masukan</h1>
        <p className="text-sm text-slate-500">
          Otomatis menarik tagihan supplier ber-PPN dari modul Finance AP untuk verifikasi nomor faktur dan status pengkreditan.
        </p>
      </div>

      {/* Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <p className="text-xs font-semibold text-slate-500 uppercase">Total DPP Pembelian</p>
          <p className="text-xl font-bold text-[#0B1F3A] mt-1 tabular-nums">{formatRupiah(summary.totalDpp)}</p>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <p className="text-xs font-semibold text-slate-500 uppercase">Total PPN Masukan</p>
          <p className="text-xl font-bold text-emerald-700 mt-1 tabular-nums">{formatRupiah(summary.totalPpn)}</p>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <p className="text-xs font-semibold text-slate-500 uppercase">Sudah Dikreditkan</p>
          <p className="text-xl font-bold text-sky-700 mt-1 tabular-nums">{formatRupiah(summary.dikreditkanPpn)}</p>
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
            placeholder="Cari supplier, no tagihan, no faktur masukan..."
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
          <option value="Pusat">Pusat</option>
          {BRANCHES.map((b) => (
            <option key={b} value={b}>{b}</option>
          ))}
        </select>
        <select
          aria-label="Filter Status Pengkreditan"
          value={creditStatus}
          onChange={(e) => setCreditStatus(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
        >
          <option value="ALL">Semua Status Kredit</option>
          <option value="BELUM_DIKREDITKAN">Belum Dikreditkan</option>
          <option value="DIKREDITKAN">Dikreditkan</option>
          <option value="TIDAK_DAPAT_DIKREDITKAN">Tidak Dapat Dikreditkan</option>
        </select>
        <PageSizeSelect id="tax-masukan-pagesize" value={pagination.pageSize} onChange={pagination.setPageSize} />
      </div>

      {error && <div className="p-3 rounded-xl bg-rose-50 text-rose-700 text-sm">{error}</div>}

      {/* Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-slate-600 text-xs uppercase border-b border-slate-200">
              <tr>
                <th className="px-4 py-3">Masa / Tgl</th>
                <th className="px-4 py-3">No. Tagihan</th>
                <th className="px-4 py-3">Supplier &amp; Cabang</th>
                <th className="px-4 py-3 text-right">DPP</th>
                <th className="px-4 py-3 text-right">PPN Masukan</th>
                <th className="px-4 py-3">No. Faktur Masukan</th>
                <th className="px-4 py-3">Pengkreditan</th>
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
                    Tidak ada tagihan supplier ber-PPN yang sesuai filter.
                  </td>
                </tr>
              ) : (
                pagination.paginatedItems.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 whitespace-nowrap">
                      <p className="font-semibold text-slate-700">{r.tax_period || "-"}</p>
                      <p className="text-xs text-slate-400">{r.bill_date}</p>
                    </td>
                    <td className="px-4 py-3 font-medium text-[#0B1F3A] whitespace-nowrap">{r.bill_number}</td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-800">{r.vendor_name}</p>
                      <p className="text-xs text-slate-500">{r.branch_name} | {r.category}</p>
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">{formatRupiah(r.subtotal)}</td>
                    <td className="px-4 py-3 text-right tabular-nums font-semibold text-emerald-700">
                      {formatRupiah(r.ppn_amount)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {r.faktur_pajak_masukan ? (
                        <span className="font-mono text-xs bg-slate-100 px-2 py-1 rounded text-slate-700">
                          {r.faktur_pajak_masukan}
                        </span>
                      ) : (
                        <span className="text-xs text-amber-600 font-medium">Belum diisi</span>
                      )}
                      {r.faktur_pajak_file_url && (
                        <a
                          href={r.faktur_pajak_file_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-0.5 ml-2 text-xs text-sky-600 hover:underline"
                        >
                          <ExternalLink className="w-3 h-3" />
                          PDF
                        </a>
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">{renderCreditBadge(r.tax_credit_status)}</td>
                    <td className="px-4 py-3 text-center">
                      <button
                        type="button"
                        onClick={() => openEdit(r)}
                        className="px-3 py-1.5 rounded-lg bg-[#0B1F3A] hover:bg-[#122C52] text-white text-xs font-semibold cursor-pointer"
                      >
                        Edit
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

      {/* Modal Edit */}
      {editing && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-[#0B1F3A]">Update Faktur Pajak Masukan</h2>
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
              <p><span className="font-semibold">Tagihan:</span> {editing.bill_number}</p>
              <p><span className="font-semibold">Supplier:</span> {editing.vendor_name}</p>
              <p><span className="font-semibold">PPN Masukan:</span> {formatRupiah(editing.ppn_amount)}</p>
            </div>
            <form onSubmit={handleSave} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Nomor Faktur Pajak Masukan</label>
                <input
                  type="text"
                  value={fakturNo}
                  onChange={(e) => setFakturNo(e.target.value)}
                  placeholder="Contoh: 010.004-26.12345678"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-mono focus:ring-2 focus:ring-sky-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Status Pengkreditan</label>
                <select
                  value={editCreditStatus}
                  onChange={(e) => setEditCreditStatus(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:ring-2 focus:ring-sky-500 focus:outline-none"
                >
                  <option value="BELUM_DIKREDITKAN">Belum Dikreditkan</option>
                  <option value="DIKREDITKAN">Dikreditkan</option>
                  <option value="TIDAK_DAPAT_DIKREDITKAN">Tidak Dapat Dikreditkan</option>
                </select>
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
