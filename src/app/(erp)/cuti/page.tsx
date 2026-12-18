"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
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
  Search,
  FileSpreadsheet,
  Users,
} from "lucide-react";
import {
  ApprovalStepper,
  getStage1ManagerLabel,
  isFourStepLeave,
} from "@/components/sales/ApprovalStepper";
import { generateLeaveFormPdf, type LeaveRequestDoc } from "@/lib/leave-documents";

interface LeaveRow extends LeaveRequestDoc {
  id: string;
  user_id: string;
  attachment_url?: string | null;
  target_manager_role?: string | null;
  revision_notes?: string | null;
  rejected_by_role?: string | null;
  created_at: string;
  can_approve?: boolean;
}

const LEAVE_TYPES = ["Cuti Tahunan", "Cuti Sakit", "Izin Khusus", "Cuti Melahirkan", "Lainnya"] as const;

const MONTHS = [
  { value: "01", label: "Januari" },
  { value: "02", label: "Februari" },
  { value: "03", label: "Maret" },
  { value: "04", label: "April" },
  { value: "05", label: "Mei" },
  { value: "06", label: "Juni" },
  { value: "07", label: "Juli" },
  { value: "08", label: "Agustus" },
  { value: "09", label: "September" },
  { value: "10", label: "Oktober" },
  { value: "11", label: "November" },
  { value: "12", label: "Desember" },
];

function calcDays(start: string, end: string): number {
  const s = new Date(`${start}T00:00:00Z`).getTime();
  const e = new Date(`${end}T00:00:00Z`).getTime();
  if (Number.isNaN(s) || Number.isNaN(e) || e < s) return 0;
  return Math.floor((e - s) / 86400000) + 1;
}

function getFinalStatusMeta(status: string): { label: string; badgeCls: string } {
  switch (status) {
    case "APPROVED":
      return {
        label: "Disetujui",
        badgeCls: "bg-emerald-100 text-emerald-900 border-emerald-300",
      };
    case "PENDING_KEPALA_TEKNISI":
      return {
        label: "Menunggu Kepala Teknisi",
        badgeCls: "bg-amber-100 text-amber-900 border-amber-300",
      };
    case "PENDING_MANAGER":
      return {
        label: "Menunggu Manager",
        badgeCls: "bg-amber-100 text-amber-900 border-amber-300",
      };
    case "PENDING_REGIONAL":
      return {
        label: "Menunggu Kepala Regional",
        badgeCls: "bg-amber-100 text-amber-900 border-amber-300",
      };
    case "PENDING_HRD":
      return {
        label: "Menunggu HRD",
        badgeCls: "bg-sky-100 text-sky-900 border-sky-300",
      };
    case "REVISION":
      return {
        label: "Revisi",
        badgeCls: "bg-orange-100 text-orange-900 border-orange-300",
      };
    case "REJECTED":
      return {
        label: "Ditolak",
        badgeCls: "bg-rose-100 text-rose-800 border-rose-300",
      };
    default:
      return {
        label: status || "-",
        badgeCls: "bg-slate-100 text-slate-700 border-slate-300",
      };
  }
}

