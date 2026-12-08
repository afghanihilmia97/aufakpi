"use client";

import { NumericInput } from "@/components/ui/NumericInput";

import React, { useEffect, useState } from "react";
import { CreditCard, Plus, X, CheckCircle2 } from "lucide-react";
import { formatRupiahFin } from "@/lib/finance-helpers";
import { TablePaginationBar } from "@/components/ui/TablePagination";
import { useTablePagination } from "@/hooks/useTablePagination";

interface BranchItem { id: string; code: string; name: string; }
interface AccountItem { id: string; name: string; branch_name: string; current_balance: number; }
interface PayableRow {
  id: string;
  bill_number: string;
  vendor_name: string;
  category: string;
  branch_name: string;
  bill_date: string;
  due_date: string;
  subtotal: number;
  ppn_amount: number;
  total_amount: number;
  paid_amount: number;
  remaining_amount: number;
  effective_status: "BELUM_BAYAR" | "PARSIAL" | "LUNAS" | "JATUH_TEMPO";
  faktur_pajak_masukan: string | null;
  notes: string | null;
}

const AP_BADGE: Record<string, string> = {
  BELUM_BAYAR: "bg-sky-100 text-sky-900 border-sky-200",
  PARSIAL: "bg-amber-100 text-amber-900 border-amber-200",
  LUNAS: "bg-emerald-100 text-emerald-900 border-emerald-200",
  JATUH_TEMPO: "bg-rose-100 text-rose-800 border-rose-200",
};

