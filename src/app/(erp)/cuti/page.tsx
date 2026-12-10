"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  CalendarOff,
  Plus,
  CheckCircle2,
  FileText,
  Upload,
  AlertTriangle,
  X,
  Edit3,
  Eye,
} from "lucide-react";
import { ApprovalStepper, getStage1ManagerLabel } from "@/components/sales/ApprovalStepper";
import { generateLeaveFormPdf, type LeaveRequestDoc } from "@/lib/leave-documents";

interface LeaveRow extends LeaveRequestDoc {
  id: string;
  user_id: string;
  attachment_url?: string | null;
  target_manager_role?: string | null;
  revision_notes?: string | null;
  rejected_by_role?: string | null;
  created_at: string;
}

const LEAVE_TYPES = ["Cuti Tahunan", "Cuti Sakit", "Izin Khusus", "Cuti Melahirkan", "Lainnya"] as const;

function calcDays(start: string, end: string): number {
  const s = new Date(`${start}T00:00:00Z`).getTime();
  const e = new Date(`${end}T00:00:00Z`).getTime();
  if (Number.isNaN(s) || Number.isNaN(e) || e < s) return 0;
  return Math.floor((e - s) / 86400000) + 1;
}

export default function CentralizedLeavePage() {
  const todayIso = new Date().toISOString().slice(0, 10);
  const [viewer, setViewer] = useState<{ id: string; role: string; full_name: string; isApprover: boolean } | null>(null);
  const [quota, setQuota] = useState({ year: new Date().getFullYear(), annual_quota: 12, used_days: 0, remaining_days: 12 });
  const [myRequests, setMyRequests] = useState<LeaveRow[]>([]);
  const [approvalQueue, setApprovalQueue] = useState<LeaveRow[]>([]);
  const [migrationRequired, setMigrationRequired] = useState(false);
  const [loading, setLoading] = useState(true);

  const [tab, setTab] = useState<"MINE" | "APPROVAL">("MINE");
  const [showForm, setShowForm] = useState(false);
  const [resubmitId, setResubmitId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  const [form, setForm] = useState({
    leave_type: "Cuti Tahunan" as (typeof LEAVE_TYPES)[number],
    start_date: todayIso,
    end_date: todayIso,
    reason: "",
    pic_pengganti: "",
    attachment_url: "",
  });

  // Modal Revisi / Tolak untuk Approver
  const [actionModal, setActionModal] = useState<{ row: LeaveRow; mode: "REVISION" | "REJECT" } | null>(null);
  const [actionNotes, setActionNotes] = useState("");
  const [processingId, setProcessingId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg("");
    try {
      const res = await fetch("/api/cuti");
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error || "Gagal memuat data pengajuan cuti.");
      } else {
        setViewer(json.viewer || null);
        if (json.myQuota) setQuota(json.myQuota);
        setMyRequests(json.myRequests || []);
        setApprovalQueue(json.approvalQueue || []);
        setMigrationRequired(Boolean(json.migrationRequired));
      }
    } catch {
      setErrorMsg("Koneksi terganggu saat memuat data cuti.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const totalDays = calcDays(form.start_date, form.end_date);
  const quotaExceeded = form.leave_type === "Cuti Tahunan" && totalDays > quota.remaining_days;

  async function handleUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    const fd = new FormData();
    fd.append("file", file);
    try {
      const res = await fetch("/api/upload", { method: "POST", body: fd });
      const json = await res.json();
      if (res.ok && json.url) {
        setForm((p) => ({ ...p, attachment_url: json.url }));
      } else {
        setErrorMsg(json.error || "Gagal mengunggah lampiran.");
      }
    } finally {
      setUploading(false);
    }
  }

  async function handleSubmitLeave(e: React.FormEvent) {
    e.preventDefault();
    if (quotaExceeded) {
      setErrorMsg(`Sisa kuota Cuti Tahunan Anda hanya ${quota.remaining_days} hari.`);
      return;
    }
    setSaving(true);
    setStatusMsg("");
    setErrorMsg("");
    try {
      const res = await fetch("/api/cuti", {
        method: resubmitId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          resubmitId ? { action: "RESUBMIT", id: resubmitId, ...form } : form
        ),
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error || "Gagal mengirim pengajuan cuti.");
      } else {
        setStatusMsg(
          resubmitId
            ? "Pengajuan cuti berhasil diperbaiki dan diajukan ulang."
            : `Pengajuan cuti ${json.data?.request_number || ""} berhasil dikirim untuk persetujuan.`
        );
        setShowForm(false);
        setResubmitId(null);
        setForm({
          leave_type: "Cuti Tahunan",
          start_date: todayIso,
          end_date: todayIso,
          reason: "",
          pic_pengganti: "",
          attachment_url: "",
        });
        loadData();
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleApproverAction(id: string, action: "APPROVE" | "REVISION" | "REJECT", notes?: string) {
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
        setErrorMsg(json.error || "Gagal memproses persetujuan cuti.");
      } else {
        setStatusMsg(
          action === "APPROVE"
            ? `Pengajuan cuti berhasil disetujui (Status kini: ${json.data?.approval_status || ""}).`
            : action === "REVISION"
              ? "Pengajuan dikembalikan ke karyawan untuk revisi."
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

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#0F1C2E] flex items-center gap-2">
            <CalendarOff className="w-6 h-6 text-[#00A8E8]" aria-hidden="true" /> Pengajuan Cuti Terpusat
          </h1>
          <p className="text-sm text-slate-600">
            Alur persetujuan 3 tahap: <strong>Manager Divisi</strong> &gt; <strong>Regional Head</strong> &gt; <strong>HRD</strong>.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setResubmitId(null);
            setForm({
              leave_type: "Cuti Tahunan",
              start_date: todayIso,
              end_date: todayIso,
              reason: "",
              pic_pengganti: "",
              attachment_url: "",
            });
            setShowForm((v) => !v);
            setTab("MINE");
          }}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0F1C2E] text-white text-xs font-semibold hover:bg-[#192F4D] cursor-pointer"
        >
          <Plus className="w-4 h-4" /> Ajukan Cuti Baru
        </button>
      </div>

      {/* 3 Kartu Ringkasan Kuota Pribadi */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <div className="text-xs font-semibold text-slate-500">Kuota Cuti Tahunan ({quota.year})</div>
          <div className="text-2xl font-extrabold text-[#0F1C2E] mt-1 tabular-nums">{quota.annual_quota} Hari</div>
        </div>
        <div className="bg-white rounded-2xl border border-amber-200 p-4">
          <div className="text-xs font-semibold text-amber-800">Cuti Terpakai</div>
          <div className="text-2xl font-extrabold text-amber-700 mt-1 tabular-nums">{quota.used_days} Hari</div>
        </div>
        <div className="bg-white rounded-2xl border border-emerald-200 p-4">
          <div className="text-xs font-semibold text-emerald-800">Sisa Kuota Cuti</div>
          <div className="text-2xl font-extrabold text-emerald-700 mt-1 tabular-nums">{quota.remaining_days} Hari</div>
        </div>
      </div>

      {migrationRequired && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-900 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <span>Tabel <code>employee_leave_quotas</code> &amp; <code>employee_leave_requests</code> belum dibuat di Supabase. Jalankan SQL migrasi terlebih dahulu.</span>
        </div>
      )}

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

      {/* Form Ajukan Cuti Baru / Edit & Ajukan Ulang */}
      {showForm && (
        <form onSubmit={handleSubmitLeave} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#0F1C2E]">
              {resubmitId ? "Edit & Ajukan Ulang Cuti" : "Form Pengajuan Cuti Baru"}
            </h2>
            <button type="button" onClick={() => { setShowForm(false); setResubmitId(null); }} className="p-1 cursor-pointer">
              <X className="w-4 h-4 text-slate-500" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Jenis Cuti *</label>
              <select
                value={form.leave_type}
                onChange={(e) => setForm({ ...form, leave_type: e.target.value as typeof form.leave_type })}
                className="w-full px-3 py-2 rounded-xl border text-xs bg-white cursor-pointer"
              >
                {LEAVE_TYPES.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Tanggal Mulai *</label>
              <input
                type="date"
                required
                value={form.start_date}
                onChange={(e) => setForm({ ...form, start_date: e.target.value, end_date: e.target.value > form.end_date ? e.target.value : form.end_date })}
                className="w-full px-3 py-2 rounded-xl border text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Tanggal Selesai *</label>
              <input
                type="date"
                required
                min={form.start_date}
                value={form.end_date}
                onChange={(e) => setForm({ ...form, end_date: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border text-xs"
              />
            </div>
            <div className="rounded-xl bg-[#F5F7FA] border border-slate-200 px-3 py-2 flex flex-col justify-center">
              <span className="text-[10px] font-semibold text-slate-500">Durasi Pengajuan</span>
              <span className={`text-sm font-extrabold tabular-nums ${quotaExceeded ? "text-rose-700" : "text-[#0F1C2E]"}`}>
                {totalDays} Hari {quotaExceeded ? "(Melebihi Kuota!)" : ""}
              </span>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Alasan Cuti *</label>
              <textarea
                rows={2}
                required
                value={form.reason}
                onChange={(e) => setForm({ ...form, reason: e.target.value })}
                placeholder="Jelaskan keperluan cuti / izin Anda..."
                className="w-full px-3 py-2 rounded-xl border text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">PIC Pengganti Sementara (Opsional)</label>
              <input
                type="text"
                value={form.pic_pengganti}
                onChange={(e) => setForm({ ...form, pic_pengganti: e.target.value })}
                placeholder="Nama rekan pengganti tugas"
                className="w-full px-3 py-2 rounded-xl border text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1 flex items-center gap-1">
                <Upload className="w-3 h-3" /> Lampiran (Surat Dokter / Opsional)
              </label>
              <input
                type="file"
                accept=".pdf,.jpg,.jpeg,.png,.webp"
                onChange={handleUpload}
                className="w-full text-xs border rounded-xl p-1.5"
              />
              {uploading && <span className="text-[10px] text-sky-700">Mengunggah...</span>}
              {form.attachment_url && (
                <a href={form.attachment_url} target="_blank" rel="noreferrer" className="text-[11px] text-emerald-700 underline font-semibold">
                  Lampiran terunggah
                </a>
              )}
            </div>
          </div>

          <div className="flex gap-2">
            <button
              type="submit"
              disabled={saving || uploading || quotaExceeded || totalDays <= 0}
              className="px-5 py-2 rounded-xl bg-[#0F1C2E] text-white text-xs font-semibold hover:bg-[#192F4D] disabled:opacity-50 cursor-pointer"
            >
              {saving ? "Mengirim..." : resubmitId ? "Ajukan Ulang Cuti" : "Kirim Pengajuan Cuti"}
            </button>
            <button type="button" onClick={() => { setShowForm(false); setResubmitId(null); }} className="px-4 py-2 rounded-xl border text-xs cursor-pointer">
              Batal
            </button>
          </div>
        </form>
      )}

      {/* Tabs: Riwayat Saya vs Antrean Approval */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setTab("MINE")}
          className={`px-4 py-2 rounded-xl text-xs font-bold border cursor-pointer ${
            tab === "MINE" ? "bg-[#0F1C2E] text-white border-[#0F1C2E]" : "bg-white text-slate-700 border-slate-200"
          }`}
        >
          Riwayat Pengajuan Saya ({myRequests.length})
        </button>
        {viewer?.isApprover && (
          <button
            type="button"
            onClick={() => setTab("APPROVAL")}
            className={`px-4 py-2 rounded-xl text-xs font-bold border cursor-pointer inline-flex items-center gap-2 ${
              tab === "APPROVAL" ? "bg-[#0F1C2E] text-white border-[#0F1C2E]" : "bg-white text-slate-700 border-slate-200"
            }`}
          >
            <span>Antrean Approval Cuti</span>
            <span className={`px-1.5 py-0.5 rounded-full text-[10px] ${tab === "APPROVAL" ? "bg-[#00A8E8] text-white" : "bg-amber-100 text-amber-900"}`}>
              {approvalQueue.length}
            </span>
          </button>
        )}
      </div>

      {/* Tab Content */}
      {loading ? (
        <div className="bg-white rounded-2xl border p-8 text-center text-xs text-slate-500">Memuat data cuti...</div>
      ) : tab === "MINE" ? (
        <div className="space-y-3">
          {myRequests.length === 0 ? (
            <div className="bg-white rounded-2xl border p-8 text-center text-xs text-slate-500">
              Belum ada riwayat pengajuan cuti. Klik <strong>+ Ajukan Cuti Baru</strong> di kanan atas.
            </div>
          ) : (
            myRequests.map((r) => (
              <div key={r.id} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-extrabold text-[#0F1C2E]">{r.request_number}</span>
                      <span className="px-2 py-0.5 rounded-full bg-sky-100 text-sky-900 text-[11px] font-bold">{r.leave_type}</span>
                      <span className="text-xs font-semibold text-slate-600">
                        {r.start_date} s/d {r.end_date} ({r.total_days} hari)
                      </span>
                    </div>
                    <p className="text-xs text-slate-700">{r.reason}</p>
                    {r.pic_pengganti && <p className="text-[11px] text-slate-500">PIC Pengganti: <strong>{r.pic_pengganti}</strong></p>}
                    <div className="pt-1">
                      <ApprovalStepper
                        status={r.approval_status}
                        stage1Label={getStage1ManagerLabel({
                          targetManagerRole: r.target_manager_role,
                          requesterRole: r.employee_role,
                          division: r.division,
                        })}
                      />
                    </div>
                    {r.revision_notes && (
                      <div className="mt-2 p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800">
                        <strong>Catatan {r.approval_status === "REJECTED" ? "Penolakan" : "Revisi"}:</strong> {r.revision_notes}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {r.attachment_url && (
                      <a
                        href={r.attachment_url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        <Eye className="w-3.5 h-3.5" /> Lampiran
                      </a>
                    )}
                    {r.approval_status === "REVISION" && (
                      <button
                        type="button"
                        onClick={() => {
                          setResubmitId(r.id);
                          setForm({
                            leave_type: r.leave_type as typeof form.leave_type,
                            start_date: r.start_date,
                            end_date: r.end_date,
                            reason: r.reason,
                            pic_pengganti: r.pic_pengganti || "",
                            attachment_url: r.attachment_url || "",
                          });
                          setShowForm(true);
                          window.scrollTo({ top: 0, behavior: "smooth" });
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#00A8E8] text-white text-xs font-semibold hover:bg-sky-600 cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" /> Edit &amp; Ajukan Ulang
                      </button>
                    )}
                    {r.approval_status === "APPROVED" && (
                      <button
                        type="button"
                        onClick={() => generateLeaveFormPdf(r)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 cursor-pointer"
                      >
                        <FileText className="w-3.5 h-3.5" /> Download Form Cuti (PDF)
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {approvalQueue.length === 0 ? (
            <div className="bg-white rounded-2xl border p-8 text-center text-xs text-slate-500">
              Tidak ada pengajuan cuti yang menunggu persetujuan Anda saat ini.
            </div>
          ) : (
            approvalQueue.map((r) => (
              <div key={r.id} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-extrabold text-[#0F1C2E]">{r.request_number}</span>
                      <span className="text-sm font-bold text-[#0F1C2E]">{r.employee_name}</span>
                      <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[10px] font-bold">
                        {r.division} • {r.branch_name} ({r.regional})
                      </span>
                    </div>
                    <div className="text-xs text-slate-700">
                      <strong>{r.leave_type}</strong> • {r.start_date} s/d {r.end_date} (<strong>{r.total_days} hari</strong>) — {r.reason}
                    </div>
                    {r.pic_pengganti && <div className="text-[11px] text-slate-500">PIC Pengganti: {r.pic_pengganti}</div>}
                    <div className="pt-1">
                      <ApprovalStepper
                        status={r.approval_status}
                        stage1Label={getStage1ManagerLabel({
                          targetManagerRole: r.target_manager_role,
                          requesterRole: r.employee_role,
                          division: r.division,
                        })}
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {r.attachment_url && (
                      <a
                        href={r.attachment_url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        <Eye className="w-3.5 h-3.5" /> Lampiran
                      </a>
                    )}
                    <button
                      type="button"
                      disabled={processingId === r.id}
                      onClick={() => handleApproverAction(r.id, "APPROVE")}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {r.approval_status === "PENDING_HRD" ? "Approve Final" : "Approve"}
                    </button>
                    <button
                      type="button"
                      disabled={processingId === r.id}
                      onClick={() => { setActionModal({ row: r, mode: "REVISION" }); setActionNotes(""); }}
                      className="px-3 py-1.5 rounded-xl bg-amber-50 text-amber-900 border border-amber-200 text-xs font-semibold hover:bg-amber-100 cursor-pointer"
                    >
                      Revisi
                    </button>
                    <button
                      type="button"
                      disabled={processingId === r.id}
                      onClick={() => { setActionModal({ row: r, mode: "REJECT" }); setActionNotes(""); }}
                      className="px-3 py-1.5 rounded-xl bg-rose-50 text-rose-800 border border-rose-200 text-xs font-semibold hover:bg-rose-100 cursor-pointer"
                    >
                      Tolak
                    </button>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Modal Revisi / Tolak */}
      {actionModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4" onClick={() => setActionModal(null)}>
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => {
              e.preventDefault();
              handleApproverAction(actionModal.row.id, actionModal.mode, actionNotes);
            }}
            className="bg-white rounded-2xl max-w-md w-full p-5 space-y-4 shadow-2xl"
          >
            <h2 className="text-sm font-bold text-[#0F1C2E]">
              {actionModal.mode === "REVISION" ? "Kembalikan untuk Revisi" : "Tolak Pengajuan Cuti"} ({actionModal.row.request_number})
            </h2>
            <textarea
              rows={3}
              required
              minLength={3}
              value={actionNotes}
              onChange={(e) => setActionNotes(e.target.value)}
              placeholder="Tuliskan catatan alasan secara jelas untuk karyawan..."
              className="w-full px-3 py-2 rounded-xl border text-xs"
            />
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={Boolean(processingId)}
                className={`flex-1 py-2 rounded-xl text-white text-xs font-semibold cursor-pointer ${
                  actionModal.mode === "REVISION" ? "bg-amber-600 hover:bg-amber-700" : "bg-rose-600 hover:bg-rose-700"
                }`}
              >
                {actionModal.mode === "REVISION" ? "Kirim Revisi" : "Konfirmasi Tolak"}
              </button>
              <button type="button" onClick={() => setActionModal(null)} className="px-4 py-2 rounded-xl border text-xs cursor-pointer">
                Batal
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
