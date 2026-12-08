"use client";

import { NumericInput } from "@/components/ui/NumericInput";

import React, { useCallback, useEffect, useState } from "react";
import { Save, Trash2, Edit3, Printer, Upload, Eye, X, ExternalLink } from "lucide-react";
import type { TransactionCategory } from "@/types/database";
import { TablePaginationBar } from "@/components/ui/TablePagination";
import { useTablePagination } from "@/hooks/useTablePagination";

const CATEGORIES: { value: TransactionCategory; label: string; badge: string }[] = [
  { value: "JUAL_BARU", label: "Jual Baru", badge: "bg-emerald-100 text-emerald-800" },
  { value: "JUAL_REKONDISI", label: "Jual Rekondisi", badge: "bg-teal-100 text-teal-800" },
  { value: "EX_KANTOR", label: "Ex Kantor", badge: "bg-amber-100 text-amber-800" },
  { value: "SEWA_BW", label: "Sewa BW", badge: "bg-sky-100 text-sky-800" },
  { value: "SEWA_COLOUR", label: "Sewa Colour", badge: "bg-indigo-100 text-indigo-800" },
  { value: "JUAL_HIGHSPEED", label: "Jual Highspeed", badge: "bg-purple-100 text-purple-800" },
];

const MONTHS = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];

interface ClosingRow {
  id: string;
  sales_id: string;
  transaction_date: string;
  category: TransactionCategory;
  unit_count: number;
  customer_name?: string | null;
  instansi?: string | null;
  machine_type?: string | null;
  notes?: string | null;
  proof_url?: string | null;
  sales?: { id: string; name: string; regional_id: number } | null;
}