export default function FinanceHutangApPage() {
  const [branches, setBranches] = useState<BranchItem[]>([]);
  const [accounts, setAccounts] = useState<AccountItem[]>([]);
  const [rows, setRows] = useState<PayableRow[]>([]);
  const pagination = useTablePagination(rows, 20);
  const [viewerRole, setViewerRole] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [payingBill, setPayingBill] = useState<PayableRow | null>(null);

  const todayIso = new Date().toISOString().slice(0, 10);
  const [form, setForm] = useState({
    bill_number: "",
    vendor_name: "",
    category: "SPAREPART_TONER",
    branch_name: "Pusat",
    bill_date: todayIso,
    due_date: todayIso,
    subtotal: 0,
    include_ppn: true,
    faktur_pajak_masukan: "",
    notes: "",
  });

  const [payForm, setPayForm] = useState({
    account_id: "",
    payment_date: todayIso,
    pay_amount: 0,
    notes: "",
  });

  async function loadAll() {
    setLoading(true);
    setErrorMsg("");
    try {
      const res = await fetch("/api/finance/payables");
      const json = await res.json();
      if (!res.ok) setErrorMsg(json.error || "Gagal memuat data hutang supplier.");
      else {
        setBranches(json.branches || []);
        setAccounts(json.accounts || []);
        setRows(json.data || []);
        if (json.viewer?.role) setViewerRole(json.viewer.role);
      }
    } catch {
      setErrorMsg("Koneksi terganggu.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  const canDelete = viewerRole === "ADMIN" || viewerRole === "MANAGER_FINANCE";

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setStatusMsg("");
    setErrorMsg("");
    try {
      const res = await fetch("/api/finance/payables", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const json = await res.json();
      if (res.ok) {
        setStatusMsg(`Tagihan AP "${form.bill_number}" berhasil dicatat.`);
        setShowForm(false);
        setForm({ ...form, bill_number: "", vendor_name: "", subtotal: 0, faktur_pajak_masukan: "", notes: "" });
        loadAll();
      } else setErrorMsg(json.error || "Gagal menyimpan tagihan AP.");
    } finally {
      setSaving(false);
    }
  }

  async function handlePaySubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!payingBill) return;
    setSaving(true);
    setStatusMsg("");
    setErrorMsg("");
    try {
      const res = await fetch("/api/finance/payables", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "PAY", id: payingBill.id, ...payForm }),
      });
      const json = await res.json();
      if (res.ok) {
        setStatusMsg(`Pembayaran AP ${payingBill.vendor_name} berhasil dicatat & saldo rekening otomatis terpotong.`);
        setPayingBill(null);
        loadAll();
      } else setErrorMsg(json.error || "Gagal mencatat pembayaran.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(b: PayableRow) {
    if (!window.confirm(`Hapus tagihan ${b.bill_number} (${b.vendor_name})?`)) return;
    const res = await fetch(`/api/finance/payables?id=${encodeURIComponent(b.id)}`, { method: "DELETE" });
    if (res.ok) {
      setStatusMsg("Tagihan AP dihapus.");
      loadAll();
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#0B1F3A] flex items-center gap-2">
            <CreditCard className="w-6 h-6 text-sky-600" aria-hidden="true" /> Hutang Supplier (Account Payable)
          </h1>
          <p className="text-sm text-slate-600">Kelola tagihan sparepart, toner, mesin, sewa ruko, VPS, Faktur Pajak Masukan, dan pencatatan pembayaran.</p>
        </div>
        <button type="button" onClick={() => setShowForm((v) => !v)} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#122C52] cursor-pointer">
          <Plus className="w-3.5 h-3.5" aria-hidden="true" /> Catat Tagihan AP
        </button>
      </div>

      {(statusMsg || errorMsg) && (
        <div className="space-y-2">
          {statusMsg && <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-900 flex justify-between"><span>{statusMsg}</span><button type="button" onClick={() => setStatusMsg("")} className="cursor-pointer"><X className="w-3.5 h-3.5" /></button></div>}
          {errorMsg && <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-800 flex justify-between"><span>{errorMsg}</span><button type="button" onClick={() => setErrorMsg("")} className="cursor-pointer"><X className="w-3.5 h-3.5" /></button></div>}
        </div>
      )}

      {showForm && (
        <form onSubmit={handleCreate} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
          <h2 className="text-sm font-bold text-[#0B1F3A]">Catat Tagihan Supplier Baru</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <input type="text" required placeholder="No. Tagihan / Invoice Vendor *" value={form.bill_number} onChange={(e) => setForm({ ...form, bill_number: e.target.value })} className="px-3 py-2 rounded-xl border text-xs font-mono" />
            <input type="text" required placeholder="Nama Supplier / Vendor *" value={form.vendor_name} onChange={(e) => setForm({ ...form, vendor_name: e.target.value })} className="px-3 py-2 rounded-xl border text-xs" />
            <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="px-3 py-2 rounded-xl border text-xs bg-white cursor-pointer">
              <option value="SPAREPART_TONER">Sparepart &amp; Toner</option>
              <option value="PEMBELIAN_MESIN">Pembelian Mesin</option>
              <option value="SEWA_RUKO">Sewa Ruko / Kantor</option>
              <option value="IT_VPS_HOSTING">IT / VPS / Software</option>
              <option value="OPERASIONAL_LAIN">Operasional Lainnya</option>
            </select>
            <select value={form.branch_name} onChange={(e) => setForm({ ...form, branch_name: e.target.value })} className="px-3 py-2 rounded-xl border text-xs bg-white cursor-pointer">
              <option value="Pusat">Pusat</option>
              {branches.map((b) => <option key={b.id} value={b.name}>{b.name}</option>)}
            </select>
            <input type="date" required value={form.bill_date} onChange={(e) => setForm({ ...form, bill_date: e.target.value })} className="px-3 py-2 rounded-xl border text-xs" />
            <input type="date" required value={form.due_date} onChange={(e) => setForm({ ...form, due_date: e.target.value })} className="px-3 py-2 rounded-xl border text-xs" />
            <NumericInput required min={0} placeholder="Subtotal (Rp)" value={form.subtotal} onValueChange={(v) => setForm({ ...form, subtotal: v })} className="px-3 py-2 rounded-xl border text-xs tabular-nums" />
            <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
              <input type="checkbox" checked={form.include_ppn} onChange={(e) => setForm({ ...form, include_ppn: e.target.checked })} className="w-4 h-4 accent-sky-600" />
              <span>PPN Masukan 11%</span>
            </label>
            <input type="text" placeholder="No. Faktur Pajak Masukan (opsional)" value={form.faktur_pajak_masukan} onChange={(e) => setForm({ ...form, faktur_pajak_masukan: e.target.value })} className="sm:col-span-2 px-3 py-2 rounded-xl border text-xs font-mono" />
            <input type="text" placeholder="Catatan (opsional)" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="sm:col-span-2 px-3 py-2 rounded-xl border text-xs" />
          </div>
          <div className="flex gap-2">
            <button type="submit" disabled={saving} className="px-4 py-2 rounded-xl bg-[#0B1F3A] text-white text-xs font-semibold cursor-pointer">Simpan Tagihan</button>
            <button type="button" onClick={() => setShowForm(false)} className="px-4 py-2 rounded-xl border text-xs cursor-pointer">Batal</button>
          </div>
        </form>
      )}

      {/* Modal Bayar AP */}
      {payingBill && (
        <form onSubmit={handlePaySubmit} className="bg-amber-50 rounded-2xl border border-amber-300 p-5 space-y-3">
          <div className="flex justify-between items-center">
            <h2 className="text-sm font-bold text-amber-900">
              Bayar Tagihan: {payingBill.vendor_name} ({payingBill.bill_number}) | Sisa {formatRupiahFin(payingBill.remaining_amount)}
            </h2>
            <button type="button" onClick={() => setPayingBill(null)} className="cursor-pointer"><X className="w-4 h-4" /></button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <select required value={payForm.account_id} onChange={(e) => setPayForm({ ...payForm, account_id: e.target.value })} className="px-3 py-2 rounded-xl border bg-white text-xs cursor-pointer">
              <option value="">Pilih Rekening Sumber *</option>
              {accounts.map((a) => <option key={a.id} value={a.id}>{a.name} ({formatRupiahFin(a.current_balance)})</option>)}
            </select>
            <input type="date" required value={payForm.payment_date} onChange={(e) => setPayForm({ ...payForm, payment_date: e.target.value })} className="px-3 py-2 rounded-xl border bg-white text-xs" />
            <NumericInput required min={1} value={payForm.pay_amount} onValueChange={(v) => setPayForm({ ...payForm, pay_amount: v })} className="px-3 py-2 rounded-xl border bg-white text-xs tabular-nums" />
            <input type="text" placeholder="Catatan / No. Ref Transfer" value={payForm.notes} onChange={(e) => setPayForm({ ...payForm, notes: e.target.value })} className="px-3 py-2 rounded-xl border bg-white text-xs" />
          </div>
          <div className="flex gap-2">
            <button type="submit" disabled={saving} className="px-4 py-2 rounded-xl bg-emerald-700 text-white text-xs font-semibold cursor-pointer">Konfirmasi Bayar &amp; Potong Saldo</button>
            <button type="button" onClick={() => setPayingBill(null)} className="px-4 py-2 rounded-xl border bg-white text-xs cursor-pointer">Batal</button>
          </div>
        </form>
      )}

      <div className="bg-white rounded-2xl border border-slate-200 p-5 overflow-x-auto">
        <table className="w-full text-xs text-left whitespace-nowrap">
          <thead className="bg-[#0B1F3A] text-white">
            <tr>
              <th className="p-2.5">No. Tagihan</th>
              <th className="p-2.5">Vendor / Supplier</th>
              <th className="p-2.5">Cabang</th>
              <th className="p-2.5">Jatuh Tempo</th>
              <th className="p-2.5 text-right">Total</th>
              <th className="p-2.5 text-right">Sisa</th>
              <th className="p-2.5 text-center">Status</th>
              <th className="p-2.5 text-center">Aksi</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={8} className="p-6 text-center text-slate-500">Memuat data hutang supplier...</td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={8} className="p-6 text-center text-slate-500">Belum ada tagihan supplier.</td></tr>
            ) : (
              pagination.paginatedItems.map((b) => (
                <tr key={b.id} className="border-b hover:bg-slate-50/70">
                  <td className="p-2.5">
                    <div className="font-mono font-bold text-[#0B1F3A]">{b.bill_number}</div>
                    {b.faktur_pajak_masukan && <div className="text-[10px] text-slate-500">FP: {b.faktur_pajak_masukan}</div>}
                  </td>
                  <td className="p-2.5 font-semibold">{b.vendor_name}</td>
                  <td className="p-2.5">{b.branch_name}</td>
                  <td className="p-2.5">{b.due_date}</td>
                  <td className="p-2.5 text-right font-bold">{formatRupiahFin(b.total_amount)}</td>
                  <td className="p-2.5 text-right font-bold text-rose-700">{formatRupiahFin(b.remaining_amount)}</td>
                  <td className="p-2.5 text-center">
                    <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${AP_BADGE[b.effective_status] || AP_BADGE.BELUM_BAYAR}`}>
                      {b.effective_status.replace("_", " ")}
                    </span>
                  </td>
                  <td className="p-2.5 text-center space-x-1">
                    {b.remaining_amount > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setPayingBill(b);
                          setPayForm({ account_id: accounts[0]?.id || "", payment_date: todayIso, pay_amount: b.remaining_amount, notes: "" });
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-600 text-white font-semibold hover:bg-emerald-700 cursor-pointer"
                      >
                        <CheckCircle2 className="w-3 h-3" /> Bayar
                      </button>
                    )}
                    {canDelete && (
                      <button type="button" onClick={() => handleDelete(b)} className="px-2 py-1 rounded bg-rose-50 text-rose-800 font-semibold cursor-pointer">Hapus</button>
                    )}
                  </td>
                </tr>
              ))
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
