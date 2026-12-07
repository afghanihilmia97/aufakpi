"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  CalendarCheck,
  Plus,
  Search,
  X,
  Download,
  Calendar,
  Image as ImageIcon,
  CheckCircle2,
  Eye,
} from "lucide-react";
import { YearMonthFilter, formatPeriodSuffix } from "@/components/teknisi/MonthPeriodFilter";
import { PageSizeSelect, TablePaginationBar } from "@/components/ui/TablePagination";
import { useTablePagination } from "@/hooks/useTablePagination";

interface BranchItem {
  id: string;
  code: string;
  name: string;
}

interface BranchVisit {
  id: string;
  visit_date: string;
  visit_end_date: string | null;
  branch_name: string;
  visitor_name: string;
  agenda: string;
  status: "TERJADWAL" | "BERLANGSUNG" | "SELESAI" | "DIBATALKAN";
  result_notes: string | null;
  photo_url: string | null;
  created_at: string;
}

const STATUS_BADGE: Record<string, { label: string; cls: string }> = {
  TERJADWAL: { label: "Terjadwal", cls: "bg-sky-100 text-sky-900 border-sky-200" },
  BERLANGSUNG: { label: "Berlangsung", cls: "bg-amber-100 text-amber-900 border-amber-200" },
  SELESAI: { label: "Selesai", cls: "bg-emerald-100 text-emerald-900 border-emerald-200" },
  DIBATALKAN: { label: "Dibatalkan", cls: "bg-slate-100 text-slate-600 border-slate-200" },
};