export default function ClosingMesinPage() {
  const now = new Date();
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [year, setYear] = useState(now.getFullYear());
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [salesFilter, setSalesFilter] = useState("ALL");
  const [viewerRole, setViewerRole] = useState<string | null>(null);
  const [salesOptions, setSalesOptions] = useState<{ id: string; name: string; sales_code: string }[]>([]);
  const [search, setSearch] = useState("");
  const [rows, setRows] = useState<ClosingRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<{ type: "success" | "error"; msg: string } | null>(null);

  const [editId, setEditId] = useState<string | null>(null);
  const [transactionDate, setTransactionDate] = useState(now.toISOString().slice(0, 10));
  const [customerName, setCustomerName] = useState("");
  const [instansi, setInstansi] = useState("");
  const [machineType, setMachineType] = useState("");
  const [category, setCategory] = useState<TransactionCategory>("JUAL_BARU");
  const [unitCount, setUnitCount] = useState(1);
  const [notes, setNotes] = useState("");
  const [proofUrl, setProofUrl] = useState("");
  const [uploading, setUploading] = useState(false);
  const [previewRow, setPreviewRow] = useState<ClosingRow | null>(null);

  const fetchRows = useCallback(async () => {
    setLoading(true);
    const params = new URLSearchParams({ year: String(year), month: String(month), category: categoryFilter, salesId: salesFilter });
    const res = await fetch(`/api/closing-mesin?${params.toString()}`);
    const json = await res.json();
    if (res.ok) {
      setRows(json.data || []);
      setViewerRole(json.viewer_role || null);
      setSalesOptions(json.sales_options || []);
    }
    setLoading(false);
  }, [year, month, categoryFilter, salesFilter]);

  useEffect(() => {
    fetchRows();
  }, [fetchRows]);

  function resetForm() {
    setEditId(null);
    setTransactionDate(new Date().toISOString().slice(0, 10));
    setCustomerName("");
    setInstansi("");
    setMachineType("");
    setCategory("JUAL_BARU");
    setUnitCount(1);
    setNotes("");
    setProofUrl("");
  }

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    const fd = new FormData();
    fd.append("file", file);
    const res = await fetch("/api/upload", { method: "POST", body: fd });
    const json = await res.json();
    setUploading(false);
    if (res.ok && json.url) {
      setProofUrl(json.url);
    } else {
      setStatus({ type: "error", msg: json.error || "Gagal mengunggah bukti." });
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setStatus(null);
    const payload = {
      transaction_date: transactionDate,
      customer_name: customerName,
      instansi,
      machine_type: machineType,
      category,
      unit_count: unitCount,
      notes,
      proof_url: proofUrl || null,
    };
    const url = editId ? `/api/closing-mesin/${editId}` : "/api/closing-mesin";
    const method = editId ? "PATCH" : "POST";
    const res = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    setSaving(false);
    if (!res.ok) {
      setStatus({ type: "error", msg: json.error || "Gagal menyimpan data closing." });
      return;
    }
    setStatus({ type: "success", msg: editId ? "Data closing mesin diperbarui." : "Data closing mesin berhasil disimpan & otomatis masuk Dashboard." });
    resetForm();
    fetchRows();
  }

  async function handleDelete(id: string) {
    const res = await fetch(`/api/closing-mesin/${id}`, { method: "DELETE" });
    if (res.ok) {
      setStatus({ type: "success", msg: "Data closing mesin berhasil dihapus." });
      fetchRows();
    }
  }

  const filtered = rows.filter((r) => {
    if (!search.trim()) return true;
    const q = search.trim().toLowerCase();
    return `${r.customer_name || ""} ${r.instansi || ""} ${r.machine_type || ""} ${r.notes || ""} ${r.sales?.name || ""}`.toLowerCase().includes(q);
  });

  const pagination = useTablePagination(filtered, 20);

  const totalUnits = filtered.reduce((acc, r) => acc + (Number(r.unit_count) || 0), 0);
  const showSalesFilter = viewerRole !== null && viewerRole !== "SALES";

  // Rekap unit per Sales untuk periode & filter aktif
  const perSales = Object.values(
    filtered.reduce<Record<string, { id: string; name: string; units: number; tx: number }>>((acc, r) => {
      const key = r.sales_id;
      if (!acc[key]) acc[key] = { id: key, name: r.sales?.name || "-", units: 0, tx: 0 };
      acc[key].units += Number(r.unit_count) || 0;
      acc[key].tx += 1;
      return acc;
    }, {})
  ).sort((a, b) => b.units - a.units);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#0B1F3A] flex items-center gap-2">
            <Printer className="w-6 h-6 text-sky-600" /> Data Closing Mesin
          </h1>
          <p className="text-sm text-slate-500">Input, edit, &amp; rincian unit mesin terjual/sewa yang otomatis terhitung di Dashboard &amp; Ranking.</p>
        </div>
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-2 text-right">
          <div className="text-[11px] font-semibold text-emerald-700">Total Periode Ini</div>
          <div className="text-lg font-extrabold text-emerald-800">{totalUnits} Unit ({filtered.length} tx)</div>
        </div>
      </div>

      {status && (
        <div className={`p-3.5 rounded-xl text-sm border ${status.type === "success" ? "bg-emerald-50 border-emerald-200 text-emerald-800" : "bg-rose-50 border-rose-200 text-rose-800"}`}>
          {status.msg}
        </div>
      )}

      <form onSubmit={handleSubmit} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
        <div className="flex items-center justify-between border-b pb-3">
          <h2 className="font-bold text-base text-[#0B1F3A]">{editId ? "Edit Data Closing Mesin" : "Input Data Closing Mesin Baru"}</h2>
          {editId && (
            <button type="button" onClick={resetForm} className="text-xs font-semibold text-slate-500 hover:text-slate-700">
              Batal Edit
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Tanggal Closing</label>
            <input type="date" required value={transactionDate} onChange={(e) => setTransactionDate(e.target.value)} className="w-full px-3 py-2 rounded-xl border text-sm" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Nama Customer / PIC</label>
            <input type="text" required value={customerName} onChange={(e) => setCustomerName(e.target.value)} placeholder="Contoh: Budi Hartono" className="w-full px-3 py-2 rounded-xl border text-sm" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Instansi / Perusahaan</label>
            <input type="text" required value={instansi} onChange={(e) => setInstansi(e.target.value)} placeholder="Contoh: PT Sinar Nusantara" className="w-full px-3 py-2 rounded-xl border text-sm" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Tipe / Model Mesin</label>
            <input type="text" required value={machineType} onChange={(e) => setMachineType(e.target.value)} placeholder="Contoh: Canon iR 2625i" className="w-full px-3 py-2 rounded-xl border text-sm" />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Kategori Closing</label>
            <select value={category} onChange={(e) => setCategory(e.target.value as TransactionCategory)} className="w-full px-3 py-2 rounded-xl border text-sm bg-white">
              {CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Jumlah Unit</label>
            <NumericInput min={1} required value={unitCount} onValueChange={setUnitCount} className="w-full px-3 py-2 rounded-xl border text-sm tabular-nums" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Keterangan / No. PO</label>
            <input type="text" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Nomor PO / kontrak sewa" className="w-full px-3 py-2 rounded-xl border text-sm" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1 flex items-center gap-1">
              <Upload className="w-3.5 h-3.5" /> Bukti PO / Serah Terima
            </label>
            <input type="file" accept=".pdf,.jpg,.jpeg,.png,.webp" onChange={handleFileUpload} className="w-full px-2 py-1.5 rounded-xl border text-xs" />
            {uploading && <p className="text-[11px] text-sky-600 mt-1">Mengunggah file...</p>}
            {!uploading && proofUrl && (
              <a href={proofUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-700 hover:underline mt-1">
                <Eye className="w-3 h-3" /> Bukti terunggah (Lihat)
              </a>
            )}
          </div>
        </div>

        <button type="submit" disabled={saving || uploading} className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0B1F3A] text-white text-sm font-semibold hover:bg-[#122C52]">
          <Save className="w-4 h-4" /> {saving ? "Menyimpan..." : editId ? "Update Data Closing" : "Simpan Data Closing"}
        </button>
      </form>

      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
        <div className={`grid grid-cols-1 sm:grid-cols-2 gap-3 ${showSalesFilter ? "lg:grid-cols-5" : "lg:grid-cols-4"}`}>
          {showSalesFilter && (
            <select value={salesFilter} onChange={(e) => setSalesFilter(e.target.value)} className="px-3 py-2 rounded-xl border text-sm bg-white">
              <option value="ALL">Semua Sales</option>
              {salesOptions.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.sales_code})</option>)}
            </select>
          )}
          <select value={month} onChange={(e) => setMonth(Number(e.target.value))} className="px-3 py-2 rounded-xl border text-sm bg-white">
            <option value={0}>Semua Bulan</option>
            {MONTHS.map((m, idx) => <option key={m} value={idx + 1}>{m}</option>)}
          </select>
          <select value={year} onChange={(e) => setYear(Number(e.target.value))} className="px-3 py-2 rounded-xl border text-sm bg-white">
            {[2025, 2026, 2027].map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
          <select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} className="px-3 py-2 rounded-xl border text-sm bg-white">
            <option value="ALL">Semua Kategori</option>
            {CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
          </select>
          <input type="text" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Cari customer, instansi, mesin..." className="px-3 py-2 rounded-xl border text-sm" />
        </div>

        {showSalesFilter && salesFilter === "ALL" && perSales.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {perSales.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setSalesFilter(s.id)}
                className="px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:border-sky-400 hover:bg-sky-50 text-xs text-left"
              >
                <span className="font-semibold text-[#0B1F3A]">{s.name}</span>
                <span className="text-slate-500"> &middot; {s.units} unit ({s.tx} tx)</span>
              </button>
            ))}
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-[#0B1F3A] text-white text-xs uppercase">
              <tr>
                <th className="px-3 py-2.5 rounded-tl-xl">Tanggal</th>
                {showSalesFilter && <th className="px-3 py-2.5">Sales</th>}
                <th className="px-3 py-2.5">Customer / Instansi</th>
                <th className="px-3 py-2.5">Tipe Mesin</th>
                <th className="px-3 py-2.5">Kategori</th>
                <th className="px-3 py-2.5 text-right">Unit</th>
                <th className="px-3 py-2.5">Keterangan / PO</th>
                <th className="px-3 py-2.5">Bukti</th>
                <th className="px-3 py-2.5 rounded-tr-xl text-center">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr><td colSpan={showSalesFilter ? 9 : 8} className="px-3 py-6 text-center text-slate-400">Memuat data closing...</td></tr>
              ) : filtered.length === 0 ? (
                <tr><td colSpan={showSalesFilter ? 9 : 8} className="px-3 py-6 text-center text-slate-400">Belum ada data closing mesin pada periode ini.</td></tr>
              ) : pagination.paginatedItems.map((r) => {
                const cat = CATEGORIES.find((c) => c.value === r.category);
                return (
                  <tr key={r.id} className="hover:bg-slate-50">
                    <td className="px-3 py-2.5 font-semibold whitespace-nowrap">{r.transaction_date}</td>
                    {showSalesFilter && <td className="px-3 py-2.5 whitespace-nowrap font-semibold text-[#0B1F3A]">{r.sales?.name || "-"}</td>}
                    <td className="px-3 py-2.5">
                      <div className="font-semibold text-[#0B1F3A]">{r.customer_name || "-"}</div>
                      <div className="text-xs text-slate-500">{r.instansi || "-"}</div>
                    </td>
                    <td className="px-3 py-2.5">{r.machine_type || "-"}</td>
                    <td className="px-3 py-2.5">
                      <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${cat?.badge || "bg-slate-100 text-slate-700"}`}>
                        {cat?.label || r.category}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-right font-bold text-emerald-700">{r.unit_count}</td>
                    <td className="px-3 py-2.5 text-slate-600 max-w-xs break-words">{r.notes || "-"}</td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      {r.proof_url ? (
                        <button
                          type="button"
                          onClick={() => setPreviewRow(r)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-sky-50 border border-sky-200 text-sky-800 text-xs font-semibold hover:bg-sky-100"
                        >
                          <Eye className="w-3.5 h-3.5" /> Lihat Bukti
                        </button>
                      ) : (
                        <span className="text-slate-400 text-xs">-</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-center whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => {
                          setEditId(r.id);
                          setTransactionDate(r.transaction_date);
                          setCustomerName(r.customer_name || "");
                          setInstansi(r.instansi || "");
                          setMachineType(r.machine_type || "");
                          setCategory(r.category);
                          setUnitCount(r.unit_count);
                          setNotes(r.notes || "");
                          setProofUrl(r.proof_url || "");
                          window.scrollTo({ top: 0, behavior: "smooth" });
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs font-semibold text-slate-700 hover:bg-slate-100 mr-1"
                      >
                        <Edit3 className="w-3.5 h-3.5" /> Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(r.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-rose-200 text-xs font-semibold text-rose-600 hover:bg-rose-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Hapus
                      </button>
                    </td>
                  </tr>
                );
              })}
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

      {previewRow && previewRow.proof_url && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/70 flex items-center justify-center p-4"
          onClick={() => setPreviewRow(null)}
        >
          <div
            className="bg-white rounded-2xl shadow-2xl max-w-3xl w-full overflow-hidden border border-slate-200 flex flex-col max-h-[90vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 bg-[#0B1F3A] text-white flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="font-bold text-sm truncate">Bukti Closing — {previewRow.customer_name || "Customer"}</div>
                <div className="text-[11px] text-sky-200 truncate">
                  {previewRow.instansi || "-"} • {previewRow.machine_type || "-"} ({previewRow.unit_count} unit) • {previewRow.transaction_date}
                </div>
              </div>
              <button type="button" onClick={() => setPreviewRow(null)} className="p-1.5 rounded-lg hover:bg-white/10">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 overflow-auto flex-1 flex items-center justify-center bg-slate-50 min-h-[260px]">
              {(previewRow.proof_url || "").toLowerCase().includes(".pdf") ? (
                <iframe src={previewRow.proof_url} className="w-full h-[68vh] rounded-xl border bg-white" title="Bukti Closing PDF" />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={previewRow.proof_url} alt="Bukti Closing" className="max-h-[68vh] max-w-full rounded-xl border bg-white object-contain" />
              )}
            </div>
            <div className="px-5 py-3 bg-white border-t flex items-center justify-end gap-2">
              <a
                href={previewRow.proof_url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-sky-600 text-white text-xs font-semibold hover:bg-sky-700"
              >
                <ExternalLink className="w-3.5 h-3.5" /> Buka / Download
              </a>
              <button
                type="button"
                onClick={() => setPreviewRow(null)}
                className="px-3.5 py-1.5 rounded-xl border text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
