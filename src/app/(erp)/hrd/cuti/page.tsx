"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  CalendarClock,
  Plus,
  Search,
  CheckCircle2,
  FileSpreadsheet,
  FileText,
  SlidersHorizontal,
  X,
  Eye,
  Upload,
} from "lucide-react";
import { YearMonthFilter } from "@/components/teknisi/MonthPeriodFilter";
import { useTablePagination } from "@/hooks/useTablePagination";
import { PageSizeSelect, TablePaginationBar } from "@/components/ui/TablePagination";
import { ApprovalStepper, getStage1ManagerLabel } from "@/components/sales/ApprovalStepper";
import { NumericInput } from "@/components/ui/NumericInput";
import {
  exportLeaveRequestsExcel,
  generateLeaveFormPdf,
  type LeaveRequestDoc,
} from "@/lib/leave-documents";
import { matchesYearMonth } from "@/lib/month-filter";

interface LeaveRow extends LeaveRequestDoc {
  id: string;
  user_id: string;
  attachment_url?: string | null;
  revision_notes?: string | null;
  rejected_by_role?: string | null;
  created_at: string;
}

interface QuotaItem {
  user_id: string;
  full_name: string;
  role: string;
  annual_quota: number;
  used_days: number;
}

const LEAVE_TYPES = ["Cuti Tahunan", "Cuti Sakit", "Izin Khusus", "Cuti Melahirkan", "Lainnya"] as const;

