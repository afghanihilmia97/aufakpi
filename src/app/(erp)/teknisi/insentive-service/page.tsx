"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  BadgeDollarSign,
  Calendar,
  Check,
  CheckCircle2,
  Calculator,
  Download,
  Pencil,
  PhoneCall,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
  XCircle,
} from "lucide-react";
import { YearMonthFilter, formatPeriodSuffix } from "@/components/teknisi/MonthPeriodFilter";
import { PageSizeSelect, TablePaginationBar } from "@/components/ui/TablePagination";
import { useTablePagination } from "@/hooks/useTablePagination";

interface IncentiveRow {
  id: string;
  service_call_id?: string | null;
  incentive_date: string;
  period_ym: string;
  technician_name: string;
  branch_name: string;
  client_name: string;
  machine_type?: string | null;
  rate_amount: number;
  status: "Pending" | "Approved" | "Rejected";
  notes?: string | null;
  created_at?: string;
}

interface ServiceCallRow {
  id: string;
  client_name: string;
  issue: string;
  machine_type?: string | null;
  technician_name?: string | null;
  branch_name?: string | null;
  status: string;
  created_at: string;
}

interface BranchOption {
  id: string;
  code: string;
  name: string;
  is_active: boolean;
}

interface TechnicianOption {
  id: string;
  name: string;
  is_active: boolean;
  branch?: { id: string; name: string } | { id: string; name: string }[] | null;
}

