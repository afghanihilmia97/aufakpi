"use client";

import { uploadFileDirectToSupabase } from "@/lib/client-upload";

import { NumericInput } from "@/components/ui/NumericInput";

import React, { useEffect, useState } from "react";
import { HandCoins, CheckCircle2, X, Calendar } from "lucide-react";
import { formatRupiahFin } from "@/lib/finance-helpers";
import { TablePaginationBar } from "@/components/ui/TablePagination";
import { useTablePagination } from "@/hooks/useTablePagination";

interface AccountItem { id: string; name: string; branch_name: string; current_balance: number; }
interface ClaimRow {
  id: string;
  technician_name: string;
  branch_name: string;
  claim_type: string;
  claim_date: string;
  amount: number;
  contact: string | null;
  status: string;
  file_url: string | null;
}
interface PayrollSummaryRow {
  branch_name: string;
  overtimeApproved: number;
  overtimePending: number;
  overtimeHours: number;
  incentiveApproved: number;
  incentivePending: number;
}
interface PayrollHistoryRow {
  id: string;
  tx_date: string;
  branch_name: string;
  description: string;
  amount: number;
}

function getCurrentYm() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export default function FinancePencairanPage() {
  const [tab, setTab] = useState<"CLAIMS" | "PAYROLL">("CLAIMS");
  const [period, setPeriod] = useState(getCurrentYm);
  const [accounts, setAccounts] = useState<AccountItem[]>([]);
  const [claims, setClaims] = useState<ClaimRow[]>([]);
  const pagination = useTablePagination(claims, 20);
  const [payrollSummary, setPayrollSummary] = useState<PayrollSummaryRow[]>([]);
  const [payrollHistory, setPayrollHistory] = useState<PayrollHistoryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  const todayIso = new Date().toISOString().slice(0, 10);
  const [activeClaim, setActiveClaim] = useState<ClaimRow | null>(null);
  const [claimPayForm, setClaimPayForm] = useState({ account_id: "", tx_date: todayIso, proof_url: "", notes: "" });

  const [payrollModal, setPayrollModal] = useState<{
    branch_name: string;
    payroll_type: "LEMBUR" | "INSENTIF_SERVICE";
    amount: number;
  } | null>(null);
  const [payrollForm, setPayrollForm] = useState({ account_id: "", tx_date: todayIso, description: "", proof_url: "" });

  async function loadAll() {
    setLoading(true);
    setErrorMsg("");
    try {
      const res = await fetch(`/api/finance/disbursements?period=${encodeURIComponent(period)}`);
      const json = await res.json();
      if (!res.ok) setErrorMsg(json.error || "Gagal memuat data pencairan.");
      else {
        setAccounts(json.accounts || []);
        setClaims(json.claims || []);
        setPayrollSummary(json.payrollSummary || []);
        setPayrollHistory(json.payrollHistory || []);
      }
    } catch {
      setErrorMsg("Koneksi terganggu.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [period]);

  async function handleUpload(e: React.ChangeEvent<HTMLInputElement>, target: "CLAIM" | "PAYROLL") {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const url = await uploadFileDirectToSupabase(
        file,
        "transaction-proofs",
        target === "CLAIM" ? "finance-claim" : "finance-payroll"
      );
      if (target === "CLAIM") setClaimPayForm((p) => ({ ...p, proof_url: url }));
      else setPayrollForm((p) => ({ ...p, proof_url: url }));
    } catch {
      // Abaikan error upload sementara
    } finally {
      setUploading(false);
    }
  }

  async function handleDisburseClaim(e: React.FormEvent) {
    e.preventDefault();
    if (!activeClaim) return;
    setSaving(true);
    setStatusMsg("");
    setErrorMsg("");
    try {
      const res = await fetch("/api/finance/disbursements", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "DISBURSE_CLAIM", claim_id: activeClaim.id, ...claimPayForm }),
      });
      const json = await res.json();
      if (res.ok) {
        setStatusMsg(`Claim ${activeClaim.technician_name} berhasil dicairkan (Paid) & tercatat di mutasi Kas/Bank.`);
        setActiveClaim(null);
        loadAll();
      } else setErrorMsg(json.error || "Gagal mencairkan claim.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDisbursePayroll(e: React.FormEvent) {
    e.preventDefault();
    if (!payrollModal) return;
    setSaving(true);
    setStatusMsg("");
    setErrorMsg("");
    try {
      const res = await fetch("/api/finance/disbursements", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "DISBURSE_PAYROLL",
          period,
          payroll_type: payrollModal.payroll_type,
          branch_name: payrollModal.branch_name,
          amount: payrollModal.amount,
          ...payrollForm,
        }),
      });
      const json = await res.json();
      if (res.ok) {
        setStatusMsg(`Pembayaran ${payrollModal.payroll_type} cabang ${payrollModal.branch_name} berhasil dicatat.`);
        setPayrollModal(null);
        loadAll();
      } else setErrorMsg(json.error || "Gagal mencatat pembayaran payroll.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#0B1F3A] flex items-center gap-2">
            <HandCoins className="w-6 h-6 text-sky-600" aria-hidden="true" /> Pencairan Claim &amp; Payroll Teknisi
          </h1>
          <p className="text-sm text-slate-600">Approve &amp; cairkan Claim Operasional, serta catat pencairan bulanan Lembur &amp; Insentive Service.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 border rounded-xl px-2.5 py-1.5 bg-white">
            <Calendar className="w-3.5 h-3.5 text-slate-500" />
            <input type="month" value={period} onChange={(e) => setPeriod(e.target.value)} className="text-xs font-semibold bg-transparent focus:outline-none cursor-pointer" />
          </div>
          <button type="button" onClick={() => setTab("CLAIMS")} className={`px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer ${tab === "CLAIMS" ? "bg-[#0B1F3A] text-white" : "bg-white border"}`}>
            Claim Operasional ({claims.filter((c) => c.status !== "Paid").length} belum cair)
          </button>
          <button type="button" onClick={() => setTab("PAYROLL")} className={`px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer ${tab === "PAYROLL" ? "bg-sky-600 text-white" : "bg-white border"}`}>
            Lembur &amp; Insentive Service
          </button>
        </div>
      </div>

      {(statusMsg || errorMsg) && (
        <div className="space-y-2">
          {statusMsg && <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-900 flex justify-between"><span>{statusMsg}</span><button type="button" onClick={() => setStatusMsg("")} className="cursor-pointer"><X className="w-3.5 h-3.5" /></button></div>}
          {errorMsg && <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-800 flex justify-between"><span>{errorMsg}</span><button type="button" onClick={() => setErrorMsg("")} className="cursor-pointer"><X className="w-3.5 h-3.5" /></button></div>}
        </div>
      )}

      {/* Modal Cairkan Claim */}
      {activeClaim && (
        <form onSubmit={handleDisburseClaim} className="bg-emerald-50 rounded-2xl border border-emerald-300 p-5 space-y-3">
          <div className="flex justify-between items-center">
            <h2 className="text-sm font-bold text-emerald-900">
              Approve &amp; Cairkan Claim: {activeClaim.technician_name} ({activeClaim.claim_type}) - {formatRupiahFin(activeClaim.amount)}
            </h2>
            <button type="button" onClick={() => setActiveClaim(null)} className="cursor-pointer"><X className="w-4 h-4" /></button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <select required value={claimPayForm.account_id} onChange={(e) => setClaimPayForm({ ...claimPayForm, account_id: e.target.value })} className="px-3 py-2 rounded-xl border bg-white text-xs cursor-pointer">
              <option value="">Pilih Rekening Sumber *</option>
              {accounts.map((a) => <option key={a.id} value={a.id}>{a.name} ({formatRupiahFin(a.current_balance)})</option>)}
            </select>
            <input type="date" required value={claimPayForm.tx_date} onChange={(e) => setClaimPayForm({ ...claimPayForm, tx_date: e.target.value })} className="px-3 py-2 rounded-xl border bg-white text-xs" />
            <input type="file" accept="image/jpeg,image/png,image/webp,.pdf" onChange={(e) => handleUpload(e, "CLAIM")} className="text-xs bg-white rounded-xl border p-1.5" />
            <input type="text" placeholder="Catatan transfer (opsional)" value={claimPayForm.notes} onChange={(e) => setClaimPayForm({ ...claimPayForm, notes: e.target.value })} className="px-3 py-2 rounded-xl border bg-white text-xs" />
          </div>
          <button type="submit" disabled={saving || uploading} className="px-4 py-2 rounded-xl bg-emerald-700 text-white text-xs font-semibold cursor-pointer">
            {saving ? "Memproses..." : "Konfirmasi Approve & Cairkan"}
          </button>
        </form>
      )}

      {/* Modal Cairkan Payroll */}
      {payrollModal && (
        <form onSubmit={handleDisbursePayroll} className="bg-sky-50 rounded-2xl border border-sky-300 p-5 space-y-3">
          <div className="flex justify-between items-center">
            <h2 className="text-sm font-bold text-[#0B1F3A]">
              Catat Pencairan {payrollModal.payroll_type} ({payrollModal.branch_name} - {period})
            </h2>
            <button type="button" onClick={() => setPayrollModal(null)} className="cursor-pointer"><X className="w-4 h-4" /></button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <select required value={payrollForm.account_id} onChange={(e) => setPayrollForm({ ...payrollForm, account_id: e.target.value })} className="px-3 py-2 rounded-xl border bg-white text-xs cursor-pointer">
              <option value="">Pilih Rekening Sumber *</option>
              {accounts.map((a) => <option key={a.id} value={a.id}>{a.name} ({formatRupiahFin(a.current_balance)})</option>)}
            </select>
            <NumericInput required min={1} value={payrollModal.amount} onValueChange={(v) => setPayrollModal({ ...payrollModal, amount: v })} className="px-3 py-2 rounded-xl border bg-white text-xs tabular-nums" />
            <input type="text" required placeholder="Keterangan pembayaran *" value={payrollForm.description} onChange={(e) => setPayrollForm({ ...payrollForm, description: e.target.value })} className="px-3 py-2 rounded-xl border bg-white text-xs" />
            <input type="file" accept="image/jpeg,image/png,image/webp,.pdf" onChange={(e) => handleUpload(e, "PAYROLL")} className="text-xs bg-white rounded-xl border p-1.5" />
          </div>
          <button type="submit" disabled={saving || uploading} className="px-4 py-2 rounded-xl bg-[#0B1F3A] text-white text-xs font-semibold cursor-pointer">
            Simpan Pembayaran Payroll
          </button>
        </form>
      )}

      {/* TAB 1: CLAIM OPERASIONAL */}
      {tab === "CLAIMS" && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 overflow-x-auto">
          <table className="w-full text-xs text-left whitespace-nowrap">
            <thead className="bg-[#0B1F3A] text-white">
              <tr>
                <th className="p-2.5">Tanggal</th>
                <th className="p-2.5">Teknisi</th>
                <th className="p-2.5">Cabang</th>
                <th className="p-2.5">Jenis Claim</th>
                <th className="p-2.5">Rekening / WA</th>
                <th className="p-2.5 text-right">Nominal</th>
                <th className="p-2.5 text-center">Status</th>
                <th className="p-2.5 text-center">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={8} className="p-6 text-center text-slate-500">Memuat claim operasional...</td></tr>
              ) : claims.length === 0 ? (
                <tr><td colSpan={8} className="p-6 text-center text-slate-500">Belum ada pengajuan claim operasional.</td></tr>
              ) : (
                pagination.paginatedItems.map((c) => (
                  <tr key={c.id} className="border-b hover:bg-slate-50/70">
                    <td className="p-2.5">{c.claim_date}</td>
                    <td className="p-2.5 font-semibold text-[#0B1F3A]">{c.technician_name}</td>
                    <td className="p-2.5">{c.branch_name}</td>
                    <td className="p-2.5">{c.claim_type}</td>
                    <td className="p-2.5">{c.contact || "-"}</td>
                    <td className="p-2.5 text-right font-bold">{formatRupiahFin(c.amount)}</td>
                    <td className="p-2.5 text-center">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${c.status === "Paid" ? "bg-emerald-100 text-emerald-800" : c.status === "Approved" ? "bg-sky-100 text-sky-900" : "bg-amber-100 text-amber-900"}`}>
                        {c.status}
                      </span>
                    </td>
                    <td className="p-2.5 text-center">
                      {c.status !== "Paid" && c.status !== "Rejected" ? (
                        <button
                          type="button"
                          onClick={() => {
                            setActiveClaim(c);
                            setClaimPayForm({ account_id: accounts[0]?.id || "", tx_date: todayIso, proof_url: "", notes: "" });
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-semibold hover:bg-emerald-700 cursor-pointer"
                        >
                          <CheckCircle2 className="w-3 h-3" /> Approve &amp; Cairkan
                        </button>
                      ) : (
                        <span className="text-slate-400">-</span>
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
      )}

      {/* TAB 2: REKAP LEMBUR & INSENTIVE SERVICE */}
      {tab === "PAYROLL" && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-5 overflow-x-auto">
            <h2 className="text-sm font-bold text-[#0B1F3A] mb-3">Rekap Bulanan Lembur &amp; Insentive Service Siap Cair ({period})</h2>
            <table className="w-full text-xs text-left whitespace-nowrap">
              <thead className="bg-[#0B1F3A] text-white">
                <tr>
                  <th className="p-2.5">Cabang</th>
                  <th className="p-2.5 text-right">Jam Lembur</th>
                  <th className="p-2.5 text-right">Lembur Approved</th>
                  <th className="p-2.5 text-right">Insentive Approved</th>
                  <th className="p-2.5 text-center">Aksi Pencairan</th>
                </tr>
              </thead>
              <tbody>
                {payrollSummary.length === 0 ? (
                  <tr><td colSpan={5} className="p-6 text-center text-slate-500">Belum ada data lembur atau insentive pada periode {period}.</td></tr>
                ) : (
                  payrollSummary.map((r) => (
                    <tr key={r.branch_name} className="border-b hover:bg-slate-50/70">
                      <td className="p-2.5 font-semibold text-[#0B1F3A]">{r.branch_name}</td>
                      <td className="p-2.5 text-right">{r.overtimeHours} jam</td>
                      <td className="p-2.5 text-right font-bold">{formatRupiahFin(r.overtimeApproved)}</td>
                      <td className="p-2.5 text-right font-bold">{formatRupiahFin(r.incentiveApproved)}</td>
                      <td className="p-2.5 text-center space-x-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setPayrollModal({ branch_name: r.branch_name, payroll_type: "LEMBUR", amount: r.overtimeApproved });
                            setPayrollForm({ account_id: accounts[0]?.id || "", tx_date: todayIso, description: `Pembayaran Lembur Teknisi ${r.branch_name}`, proof_url: "" });
                          }}
                          className="px-2.5 py-1 rounded-lg bg-[#0B1F3A] text-white text-[11px] font-semibold cursor-pointer"
                        >
                          Cairkan Lembur
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setPayrollModal({ branch_name: r.branch_name, payroll_type: "INSENTIF_SERVICE", amount: r.incentiveApproved });
                            setPayrollForm({ account_id: accounts[0]?.id || "", tx_date: todayIso, description: `Pembayaran Insentive Service ${r.branch_name}`, proof_url: "" });
                          }}
                          className="px-2.5 py-1 rounded-lg bg-sky-600 text-white text-[11px] font-semibold cursor-pointer"
                        >
                          Cairkan Insentive
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {payrollHistory.length > 0 && (
            <div className="bg-white rounded-2xl border border-slate-200 p-5 overflow-x-auto">
              <h2 className="text-sm font-bold text-[#0B1F3A] mb-3">Riwayat Pencairan Payroll Periode {period}</h2>
              <table className="w-full text-xs text-left whitespace-nowrap">
                <thead className="bg-slate-100 text-[#0B1F3A]">
                  <tr>
                    <th className="p-2.5">Tanggal</th>
                    <th className="p-2.5">Cabang</th>
                    <th className="p-2.5">Keterangan</th>
                    <th className="p-2.5 text-right">Nominal</th>
                  </tr>
                </thead>
                <tbody>
                  {payrollHistory.map((h) => (
                    <tr key={h.id} className="border-b">
                      <td className="p-2.5">{h.tx_date}</td>
                      <td className="p-2.5 font-semibold">{h.branch_name}</td>
                      <td className="p-2.5">{h.description}</td>
                      <td className="p-2.5 text-right font-bold text-emerald-800">{formatRupiahFin(h.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