export default function CentralizedLeavePage() {
  const todayIso = new Date().toISOString().slice(0, 10);
  const [viewer, setViewer] = useState<{
    id: string;
    role: string;
    full_name: string;
    isApprover: boolean;
    hasTeamAccess: boolean;
  } | null>(null);
  const [quota, setQuota] = useState({
    year: new Date().getFullYear(),
    annual_quota: 12,
    used_days: 0,
    remaining_days: 12,
  });
  const [myRequests, setMyRequests] = useState<LeaveRow[]>([]);
  const [teamRequests, setTeamRequests] = useState<LeaveRow[]>([]);
  const [teamPendingCount, setTeamPendingCount] = useState(0);
  const [migrationRequired, setMigrationRequired] = useState(false);
  const [loading, setLoading] = useState(true);

  const [tab, setTab] = useState<"MINE" | "TEAM">("MINE");
  const [showForm, setShowForm] = useState(false);
  const [resubmitId, setResubmitId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [exportingExcel, setExportingExcel] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  // Filter untuk Tab Riwayat Cuti Tim Saya
  const [teamSearch, setTeamSearch] = useState("");
  const [teamStatusFilter, setTeamStatusFilter] = useState<
    "ALL" | "PENDING" | "APPROVED" | "REVISION" | "REJECTED"
  >("ALL");
  const [teamYearFilter, setTeamYearFilter] = useState("");
  const [teamMonthFilter, setTeamMonthFilter] = useState("");
  const [teamBranchFilter, setTeamBranchFilter] = useState("ALL");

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
        setTeamRequests(json.teamRequests || []);
        setTeamPendingCount(Number(json.teamPendingCount || 0));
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

  useEffect(() => {
    if (!actionModal) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setActionModal(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [actionModal]);

  const totalDays = calcDays(form.start_date, form.end_date);
  const quotaExceeded = form.leave_type === "Cuti Tahunan" && totalDays > quota.remaining_days;

  const availableTeamYears = useMemo(() => {
    const set = new Set<string>();
    for (const r of teamRequests) {
      const yr = String(r.start_date || r.created_at || "").slice(0, 4);
      if (/^\d{4}$/.test(yr)) set.add(yr);
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [teamRequests]);

  const availableTeamBranches = useMemo(() => {
    const set = new Set<string>();
    for (const r of teamRequests) {
      const b = String(r.branch_name || "").trim();
      if (b) set.add(b);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, "id-ID"));
  }, [teamRequests]);

  const filteredTeamRequests = useMemo(() => {
    const q = teamSearch.trim().toLowerCase();
    return teamRequests.filter((r) => {
      if (teamStatusFilter === "PENDING") {
        if (
          !["PENDING_KEPALA_TEKNISI", "PENDING_MANAGER", "PENDING_REGIONAL", "PENDING_HRD"].includes(
            r.approval_status
          )
        ) {
          return false;
        }
      } else if (teamStatusFilter !== "ALL" && r.approval_status !== teamStatusFilter) {
        return false;
      }

      const dateRef = String(r.start_date || r.created_at || "");
      if (teamYearFilter && !dateRef.startsWith(teamYearFilter)) return false;
      if (teamMonthFilter && dateRef.slice(5, 7) !== teamMonthFilter) return false;
      if (teamBranchFilter !== "ALL" && String(r.branch_name || "").trim() !== teamBranchFilter) {
        return false;
      }

      if (q) {
        const hay = `${r.employee_name || ""} ${r.request_number || ""} ${r.reason || ""} ${r.branch_name || ""} ${r.division || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [teamRequests, teamSearch, teamStatusFilter, teamYearFilter, teamMonthFilter, teamBranchFilter]);

  const teamSummary = useMemo(() => {
    let pending = 0;
    let approved = 0;
    let rejectedOrRev = 0;
    let totalHari = 0;
    for (const r of filteredTeamRequests) {
      if (
        ["PENDING_KEPALA_TEKNISI", "PENDING_MANAGER", "PENDING_REGIONAL", "PENDING_HRD"].includes(
          r.approval_status
        )
      ) {
        pending += 1;
      } else if (r.approval_status === "APPROVED") {
        approved += 1;
      } else {
        rejectedOrRev += 1;
      }
      totalHari += Number(r.total_days || 0);
    }
    return { pending, approved, rejectedOrRev, totalHari };
  }, [filteredTeamRequests]);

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
        const meta = getFinalStatusMeta(json.data?.approval_status || "");
        setStatusMsg(
          action === "APPROVE"
            ? `Pengajuan cuti berhasil disetujui (Status kini: ${meta.label}).`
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

  async function handleExportTeamExcel() {
    if (filteredTeamRequests.length === 0) return;
    setExportingExcel(true);
    setErrorMsg("");
    try {
      const ExcelJS = (await import("exceljs")).default;
      const wb = new ExcelJS.Workbook();
      wb.creator = "PT Aufa Jaya Indonesia";
      wb.created = new Date();
      const ws = wb.addWorksheet("Riwayat Cuti Tim", {
        pageSetup: {
          paperSize: 9,
          orientation: "landscape",
          fitToPage: true,
          fitToWidth: 1,
          fitToHeight: 0,
        },
      });

      ws.mergeCells("A1:L1");
      const kop = ws.getCell("A1");
      kop.value = "PT AUFA JAYA INDONESIA - RIWAYAT CUTI TIM";
      kop.font = { name: "Calibri", size: 14, bold: true, color: { argb: "FFFFFFFF" } };
      kop.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F1C2E" } };
      kop.alignment = { horizontal: "center", vertical: "middle" };
      ws.getRow(1).height = 28;

      ws.mergeCells("A2:L2");
      const sub = ws.getCell("A2");
      sub.value = `Diunduh oleh: ${viewer?.full_name || "-"} (${viewer?.role || "-"}) | Tanggal: ${todayIso} | Total Data: ${filteredTeamRequests.length}`;
      sub.font = { name: "Calibri", size: 10, italic: true, color: { argb: "FF334155" } };
      sub.alignment = { horizontal: "center", vertical: "middle" };
      ws.getRow(2).height = 18;

      ws.addRow([]);

      const headers = [
        "No",
        "No. Pengajuan",
        "Nama Karyawan",
        "Divisi",
        "Cabang",
        "Jenis Cuti",
        "Tanggal Mulai",
        "Tanggal Selesai",
        "Total Hari",
        "Alasan",
        "PIC Pengganti",
        "Status Akhir",
      ];
      const hRow = ws.addRow(headers);
      hRow.height = 22;
      hRow.eachCell((cell) => {
        cell.font = { name: "Calibri", size: 9.5, bold: true, color: { argb: "FFFFFFFF" } };
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F1C2E" } };
        cell.alignment = { horizontal: "center", vertical: "middle" };
        cell.border = {
          top: { style: "thin", color: { argb: "FFCBD5E1" } },
          bottom: { style: "thin", color: { argb: "FFCBD5E1" } },
          left: { style: "thin", color: { argb: "FFCBD5E1" } },
          right: { style: "thin", color: { argb: "FFCBD5E1" } },
        };
      });

      filteredTeamRequests.forEach((r, idx) => {
        const stLabel = getFinalStatusMeta(r.approval_status).label;
        const dRow = ws.addRow([
          idx + 1,
          r.request_number || "-",
          r.employee_name || "-",
          r.division || "-",
          r.branch_name || "-",
          r.leave_type || "-",
          r.start_date || "-",
          r.end_date || "-",
          Number(r.total_days || 0),
          r.reason || "-",
          r.pic_pengganti || "-",
          stLabel,
        ]);
        dRow.eachCell((cell, colNum) => {
          cell.font = { name: "Calibri", size: 9.5, color: { argb: "FF0F1C2E" } };
          cell.border = {
            top: { style: "thin", color: { argb: "FFE2E8F0" } },
            bottom: { style: "thin", color: { argb: "FFE2E8F0" } },
            left: { style: "thin", color: { argb: "FFE2E8F0" } },
            right: { style: "thin", color: { argb: "FFE2E8F0" } },
          };
          if (idx % 2 === 1) {
            cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF8FAFC" } };
          }
          if ([1, 7, 8, 9, 12].includes(colNum)) {
            cell.alignment = { horizontal: "center", vertical: "top" };
          } else {
            cell.alignment = { horizontal: "left", vertical: "top", wrapText: true };
          }
        });
      });

      const widths = [5, 22, 22, 13, 14, 16, 13, 13, 11, 30, 18, 18];
      ws.columns.forEach((col, i) => {
        col.width = widths[i] || 15;
      });

      const out = await wb.xlsx.writeBuffer();
      const blob = new Blob([out], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `Riwayat-Cuti-Tim-${todayIso}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      setErrorMsg("Gagal mengekspor Riwayat Cuti Tim ke Excel.");
    } finally {
      setExportingExcel(false);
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
            {viewer?.role === "TEKNISI" ? (
              <>
                Alur persetujuan 4 tahap: <strong>Kepala Teknisi</strong> &gt; <strong>Manager Teknisi</strong> &gt;{" "}
                <strong>Kepala Regional</strong> &gt; <strong>HRD</strong>.
              </>
            ) : (
              <>
                Alur persetujuan 3 tahap: <strong>Manager Divisi</strong> &gt; <strong>Kepala Regional</strong> &gt;{" "}
                <strong>HRD</strong>.
              </>
            )}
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
          <Plus className="w-4 h-4" aria-hidden="true" /> Ajukan Cuti Baru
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
        <div role="alert" className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-900 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            Tabel <code>employee_leave_quotas</code> &amp; <code>employee_leave_requests</code> belum dibuat di Supabase. Jalankan SQL migrasi terlebih dahulu.
          </span>
        </div>
      )}

      {(statusMsg || errorMsg) && (
        <div className="space-y-2">
          {statusMsg && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-900 flex items-center justify-between gap-2">
              <span>{statusMsg}</span>
              <button type="button" aria-label="Tutup pesan sukses" onClick={() => setStatusMsg("")} className="cursor-pointer">
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          )}
          {errorMsg && (
            <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-800 flex items-center justify-between gap-2">
              <span>{errorMsg}</span>
              <button type="button" aria-label="Tutup pesan error" onClick={() => setErrorMsg("")} className="cursor-pointer">
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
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
            <button
              type="button"
              aria-label="Tutup form cuti"
              onClick={() => {
                setShowForm(false);
                setResubmitId(null);
              }}
              className="p-1 cursor-pointer"
            >
              <X className="w-4 h-4 text-slate-500" aria-hidden="true" />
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
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Tanggal Mulai *</label>
              <input
                type="date"
                required
                value={form.start_date}
                onChange={(e) =>
                  setForm({
                    ...form,
                    start_date: e.target.value,
                    end_date: e.target.value > form.end_date ? e.target.value : form.end_date,
                  })
                }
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
                <Upload className="w-3 h-3" aria-hidden="true" /> Lampiran (Surat Dokter / Opsional)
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
            <button
              type="button"
              onClick={() => {
                setShowForm(false);
                setResubmitId(null);
              }}
              className="px-4 py-2 rounded-xl border text-xs cursor-pointer"
            >
              Batal
            </button>
          </div>
        </form>
      )}

      {/* Tabs: Riwayat Pengajuan Saya vs Riwayat Cuti Tim Saya */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setTab("MINE")}
          className={`px-4 py-2.5 rounded-xl text-xs font-bold border cursor-pointer transition ${
            tab === "MINE"
              ? "bg-[#0F1C2E] text-white border-[#0F1C2E]"
              : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
          }`}
        >
          Riwayat Pengajuan Saya ({myRequests.length})
        </button>

        {viewer?.hasTeamAccess && (
          <button
            type="button"
            onClick={() => setTab("TEAM")}
            className={`px-4 py-2.5 rounded-xl text-xs font-bold border cursor-pointer inline-flex items-center gap-2 transition ${
              tab === "TEAM"
                ? "bg-[#0F1C2E] text-white border-[#0F1C2E]"
                : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
            }`}
          >
            <Users className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Riwayat Cuti Tim Saya ({teamRequests.length})</span>
            {teamPendingCount > 0 && (
              <span
                className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-400 text-[#0F1C2E]"
                title={`${teamPendingCount} pengajuan menunggu ACC Anda`}
              >
                {teamPendingCount} Menunggu ACC
              </span>
            )}
          </button>
        )}
      </div>

      {/* Tab Content */}
      {loading ? (
        <div className="bg-white rounded-2xl border p-8 text-center text-xs text-slate-500">
          Memuat data cuti...
        </div>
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
                      <span className="px-2 py-0.5 rounded-full bg-sky-100 text-sky-900 text-[11px] font-bold">
                        {r.leave_type}
                      </span>
                      <span className="text-xs font-semibold text-slate-600">
                        {r.start_date} s/d {r.end_date} ({r.total_days} hari)
                      </span>
                    </div>
                    <p className="text-xs text-slate-700">{r.reason}</p>
                    {r.pic_pengganti && (
                      <p className="text-[11px] text-slate-500">
                        PIC Pengganti: <strong>{r.pic_pengganti}</strong>
                      </p>
                    )}
                    <div className="pt-1">
                      <ApprovalStepper
                        status={r.approval_status}
                        requiresKepalaTeknisi={isFourStepLeave(r)}
                        rejectedByRole={r.rejected_by_role}
                        stage1Label={getStage1ManagerLabel({
                          targetManagerRole: r.target_manager_role,
                          requesterRole: r.employee_role,
                          division: r.division,
                        })}
                      />
                    </div>
                    {r.revision_notes && (
                      <div className="mt-2 p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800">
                        <strong>Catatan {r.approval_status === "REJECTED" ? "Penolakan" : "Revisi"}:</strong>{" "}
                        {r.revision_notes}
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
                        <Eye className="w-3.5 h-3.5" aria-hidden="true" /> Lampiran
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
                        <Edit3 className="w-3.5 h-3.5" aria-hidden="true" /> Edit &amp; Ajukan Ulang
                      </button>
                    )}
                    {r.approval_status === "APPROVED" && (
                      <button
                        type="button"
                        onClick={() => generateLeaveFormPdf(r)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 cursor-pointer"
                      >
                        <FileText className="w-3.5 h-3.5" aria-hidden="true" /> Download Form Cuti (PDF)
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      ) : (
        /* TAB: RIWAYAT CUTI TIM SAYA */
        <div className="space-y-4">
          {/* Mini Ringkasan Status Tim */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white rounded-xl border border-amber-200 p-3.5">
              <div className="text-[11px] font-semibold text-amber-800">Menunggu Approval</div>
              <div className="text-xl font-extrabold text-amber-700 mt-0.5 tabular-nums">
                {teamSummary.pending.toLocaleString("id-ID")}
              </div>
            </div>
            <div className="bg-white rounded-xl border border-emerald-200 p-3.5">
              <div className="text-[11px] font-semibold text-emerald-800">Disetujui</div>
              <div className="text-xl font-extrabold text-emerald-700 mt-0.5 tabular-nums">
                {teamSummary.approved.toLocaleString("id-ID")}
              </div>
            </div>
            <div className="bg-white rounded-xl border border-rose-200 p-3.5">
              <div className="text-[11px] font-semibold text-rose-800">Ditolak / Revisi</div>
              <div className="text-xl font-extrabold text-rose-700 mt-0.5 tabular-nums">
                {teamSummary.rejectedOrRev.toLocaleString("id-ID")}
              </div>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 p-3.5">
              <div className="text-[11px] font-semibold text-slate-600">Total Hari Cuti Tim</div>
              <div className="text-xl font-extrabold text-[#0F1C2E] mt-0.5 tabular-nums">
                {teamSummary.totalHari.toLocaleString("id-ID")}{" "}
                <span className="text-xs font-semibold text-slate-500">hari</span>
              </div>
            </div>
          </div>

          {/* Bar Filter Tim + Export Excel */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
            <div className="flex flex-wrap items-end gap-2.5">
              <div className="flex-1 min-w-[200px]">
                <label htmlFor="team-cuti-search" className="block text-[11px] font-bold text-[#0F1C2E] mb-1">
                  Pencarian
                </label>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" aria-hidden="true" />
                  <input
                    id="team-cuti-search"
                    type="text"
                    value={teamSearch}
                    onChange={(e) => setTeamSearch(e.target.value)}
                    placeholder="Nama karyawan / No. Pengajuan..."
                    className="w-full pl-8 pr-7 py-2 rounded-xl border border-slate-300 text-xs bg-white text-[#0F1C2E]"
                  />
                  {teamSearch && (
                    <button
                      type="button"
                      aria-label="Hapus pencarian tim"
                      onClick={() => setTeamSearch("")}
                      className="absolute right-2 top-2 p-0.5 text-slate-400 hover:text-slate-600 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>

              <div className="w-full sm:w-44">
                <label htmlFor="team-cuti-status" className="block text-[11px] font-bold text-[#0F1C2E] mb-1">
                  Status
                </label>
                <select
                  id="team-cuti-status"
                  value={teamStatusFilter}
                  onChange={(e) =>
                    setTeamStatusFilter(
                      e.target.value as "ALL" | "PENDING" | "APPROVED" | "REVISION" | "REJECTED"
                    )
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white text-[#0F1C2E] cursor-pointer"
                >
                  <option value="ALL">Semua Status</option>
                  <option value="PENDING">Menunggu Approval</option>
                  <option value="APPROVED">Disetujui</option>
                  <option value="REVISION">Revisi</option>
                  <option value="REJECTED">Ditolak</option>
                </select>
              </div>

              <div className="w-1/2 sm:w-32">
                <label htmlFor="team-cuti-year" className="block text-[11px] font-bold text-[#0F1C2E] mb-1">
                  Tahun
                </label>
                <select
                  id="team-cuti-year"
                  value={teamYearFilter}
                  onChange={(e) => setTeamYearFilter(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white text-[#0F1C2E] cursor-pointer"
                >
                  <option value="">Semua Tahun</option>
                  {availableTeamYears.map((yr) => (
                    <option key={yr} value={yr}>
                      {yr}
                    </option>
                  ))}
                </select>
              </div>

              <div className="w-1/2 sm:w-36">
                <label htmlFor="team-cuti-month" className="block text-[11px] font-bold text-[#0F1C2E] mb-1">
                  Bulan
                </label>
                <select
                  id="team-cuti-month"
                  value={teamMonthFilter}
                  onChange={(e) => setTeamMonthFilter(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white text-[#0F1C2E] cursor-pointer"
                >
                  <option value="">Semua Bulan</option>
                  {MONTHS.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>

              {availableTeamBranches.length > 1 && (
                <div className="w-full sm:w-40">
                  <label htmlFor="team-cuti-branch" className="block text-[11px] font-bold text-[#0F1C2E] mb-1">
                    Cabang
                  </label>
                  <select
                    id="team-cuti-branch"
                    value={teamBranchFilter}
                    onChange={(e) => setTeamBranchFilter(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white text-[#0F1C2E] cursor-pointer"
                  >
                    <option value="ALL">Semua Cabang ({availableTeamBranches.length})</option>
                    {availableTeamBranches.map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <button
                type="button"
                onClick={handleExportTeamExcel}
                disabled={filteredTeamRequests.length === 0 || exportingExcel}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
                {exportingExcel ? "Menyiapkan..." : "Export Excel (.xlsx)"}
              </button>
            </div>
          </div>

          {/* Tabel Histori Cuti Bawahan */}
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-[#0F1C2E] text-white">
                  <tr>
                    <th className="p-3 whitespace-nowrap">No &amp; No. Pengajuan</th>
                    <th className="p-3 whitespace-nowrap">Karyawan &amp; Cabang / Divisi</th>
                    <th className="p-3 whitespace-nowrap">Jenis Cuti &amp; Periode</th>
                    <th className="p-3">Alasan &amp; PIC Pengganti</th>
                    <th className="p-3">Progress Persetujuan</th>
                    <th className="p-3 text-center whitespace-nowrap">Status Akhir</th>
                    <th className="p-3 text-center whitespace-nowrap">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredTeamRequests.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="p-8 text-center text-slate-500 space-y-2">
                        <p>
                          {teamRequests.length === 0
                            ? "Belum ada riwayat pengajuan cuti dari anggota tim Anda."
                            : "Tidak ada pengajuan cuti tim yang cocok dengan filter saat ini."}
                        </p>
                        {(teamSearch ||
                          teamStatusFilter !== "ALL" ||
                          teamYearFilter ||
                          teamMonthFilter ||
                          teamBranchFilter !== "ALL") && (
                          <button
                            type="button"
                            onClick={() => {
                              setTeamSearch("");
                              setTeamStatusFilter("ALL");
                              setTeamYearFilter("");
                              setTeamMonthFilter("");
                              setTeamBranchFilter("ALL");
                            }}
                            className="px-3 py-1.5 rounded-lg border border-slate-300 text-[#0F1C2E] font-semibold hover:bg-slate-50 cursor-pointer"
                          >
                            Reset Filter
                          </button>
                        )}
                      </td>
                    </tr>
                  ) : (
                    filteredTeamRequests.map((r, idx) => {
                      const statusMeta = getFinalStatusMeta(r.approval_status);
                      return (
                        <tr key={r.id} className="hover:bg-slate-50/70 align-top">
                          <td className="p-3 whitespace-nowrap">
                            <div className="text-[11px] text-slate-500 font-semibold tabular-nums">#{idx + 1}</div>
                            <div className="font-mono font-bold text-[#0F1C2E] mt-0.5">{r.request_number}</div>
                          </td>

                          <td className="p-3 whitespace-nowrap">
                            <div className="font-bold text-[#0F1C2E]">{r.employee_name}</div>
                            <div className="text-[11px] text-slate-600 mt-0.5">
                              {r.branch_name || "-"} | {r.division || "-"}
                            </div>
                          </td>

                          <td className="p-3 whitespace-nowrap">
                            <div className="font-bold text-[#0F1C2E]">
                              {r.leave_type} ({r.total_days} hari)
                            </div>
                            <div className="text-[11px] text-slate-600 font-mono mt-0.5">
                              {r.start_date} s/d {r.end_date}
                            </div>
                          </td>

                          <td className="p-3 min-w-[180px] max-w-[240px]">
                            <div className="text-slate-700">{r.reason || "-"}</div>
                            {r.pic_pengganti && (
                              <div className="text-[11px] text-slate-500 mt-1">
                                PIC: <strong className="text-slate-700">{r.pic_pengganti}</strong>
                              </div>
                            )}
                            {r.attachment_url && (
                              <a
                                href={r.attachment_url}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 text-[11px] text-[#0077B6] hover:underline font-semibold mt-1"
                              >
                                <Eye className="w-3 h-3" aria-hidden="true" /> Lihat Lampiran
                              </a>
                            )}
                          </td>

                          <td className="p-3 min-w-[240px]">
                            <ApprovalStepper
                              status={r.approval_status}
                              requiresKepalaTeknisi={isFourStepLeave(r)}
                              rejectedByRole={r.rejected_by_role}
                              stage1Label={getStage1ManagerLabel({
                                targetManagerRole: r.target_manager_role,
                                requesterRole: r.employee_role,
                                division: r.division,
                              })}
                            />
                            {r.revision_notes && (
                              <div className="mt-1.5 px-2.5 py-1.5 rounded-lg bg-rose-50 border border-rose-200 text-[11px] text-rose-800">
                                <strong>Catatan:</strong> {r.revision_notes}
                              </div>
                            )}
                          </td>

                          <td className="p-3 text-center whitespace-nowrap">
                            <span
                              className={`inline-block px-2.5 py-1 rounded-full border text-[11px] font-bold ${statusMeta.badgeCls}`}
                            >
                              {statusMeta.label}
                            </span>
                          </td>

                          <td className="p-3 text-center whitespace-nowrap">
                            <div className="flex flex-wrap items-center justify-center gap-1">
                              {r.can_approve && (
                                <>
                                  <button
                                    type="button"
                                    disabled={processingId === r.id}
                                    onClick={() => handleApproverAction(r.id, "APPROVE")}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-[11px] font-semibold hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                                  >
                                    <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                                    Setujui
                                  </button>
                                  <button
                                    type="button"
                                    disabled={processingId === r.id}
                                    onClick={() => {
                                      setActionModal({ row: r, mode: "REVISION" });
                                      setActionNotes("");
                                    }}
                                    className="px-2.5 py-1.5 rounded-lg bg-amber-50 text-amber-900 border border-amber-200 text-[11px] font-semibold hover:bg-amber-100 disabled:opacity-50 cursor-pointer"
                                  >
                                    Revisi
                                  </button>
                                  <button
                                    type="button"
                                    disabled={processingId === r.id}
                                    onClick={() => {
                                      setActionModal({ row: r, mode: "REJECT" });
                                      setActionNotes("");
                                    }}
                                    className="px-2.5 py-1.5 rounded-lg bg-rose-50 text-rose-800 border border-rose-200 text-[11px] font-semibold hover:bg-rose-100 disabled:opacity-50 cursor-pointer"
                                  >
                                    Tolak
                                  </button>
                                </>
                              )}
                              {r.approval_status === "APPROVED" && (
                                <button
                                  type="button"
                                  onClick={() => generateLeaveFormPdf(r)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#0F1C2E] text-white text-[11px] font-semibold hover:bg-[#192F4D] cursor-pointer"
                                  title="Unduh / Cetak Surat Cuti PDF"
                                >
                                  <FileText className="w-3 h-3" aria-hidden="true" /> PDF
                                </button>
                              )}
                              {!r.can_approve && r.approval_status !== "APPROVED" && (
                                <span className="text-slate-400">-</span>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Modal Revisi / Tolak */}
      {actionModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4"
          onClick={() => setActionModal(null)}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => {
              e.preventDefault();
              handleApproverAction(actionModal.row.id, actionModal.mode, actionNotes);
            }}
            className="bg-white rounded-2xl max-w-md w-full p-5 space-y-4 shadow-2xl"
          >
            <h2 className="text-sm font-bold text-[#0F1C2E]">
              {actionModal.mode === "REVISION" ? "Kembalikan untuk Revisi" : "Tolak Pengajuan Cuti"} (
              {actionModal.row.request_number})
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
                  actionModal.mode === "REVISION"
                    ? "bg-amber-600 hover:bg-amber-700"
                    : "bg-rose-600 hover:bg-rose-700"
                }`}
              >
                {actionModal.mode === "REVISION" ? "Kirim Revisi" : "Konfirmasi Tolak"}
              </button>
              <button
                type="button"
                onClick={() => setActionModal(null)}
                className="px-4 py-2 rounded-xl border text-xs cursor-pointer"
              >
                Batal
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
