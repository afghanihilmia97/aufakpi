"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  FileSpreadsheet,
  FileText,
  SlidersHorizontal,
  X,
  Eye,
} from "lucide-react";
import {
  ApprovalStepper,
  getStage1ManagerLabel,
  isFourStepLeave,
} from "@/components/sales/ApprovalStepper";
import { NumericInput } from "@/components/ui/NumericInput";
import {
  exportLeaveRequestsExcel,
  generateLeaveFormPdf,
  type LeaveRequestDoc,
} from "@/lib/leave-documents";

interface LeaveRow extends LeaveRequestDoc {
  id: string;
  user_id: string;
  attachment_url?: string | null;
  revision_notes?: string | null;
  created_at: string;
}

interface QuotaItem {
  user_id: string;
  full_name: string;
  role: string;
  annual_quota: number;
  used_days: number;
}

export function CentralizedLeaveHrdPanel() {
  const [rows, setRows] = useState<LeaveRow[]>([]);
  const [quotas, setQuotas] = useState<QuotaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [divFilter, setDivFilter] = useState("ALL");
  const [branchFilter, setBranchFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [processingId, setProcessingId] = useState<string | null>(null);

  const [actionModal, setActionModal] = useState<{ row: LeaveRow; mode: "REVISION" | "REJECT" } | null>(null);
  const [actionNotes, setActionNotes] = useState("");

  // Modal penyesuaian kuota karyawan
  const [showQuotaModal, setShowQuotaModal] = useState(false);
  const [quotaUserId, setQuotaUserId] = useState("");
  const [quotaAnnual, setQuotaAnnual] = useState(12);
  const [quotaUsed, setQuotaUsed] = useState(0);
  const [savingQuota, setSavingQuota] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/cuti?scope=hrd");
      const json = await res.json();
      if (res.ok) {
        setRows(json.allRequests || []);
        setQuotas(json.quotas || []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const divisions = useMemo(
    () => Array.from(new Set(rows.map((r) => r.division).filter(Boolean))).sort(),
    [rows]
  );
  const branches = useMemo(
    () => Array.from(new Set(rows.map((r) => r.branch_name).filter(Boolean))).sort(),
    [rows]
  );

  const filtered = useMemo(() => {
    return rows.filter((r) => {
      if (divFilter !== "ALL" && r.division !== divFilter) return false;
      if (branchFilter !== "ALL" && r.branch_name !== branchFilter) return false;
      if (statusFilter !== "ALL" && r.approval_status !== statusFilter) return false;
      return true;
    });
  }, [rows, divFilter, branchFilter, statusFilter]);

  const pendingHrdCount = rows.filter((r) => r.approval_status === "PENDING_HRD").length;

  async function processAction(id: string, action: "APPROVE" | "REVISION" | "REJECT", notes?: string) {
    setProcessingId(id);
    setStatusMsg("");
    setErrorMsg("");
    try {
      const res = await fetch("/api/cuti", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, action, notes }),
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error || "Gagal memproses persetujuan.");
      } else {
        setStatusMsg(
          action === "APPROVE"
            ? "Pengajuan cuti disetujui final oleh HRD & kuota otomatis diperbarui."
            : action === "REVISION"
              ? "Pengajuan dikembalikan untuk revisi."
              : "Pengajuan cuti ditolak."
        );
        setActionModal(null);
        setActionNotes("");
        loadData();
      }
    } finally {
      setProcessingId(null);
    }
  }

  async function handleSaveQuota(e: React.FormEvent) {
    e.preventDefault();
    if (!quotaUserId) return;
    setSavingQuota(true);
    setStatusMsg("");
    setErrorMsg("");
    try {
      const res = await fetch("/api/cuti", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "ADJUST_QUOTA",
          user_id: quotaUserId,
          year: new Date().getFullYear(),
          annual_quota: quotaAnnual,
          used_days: quotaUsed,
        }),
      });
      const json = await res.json();
      if (res.ok) {
        setStatusMsg("Kuota cuti tahunan karyawan berhasil disesuaikan.");
        setShowQuotaModal(false);
        loadData();
      } else {
        setErrorMsg(json.error || "Gagal mengubah kuota.");
      }
    } finally {
      setSavingQuota(false);
    }
  }

  return (
    <div className="bg-white rounded-2xl border border-sky-200 p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-base font-bold text-[#0F1C2E]">
              Pengajuan Cuti Terpusat Seluruh Divisi (Approval Berjenjang)
            </h2>
            <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 text-xs font-bold tabular-nums">
              {pendingHrdCount} Menunggu ACC Final HRD
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Sinkron otomatis dari menu Pengajuan Cuti (/cuti) seluruh divisi. ACC Final HRD otomatis memotong kuota Cuti Tahunan.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setShowQuotaModal(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-[#0F1C2E] hover:bg-slate-50 cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" /> Sesuaikan Kuota Cuti
          </button>
          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={() => exportLeaveRequestsExcel(filtered)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" /> Export Excel (.xlsx)
          </button>
        </div>
      </div>

      {(statusMsg || errorMsg) && (
        <div className="space-y-1.5">
          {statusMsg && (
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs font-semibold text-emerald-900 flex justify-between">
              <span>{statusMsg}</span>
              <button type="button" onClick={() => setStatusMsg("")} className="cursor-pointer"><X className="w-3.5 h-3.5" /></button>
            </div>
          )}
          {errorMsg && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-800 flex justify-between">
              <span>{errorMsg}</span>
              <button type="button" onClick={() => setErrorMsg("")} className="cursor-pointer"><X className="w-3.5 h-3.5" /></button>
            </div>
          )}
        </div>
      )}

      {/* Filter Divisi, Cabang, Status */}
      <div className="flex flex-wrap gap-2">
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="px-3 py-1.5 rounded-xl border text-xs bg-white font-semibold cursor-pointer">
          <option value="ALL">Semua Status ({rows.length})</option>
          <option value="PENDING_HRD">Menunggu HRD ({pendingHrdCount})</option>
          <option value="PENDING_REGIONAL">Menunggu Kepala Regional</option>
          <option value="PENDING_MANAGER">Menunggu Manager</option>
          <option value="PENDING_KEPALA_TEKNISI">Menunggu Kepala Teknisi</option>
          <option value="APPROVED">Disetujui Final</option>
          <option value="REVISION">Revisi</option>
          <option value="REJECTED">Ditolak</option>
        </select>
        <select value={divFilter} onChange={(e) => setDivFilter(e.target.value)} className="px-3 py-1.5 rounded-xl border text-xs bg-white cursor-pointer">
          <option value="ALL">Semua Divisi</option>
          {divisions.map((d) => <option key={d} value={d}>{d}</option>)}
        </select>
        <select value={branchFilter} onChange={(e) => setBranchFilter(e.target.value)} className="px-3 py-1.5 rounded-xl border text-xs bg-white cursor-pointer">
          <option value="ALL">Semua Cabang</option>
          {branches.map((b) => <option key={b} value={b}>{b}</option>)}
        </select>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-xs text-left whitespace-nowrap">
          <thead className="bg-[#0F1C2E] text-white">
            <tr>
              <th className="p-2.5">No. Pengajuan</th>
              <th className="p-2.5">Karyawan &amp; Divisi</th>
              <th className="p-2.5">Jenis &amp; Periode</th>
              <th className="p-2.5">Alasan</th>
              <th className="p-2.5">Progress Persetujuan</th>
              <th className="p-2.5 text-center">Aksi HRD</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={6} className="p-5 text-center text-slate-500">Memuat pengajuan cuti terpusat...</td></tr>
            ) : filtered.length === 0 ? (
              <tr><td colSpan={6} className="p-5 text-center text-slate-500">Belum ada pengajuan cuti pada filter ini.</td></tr>
            ) : (
              filtered.map((r) => (
                <tr key={r.id} className="border-b hover:bg-slate-50 align-top">
                  <td className="p-2.5">
                    <div className="font-mono font-bold text-[#0F1C2E]">{r.request_number}</div>
                    <div className="text-[10px] text-slate-500">{r.regional}</div>
                  </td>
                  <td className="p-2.5">
                    <div className="font-bold text-[#0F1C2E]">{r.employee_name}</div>
                    <div className="text-[11px] text-slate-500">{r.division} • {r.branch_name}</div>
                  </td>
                  <td className="p-2.5">
                    <div className="font-semibold text-sky-900">{r.leave_type} ({r.total_days} hari)</div>
                    <div className="text-[11px] text-slate-500">{r.start_date} s/d {r.end_date}</div>
                  </td>
                  <td className="p-2.5 whitespace-normal max-w-[220px]">
                    <div>{r.reason}</div>
                    {r.pic_pengganti && <div className="text-[10px] text-slate-500 mt-0.5">PIC: {r.pic_pengganti}</div>}
                  </td>
                  <td className="p-2.5">
                    <ApprovalStepper
                      status={r.approval_status}
                      compact
                      requiresKepalaTeknisi={isFourStepLeave(r)}
                      stage1Label={getStage1ManagerLabel({
                        targetManagerRole: r.target_manager_role,
                        requesterRole: r.employee_role,
                        division: r.division,
                      })}
                    />
                  </td>
                  <td className="p-2.5 text-center">
                    <div className="inline-flex items-center gap-1">
                      {r.attachment_url && (
                        <a href={r.attachment_url} target="_blank" rel="noreferrer" className="px-2 py-1 rounded bg-slate-100 text-slate-700 font-semibold hover:bg-slate-200">
                          <Eye className="w-3 h-3 inline" />
                        </a>
                      )}
                      {r.approval_status === "PENDING_HRD" && (
                        <>
                          <button
                            type="button"
                            disabled={processingId === r.id}
                            onClick={() => processAction(r.id, "APPROVE")}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-semibold hover:bg-emerald-700 cursor-pointer"
                          >
                            <CheckCircle2 className="w-3 h-3" /> Approve Final
                          </button>
                          <button
                            type="button"
                            disabled={processingId === r.id}
                            onClick={() => { setActionModal({ row: r, mode: "REVISION" }); setActionNotes(""); }}
                            className="px-2 py-1 rounded-lg bg-amber-50 text-amber-900 border border-amber-200 font-semibold cursor-pointer"
                          >
                            Revisi
                          </button>
                          <button
                            type="button"
                            disabled={processingId === r.id}
                            onClick={() => { setActionModal({ row: r, mode: "REJECT" }); setActionNotes(""); }}
                            className="px-2 py-1 rounded-lg bg-rose-50 text-rose-800 border border-rose-200 font-semibold cursor-pointer"
                          >
                            Tolak
                          </button>
                        </>
                      )}
                      {r.approval_status === "APPROVED" && (
                        <button
                          type="button"
                          onClick={() => generateLeaveFormPdf(r)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#0F1C2E] text-white font-semibold hover:bg-[#192F4D] cursor-pointer"
                        >
                          <FileText className="w-3 h-3" /> PDF
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Modal Revisi / Tolak */}
      {actionModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4" onClick={() => setActionModal(null)}>
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => {
              e.preventDefault();
              processAction(actionModal.row.id, actionModal.mode, actionNotes);
            }}
            className="bg-white rounded-2xl max-w-md w-full p-5 space-y-4 shadow-2xl"
          >
            <h3 className="text-sm font-bold text-[#0F1C2E]">
              {actionModal.mode === "REVISION" ? "Catatan Revisi HRD" : "Alasan Penolakan HRD"} ({actionModal.row.request_number})
            </h3>
            <textarea rows={3} required minLength={3} value={actionNotes} onChange={(e) => setActionNotes(e.target.value)} className="w-full px-3 py-2 rounded-xl border text-xs" placeholder="Tuliskan catatan untuk karyawan..." />
            <div className="flex gap-2">
              <button type="submit" disabled={Boolean(processingId)} className="flex-1 py-2 rounded-xl bg-rose-600 text-white text-xs font-semibold cursor-pointer">
                Simpan
              </button>
              <button type="button" onClick={() => setActionModal(null)} className="px-4 py-2 rounded-xl border text-xs cursor-pointer">Batal</button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Penyesuaian Kuota Cuti */}
      {showQuotaModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4" onClick={() => setShowQuotaModal(false)}>
          <form onSubmit={handleSaveQuota} onClick={(e) => e.stopPropagation()} className="bg-white rounded-2xl max-w-md w-full p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b pb-2.5">
              <h3 className="text-sm font-bold text-[#0F1C2E]">Sesuaikan Kuota Cuti Tahunan ({new Date().getFullYear()})</h3>
              <button type="button" onClick={() => setShowQuotaModal(false)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Pilih Akun Karyawan *</label>
                <select
                  required
                  value={quotaUserId}
                  onChange={(e) => {
                    const uid = e.target.value;
                    setQuotaUserId(uid);
                    const found = quotas.find((q) => q.user_id === uid);
                    if (found) {
                      setQuotaAnnual(found.annual_quota);
                      setQuotaUsed(found.used_days);
                    }
                  }}
                  className="w-full px-3 py-2 rounded-xl border text-xs bg-white cursor-pointer"
                >
                  <option value="">-- Pilih Karyawan --</option>
                  {quotas.map((q) => (
                    <option key={q.user_id} value={q.user_id}>
                      {q.full_name} ({q.role}) — Kuota {q.annual_quota} / Terpakai {q.used_days}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Kuota Tahunan (Hari)</label>
                  <NumericInput min={0} max={60} value={quotaAnnual} onValueChange={setQuotaAnnual} className="w-full px-3 py-2 rounded-xl border text-xs tabular-nums" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Sudah Terpakai (Hari)</label>
                  <NumericInput min={0} max={60} value={quotaUsed} onValueChange={setQuotaUsed} className="w-full px-3 py-2 rounded-xl border text-xs tabular-nums" />
                </div>
              </div>
            </div>
            <div className="flex gap-2">
              <button type="submit" disabled={savingQuota || !quotaUserId} className="flex-1 py-2 rounded-xl bg-[#0F1C2E] text-white text-xs font-semibold disabled:opacity-50 cursor-pointer">
                {savingQuota ? "Menyimpan..." : "Simpan Kuota"}
              </button>
              <button type="button" onClick={() => setShowQuotaModal(false)} className="px-4 py-2 rounded-xl border text-xs cursor-pointer">Batal</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
