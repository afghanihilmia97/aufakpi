"use client";

import { NumericInput } from "@/components/ui/NumericInput";

import React, { useEffect, useState } from "react";
import { Landmark, Plus, X, Image as ImageIcon, Calendar } from "lucide-react";
import { FIN_CATEGORY_LABELS, formatRupiahFin } from "@/lib/finance-helpers";
import { PageSizeSelect, TablePaginationBar } from "@/components/ui/TablePagination";
import { useTablePagination } from "@/hooks/useTablePagination";

interface BranchItem { id: string; code: string; name: string; }
interface FinAccount {
  id: string;
  name: string;
  account_type: "BANK" | "KAS";
  account_number: string | null;
  branch_name: string;
  opening_balance: number;
  current_balance: number;
}
interface FinTx {
  id: string;
  tx_date: string;
  account_id: string | null;
  account_name: string;
  tx_type: "IN" | "OUT";
  category: string;
  branch_name: string;
  description: string;
  amount: number;
  proof_url: string | null;
  created_by_name: string | null;
}

function getCurrentYm() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export default function FinanceKasBankPage() {
  const [branches, setBranches] = useState<BranchItem[]>([]);
  const [accounts, setAccounts] = useState<FinAccount[]>([]);
  const [txs, setTxs] = useState<FinTx[]>([]);
  const pagination = useTablePagination(txs, 20);
  const [viewerRole, setViewerRole] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const [accountFilter, setAccountFilter] = useState("ALL");
  const [period, setPeriod] = useState(getCurrentYm);
  const [showAccForm, setShowAccForm] = useState(false);
  const [showTxForm, setShowTxForm] = useState(false);

  const todayIso = new Date().toISOString().slice(0, 10);
  const [accForm, setAccForm] = useState({
    name: "",
    account_type: "BANK" as "BANK" | "KAS",
    account_number: "",
    branch_name: "Pusat",
    opening_balance: 0,
  });

  const [txForm, setTxForm] = useState({
    tx_date: todayIso,
    account_id: "",
    tx_type: "OUT" as "IN" | "OUT",
    category: "PETTY_CASH",
    branch_name: "Pusat",
    description: "",
    amount: 0,
    proof_url: "",
  });

  async function loadAll() {
    setLoading(true);
    setErrorMsg("");
    try {
      const qs = new URLSearchParams();
      if (accountFilter !== "ALL") qs.set("accountId", accountFilter);
      if (period) qs.set("period", period);
      const res = await fetch(`/api/finance/accounts?${qs.toString()}`);
      const json = await res.json();
      if (!res.ok) setErrorMsg(json.error || "Gagal memuat data kas & bank.");
      else {
        setBranches(json.branches || []);
        setAccounts(json.accounts || []);
        setTxs(json.transactions || []);
        if (json.viewer?.role) setViewerRole(json.viewer.role);
        if (!txForm.account_id && (json.accounts || [])[0]?.id) {
          setTxForm((p) => ({ ...p, account_id: json.accounts[0].id }));
        }
      }
    } catch {
      setErrorMsg("Koneksi terganggu saat memuat data kas & bank.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accountFilter, period]);

  const canDelete = viewerRole === "ADMIN" || viewerRole === "MANAGER_FINANCE";

  async function handleUploadProof(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/upload", { method: "POST", body: fd });
      const json = await res.json();
      if (res.ok && json.url) setTxForm((p) => ({ ...p, proof_url: json.url }));
      else setErrorMsg(json.error || "Gagal upload bukti.");
    } catch {
      setErrorMsg("Gagal upload bukti.");
    } finally {
      setUploading(false);
    }
  }

  async function handleCreateAccount(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setStatusMsg("");
    setErrorMsg("");
    try {
      const res = await fetch("/api/finance/accounts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entity: "ACCOUNT", ...accForm }),
      });
      const json = await res.json();
      if (res.ok) {
        setStatusMsg(`Rekening/Kas "${accForm.name}" berhasil ditambahkan.`);
        setAccForm({ name: "", account_type: "BANK", account_number: "", branch_name: "Pusat", opening_balance: 0 });
        setShowAccForm(false);
        loadAll();
      } else setErrorMsg(json.error || "Gagal menambah rekening.");
    } finally {
      setSaving(false);
    }
  }

  async function handleCreateTx(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setStatusMsg("");
    setErrorMsg("");
    try {
      const res = await fetch("/api/finance/accounts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entity: "TRANSACTION", ...txForm }),
      });
      const json = await res.json();
      if (res.ok) {
        setStatusMsg("Transaksi kas/bank tersimpan & saldo otomatis diperbarui.");
        setTxForm({ ...txForm, description: "", amount: 0, proof_url: "" });
        setShowTxForm(false);
        loadAll();
      } else setErrorMsg(json.error || "Gagal menyimpan transaksi.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteTx(t: FinTx) {
    if (!window.confirm(`Hapus transaksi "${t.description}" (${formatRupiahFin(t.amount)})? Saldo rekening akan dihitung ulang.`)) return;
    const res = await fetch(`/api/finance/accounts?entity=TRANSACTION&id=${encodeURIComponent(t.id)}`, { method: "DELETE" });
    if (res.ok) {
      setStatusMsg("Transaksi dihapus & saldo diperbarui.");
      loadAll();
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#0B1F3A] flex items-center gap-2">
            <Landmark className="w-6 h-6 text-sky-600" aria-hidden="true" /> Kas, Bank &amp; Kas Kecil Cabang
          </h1>
          <p className="text-sm text-slate-600">Kelola saldo rekening bank, kas kecil cabang, dan buku mutasi masuk/keluar.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => { setShowAccForm((v) => !v); setShowTxForm(false); }} className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-[#0B1F3A] hover:bg-slate-50 cursor-pointer">
            <Plus className="w-3.5 h-3.5" aria-hidden="true" /> Tambah Rekening / Kas
          </button>
          <button type="button" onClick={() => { setShowTxForm((v) => !v); setShowAccForm(false); }} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#122C52] cursor-pointer">
            <Plus className="w-3.5 h-3.5" aria-hidden="true" /> Input Transaksi Kas
          </button>
        </div>
      </div>

      {(statusMsg || errorMsg) && (
        <div className="space-y-2">
          {statusMsg && <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-900 flex justify-between"><span>{statusMsg}</span><button type="button" onClick={() => setStatusMsg("")} className="cursor-pointer"><X className="w-3.5 h-3.5" /></button></div>}
          {errorMsg && <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-800 flex justify-between"><span>{errorMsg}</span><button type="button" onClick={() => setErrorMsg("")} className="cursor-pointer"><X className="w-3.5 h-3.5" /></button></div>}
        </div>
      )}

      {/* Daftar Kartu Rekening & Kas */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {accounts.length === 0 ? (
          <div className="sm:col-span-2 lg:col-span-4 bg-white rounded-2xl border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500">
            Belum ada rekening bank atau kas kecil. Klik <strong>Tambah Rekening / Kas</strong> untuk memulai.
          </div>
        ) : (
          accounts.map((a) => (
            <div key={a.id} className="bg-white rounded-2xl border border-slate-200 p-4">
              <div className="flex items-center justify-between gap-2">
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${a.account_type === "BANK" ? "bg-sky-100 text-sky-900" : "bg-amber-100 text-amber-900"}`}>
                  {a.account_type}
                </span>
                <span className="text-[11px] text-slate-500">{a.branch_name}</span>
              </div>
              <div className="text-sm font-bold text-[#0B1F3A] mt-2 truncate">{a.name}</div>
              {a.account_number && <div className="text-[11px] font-mono text-slate-500">{a.account_number}</div>}
              <div className="text-lg font-extrabold text-emerald-800 mt-2">{formatRupiahFin(a.current_balance)}</div>
            </div>
          ))
        )}
      </div>

      {/* Form Tambah Rekening */}
      {showAccForm && (
        <form onSubmit={handleCreateAccount} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
          <h2 className="text-sm font-bold text-[#0B1F3A]">Tambah Rekening Bank / Kas Kecil Cabang</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <input type="text" required placeholder="Nama (misal: BCA Operasional)" value={accForm.name} onChange={(e) => setAccForm({ ...accForm, name: e.target.value })} className="px-3 py-2 rounded-xl border text-xs" />
            <select value={accForm.account_type} onChange={(e) => setAccForm({ ...accForm, account_type: e.target.value as "BANK" | "KAS" })} className="px-3 py-2 rounded-xl border text-xs bg-white cursor-pointer">
              <option value="BANK">Bank</option>
              <option value="KAS">Kas Kecil</option>
            </select>
            <input type="text" placeholder="No. Rekening (opsional)" value={accForm.account_number} onChange={(e) => setAccForm({ ...accForm, account_number: e.target.value })} className="px-3 py-2 rounded-xl border text-xs font-mono" />
            <select value={accForm.branch_name} onChange={(e) => setAccForm({ ...accForm, branch_name: e.target.value })} className="px-3 py-2 rounded-xl border text-xs bg-white cursor-pointer">
              <option value="Pusat">Pusat</option>
              {branches.map((b) => <option key={b.id} value={b.name}>{b.name}</option>)}
            </select>
            <NumericInput allowNegative placeholder="Saldo Awal (Rp)" value={accForm.opening_balance} onValueChange={(v) => setAccForm({ ...accForm, opening_balance: v })} className="px-3 py-2 rounded-xl border text-xs tabular-nums" />
          </div>
          <div className="flex gap-2">
            <button type="submit" disabled={saving} className="px-4 py-2 rounded-xl bg-[#0B1F3A] text-white text-xs font-semibold cursor-pointer">Simpan Rekening</button>
            <button type="button" onClick={() => setShowAccForm(false)} className="px-4 py-2 rounded-xl border text-xs cursor-pointer">Batal</button>
          </div>
        </form>
      )}

      {/* Form Input Transaksi */}
      {showTxForm && (
        <form onSubmit={handleCreateTx} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
          <h2 className="text-sm font-bold text-[#0B1F3A]">Input Mutasi Kas / Petty Cash</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Tanggal *</label>
              <input type="date" required value={txForm.tx_date} onChange={(e) => setTxForm({ ...txForm, tx_date: e.target.value })} className="w-full px-3 py-2 rounded-xl border text-xs" />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Rekening / Kas *</label>
              <select required value={txForm.account_id} onChange={(e) => setTxForm({ ...txForm, account_id: e.target.value })} className="w-full px-3 py-2 rounded-xl border text-xs bg-white cursor-pointer">
                <option value="">Pilih Rekening</option>
                {accounts.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.branch_name})</option>)}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Jenis Mutasi</label>
              <select value={txForm.tx_type} onChange={(e) => setTxForm({ ...txForm, tx_type: e.target.value as "IN" | "OUT" })} className="w-full px-3 py-2 rounded-xl border text-xs bg-white cursor-pointer">
                <option value="OUT">Pengeluaran (OUT)</option>
                <option value="IN">Pemasukan (IN)</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Kategori</label>
              <select value={txForm.category} onChange={(e) => setTxForm({ ...txForm, category: e.target.value })} className="w-full px-3 py-2 rounded-xl border text-xs bg-white cursor-pointer">
                {Object.entries(FIN_CATEGORY_LABELS).map(([k, lbl]) => <option key={k} value={k}>{lbl}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Cabang</label>
              <select value={txForm.branch_name} onChange={(e) => setTxForm({ ...txForm, branch_name: e.target.value })} className="w-full px-3 py-2 rounded-xl border text-xs bg-white cursor-pointer">
                <option value="Pusat">Pusat</option>
                {branches.map((b) => <option key={b.id} value={b.name}>{b.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Nominal (Rp) *</label>
              <NumericInput required min={1} value={txForm.amount} onValueChange={(v) => setTxForm({ ...txForm, amount: v })} className="w-full px-3 py-2 rounded-xl border text-xs tabular-nums" />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Keterangan *</label>
              <input type="text" required value={txForm.description} onChange={(e) => setTxForm({ ...txForm, description: e.target.value })} placeholder="Pembelian ATK / Top-up Google Ads / Biaya listrik" className="w-full px-3 py-2 rounded-xl border text-xs" />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Upload Struk / Bukti (Opsional)</label>
              <div className="flex items-center gap-2">
                <input type="file" accept="image/jpeg,image/png,image/webp,.pdf" onChange={handleUploadProof} className="text-xs w-full" />
                {uploading && <span className="text-[11px] text-sky-700">Upload...</span>}
              </div>
            </div>
          </div>
          <div className="flex gap-2">
            <button type="submit" disabled={saving || uploading} className="px-4 py-2 rounded-xl bg-[#0B1F3A] text-white text-xs font-semibold cursor-pointer">Simpan Transaksi</button>
            <button type="button" onClick={() => setShowTxForm(false)} className="px-4 py-2 rounded-xl border text-xs cursor-pointer">Batal</button>
          </div>
        </form>
      )}

      {/* Buku Mutasi */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-[#0B1F3A]">Buku Mutasi Kas &amp; Bank</h2>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5 border rounded-xl px-2.5 py-1.5 bg-white">
              <Calendar className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
              <input type="month" value={period} onChange={(e) => setPeriod(e.target.value)} className="text-xs font-semibold bg-transparent focus:outline-none cursor-pointer" />
            </div>
            <select value={accountFilter} onChange={(e) => setAccountFilter(e.target.value)} className="px-3 py-2 rounded-xl border text-xs bg-white font-semibold cursor-pointer">
              <option value="ALL">Semua Rekening / Kas</option>
              {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
            <PageSizeSelect id="fin-kas-pagesize" value={pagination.pageSize} onChange={pagination.setPageSize} />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left whitespace-nowrap">
            <thead className="bg-[#0B1F3A] text-white">
              <tr>
                <th className="p-2.5">Tanggal</th>
                <th className="p-2.5">Rekening</th>
                <th className="p-2.5">Cabang</th>
                <th className="p-2.5">Kategori</th>
                <th className="p-2.5">Keterangan</th>
                <th className="p-2.5 text-right">Masuk (IN)</th>
                <th className="p-2.5 text-right">Keluar (OUT)</th>
                <th className="p-2.5 text-center">Bukti</th>
                {canDelete && <th className="p-2.5 text-center">Aksi</th>}
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={canDelete ? 9 : 8} className="p-6 text-center text-slate-500">Memuat mutasi...</td></tr>
              ) : txs.length === 0 ? (
                <tr><td colSpan={canDelete ? 9 : 8} className="p-6 text-center text-slate-500">Belum ada mutasi pada periode ini.</td></tr>
              ) : (
                pagination.paginatedItems.map((t) => (
                  <tr key={t.id} className="border-b hover:bg-slate-50/70">
                    <td className="p-2.5 font-semibold">{t.tx_date}</td>
                    <td className="p-2.5">{t.account_name}</td>
                    <td className="p-2.5">{t.branch_name}</td>
                    <td className="p-2.5">{FIN_CATEGORY_LABELS[t.category] || t.category}</td>
                    <td className="p-2.5 whitespace-normal max-w-[260px]">{t.description}</td>
                    <td className="p-2.5 text-right font-bold text-emerald-700">{t.tx_type === "IN" ? formatRupiahFin(t.amount) : "-"}</td>
                    <td className="p-2.5 text-right font-bold text-rose-700">{t.tx_type === "OUT" ? formatRupiahFin(t.amount) : "-"}</td>
                    <td className="p-2.5 text-center">
                      {t.proof_url ? (
                        <button type="button" onClick={() => setPreviewUrl(t.proof_url)} className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 font-semibold cursor-pointer">
                          <ImageIcon className="w-3 h-3" /> Lihat
                        </button>
                      ) : "-"}
                    </td>
                    {canDelete && (
                      <td className="p-2.5 text-center">
                        <button type="button" onClick={() => handleDeleteTx(t)} className="px-2 py-1 rounded bg-rose-50 text-rose-800 font-semibold cursor-pointer">Hapus</button>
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

      {previewUrl && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4" onClick={() => setPreviewUrl(null)}>
          <div className="bg-white rounded-2xl max-w-2xl w-full p-4 space-y-3" onClick={(e) => e.stopPropagation()}>
            <div className="flex justify-between items-center border-b pb-2">
              <span className="font-bold text-sm text-[#0B1F3A]">Preview Bukti Transaksi</span>
              <button type="button" onClick={() => setPreviewUrl(null)} className="p-1 cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            {previewUrl.toLowerCase().endsWith(".pdf") ? (
              <iframe src={previewUrl} className="w-full h-[70vh] rounded-xl border" title="Preview PDF" />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={previewUrl} alt="Bukti transaksi" className="max-h-[70vh] mx-auto rounded-xl object-contain" />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
