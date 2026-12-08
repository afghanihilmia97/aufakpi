"use client";

import { NumericInput } from "@/components/ui/NumericInput";

import React, { useEffect, useMemo, useState } from "react";
import { Wallet, Plus, Search, X, Image as ImageIcon, AlertTriangle } from "lucide-react";
import { formatRupiahAr } from "@/lib/ar-helpers";
import { PageSizeSelect, TablePaginationBar } from "@/components/ui/TablePagination";
import { useTablePagination } from "@/hooks/useTablePagination";

interface BranchItem { id: string; code: string; name: string; }

interface UnpaidInvoice {
  id: string;
  invoice_number: string;
  client_name: string;
  branch_name: string;
  due_date: string;
  total_amount: number;
  paid_amount: number;
  pph23_amount: number;
  remaining_amount: number;
  effective_status: string;
}

interface PaymentRow {
  id: string;
  invoice_id: string;
  invoice_number: string;
  client_name: string;
  branch_name: string;
  payment_date: string;
  amount: number;
  pph23_deducted: number;
  payment_method: string;
  proof_url: string | null;
  notes: string | null;
  invoice_status: string;
}

export default function ArPembayaranPage() {
  const [branches, setBranches] = useState<BranchItem[]>([]);
  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [unpaidInvoices, setUnpaidInvoices] = useState<UnpaidInvoice[]>([]);
  const [viewerRole, setViewerRole] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const [branchFilter, setBranchFilter] = useState("ALL");
  const [search, setSearch] = useState("");

  const todayIso = new Date().toISOString().slice(0, 10);
  const [form, setForm] = useState({
    invoice_id: "",
    payment_date: todayIso,
    amount: 0,
    pph23_deducted: 0,
    payment_method: "TRANSFER" as "TRANSFER" | "TUNAI" | "GIRO" | "VIRTUAL_ACCOUNT",
    proof_url: "",
    notes: "",
  });

  async function loadAll() {
    setLoading(true);
    setErrorMsg("");
    try {
      const qs = branchFilter !== "ALL" ? `?branch=${encodeURIComponent(branchFilter)}` : "";
      const res = await fetch(`/api/ar/payments${qs}`);
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error || "Gagal memuat data pembayaran.");
      } else {
        setBranches(json.branches || []);
        setPayments(json.payments || []);
        setUnpaidInvoices(json.unpaidInvoices || []);
        if (json.viewer?.role) setViewerRole(json.viewer.role);
      }
    } catch {
      setErrorMsg("Koneksi terganggu saat memuat pembayaran.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [branchFilter]);

  const canDelete = viewerRole === "ADMIN" || viewerRole === "MANAGER_AR";
  const hasNoBranch = !loading && viewerRole === "STAFF_AR" && branches.length === 0;
  const selectedInvoice = unpaidInvoices.find((i) => i.id === form.invoice_id) || null;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return payments;
    return payments.filter((p) =>
      `${p.invoice_number} ${p.client_name} ${p.branch_name} ${p.payment_method} ${p.notes || ""}`
        .toLowerCase()
        .includes(q)
    );
  }, [payments, search]);

  const pagination = useTablePagination(filtered, 20);

  const totals = useMemo(() => {
    const cash = filtered.reduce((acc, p) => acc + Number(p.amount || 0), 0);
    const pph = filtered.reduce((acc, p) => acc + Number(p.pph23_deducted || 0), 0);
    return { cash, pph, count: filtered.length };
  }, [filtered]);

  async function handleUploadProof(e: React.ChangeEvent<HTMLInputElement>) {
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
        setForm((p) => ({ ...p, proof_url: json.url }));
      } else {
        setErrorMsg(json.error || "Gagal mengunggah bukti transfer.");
      }
    } catch {
      setErrorMsg("Gagal mengunggah bukti transfer.");
    } finally {
      setUploading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.invoice_id) {
      setErrorMsg("Pilih invoice terlebih dahulu.");
      return;
    }
    setSaving(true);
    setStatusMsg("");
    setErrorMsg("");
    try {
      const res = await fetch("/api/ar/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const json = await res.json();
      if (res.ok) {
        setStatusMsg(`Pembayaran berhasil dicatat! Status invoice kini: ${json.invoice?.status || "Diperbarui"}.`);
        setForm({
          invoice_id: "",
          payment_date: todayIso,
          amount: 0,
          pph23_deducted: 0,
          payment_method: "TRANSFER",
          proof_url: "",
          notes: "",
        });
        loadAll();
      } else {
        setErrorMsg(json.error || "Gagal menyimpan pembayaran.");
      }
    } catch {
      setErrorMsg("Kesalahan jaringan saat menyimpan pembayaran.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(p: PaymentRow) {
    if (!window.confirm(`Hapus pembayaran ${formatRupiahAr(p.amount)} untuk ${p.invoice_number}? Status invoice akan dihitung ulang.`)) return;
    const res = await fetch(`/api/ar/payments?id=${encodeURIComponent(p.id)}`, { method: "DELETE" });
    const json = await res.json().catch(() => ({}));
    if (res.ok) {
      setStatusMsg("Pembayaran dihapus & saldo invoice diperbarui otomatis.");
      loadAll();
    } else {
      setErrorMsg(json.error || "Gagal menghapus pembayaran.");
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-[#0B1F3A] flex items-center gap-2">
          <Wallet className="w-6 h-6 text-sky-600" aria-hidden="true" /> Penerimaan Pembayaran (Cash-In)
        </h1>
        <p className="text-sm text-slate-600">
          Catat pembayaran masuk parsial maupun lunas beserta potongan PPh 23 dan bukti transfer. Status invoice &amp; KPI Dashboard otomatis sinkron.
        </p>
      </div>

      {hasNoBranch && (
        <div role="alert" className="rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-900 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" aria-hidden="true" />
          <span>Wilayah cabang akun Staff AR Anda belum diatur. Hubungi Manager AR untuk mengatur cabang di menu Users &amp; Akses AR.</span>
        </div>
      )}

      {/* Ringkasan Cash-In */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-white rounded-2xl border border-emerald-200 p-4">
          <div className="text-xs font-semibold text-emerald-800">Total Cash-In Tercatat</div>
          <div className="text-xl font-extrabold text-emerald-800 mt-0.5">{formatRupiahAr(totals.cash)}</div>
        </div>
        <div className="bg-white rounded-2xl border border-sky-200 p-4">
          <div className="text-xs font-semibold text-sky-800">Total Potongan PPh 23</div>
          <div className="text-xl font-extrabold text-[#0B1F3A] mt-0.5">{formatRupiahAr(totals.pph)}</div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <div className="text-xs font-semibold text-slate-600">Jumlah Transaksi</div>
          <div className="text-xl font-extrabold text-[#0B1F3A] mt-0.5">{totals.count} pembayaran</div>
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

      {/* Form Catat Pembayaran */}
      <form onSubmit={handleSubmit} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
        <h2 className="text-sm font-bold text-[#0B1F3A]">Catat Pembayaran Masuk</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="sm:col-span-2">
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Pilih Invoice Belum Lunas *</label>
            <select
              required
              value={form.invoice_id}
              onChange={(e) => {
                const id = e.target.value;
                const inv = unpaidInvoices.find((x) => x.id === id);
                setForm((p) => ({
                  ...p,
                  invoice_id: id,
                  amount: inv ? inv.remaining_amount : 0,
                  pph23_deducted: 0,
                }));
              }}
              className="w-full px-3 py-2 rounded-xl border text-xs bg-white cursor-pointer"
            >
              <option value="">-- Pilih Invoice ({unpaidInvoices.length} belum lunas) --</option>
              {unpaidInvoices.map((inv) => (
                <option key={inv.id} value={inv.id}>
                  {inv.invoice_number} | {inv.client_name} ({inv.branch_name}) - Sisa {formatRupiahAr(inv.remaining_amount)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Tanggal Bayar *</label>
            <input type="date" required value={form.payment_date} onChange={(e) => setForm({ ...form, payment_date: e.target.value })} className="w-full px-3 py-2 rounded-xl border text-xs" />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Metode Pembayaran</label>
            <select value={form.payment_method} onChange={(e) => setForm({ ...form, payment_method: e.target.value as "TRANSFER" | "TUNAI" | "GIRO" | "VIRTUAL_ACCOUNT" })} className="w-full px-3 py-2 rounded-xl border text-xs bg-white cursor-pointer">
              <option value="TRANSFER">Transfer Bank</option>
              <option value="VIRTUAL_ACCOUNT">Virtual Account</option>
              <option value="GIRO">Giro / Cek</option>
              <option value="TUNAI">Tunai</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Nominal Transfer (Rp) *</label>
            <NumericInput required min={0} value={form.amount} onValueChange={(v) => setForm({ ...form, amount: v })} className="w-full px-3 py-2 rounded-xl border text-xs tabular-nums" />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Potongan PPh 23 (Rp)</label>
            <NumericInput min={0} value={form.pph23_deducted} onValueChange={(v) => setForm({ ...form, pph23_deducted: v })} className="w-full px-3 py-2 rounded-xl border text-xs tabular-nums" />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Bukti Transfer (Gambar/PDF)</label>
            <div className="flex items-center gap-2">
              <input type="file" accept="image/jpeg,image/png,image/webp,.pdf" onChange={handleUploadProof} className="text-xs w-full" />
              {uploading && <span className="text-[11px] text-sky-700 shrink-0">Upload...</span>}
              {form.proof_url && (
                <button type="button" onClick={() => setPreviewUrl(form.proof_url)} className="text-[11px] font-semibold text-emerald-700 underline shrink-0 cursor-pointer">
                  Lihat
                </button>
              )}
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Catatan</label>
            <input type="text" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="No. ref bank / berita acara" className="w-full px-3 py-2 rounded-xl border text-xs" />
          </div>
        </div>

        {selectedInvoice && (
          <div className="rounded-xl bg-sky-50 border border-sky-200 px-4 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2">
            <span>
              Invoice <strong>{selectedInvoice.invoice_number}</strong> ({selectedInvoice.client_name}) | Sisa saat ini:{" "}
              <strong className="text-rose-700">{formatRupiahAr(selectedInvoice.remaining_amount)}</strong>
            </span>
            <span className="font-bold text-emerald-800">
              Estimasi sisa setelah bayar:{" "}
              {formatRupiahAr(Math.max(0, selectedInvoice.remaining_amount - Number(form.amount || 0) - Number(form.pph23_deducted || 0)))}
            </span>
          </div>
        )}

        <button type="submit" disabled={saving || uploading || hasNoBranch} className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#122C52] disabled:opacity-50 cursor-pointer">
          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
          {saving ? "Menyimpan..." : "Simpan Pembayaran"}
        </button>
      </form>

      {/* Tabel Riwayat Cash-In */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[200px] max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" aria-hidden="true" />
            <input type="text" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Cari no invoice, klien, metode..." className="w-full pl-9 pr-3 py-2 rounded-xl border text-xs" />
          </div>
          <div className="flex flex-wrap items-center gap-2">
          <select aria-label="Filter cabang" value={branchFilter} onChange={(e) => setBranchFilter(e.target.value)} className="px-3 py-2 rounded-xl border text-xs bg-white font-semibold cursor-pointer">
            <option value="ALL">Semua Cabang ({branches.length})</option>
            {branches.map((b) => <option key={b.id} value={b.name}>{b.name} ({b.code})</option>)}
          </select>
          <PageSizeSelect id="ar-pembayaran-pagesize" value={pagination.pageSize} onChange={pagination.setPageSize} />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left whitespace-nowrap">
            <thead className="bg-[#0B1F3A] text-white">
              <tr>
                <th className="p-2.5">Tgl Bayar</th>
                <th className="p-2.5">No. Invoice</th>
                <th className="p-2.5">Klien / PT</th>
                <th className="p-2.5">Cabang</th>
                <th className="p-2.5 text-right">Nominal Transfer</th>
                <th className="p-2.5 text-right">PPh 23</th>
                <th className="p-2.5 text-center">Metode</th>
                <th className="p-2.5 text-center">Bukti</th>
                {canDelete && <th className="p-2.5 text-center">Aksi</th>}
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={canDelete ? 9 : 8} className="p-6 text-center text-slate-500">Memuat riwayat pembayaran...</td></tr>
              ) : filtered.length === 0 ? (
                <tr><td colSpan={canDelete ? 9 : 8} className="p-6 text-center text-slate-500">Belum ada pembayaran tercatat.</td></tr>
              ) : (
                pagination.paginatedItems.map((p) => (
                  <tr key={p.id} className="border-b hover:bg-slate-50/70">
                    <td className="p-2.5 font-semibold">{p.payment_date}</td>
                    <td className="p-2.5 font-mono font-bold text-[#0B1F3A]">{p.invoice_number}</td>
                    <td className="p-2.5 font-semibold">{p.client_name}</td>
                    <td className="p-2.5">{p.branch_name}</td>
                    <td className="p-2.5 text-right font-bold text-emerald-800">{formatRupiahAr(p.amount)}</td>
                    <td className="p-2.5 text-right text-slate-600">{formatRupiahAr(p.pph23_deducted)}</td>
                    <td className="p-2.5 text-center">{p.payment_method}</td>
                    <td className="p-2.5 text-center">
                      {p.proof_url ? (
                        <button type="button" onClick={() => setPreviewUrl(p.proof_url)} className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 font-semibold hover:bg-emerald-100 cursor-pointer">
                          <ImageIcon className="w-3 h-3" aria-hidden="true" /> Lihat
                        </button>
                      ) : (
                        <span className="text-slate-400">-</span>
                      )}
                    </td>
                    {canDelete && (
                      <td className="p-2.5 text-center">
                        <button type="button" onClick={() => handleDelete(p)} className="px-2 py-1 rounded bg-rose-50 text-rose-800 font-semibold hover:bg-rose-100 cursor-pointer">
                          Hapus
                        </button>
                      </td>
                    )}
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
            className="px-0 pb-0"
          />
        )}
      </div>

      {/* Modal Preview Bukti */}
      {previewUrl && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4" onClick={() => setPreviewUrl(null)}>
          <div className="bg-white rounded-2xl max-w-2xl w-full p-4 space-y-3" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b pb-2">
              <span className="font-bold text-sm text-[#0B1F3A]">Preview Bukti Transfer</span>
              <button type="button" onClick={() => setPreviewUrl(null)} className="p-1 cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            {previewUrl.toLowerCase().endsWith(".pdf") ? (
              <iframe src={previewUrl} className="w-full h-[70vh] rounded-xl border" title="Preview PDF" />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={previewUrl} alt="Bukti transfer" className="max-h-[70vh] mx-auto rounded-xl object-contain" />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