function getDefaultPeriod(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

function formatRupiah(val: number): string {
  return `Rp ${Math.round(Number(val || 0)).toLocaleString("id-ID")}`;
}

function isDoneStatus(status?: string | null): boolean {
  return /selesai|done|closed/i.test(String(status || ""));
}

const emptyModalForm = {
  id: "",
  service_call_id: "",
  incentive_date: new Date().toISOString().slice(0, 10),
  branch_name: "",
  technician_name: "",
  client_name: "",
  machine_type: "",
  sc_status: "Selesai",
  issue: "",
  calc_rule: "auto" as "auto" | "manual",
  base_rate: 25000,
  bonus_amount: 0,
  status: "Pending" as "Pending" | "Approved" | "Rejected",
  keterangan: "",
};

export default function InsentiveServicePage() {
  const [yearFilter, setYearFilter] = useState<string>("");
  const [monthFilter, setMonthFilter] = useState<string>("");
  const [branch, setBranch] = useState<string>("ALL");
  const period = yearFilter && monthFilter ? `${yearFilter}-${monthFilter}` : "";
  const [ratePerCall, setRatePerCall] = useState<number>(25000);
  const [onlyDone, setOnlyDone] = useState<boolean>(true);

  const [incentives, setIncentives] = useState<IncentiveRow[]>([]);
  const [serviceCalls, setServiceCalls] = useState<ServiceCallRow[]>([]);
  const [branches, setBranches] = useState<BranchOption[]>([]);
  const [technicians, setTechnicians] = useState<TechnicianOption[]>([]);

  const [loading, setLoading] = useState<boolean>(true);
  const [syncing, setSyncing] = useState<boolean>(false);
  const [saving, setSaving] = useState<boolean>(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [search, setSearch] = useState<string>("");
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const [modalOpen, setModalOpen] = useState<boolean>(false);
  const [modalMode, setModalMode] = useState<"create" | "edit">("create");
  const [form, setForm] = useState(emptyModalForm);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ branch });
      if (yearFilter) qs.set("year", yearFilter);
      if (monthFilter) qs.set("month", monthFilter);
      const res = await fetch(`/api/teknisi/insentive-service?${qs.toString()}`);
      const json = await res.json();
      if (!res.ok) {
        setFeedback({ type: "err", text: json.error || "Gagal memuat data Insentive Service." });
        return;
      }
      setIncentives(json.incentives || []);
      setServiceCalls(json.service_calls || []);
      setBranches(json.branches || []);
      setTechnicians(json.technicians || []);
    } catch {
      setFeedback({ type: "err", text: "Terjadi kesalahan jaringan saat memuat data." });
    } finally {
      setLoading(false);
    }
  }, [yearFilter, monthFilter, branch]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // KPI aggregations
  const kpi = useMemo(() => {
    const totalSc = serviceCalls.length;
    const doneSc = serviceCalls.filter((c) => isDoneStatus(c.status)).length;
    const processSc = totalSc - doneSc;

    let approvedTotal = 0;
    let recordedTotal = 0;
    for (const row of incentives) {
      const amt = Number(row.rate_amount || 0);
      if (row.status === "Approved") approvedTotal += amt;
      if (row.status !== "Rejected") recordedTotal += amt;
    }

    const autoEstimate = doneSc * Number(ratePerCall || 0);
    return { totalSc, doneSc, processSc, approvedTotal, recordedTotal, autoEstimate };
  }, [serviceCalls, incentives, ratePerCall]);

  // Rekap per Teknisi (gabungan data SC & Insentif)
  const rekapPerTeknisi = useMemo(() => {
    const map = new Map<
      string,
      {
        technician_name: string;
        branch_name: string;
        total_sc: number;
        done_sc: number;
        approved_amount: number;
        pending_amount: number;
      }
    >();

    const makeKey = (tech: string, br: string) =>
      `${tech.trim().toLowerCase()}::${br.trim().toLowerCase()}`;

    for (const sc of serviceCalls) {
      const tech = String(sc.technician_name || "").trim() || "Belum Ditugaskan";
      const br = String(sc.branch_name || "").trim() || "-";
      const key = makeKey(tech, br);
      const entry = map.get(key) || {
        technician_name: tech,
        branch_name: br,
        total_sc: 0,
        done_sc: 0,
        approved_amount: 0,
        pending_amount: 0,
      };
      entry.total_sc += 1;
      if (isDoneStatus(sc.status)) entry.done_sc += 1;
      map.set(key, entry);
    }

    for (const inc of incentives) {
      const tech = String(inc.technician_name || "").trim() || "Belum Ditugaskan";
      const br = String(inc.branch_name || "").trim() || "-";
      const key = makeKey(tech, br);
      const entry = map.get(key) || {
        technician_name: tech,
        branch_name: br,
        total_sc: 0,
        done_sc: 0,
        approved_amount: 0,
        pending_amount: 0,
      };
      const amt = Number(inc.rate_amount || 0);
      if (inc.status === "Approved") entry.approved_amount += amt;
      else if (inc.status === "Pending") entry.pending_amount += amt;
      map.set(key, entry);
    }

    return Array.from(map.values())
      .map((item) => ({
        ...item,
        estimasi_auto: item.done_sc * Number(ratePerCall || 0),
      }))
      .sort((a, b) => b.done_sc - a.done_sc || b.approved_amount - a.approved_amount || a.technician_name.localeCompare(b.technician_name));
  }, [serviceCalls, incentives, ratePerCall]);

  // Filtered rincian tickets
  const filteredIncentives = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return incentives;
    return incentives.filter((row) =>
      [row.technician_name, row.client_name, row.machine_type, row.branch_name, row.status, row.notes]
        .some((v) => String(v || "").toLowerCase().includes(q))
    );
  }, [incentives, search]);

  // Service calls yang belum masuk insentif (untuk dropdown pilih tiket di modal)
  const availableServiceCalls = useMemo(() => {
    const usedIds = new Set(incentives.map((i) => i.service_call_id).filter(Boolean));
    return serviceCalls.filter((c) => !usedIds.has(c.id));
  }, [serviceCalls, incentives]);

  const pagination = useTablePagination(filteredIncentives, 20);

  async function handleAutoSync() {
    setSyncing(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/teknisi/insentive-service", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "SYNC",
          period: period || getDefaultPeriod(),
          branch,
          rate_amount: Number(ratePerCall || 0),
          onlyDone,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFeedback({ type: "err", text: json.error || "Gagal menyinkronkan Service Call." });
      } else {
        setFeedback({ type: "ok", text: json.message || "Sinkronisasi selesai." });
        await loadData();
      }
    } catch {
      setFeedback({ type: "err", text: "Gagal menghubungi server saat sinkronisasi." });
    } finally {
      setSyncing(false);
    }
  }

  async function handleQuickStatus(id: string, status: "Approved" | "Rejected") {
    setBusyId(id);
    setFeedback(null);
    try {
      const res = await fetch("/api/teknisi/insentive-service", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, status }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFeedback({ type: "err", text: json.error || "Gagal memperbarui status." });
      } else {
        setIncentives((prev) => prev.map((r) => (r.id === id ? { ...r, status } : r)));
      }
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(id: string) {
    if (!window.confirm("Hapus baris insentif ini?")) return;
    setBusyId(id);
    setFeedback(null);
    try {
      const res = await fetch(`/api/teknisi/insentive-service?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setIncentives((prev) => prev.filter((r) => r.id !== id));
        setFeedback({ type: "ok", text: "Baris insentif berhasil dihapus." });
      } else {
        const json = await res.json();
        setFeedback({ type: "err", text: json.error || "Gagal menghapus data." });
      }
    } finally {
      setBusyId(null);
    }
  }

  const computedModalTotal = useMemo(() => {
    const base = Math.max(0, Number(form.base_rate || 0));
    const bonus = Math.max(0, Number(form.bonus_amount || 0));
    if (form.calc_rule === "auto" && !isDoneStatus(form.sc_status)) {
      return 0;
    }
    return base + bonus;
  }, [form.base_rate, form.bonus_amount, form.calc_rule, form.sc_status]);

  function openCreateModal() {
    setModalMode("create");
    setForm({
      ...emptyModalForm,
      incentive_date: period === getDefaultPeriod() ? new Date().toISOString().slice(0, 10) : `${period}-01`,
      branch_name: branch !== "ALL" ? branch : branches[0]?.name || "",
      base_rate: Number(ratePerCall || 25000),
      bonus_amount: 0,
      sc_status: "Selesai",
      calc_rule: "auto",
      status: "Pending",
    });
    setModalOpen(true);
  }

  function openEditModal(row: IncentiveRow) {
    setModalMode("edit");
    setForm({
      id: row.id,
      service_call_id: row.service_call_id || "",
      incentive_date: row.incentive_date,
      branch_name: row.branch_name,
      technician_name: row.technician_name,
      client_name: row.client_name,
      machine_type: row.machine_type || "",
      sc_status: "Selesai",
      issue: "",
      calc_rule: "manual",
      base_rate: Number(row.rate_amount || 0),
      bonus_amount: 0,
      status: row.status,
      keterangan: row.notes || "",
    });
    setModalOpen(true);
  }

  function handlePickServiceCall(scId: string) {
    if (!scId) {
      setForm((prev) => ({ ...prev, service_call_id: "" }));
      return;
    }
    const sc = serviceCalls.find((c) => c.id === scId);
    if (!sc) return;
    setForm((prev) => ({
      ...prev,
      service_call_id: sc.id,
      incentive_date: String(sc.created_at || "").slice(0, 10) || prev.incentive_date,
      technician_name: String(sc.technician_name || "").trim() || prev.technician_name,
      branch_name: String(sc.branch_name || "").trim() || prev.branch_name,
      client_name: String(sc.client_name || "").trim() || prev.client_name,
      machine_type: String(sc.machine_type || "").trim(),
      sc_status: isDoneStatus(sc.status) ? "Selesai" : sc.status || "Proses",
      issue: String(sc.issue || "").trim(),
    }));
  }

  async function handleModalSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const isEdit = modalMode === "edit";
      const noteParts: string[] = [];
      if (form.issue.trim()) noteParts.push(`Keluhan: ${form.issue.trim()}`);
      if (Number(form.bonus_amount || 0) > 0) {
        noteParts.push(
          `Dasar ${formatRupiah(form.base_rate)} + Bonus ${formatRupiah(form.bonus_amount)}`
        );
      }
      if (form.keterangan.trim()) noteParts.push(form.keterangan.trim());
      const combinedNotes = noteParts.join(" | ").slice(0, 1000) || null;

      const payload = isEdit
        ? {
            id: form.id,
            incentive_date: form.incentive_date,
            technician_name: form.technician_name,
            branch_name: form.branch_name,
            client_name: form.client_name,
            machine_type: form.machine_type || null,
            rate_amount: computedModalTotal,
            status: form.status,
            notes: combinedNotes,
          }
        : {
            service_call_id: form.service_call_id || null,
            incentive_date: form.incentive_date,
            period_ym: form.incentive_date.slice(0, 7),
            technician_name: form.technician_name,
            branch_name: form.branch_name,
            client_name: form.client_name,
            machine_type: form.machine_type || null,
            rate_amount: computedModalTotal,
            status: form.status,
            notes: combinedNotes,
          };

      const res = await fetch("/api/teknisi/insentive-service", {
        method: isEdit ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) {
        setFeedback({ type: "err", text: json.error || "Gagal menyimpan data insentif." });
        return;
      }
      setModalOpen(false);
      setFeedback({
        type: "ok",
        text: isEdit ? "Data insentif berhasil diperbarui." : "Insentif service berhasil disimpan.",
      });
      await loadData();
    } finally {
      setSaving(false);
    }
  }

  async function handleExportExcel() {
    const XLSX = await import("xlsx");
    const sheetRows = rekapPerTeknisi.map((r, idx) => ({
      No: idx + 1,
      "Nama Teknisi": r.technician_name,
      Cabang: r.branch_name,
      "Total Call (SC)": r.total_sc,
      "SC Selesai": r.done_sc,
      "Estimasi Auto (SC)": r.estimasi_auto,
      "Insentif Approved": r.approved_amount,
      "Pending Approval": r.pending_amount,
    }));
    const ws = XLSX.utils.json_to_sheet(sheetRows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Rekap Insentif");
    XLSX.writeFile(wb, `Rekap_Insentive_Service_${formatPeriodSuffix(yearFilter, monthFilter)}_${branch}.xlsx`);
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#0B1F3A] flex items-center gap-2">
            <BadgeDollarSign className="w-6 h-6 text-emerald-600 shrink-0" aria-hidden="true" />
            <span>Insentive Service Teknisi (Auto Service Call)</span>
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Terhubung langsung ke data Service Call dengan kalkulasi insentif otomatis
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <YearMonthFilter
            idPrefix="ins-period"
            year={yearFilter}
            month={monthFilter}
            onYearChange={setYearFilter}
            onMonthChange={setMonthFilter}
          />
          <select
            aria-label="Filter Cabang"
            value={branch}
            onChange={(e) => setBranch(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm font-medium text-slate-700"
          >
            <option value="ALL">Semua Cabang</option>
            {branches.map((b) => (
              <option key={b.id} value={b.name}>
                {b.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={loadData}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-sm font-semibold text-[#0B1F3A] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`px-4 py-3 rounded-xl border text-sm font-medium flex items-center justify-between gap-3 ${
            feedback.type === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-rose-50 border-rose-200 text-rose-800"
          }`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            aria-label="Tutup notifikasi"
            onClick={() => setFeedback(null)}
            className="p-1 rounded-lg hover:bg-black/5 cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* 4 Kartu KPI */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* KPI 1: Periode Bulan & Tarif / Call */}
        <div className="bg-white rounded-2xl border border-slate-200 border-l-4 border-l-[#0B1F3A] p-4 shadow-sm space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Periode Bulan &amp; Tarif / Call (Rp)</span>
            <Calendar className="w-4 h-4 text-[#0B1F3A]" aria-hidden="true" />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="ins-period" className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                Periode
              </label>
              <input
                id="ins-period"
                type="month"
                value={period}
                onChange={(e) => {
                  const val = e.target.value;
                  if (/^\d{4}-\d{2}$/.test(val)) {
                    setYearFilter(val.slice(0, 4));
                    setMonthFilter(val.slice(5, 7));
                  } else {
                    setYearFilter("");
                    setMonthFilter("");
                  }
                }}
                className="w-full px-2 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-[#0B1F3A]"
              />
            </div>
            <div>
              <label htmlFor="ins-rate" className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                Tarif / Call (Rp)
              </label>
              <input
                id="ins-rate"
                type="number"
                min={0}
                step={5000}
                value={ratePerCall}
                onChange={(e) => setRatePerCall(Math.max(0, Number(e.target.value) || 0))}
                className="w-full px-2 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-[#0B1F3A]"
              />
            </div>
          </div>
        </div>

        {/* KPI 2: Total Tiket Service Call */}
        <div className="bg-white rounded-2xl border border-slate-200 border-l-4 border-l-sky-500 p-4 shadow-sm flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Total Tiket Service Call</span>
            <div className="p-2 rounded-xl bg-sky-50 text-sky-600">
              <PhoneCall className="w-4 h-4" aria-hidden="true" />
            </div>
          </div>
          <div className="mt-2">
            <p className="text-2xl font-bold text-[#0B1F3A] tabular-nums">{kpi.totalSc} Call</p>
            <p className="text-xs text-slate-500 mt-0.5">
              {kpi.doneSc} Selesai &bull; {kpi.processSc} Proses
            </p>
          </div>
        </div>

        {/* KPI 3: Total Insentif Approved */}
        <div className="bg-white rounded-2xl border border-slate-200 border-l-4 border-l-emerald-500 p-4 shadow-sm flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Total Insentif (Approved)</span>
            <div className="p-2 rounded-xl bg-emerald-50 text-emerald-600">
              <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
            </div>
          </div>
          <div className="mt-2">
            <p className="text-2xl font-bold text-emerald-700 tabular-nums">{formatRupiah(kpi.approvedTotal)}</p>
            <p className="text-xs text-slate-500 mt-0.5">Siap dibayarkan di Slip Gaji</p>
          </div>
        </div>

        {/* KPI 4: Estimasi Otomatis (Dari SC) */}
        <div className="bg-white rounded-2xl border border-slate-200 border-l-4 border-l-amber-500 p-4 shadow-sm flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Estimasi Otomatis (Dari SC)</span>
            <div className="p-2 rounded-xl bg-amber-50 text-amber-600">
              <Calculator className="w-4 h-4" aria-hidden="true" />
            </div>
          </div>
          <div className="mt-2">
            <p className="text-2xl font-bold text-[#0B1F3A] tabular-nums">{formatRupiah(kpi.autoEstimate)}</p>
            <p className="text-xs text-slate-500 mt-0.5">
              Tercatat di sistem: {formatRupiah(kpi.recordedTotal)}
            </p>
          </div>
        </div>
      </div>

      {/* Bar Sinkronisasi Otomatis */}
      <div className="bg-sky-50/80 border border-sky-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <label className="inline-flex items-center gap-2.5 text-sm font-semibold text-[#0B1F3A] cursor-pointer">
          <input
            type="checkbox"
            checked={onlyDone}
            onChange={(e) => setOnlyDone(e.target.checked)}
            className="w-4 h-4 accent-sky-600 cursor-pointer"
          />
          <span>Hanya yang status Selesai / Done</span>
        </label>

        <button
          type="button"
          onClick={handleAutoSync}
          disabled={syncing}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold shadow-sm transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <RefreshCw className={`w-4 h-4 ${syncing ? "animate-spin" : ""}`} aria-hidden="true" />
          <span>{syncing ? "Menyinkronkan..." : "Sync Otomatis Service Call"}</span>
        </button>
      </div>

      {/* Tabel 1: Rekapitulasi Insentive Service Per Teknisi */}
      <section className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[#0B1F3A]">Rekapitulasi Insentive Service Per Teknisi</h2>
            <p className="text-xs text-slate-500">Ringkasan periode {period} ({branch === "ALL" ? "Semua Cabang" : branch})</p>
          </div>
          <button
            type="button"
            onClick={handleExportExcel}
            disabled={rekapPerTeknisi.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-sm transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Download className="w-4 h-4" aria-hidden="true" />
            <span>Excel Rekap Insentif</span>
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-[#0B1F3A] text-white">
              <tr>
                <th className="p-3">Nama Teknisi</th>
                <th className="p-3">Cabang</th>
                <th className="p-3 text-center">Total Call (SC)</th>
                <th className="p-3 text-center">SC Selesai</th>
                <th className="p-3 text-right">Estimasi Auto (SC)</th>
                <th className="p-3 text-right">Insentif Approved</th>
                <th className="p-3 text-right">Pending Approval</th>
              </tr>
            </thead>
            <tbody>
              {rekapPerTeknisi.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-6 text-center text-slate-400">
                    {loading ? "Memuat data..." : "Belum ada data Service Call atau Insentif pada periode ini."}
                  </td>
                </tr>
              ) : (
                rekapPerTeknisi.map((row) => (
                  <tr key={`${row.technician_name}-${row.branch_name}`} className="border-b border-slate-100 hover:bg-slate-50">
                    <td className="p-3 font-semibold text-[#0B1F3A]">{row.technician_name}</td>
                    <td className="p-3 text-slate-600">{row.branch_name}</td>
                    <td className="p-3 text-center tabular-nums">{row.total_sc}</td>
                    <td className="p-3 text-center tabular-nums font-semibold text-sky-700">{row.done_sc}</td>
                    <td className="p-3 text-right tabular-nums text-slate-700">{formatRupiah(row.estimasi_auto)}</td>
                    <td className="p-3 text-right tabular-nums font-bold text-emerald-700">{formatRupiah(row.approved_amount)}</td>
                    <td className="p-3 text-right tabular-nums font-semibold text-amber-700">{formatRupiah(row.pending_amount)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Tabel 2: Rincian Tiket Insentif */}
      <section className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[#0B1F3A]">Rincian Tiket Insentif ({filteredIncentives.length})</h2>
            <p className="text-xs text-slate-500">Daftar tiket insentif tercatat beserta aksi approval cepat</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" aria-hidden="true" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari Teknisi, Customer, Tipe Mesin, Cabang..."
                className="pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-xs w-64 sm:w-72"
              />
            </div>
            <PageSizeSelect id="insentive-pagesize" value={pagination.pageSize} onChange={pagination.setPageSize} />
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0B1F3A] hover:bg-[#122C52] text-white text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Input / Pilih Tiket SC</span>
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-[#0B1F3A] text-white">
              <tr>
                <th className="p-3">Tanggal</th>
                <th className="p-3">Teknisi</th>
                <th className="p-3">Cabang</th>
                <th className="p-3">Customer</th>
                <th className="p-3">Tipe Mesin</th>
                <th className="p-3 text-right">Nominal</th>
                <th className="p-3 text-center">Status</th>
                <th className="p-3">Catatan</th>
                <th className="p-3 text-center">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {filteredIncentives.length === 0 ? (
                <tr>
                  <td colSpan={9} className="p-6 text-center text-slate-400">
                    {loading
                      ? "Memuat rincian tiket..."
                      : "Belum ada tiket insentif tercatat. Klik 'Sync Otomatis Service Call' atau '+ Input / Pilih Tiket SC'."}
                  </td>
                </tr>
              ) : (
                pagination.paginatedItems.map((row) => {
                  const isBusy = busyId === row.id;
                  return (
                    <tr key={row.id} className="border-b border-slate-100 hover:bg-slate-50">
                      <td className="p-3 whitespace-nowrap text-slate-600">{row.incentive_date}</td>
                      <td className="p-3 font-semibold text-[#0B1F3A]">{row.technician_name}</td>
                      <td className="p-3 text-slate-600">{row.branch_name}</td>
                      <td className="p-3 text-slate-800">{row.client_name}</td>
                      <td className="p-3 text-slate-600">{row.machine_type || "-"}</td>
                      <td className="p-3 text-right tabular-nums font-bold text-[#0B1F3A]">
                        {formatRupiah(row.rate_amount)}
                      </td>
                      <td className="p-3 text-center">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                            row.status === "Approved"
                              ? "bg-emerald-50 border-emerald-300 text-emerald-700"
                              : row.status === "Rejected"
                                ? "bg-rose-50 border-rose-300 text-rose-700"
                                : "bg-amber-50 border-amber-300 text-amber-800"
                          }`}
                        >
                          {row.status}
                        </span>
                      </td>
                      <td className="p-3 text-slate-500 max-w-[200px] truncate" title={row.notes || ""}>
                        {row.notes || "-"}
                      </td>
                      <td className="p-3">
                        <div className="flex items-center justify-center gap-1">
                          {row.status !== "Approved" && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleQuickStatus(row.id, "Approved")}
                              aria-label="Approve insentif"
                              title="Approve"
                              className="p-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 cursor-pointer disabled:opacity-50"
                            >
                              <Check className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          )}
                          {row.status !== "Rejected" && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleQuickStatus(row.id, "Rejected")}
                              aria-label="Reject insentif"
                              title="Reject"
                              className="p-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-700 cursor-pointer disabled:opacity-50"
                            >
                              <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => openEditModal(row)}
                            aria-label="Edit insentif"
                            title="Edit"
                            className="p-1.5 rounded-lg bg-sky-50 hover:bg-sky-100 text-[#0B1F3A] cursor-pointer disabled:opacity-50"
                          >
                            <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleDelete(row.id)}
                            aria-label="Hapus insentif"
                            title="Hapus"
                            className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 cursor-pointer disabled:opacity-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </td>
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
          />
        )}
      </section>

      {/* Modal Input / Edit Insentive Service dari Data Service Call */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="px-6 py-4 bg-[#0B1F3A] text-white flex items-center justify-between shrink-0">
              <h3 className="font-bold text-base">
                {modalMode === "edit"
                  ? "Edit Insentive Service"
                  : "Input Insentive Service dari Data Service Call"}
              </h3>
              <button
                type="button"
                aria-label="Tutup modal"
                onClick={() => setModalOpen(false)}
                className="p-1 rounded-lg hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleModalSubmit} className="flex flex-col flex-1 overflow-hidden">
              <div className="p-6 space-y-4 overflow-y-auto flex-1">
                {modalMode === "create" && (
                  <div className="p-4 rounded-xl bg-sky-50/80 border border-sky-200 space-y-1.5">
                    <label htmlFor="modal-sc-pick" className="block text-xs font-bold text-sky-800">
                      Ambil Otomatis dari Data Service Call ({availableServiceCalls.length} Tiket Tersedia)
                    </label>
                    <select
                      id="modal-sc-pick"
                      value={form.service_call_id}
                      onChange={(e) => handlePickServiceCall(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-xl border border-sky-200 text-xs bg-white text-slate-800 font-medium"
                    >
                      <option value="">-- Pilih Tiket Service Call untuk Isi Otomatis --</option>
                      {availableServiceCalls.map((sc) => (
                        <option key={sc.id} value={sc.id}>
                          {String(sc.created_at || "").slice(0, 10)} | {sc.technician_name || "Belum Ditugaskan"} | {sc.client_name} ({sc.status})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="modal-date" className="block text-xs font-semibold text-slate-700 mb-1">
                      Tanggal Service
                    </label>
                    <input
                      id="modal-date"
                      type="date"
                      required
                      value={form.incentive_date}
                      onChange={(e) => setForm({ ...form, incentive_date: e.target.value })}
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-xs"
                    />
                  </div>
                  <div>
                    <label htmlFor="modal-branch" className="block text-xs font-semibold text-slate-700 mb-1">
                      Cabang
                    </label>
                    <select
                      id="modal-branch"
                      required
                      value={form.branch_name}
                      onChange={(e) => setForm({ ...form, branch_name: e.target.value })}
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-xs bg-white"
                    >
                      <option value="">-- Pilih Cabang --</option>
                      {branches.map((b) => (
                        <option key={b.id} value={b.name}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="modal-tech" className="block text-xs font-semibold text-slate-700 mb-1">
                      Nama Teknisi
                    </label>
                    <input
                      id="modal-tech"
                      list="tech-name-options"
                      type="text"
                      required
                      value={form.technician_name}
                      onChange={(e) => setForm({ ...form, technician_name: e.target.value })}
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-xs"
                      placeholder="Nama teknisi"
                    />
                    <datalist id="tech-name-options">
                      {technicians.map((t) => (
                        <option key={t.id} value={t.name} />
                      ))}
                    </datalist>
                  </div>
                  <div>
                    <label htmlFor="modal-client" className="block text-xs font-semibold text-slate-700 mb-1">
                      Customer / PT
                    </label>
                    <input
                      id="modal-client"
                      type="text"
                      required
                      value={form.client_name}
                      onChange={(e) => setForm({ ...form, client_name: e.target.value })}
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-xs"
                      placeholder="Nama customer / perusahaan"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="modal-machine" className="block text-xs font-semibold text-slate-700 mb-1">
                      Tipe Mesin
                    </label>
                    <input
                      id="modal-machine"
                      type="text"
                      value={form.machine_type}
                      onChange={(e) => setForm({ ...form, machine_type: e.target.value })}
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-xs"
                      placeholder="Mis. IR ADV 4545"
                    />
                  </div>
                  <div>
                    <label htmlFor="modal-sc-status" className="block text-xs font-semibold text-slate-700 mb-1">
                      Status Service Call
                    </label>
                    <select
                      id="modal-sc-status"
                      value={form.sc_status}
                      onChange={(e) => setForm({ ...form, sc_status: e.target.value })}
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-xs bg-white"
                    >
                      <option value="Selesai">Selesai</option>
                      <option value="Proses">Proses</option>
                      <option value="Menunggu antrian">Menunggu antrian</option>
                      <option value="Pending">Pending</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label htmlFor="modal-issue" className="block text-xs font-semibold text-slate-700 mb-1">
                    Kendala / Keluhan
                  </label>
                  <input
                    id="modal-issue"
                    type="text"
                    value={form.issue}
                    onChange={(e) => setForm({ ...form, issue: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-xs"
                    placeholder="Kendala atau keluhan mesin..."
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="modal-calc-rule" className="block text-xs font-semibold text-slate-700 mb-1">
                      Aturan Kalkulasi Otomatis
                    </label>
                    <select
                      id="modal-calc-rule"
                      value={form.calc_rule}
                      onChange={(e) => setForm({ ...form, calc_rule: e.target.value as "auto" | "manual" })}
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-xs bg-white"
                    >
                      <option value="auto">Otomatis (Selesai = 100%, Belum = Rp 0)</option>
                      <option value="manual">Manual (Tetap Hitung 100% + Bonus)</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="modal-base-rate" className="block text-xs font-semibold text-slate-700 mb-1">
                      Tarif Dasar Insentif (Rp)
                    </label>
                    <input
                      id="modal-base-rate"
                      type="number"
                      min={0}
                      step={5000}
                      required
                      value={form.base_rate}
                      onChange={(e) => setForm({ ...form, base_rate: Math.max(0, Number(e.target.value) || 0) })}
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-xs"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="modal-bonus" className="block text-xs font-semibold text-slate-700 mb-1">
                      Bonus Tambahan / Luar Kota (Rp)
                    </label>
                    <input
                      id="modal-bonus"
                      type="number"
                      min={0}
                      step={5000}
                      value={form.bonus_amount}
                      onChange={(e) => setForm({ ...form, bonus_amount: Math.max(0, Number(e.target.value) || 0) })}
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-xs"
                    />
                  </div>
                  <div>
                    <label htmlFor="modal-total" className="block text-xs font-semibold text-slate-700 mb-1">
                      Total Insentif (Otomatis)
                    </label>
                    <input
                      id="modal-total"
                      type="text"
                      readOnly
                      value={computedModalTotal.toLocaleString("id-ID")}
                      className="w-full px-3 py-2.5 rounded-xl border border-emerald-200 bg-emerald-50/70 text-xs font-bold text-emerald-700 tabular-nums"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="modal-status" className="block text-xs font-semibold text-slate-700 mb-1">
                      Status Payroll
                    </label>
                    <select
                      id="modal-status"
                      value={form.status}
                      onChange={(e) => setForm({ ...form, status: e.target.value as "Pending" | "Approved" | "Rejected" })}
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-xs bg-white"
                    >
                      <option value="Pending">Pending Approval</option>
                      <option value="Approved">Approved</option>
                      <option value="Rejected">Rejected</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="modal-notes" className="block text-xs font-semibold text-slate-700 mb-1">
                      Keterangan
                    </label>
                    <input
                      id="modal-notes"
                      type="text"
                      value={form.keterangan}
                      onChange={(e) => setForm({ ...form, keterangan: e.target.value })}
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-xs"
                      placeholder="Catatan tambahan (opsional)"
                    />
                  </div>
                </div>
              </div>

              <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex justify-end gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold shadow-sm cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {saving ? "Menyimpan..." : modalMode === "edit" ? "Simpan Perubahan" : "Simpan Insentif Service"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