export default function HrdCutiPage() {
  const todayIso = new Date().toISOString().slice(0, 10);
  const [rows, setRows] = useState<LeaveRow[]>([]);
  const [quotas, setQuotas] = useState<QuotaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  // Filter terpadu
  const [search, setSearch] = useState("");
  const [branchFilter, setBranchFilter] = useState("ALL");
  const [divFilter, setDivFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [yearFilter, setYearFilter] = useState("");
  const [monthFilter, setMonthFilter] = useState("");

  // Aksi HRD
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [actionModal, setActionModal] = useState<{ row: LeaveRow; mode: "REVISION" | "REJECT" } | null>(null);
  const [actionNotes, setActionNotes] = useState("");

  // Modal Buat Pengajuan (langsung simpan ke employee_leave_requests via POST /api/cuti)
  const [createOpen, setCreateOpen] = useState(false);
  const [savingCreate, setSavingCreate] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [createForm, setCreateForm] = useState({
    leave_type: "Cuti Tahunan" as (typeof LEAVE_TYPES)[number],
    start_date: todayIso,
    end_date: todayIso,
    reason: "",
    pic_pengganti: "",
    attachment_url: "",
  });

  // Modal Penyesuaian Kuota Cuti
  const [quotaOpen, setQuotaOpen] = useState(false);
  const [quotaUserId, setQuotaUserId] = useState("");
  const [quotaAnnual, setQuotaAnnual] = useState(12);
  const [quotaUsed, setQuotaUsed] = useState(0);
  const [savingQuota, setSavingQuota] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/cuti?scope=hrd");
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal memuat data pengajuan cuti.");
      setRows(json.allRequests || []);
      setQuotas(json.quotas || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat data cuti.");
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

  // 4 Kartu KPI langsung dari 1 sumber kebenaran: employee_leave_requests
  const kpi = useMemo(() => {
    const pendingAll = rows.filter((r) =>
      ["PENDING_MANAGER", "PENDING_REGIONAL", "PENDING_HRD"].includes(r.approval_status)
    ).length;
    const pendingHrd = rows.filter((r) => r.approval_status === "PENDING_HRD").length;
    const approvedRows = rows.filter((r) => r.approval_status === "APPROVED");
    const rejectedOrRev = rows.filter((r) =>
      ["REJECTED", "REVISION"].includes(r.approval_status)
    ).length;
    const totalApprovedDays = approvedRows.reduce((acc, r) => acc + Number(r.total_days || 0), 0);
    return {
      pendingAll,
      pendingHrd,
      approvedCount: approvedRows.length,
      rejectedOrRev,
      totalApprovedDays,
    };
  }, [rows]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (branchFilter !== "ALL" && r.branch_name !== branchFilter) return false;
      if (divFilter !== "ALL" && r.division !== divFilter) return false;
      if (statusFilter !== "ALL") {
        if (statusFilter === "PENDING_ANY") {
          if (!["PENDING_MANAGER", "PENDING_REGIONAL", "PENDING_HRD"].includes(r.approval_status)) return false;
        } else if (r.approval_status !== statusFilter) {
          return false;
        }
      }
      if ((yearFilter || monthFilter) && !matchesYearMonth(r.start_date, yearFilter, monthFilter)) {
        return false;
      }
      if (q) {
        return (
          String(r.request_number || "").toLowerCase().includes(q) ||
          String(r.employee_name || "").toLowerCase().includes(q) ||
          String(r.division || "").toLowerCase().includes(q) ||
          String(r.branch_name || "").toLowerCase().includes(q) ||
          String(r.reason || "").toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [rows, branchFilter, divFilter, statusFilter, yearFilter, monthFilter, search]);

  const pagination = useTablePagination(filteredRows, 20);

  async function handleApproverAction(id: string, action: "APPROVE" | "REVISION" | "REJECT", notes?: string) {
    setProcessingId(id);
    setNotice("");
    setError("");
    try {
      const res = await fetch("/api/cuti", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, action, notes }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal memproses persetujuan.");
      setNotice(
        action === "APPROVE"
          ? "Pengajuan cuti disetujui final oleh HRD & kuota otomatis diperbarui."
          : action === "REVISION"
            ? "Pengajuan dikembalikan ke karyawan untuk revisi."
            : "Pengajuan cuti ditolak."
      );
      setActionModal(null);
      setActionNotes("");
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memproses pengajuan.");
    } finally {
      setProcessingId(null);
    }
  }

  async function handleUploadAttachment(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    const fd = new FormData();
    fd.append("file", file);
    try {
      const res = await fetch("/api/upload", { method: "POST", body: fd });
      const json = await res.json();
      if (res.ok && json.url) setCreateForm((p) => ({ ...p, attachment_url: json.url }));
      else setError(json.error || "Gagal mengunggah lampiran.");
    } finally {
      setUploading(false);
    }
  }

  async function handleCreateLeave(e: React.FormEvent) {
    e.preventDefault();
    setSavingCreate(true);
    setNotice("");
    setError("");
    try {
      const res = await fetch("/api/cuti", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(createForm),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal membuat pengajuan cuti.");
      setNotice(`Pengajuan cuti ${json.data?.request_number || ""} berhasil dibuat.`);
      setCreateOpen(false);
      setCreateForm({
        leave_type: "Cuti Tahunan",
        start_date: todayIso,
        end_date: todayIso,
        reason: "",
        pic_pengganti: "",
        attachment_url: "",
      });
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal membuat pengajuan cuti.");
    } finally {
      setSavingCreate(false);
    }
  }

  async function handleSaveQuota(e: React.FormEvent) {
    e.preventDefault();
    if (!quotaUserId) return;
    setSavingQuota(true);
    setNotice("");
    setError("");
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
      if (!res.ok) throw new Error(json.error || "Gagal menyimpan kuota cuti.");
      setNotice("Kuota cuti tahunan karyawan berhasil diperbarui.");
      setQuotaOpen(false);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menyimpan kuota.");
    } finally {
      setSavingQuota(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#0F1C2E] flex items-center gap-2">
            <CalendarClock className="w-6 h-6 text-[#00A8E8]" aria-hidden="true" />
            Cuti &amp; Izin Karyawan (Terpusat Seluruh Divisi)
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Satu sumber kebenaran pengajuan cuti seluruh divisi dengan approval 3 tahap (Manager Divisi &gt; Regional Head &gt; HRD).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setQuotaOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-[#0F1C2E] hover:bg-slate-50 cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" /> Sesuaikan Kuota Cuti
          </button>
          <button
            type="button"
            disabled={filteredRows.length === 0}
            onClick={() => exportLeaveRequestsExcel(filteredRows)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" /> Export Excel (.xlsx)
          </button>
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0F1C2E] text-white text-xs font-semibold hover:bg-[#192F4D] cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Buat Pengajuan
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800 flex items-center justify-between">
          <span>{error}</span>
          <button type="button" onClick={() => setError("")} className="cursor-pointer"><X className="w-4 h-4" /></button>
        </div>
      )}
      {notice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-900 flex items-center justify-between">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice("")} className="cursor-pointer"><X className="w-4 h-4" /></button>
        </div>
      )}

      {/* 4 Kartu KPI Terhubung Langsung ke employee_leave_requests */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-amber-200 bg-amber-50/40 p-4 shadow-sm">
          <p className="text-xs font-semibold text-amber-800">Menunggu Approval</p>
          <p className="text-2xl font-bold text-amber-700 mt-1 tabular-nums">{loading ? "..." : kpi.pendingAll}</p>
          <p className="text-[11px] font-semibold text-amber-900 mt-1 tabular-nums">
            {kpi.pendingHrd} siap ACC Final HRD
          </p>
        </div>
        <div className="rounded-2xl border border-emerald-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-semibold text-slate-600">Disetujui</p>
          <p className="text-2xl font-bold text-emerald-700 mt-1 tabular-nums">{loading ? "..." : kpi.approvedCount}</p>
        </div>
        <div className="rounded-2xl border border-rose-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-semibold text-slate-600">Ditolak / Revisi</p>
          <p className="text-2xl font-bold text-rose-700 mt-1 tabular-nums">{loading ? "..." : kpi.rejectedOrRev}</p>
        </div>
        <div className="rounded-2xl border border-sky-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-semibold text-slate-600">Total Hari Disetujui</p>
          <p className="text-2xl font-bold text-[#0F1C2E] mt-1 tabular-nums">{loading ? "..." : kpi.totalApprovedDays} Hari</p>
        </div>
      </div>

      {/* 1 Tabel Utama Terpadu */}
      <div className="rounded-2xl border border-slate-200 bg-white shadow-sm p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" aria-hidden="true" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari No. Cuti, nama karyawan, divisi, alasan..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-sky-500 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <YearMonthFilter
              idPrefix="hrd-cuti"
              year={yearFilter}
              month={monthFilter}
              onYearChange={setYearFilter}
              onMonthChange={setMonthFilter}
            />
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="px-3 py-2 rounded-xl border text-xs bg-white font-semibold cursor-pointer">
              <option value="ALL">Semua Status ({rows.length})</option>
              <option value="PENDING_HRD">Siap ACC HRD ({kpi.pendingHrd})</option>
              <option value="PENDING_ANY">Semua Menunggu ({kpi.pendingAll})</option>
              <option value="PENDING_REGIONAL">Menunggu Regional</option>
              <option value="PENDING_MANAGER">Menunggu Manager</option>
              <option value="APPROVED">Disetujui Final</option>
              <option value="REVISION">Revisi</option>
              <option value="REJECTED">Ditolak</option>
            </select>
            <select value={divFilter} onChange={(e) => setDivFilter(e.target.value)} className="px-3 py-2 rounded-xl border text-xs bg-white cursor-pointer">
              <option value="ALL">Semua Divisi</option>
              {divisions.map((d) => <option key={d} value={d}>{d}</option>)}
            </select>
            <select value={branchFilter} onChange={(e) => setBranchFilter(e.target.value)} className="px-3 py-2 rounded-xl border text-xs bg-white cursor-pointer">
              <option value="ALL">Semua Cabang</option>
              {branches.map((b) => <option key={b} value={b}>{b}</option>)}
            </select>
            <PageSizeSelect id="hrd-cuti-pagesize" value={pagination.pageSize} onChange={pagination.setPageSize} />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left whitespace-nowrap">
            <thead className="bg-[#0F1C2E] text-white">
              <tr>
                <th className="p-2.5">No</th>
                <th className="p-2.5">No. Pengajuan</th>
                <th className="p-2.5">Karyawan &amp; Divisi</th>
                <th className="p-2.5">Jenis &amp; Periode</th>
                <th className="p-2.5">Alasan</th>
                <th className="p-2.5">Progress 3 Tahap</th>
                <th className="p-2.5 text-center">Aksi HRD</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={7} className="p-6 text-center text-slate-500">Memuat data pengajuan cuti...</td></tr>
              ) : filteredRows.length === 0 ? (
                <tr><td colSpan={7} className="p-6 text-center text-slate-500">Belum ada pengajuan cuti pada filter ini.</td></tr>
              ) : (
                pagination.paginatedItems.map((r, idx) => (
                  <tr key={r.id} className="border-b hover:bg-slate-50/70 align-top">
                    <td className="p-2.5 tabular-nums">{pagination.startIndex + idx + 1}</td>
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
                    <td className="p-2.5 whitespace-normal max-w-[230px]">
                      <div>{r.reason}</div>
                      {r.pic_pengganti && <div className="text-[10px] text-slate-500 mt-0.5">PIC: {r.pic_pengganti}</div>}
                      {r.revision_notes && <div className="text-[10px] text-rose-700 font-semibold mt-0.5">Catatan: {r.revision_notes}</div>}
                    </td>
                    <td className="p-2.5">
                      <ApprovalStepper
                        status={r.approval_status}
                        compact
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
                          <a href={r.attachment_url} target="_blank" rel="noreferrer" className="px-2 py-1 rounded bg-slate-100 text-slate-700 font-semibold hover:bg-slate-200" title="Lihat Lampiran">
                            <Eye className="w-3 h-3 inline" />
                          </a>
                        )}
                        {r.approval_status === "PENDING_HRD" && (
                          <>
                            <button
                              type="button"
                              disabled={processingId === r.id}
                              onClick={() => handleApproverAction(r.id, "APPROVE")}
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

      {/* Modal Buat Pengajuan (Langsung ke employee_leave_requests) */}
      {createOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4" onClick={() => setCreateOpen(false)}>
          <form onSubmit={handleCreateLeave} onClick={(e) => e.stopPropagation()} className="bg-white rounded-2xl max-w-lg w-full p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b pb-2.5">
              <h2 className="text-sm font-bold text-[#0F1C2E]">Buat Pengajuan Cuti Baru</h2>
              <button type="button" onClick={() => setCreateOpen(false)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-600 mb-1">Jenis Cuti *</label>
                <select value={createForm.leave_type} onChange={(e) => setCreateForm({ ...createForm, leave_type: e.target.value as typeof createForm.leave_type })} className="w-full px-3 py-2 rounded-xl border text-xs bg-white cursor-pointer">
                  {LEAVE_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Tanggal Mulai *</label>
                <input type="date" required value={createForm.start_date} onChange={(e) => setCreateForm({ ...createForm, start_date: e.target.value, end_date: e.target.value > createForm.end_date ? e.target.value : createForm.end_date })} className="w-full px-3 py-2 rounded-xl border text-xs" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Tanggal Selesai *</label>
                <input type="date" required min={createForm.start_date} value={createForm.end_date} onChange={(e) => setCreateForm({ ...createForm, end_date: e.target.value })} className="w-full px-3 py-2 rounded-xl border text-xs" />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-600 mb-1">Alasan *</label>
                <textarea rows={2} required value={createForm.reason} onChange={(e) => setCreateForm({ ...createForm, reason: e.target.value })} className="w-full px-3 py-2 rounded-xl border text-xs" placeholder="Keperluan cuti / izin..." />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">PIC Pengganti (Opsional)</label>
                <input type="text" value={createForm.pic_pengganti} onChange={(e) => setCreateForm({ ...createForm, pic_pengganti: e.target.value })} className="w-full px-3 py-2 rounded-xl border text-xs" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1 flex items-center gap-1"><Upload className="w-3 h-3" /> Lampiran</label>
                <input type="file" accept=".pdf,.jpg,.jpeg,.png,.webp" onChange={handleUploadAttachment} className="w-full text-xs border rounded-xl p-1.5" />
                {uploading && <span className="text-[10px] text-sky-700">Mengunggah...</span>}
              </div>
            </div>
            <div className="flex gap-2">
              <button type="submit" disabled={savingCreate || uploading} className="flex-1 py-2 rounded-xl bg-[#0F1C2E] text-white text-xs font-semibold disabled:opacity-50 cursor-pointer">
                {savingCreate ? "Menyimpan..." : "Kirim Pengajuan"}
              </button>
              <button type="button" onClick={() => setCreateOpen(false)} className="px-4 py-2 rounded-xl border text-xs cursor-pointer">Batal</button>
            </div>
          </form>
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
            <h3 className="text-sm font-bold text-[#0F1C2E]">
              {actionModal.mode === "REVISION" ? "Catatan Revisi HRD" : "Alasan Penolakan HRD"} ({actionModal.row.request_number})
            </h3>
            <textarea rows={3} required minLength={3} value={actionNotes} onChange={(e) => setActionNotes(e.target.value)} className="w-full px-3 py-2 rounded-xl border text-xs" placeholder="Tuliskan catatan untuk karyawan..." />
            <div className="flex gap-2">
              <button type="submit" disabled={Boolean(processingId)} className="flex-1 py-2 rounded-xl bg-rose-600 text-white text-xs font-semibold cursor-pointer">Simpan</button>
              <button type="button" onClick={() => setActionModal(null)} className="px-4 py-2 rounded-xl border text-xs cursor-pointer">Batal</button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Penyesuaian Kuota Cuti */}
      {quotaOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4" onClick={() => setQuotaOpen(false)}>
          <form onSubmit={handleSaveQuota} onClick={(e) => e.stopPropagation()} className="bg-white rounded-2xl max-w-md w-full p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b pb-2.5">
              <h3 className="text-sm font-bold text-[#0F1C2E]">Sesuaikan Kuota Cuti Tahunan ({new Date().getFullYear()})</h3>
              <button type="button" onClick={() => setQuotaOpen(false)} className="cursor-pointer"><X className="w-4 h-4" /></button>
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
              <button type="button" onClick={() => setQuotaOpen(false)} className="px-4 py-2 rounded-xl border text-xs cursor-pointer">Batal</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