function getCurrentYm() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export default function TeknisiVisitCabangPage() {
  const [visits, setVisits] = useState<BranchVisit[]>([]);
  const [branches, setBranches] = useState<BranchItem[]>([]);
  const [viewer, setViewer] = useState<{ id: string; role: string; full_name: string; canWrite: boolean } | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const [branchFilter, setBranchFilter] = useState("ALL");
  const [yearFilter, setYearFilter] = useState("");
  const [monthFilter, setMonthFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [search, setSearch] = useState("");

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const todayIso = new Date().toISOString().slice(0, 10);
  const [form, setForm] = useState({
    visit_date: todayIso,
    visit_end_date: "",
    branch_name: "",
    visitor_name: "",
    agenda: "",
    status: "TERJADWAL" as "TERJADWAL" | "BERLANGSUNG" | "SELESAI" | "DIBATALKAN",
    result_notes: "",
    photo_url: "",
    notify_branch_head: true,
  });

  async function loadAll() {
    setLoading(true);
    setErrorMsg("");
    try {
      const qs = new URLSearchParams();
      if (branchFilter !== "ALL") qs.set("branch", branchFilter);
      if (yearFilter) qs.set("year", yearFilter);
      if (monthFilter) qs.set("month", monthFilter);
      if (statusFilter !== "ALL") qs.set("status", statusFilter);
      const res = await fetch(`/api/teknisi/visit-cabang?${qs.toString()}`);
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error || "Gagal memuat jadwal visit cabang.");
      } else {
        setVisits(json.data || []);
        const br: BranchItem[] = json.branches || [];
        setBranches(br);
        if (json.viewer) {
          setViewer(json.viewer);
          setForm((prev) => ({
            ...prev,
            visitor_name: prev.visitor_name || json.viewer.full_name || "",
            branch_name: prev.branch_name || br[0]?.name || "",
          }));
        }
      }
    } catch {
      setErrorMsg("Koneksi terganggu saat memuat jadwal visit cabang.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [branchFilter, yearFilter, monthFilter, statusFilter]);

  const canWrite = Boolean(viewer?.canWrite);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return visits;
    return visits.filter((v) =>
      `${v.branch_name} ${v.visitor_name} ${v.agenda} ${v.result_notes || ""} ${v.status}`
        .toLowerCase()
        .includes(q)
    );
  }, [visits, search]);

  const kpi = useMemo(() => {
    const total = filtered.length;
    const terjadwal = filtered.filter((v) => v.status === "TERJADWAL" || v.status === "BERLANGSUNG").length;
    const selesai = filtered.filter((v) => v.status === "SELESAI").length;
    return { total, terjadwal, selesai };
  }, [filtered]);

  const pagination = useTablePagination(filtered, 20);

  function resetForm() {
    setEditingId(null);
    setForm({
      visit_date: todayIso,
      visit_end_date: "",
      branch_name: branches[0]?.name || "",
      visitor_name: viewer?.full_name || "",
      agenda: "",
      status: "TERJADWAL",
      result_notes: "",
      photo_url: "",
      notify_branch_head: true,
    });
  }

  async function handleUploadPhoto(e: React.ChangeEvent<HTMLInputElement>) {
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
        setForm((p) => ({ ...p, photo_url: json.url }));
      } else {
        setErrorMsg(json.error || "Gagal mengunggah foto dokumentasi.");
      }
    } catch {
      setErrorMsg("Gagal mengunggah foto dokumentasi.");
    } finally {
      setUploading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setStatusMsg("");
    setErrorMsg("");
    try {
      const url = editingId ? `/api/teknisi/visit-cabang/${editingId}` : "/api/teknisi/visit-cabang";
      const method = editingId ? "PATCH" : "POST";
      const payload = editingId
        ? {
            visit_date: form.visit_date,
            visit_end_date: form.visit_end_date || null,
            branch_name: form.branch_name,
            visitor_name: form.visitor_name,
            agenda: form.agenda,
            status: form.status,
            result_notes: form.result_notes || null,
            photo_url: form.photo_url || null,
          }
        : {
            ...form,
            visit_end_date: form.visit_end_date || null,
            result_notes: form.result_notes || null,
            photo_url: form.photo_url || null,
          };

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (res.ok) {
        const notifNote =
          !editingId && json.notified_count > 0
            ? ` Pemberitahuan terkirim ke ${json.notified_count} Kepala Teknisi.`
            : "";
        setStatusMsg(
          editingId
            ? "Jadwal visit cabang berhasil diperbarui."
            : `Jadwal visit cabang berhasil ditambahkan.${notifNote}`
        );
        resetForm();
        setShowForm(false);
        loadAll();
      } else {
        setErrorMsg(json.error || "Gagal menyimpan jadwal visit.");
      }
    } catch {
      setErrorMsg("Kesalahan jaringan saat menyimpan jadwal visit.");
    } finally {
      setSaving(false);
    }
  }

  async function handleQuickComplete(v: BranchVisit) {
    setStatusMsg("");
    setErrorMsg("");
    const res = await fetch(`/api/teknisi/visit-cabang/${v.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "SELESAI" }),
    });
    const json = await res.json().catch(() => ({}));
    if (res.ok) {
      setStatusMsg(`Visit ke cabang ${v.branch_name} ditandai Selesai.`);
      loadAll();
    } else {
      setErrorMsg(json.error || "Gagal memperbarui status visit.");
    }
  }

  async function handleDelete(v: BranchVisit) {
    if (!window.confirm(`Hapus jadwal visit ke ${v.branch_name} tanggal ${v.visit_date}?`)) return;
    const res = await fetch(`/api/teknisi/visit-cabang/${v.id}`, { method: "DELETE" });
    const json = await res.json().catch(() => ({}));
    if (res.ok) {
      setStatusMsg("Jadwal visit berhasil dihapus.");
      loadAll();
    } else {
      setErrorMsg(json.error || "Gagal menghapus jadwal visit.");
    }
  }

  function handleExportCsv() {
    const headers = ["No", "Tanggal Visit", "Tanggal Selesai", "Cabang", "PIC / Manager", "Agenda", "Hasil / Catatan", "Status"];
    const lines = [
      headers.join(","),
      ...filtered.map((v, idx) =>
        [
          idx + 1,
          v.visit_date,
          v.visit_end_date || "",
          v.branch_name,
          `"${String(v.visitor_name).replace(/"/g, '""')}"`,
          `"${String(v.agenda).replace(/"/g, '""')}"`,
          `"${String(v.result_notes || "").replace(/"/g, '""')}"`,
          v.status,
        ].join(",")
      ),
    ];
    const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `jadwal-visit-cabang-${formatPeriodSuffix(yearFilter, monthFilter)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#0B1F3A] flex items-center gap-2">
            <CalendarCheck className="w-6 h-6 text-sky-600" aria-hidden="true" /> Jadwal Visit Cabang
          </h1>
          <p className="text-sm text-slate-600">
            Rencana kunjungan kerja Manager Teknisi ke 12 cabang lengkap dengan agenda, notifikasi Kepala Teknisi, dan hasil tindak lanjut.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-[#0B1F3A] hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" /> Export CSV
          </button>
          {canWrite && (
            <button
              type="button"
              onClick={() => {
                if (showForm && !editingId) setShowForm(false);
                else {
                  resetForm();
                  setShowForm(true);
                }
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#122C52] cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" /> Tambah Jadwal
            </button>
          )}
        </div>
      </div>

      {!loading && viewer && !canWrite && (
        <div className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-2.5 text-xs font-semibold text-sky-900 flex items-center gap-2">
          <Eye className="w-4 h-4 text-sky-600 shrink-0" aria-hidden="true" />
          <span>Mode Read-Only: Menampilkan jadwal kunjungan Manager Teknisi ke cabang wilayah Anda.</span>
        </div>
      )}

      {/* 3 Kartu KPI */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <div className="text-xs font-semibold text-slate-600">Total Jadwal</div>
          <div className="text-2xl font-extrabold text-[#0B1F3A] mt-0.5">{kpi.total}</div>
        </div>
        <div className="bg-white rounded-2xl border border-sky-200 p-4">
          <div className="text-xs font-semibold text-sky-800">Terjadwal (Akan Datang)</div>
          <div className="text-2xl font-extrabold text-sky-800 mt-0.5">{kpi.terjadwal}</div>
        </div>
        <div className="bg-white rounded-2xl border border-emerald-200 p-4">
          <div className="text-xs font-semibold text-emerald-800">Selesai</div>
          <div className="text-2xl font-extrabold text-emerald-800 mt-0.5">{kpi.selesai}</div>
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

      {/* Form Tambah & Edit */}
      {showForm && canWrite && (
        <form onSubmit={handleSubmit} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#0B1F3A]">
              {editingId ? "Edit Jadwal Visit Cabang" : "Tambah Jadwal Visit Cabang"}
            </h2>
            <button type="button" onClick={() => setShowForm(false)} className="p-1 cursor-pointer"><X className="w-4 h-4 text-slate-600" /></button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Tanggal Kunjungan *</label>
              <input type="date" required value={form.visit_date} onChange={(e) => setForm({ ...form, visit_date: e.target.value })} className="w-full px-3 py-2 rounded-xl border text-xs" />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Tanggal Selesai (Opsional)</label>
              <input type="date" value={form.visit_end_date} onChange={(e) => setForm({ ...form, visit_end_date: e.target.value })} className="w-full px-3 py-2 rounded-xl border text-xs" />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Cabang Tujuan *</label>
              <select required value={form.branch_name} onChange={(e) => setForm({ ...form, branch_name: e.target.value })} className="w-full px-3 py-2 rounded-xl border text-xs bg-white cursor-pointer">
                <option value="">Pilih Cabang</option>
                {branches.map((b) => <option key={b.id} value={b.name}>{b.name} ({b.code})</option>)}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Nama PIC / Manager *</label>
              <input type="text" required value={form.visitor_name} onChange={(e) => setForm({ ...form, visitor_name: e.target.value })} className="w-full px-3 py-2 rounded-xl border text-xs" />
            </div>

            <div className="sm:col-span-2 lg:col-span-3">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Agenda Kunjungan *</label>
              <input type="text" required minLength={3} value={form.agenda} onChange={(e) => setForm({ ...form, agenda: e.target.value })} placeholder="Evaluasi tim teknisi, audit stok part, dan visit klien prioritas" className="w-full px-3 py-2 rounded-xl border text-xs" />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Status</label>
              <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as BranchVisit["status"] })} className="w-full px-3 py-2 rounded-xl border text-xs bg-white cursor-pointer">
                <option value="TERJADWAL">Terjadwal</option>
                <option value="BERLANGSUNG">Berlangsung</option>
                <option value="SELESAI">Selesai</option>
                <option value="DIBATALKAN">Dibatalkan</option>
              </select>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Hasil Kunjungan / Tindak Lanjut (Opsional)</label>
              <textarea rows={2} value={form.result_notes} onChange={(e) => setForm({ ...form, result_notes: e.target.value })} placeholder="Ringkasan temuan, evaluasi cabang, dan rencana tindak lanjut..." className="w-full px-3 py-2 rounded-xl border text-xs" />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Foto Dokumentasi (Opsional)</label>
              <div className="flex items-center gap-2 pt-1">
                <input type="file" accept="image/jpeg,image/png,image/webp,.pdf" onChange={handleUploadPhoto} className="text-xs w-full" />
                {uploading && <span className="text-[11px] text-sky-700 shrink-0">Upload...</span>}
                {form.photo_url && (
                  <button type="button" onClick={() => setPreviewUrl(form.photo_url)} className="text-[11px] font-semibold text-emerald-700 underline shrink-0 cursor-pointer">
                    Lihat
                  </button>
                )}
              </div>
            </div>
          </div>

          {!editingId && (
            <label className="flex items-center gap-2 text-xs font-semibold text-[#0B1F3A] cursor-pointer">
              <input type="checkbox" checked={form.notify_branch_head} onChange={(e) => setForm({ ...form, notify_branch_head: e.target.checked })} className="w-4 h-4 accent-sky-600 cursor-pointer" />
              <span>Kirim pemberitahuan ke Kepala Teknisi cabang tujuan</span>
            </label>
          )}

          <div className="flex gap-2">
            <button type="submit" disabled={saving || uploading} className="px-5 py-2 rounded-xl bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#122C52] disabled:opacity-50 cursor-pointer">
              {saving ? "Menyimpan..." : editingId ? "Simpan Perubahan" : "Simpan Jadwal"}
            </button>
            <button type="button" onClick={() => setShowForm(false)} className="px-4 py-2 rounded-xl border text-xs cursor-pointer">Batal</button>
          </div>
        </form>
      )}

      {/* Filter & Tabel */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[200px] max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" aria-hidden="true" />
            <input type="text" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Cari agenda, catatan, PIC..." className="w-full pl-9 pr-3 py-2 rounded-xl border text-xs" />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <YearMonthFilter
              idPrefix="visit-cabang"
              year={yearFilter}
              month={monthFilter}
              onYearChange={setYearFilter}
              onMonthChange={setMonthFilter}
            />
            <select aria-label="Filter status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="px-3 py-2 rounded-xl border text-xs bg-white font-semibold cursor-pointer">
              <option value="ALL">Semua Status</option>
              <option value="TERJADWAL">Terjadwal</option>
              <option value="BERLANGSUNG">Berlangsung</option>
              <option value="SELESAI">Selesai</option>
              <option value="DIBATALKAN">Dibatalkan</option>
            </select>
            <select aria-label="Filter cabang" value={branchFilter} onChange={(e) => setBranchFilter(e.target.value)} className="px-3 py-2 rounded-xl border text-xs bg-white font-semibold cursor-pointer">
              <option value="ALL">Semua Cabang ({branches.length})</option>
              {branches.map((b) => <option key={b.id} value={b.name}>{b.name} ({b.code})</option>)}
            </select>
            <PageSizeSelect id="visit-cabang-pagesize" value={pagination.pageSize} onChange={pagination.setPageSize} />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left whitespace-nowrap">
            <thead className="bg-[#0B1F3A] text-white">
              <tr>
                <th className="p-2.5">No</th>
                <th className="p-2.5">Tanggal Visit</th>
                <th className="p-2.5">Cabang</th>
                <th className="p-2.5">PIC / Manager</th>
                <th className="p-2.5">Agenda</th>
                <th className="p-2.5">Hasil / Catatan</th>
                <th className="p-2.5 text-center">Status</th>
                <th className="p-2.5 text-center">Foto</th>
                {canWrite && <th className="p-2.5 text-center">Aksi</th>}
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={canWrite ? 9 : 8} className="p-6 text-center text-slate-500">Memuat jadwal visit cabang...</td></tr>
              ) : filtered.length === 0 ? (
                <tr><td colSpan={canWrite ? 9 : 8} className="p-6 text-center text-slate-500">Belum ada jadwal visit pada filter ini.</td></tr>
              ) : (
                pagination.paginatedItems.map((v, idx) => {
                  const badge = STATUS_BADGE[v.status] || STATUS_BADGE.TERJADWAL;
                  return (
                    <tr key={v.id} className="border-b hover:bg-slate-50/70 align-top">
                      <td className="p-2.5">{pagination.startIndex + idx + 1}</td>
                      <td className="p-2.5 font-semibold text-[#0B1F3A]">
                        <div>{v.visit_date}</div>
                        {v.visit_end_date && (
                          <div className="text-[10px] text-slate-500 font-normal">s/d {v.visit_end_date}</div>
                        )}
                      </td>
                      <td className="p-2.5 font-semibold">{v.branch_name}</td>
                      <td className="p-2.5">{v.visitor_name}</td>
                      <td className="p-2.5 whitespace-normal max-w-[240px] text-[#0B1F3A]">{v.agenda}</td>
                      <td className="p-2.5 whitespace-normal max-w-[240px] text-slate-600">{v.result_notes || "-"}</td>
                      <td className="p-2.5 text-center">
                        <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${badge.cls}`}>
                          {badge.label}
                        </span>
                      </td>
                      <td className="p-2.5 text-center">
                        {v.photo_url ? (
                          <button type="button" onClick={() => setPreviewUrl(v.photo_url)} className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 font-semibold hover:bg-emerald-100 cursor-pointer">
                            <ImageIcon className="w-3 h-3" aria-hidden="true" /> Lihat
                          </button>
                        ) : (
                          <span className="text-slate-400">-</span>
                        )}
                      </td>
                      {canWrite && (
                        <td className="p-2.5 text-center">
                          <div className="flex items-center justify-center gap-1">
                            {v.status !== "SELESAI" && v.status !== "DIBATALKAN" && (
                              <button
                                type="button"
                                onClick={() => handleQuickComplete(v)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-50 text-emerald-800 font-semibold hover:bg-emerald-100 cursor-pointer"
                              >
                                <CheckCircle2 className="w-3 h-3" aria-hidden="true" /> Selesai
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setEditingId(v.id);
                                setForm({
                                  visit_date: v.visit_date,
                                  visit_end_date: v.visit_end_date || "",
                                  branch_name: v.branch_name,
                                  visitor_name: v.visitor_name,
                                  agenda: v.agenda,
                                  status: v.status,
                                  result_notes: v.result_notes || "",
                                  photo_url: v.photo_url || "",
                                  notify_branch_head: false,
                                });
                                setShowForm(true);
                                window.scrollTo({ top: 0, behavior: "smooth" });
                              }}
                              className="px-2 py-1 rounded bg-sky-50 text-[#0B1F3A] font-semibold hover:bg-sky-100 cursor-pointer"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDelete(v)}
                              className="px-2 py-1 rounded bg-rose-50 text-rose-800 font-semibold hover:bg-rose-100 cursor-pointer"
                            >
                              Hapus
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })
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

      {/* Modal Preview Foto */}
      {previewUrl && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4" onClick={() => setPreviewUrl(null)}>
          <div className="bg-white rounded-2xl max-w-2xl w-full p-4 space-y-3" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b pb-2">
              <span className="font-bold text-sm text-[#0B1F3A]">Dokumentasi Visit Cabang</span>
              <button type="button" onClick={() => setPreviewUrl(null)} className="p-1 cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            {previewUrl.toLowerCase().endsWith(".pdf") ? (
              <iframe src={previewUrl} className="w-full h-[70vh] rounded-xl border" title="Preview PDF" />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={previewUrl} alt="Dokumentasi visit" className="max-h-[70vh] mx-auto rounded-xl object-contain" />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
