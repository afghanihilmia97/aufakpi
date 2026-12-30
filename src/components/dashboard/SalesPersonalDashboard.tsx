"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  Award,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Clock,
  FileSpreadsheet,
  PhoneCall,
  Plus,
  RefreshCw,
  Target,
  Trash2,
  TrendingUp,
  X,
} from "lucide-react";
import {
  formatWibDateLabel,
  getTodayWibDate,
  SALES_DAILY_KPI_MAP,
  SALES_DAILY_KPIS,
  type DailyKpiSummary,
  type SalesDailyKpiCode,
} from "@/lib/sales-daily-kpi";

interface DailyLogRow {
  id: string;
  activity_date: string;
  kpi_code: string;
  quantity: number;
  account_name: string | null;
  pic_contact: string | null;
  stage_percent: number | null;
  notes: string | null;
  created_at: string;
}

interface PersonalDailyKpiResponse {
  mode: "PERSONAL";
  date: string;
  todayWib: string;
  isToday: boolean;
  currentWibHour: number;
  isAfter14Wib: boolean;
  isUrgent: boolean;
  sales: {
    id: string | null;
    name: string;
    regional: string | null;
  };
  summary: DailyKpiSummary;
  logs: DailyLogRow[];
  monthlySummary: {
    year: number;
    month: number;
    totalCallProspek: number;
    totalClosingUnits: number;
    totalClosingPoints: number;
  };
}

const MONTH_NAMES = [
  "",
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];

function formatTimeWib(iso: string): string {
  try {
    return new Intl.DateTimeFormat("id-ID", {
      timeZone: "Asia/Jakarta",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(new Date(iso));
  } catch {
    return "-";
  }
}

export function SalesPersonalDashboard() {
  const [selectedDate, setSelectedDate] = useState<string>(() => getTodayWibDate());
  const [data, setData] = useState<PersonalDailyKpiResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");
  const [toast, setToast] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [form, setForm] = useState<{
    kpi_code: SalesDailyKpiCode;
    quantity: string;
    account_name: string;
    pic_contact: string;
    stage_percent: string;
    notes: string;
  }>({
    kpi_code: "TARGET_ACCOUNT",
    quantity: "1",
    account_name: "",
    pic_contact: "",
    stage_percent: "50",
    notes: "",
  });

  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const loadData = useCallback(async (targetDate: string) => {
    setLoading(true);
    setErrorMsg("");
    try {
      const res = await fetch(`/api/sales/daily-kpi?date=${encodeURIComponent(targetDate)}`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error || "Gagal memuat data KPI Harian.");
        return;
      }
      setData(json as PersonalDailyKpiResponse);
    } catch {
      setErrorMsg("Gangguan jaringan saat memuat Dashboard KPI Harian.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData(selectedDate);
  }, [selectedDate, loadData]);

  function openLogModal(preselectedKpi?: SalesDailyKpiCode) {
    setFormError("");
    setForm({
      kpi_code: preselectedKpi || "TARGET_ACCOUNT",
      quantity: "1",
      account_name: "",
      pic_contact: "",
      stage_percent: "50",
      notes: "",
    });
    setModalOpen(true);
  }

  async function handleSaveActivity(e: React.FormEvent) {
    e.preventDefault();
    const qty = Number(form.quantity);
    if (!Number.isInteger(qty) || qty < 1) {
      setFormError("Jumlah aktivitas harus bilangan bulat minimal 1.");
      return;
    }
    if (!form.account_name.trim()) {
      setFormError("Nama Perusahaan / Account wajib diisi.");
      return;
    }

    setSaving(true);
    setFormError("");
    setToast(null);
    try {
      const res = await fetch("/api/sales/daily-kpi", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kpi_code: form.kpi_code,
          quantity: qty,
          account_name: form.account_name.trim(),
          pic_contact: form.pic_contact.trim() || null,
          stage_percent:
            form.kpi_code === "FOLLOWUP_QUALIFIED" ? Number(form.stage_percent || 50) : null,
          notes: form.notes.trim() || null,
          activity_date: selectedDate,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFormError(json.error || "Gagal menyimpan aktivitas KPI.");
        return;
      }
      setModalOpen(false);
      setToast({ type: "success", text: "Aktivitas KPI harian berhasil dicatat!" });
      await loadData(selectedDate);
    } catch {
      setFormError("Gangguan jaringan saat menyimpan aktivitas.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteLog(id: string) {
    if (!window.confirm("Hapus log aktivitas KPI ini?")) return;
    setDeletingId(id);
    setToast(null);
    try {
      const res = await fetch(`/api/sales/daily-kpi?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      const json = await res.json();
      if (!res.ok) {
        setToast({ type: "error", text: json.error || "Gagal menghapus aktivitas." });
        return;
      }
      setToast({ type: "success", text: "Log aktivitas berhasil dihapus." });
      await loadData(selectedDate);
    } catch {
      setToast({ type: "error", text: "Gangguan jaringan saat menghapus log." });
    } finally {
      setDeletingId(null);
    }
  }

  async function handleExportExcel() {
    if (!data) return;
    setExporting(true);
    try {
      const ExcelJS = await import("exceljs");
      const wb = new ExcelJS.Workbook();
      wb.creator = "Aufa Jaya Management System";
      wb.created = new Date();

      const wsSummary = wb.addWorksheet("Ringkasan 7 KPI");
      wsSummary.columns = [
        { header: "No", key: "order", width: 6 },
        { header: "KPI Harian", key: "title", width: 42 },
        { header: "Aktual", key: "actual", width: 12 },
        { header: "Target", key: "target", width: 12 },
        { header: "Kurang", key: "remaining", width: 12 },
        { header: "Pencapaian (%)", key: "percent", width: 16 },
        { header: "Status", key: "status", width: 18 },
      ];
      wsSummary.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
      wsSummary.getRow(1).fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FF0F1C2E" },
      };

      for (const k of data.summary.kpis) {
        wsSummary.addRow({
          order: k.order,
          title: k.title,
          actual: k.actual,
          target: k.target,
          remaining: k.remaining,
          percent: `${k.percent}%`,
          status: k.achieved ? "Tercapai" : `Kurang ${k.remaining} lagi`,
        });
      }

      const wsLogs = wb.addWorksheet("Log Aktivitas");
      wsLogs.columns = [
        { header: "Jam (WIB)", key: "time", width: 12 },
        { header: "Tanggal", key: "date", width: 14 },
        { header: "Jenis KPI", key: "kpi", width: 36 },
        { header: "Nama Account / Perusahaan", key: "account", width: 30 },
        { header: "Kontak PIC", key: "pic", width: 22 },
        { header: "Stage (%)", key: "stage", width: 12 },
        { header: "Jumlah", key: "qty", width: 10 },
        { header: "Catatan", key: "notes", width: 40 },
      ];
      wsLogs.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
      wsLogs.getRow(1).fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FF0F1C2E" },
      };

      for (const l of data.logs) {
        const def =
          SALES_DAILY_KPI_MAP[l.kpi_code as SalesDailyKpiCode]?.title || l.kpi_code;
        wsLogs.addRow({
          time: formatTimeWib(l.created_at),
          date: l.activity_date,
          kpi: def,
          account: l.account_name || "-",
          pic: l.pic_contact || "-",
          stage: l.stage_percent != null ? `${l.stage_percent}%` : "-",
          qty: l.quantity,
          notes: l.notes || "-",
        });
      }

      const buffer = await wb.xlsx.writeBuffer();
      const blob = new Blob([buffer], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `KPI-Harian-${data.sales.name.replace(/\s+/g, "_")}-${data.date}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setExporting(false);
    }
  }

  const summary = data?.summary;
  const missingKpis = summary?.missingKpis || [];
  const allAchieved = Boolean(summary && missingKpis.length === 0);
  const dateLabel = formatWibDateLabel(selectedDate);

  return (
    <div className="space-y-5 pb-8">
      {/* 1. BANNER ALERT OTOMATIS DI PALING ATAS DASHBOARD */}
      {!loading && data && summary && (
        allAchieved ? (
          <div className="rounded-2xl border-2 border-emerald-400 bg-emerald-50 p-4 sm:p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div>
                <h2 className="text-sm sm:text-base font-extrabold text-emerald-900">
                  Luar Biasa! Semua 7 KPI Harian Anda Hari Ini Sudah Tercapai (100%).
                </h2>
                <p className="text-xs text-emerald-700 mt-0.5">
                  Total {summary.totalActivities} aktivitas tercatat pada {dateLabel}. Pertahankan konsistensi menuju closing!
                </p>
              </div>
            </div>
            <span className="inline-flex items-center px-3 py-1.5 rounded-full bg-emerald-600 text-white text-xs font-bold self-start sm:self-center shrink-0">
              7 / 7 Tercapai
            </span>
          </div>
        ) : (
          <div
            className={`rounded-2xl border-2 p-4 sm:p-5 shadow-sm space-y-3 ${
              data.isUrgent
                ? "border-rose-500 bg-rose-50"
                : "border-amber-400 bg-amber-50/90"
            }`}
          >
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 text-white ${
                    data.isUrgent ? "bg-rose-600" : "bg-amber-600"
                  }`}
                >
                  <AlertTriangle className="w-5 h-5 animate-pulse" />
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2
                      className={`text-sm sm:text-base font-extrabold ${
                        data.isUrgent ? "text-rose-900" : "text-amber-950"
                      }`}
                    >
                      Perhatian! {missingKpis.length} dari 7 KPI Harian Anda Belum Mencapai Target{" "}
                      {data.isToday ? "Hari Ini" : ""} ({dateLabel})
                    </h2>
                    {data.isUrgent && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-rose-600 text-white text-[11px] font-bold">
                        <Clock className="w-3 h-3" /> Mendekati akhir jam kerja — segera lengkapi KPI harian Anda!
                      </span>
                    )}
                  </div>
                  <p
                    className={`text-xs mt-1 ${
                      data.isUrgent ? "text-rose-800" : "text-amber-900"
                    }`}
                  >
                    Klik salah satu KPI di bawah ini untuk langsung mencatat aktivitas baru:
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => openLogModal(missingKpis[0]?.code)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-white shadow-xs transition cursor-pointer shrink-0 self-start ${
                  data.isUrgent
                    ? "bg-rose-600 hover:bg-rose-700"
                    : "bg-[#0F1C2E] hover:bg-[#1a2d47]"
                }`}
              >
                <Plus className="w-4 h-4" /> Lengkapi Sekarang
              </button>
            </div>

            {/* Interactive Chips KPI yang Belum Tercapai */}
            <div className="flex flex-wrap gap-2 pt-1">
              {missingKpis.map((item) => {
                const severe = item.percent < 50;
                return (
                  <button
                    key={item.code}
                    type="button"
                    onClick={() => openLogModal(item.code)}
                    title={`Klik untuk langsung catat ${item.title}`}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold transition cursor-pointer ${
                      severe
                        ? "bg-white border-rose-300 text-rose-700 hover:bg-rose-600 hover:text-white hover:border-rose-600"
                        : "bg-white border-amber-300 text-amber-800 hover:bg-amber-600 hover:text-white hover:border-amber-600"
                    }`}
                  >
                    <span>
                      {item.shortTitle}: {item.actual}/{item.target}
                    </span>
                    <span className="opacity-80">(kurang {item.remaining})</span>
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                );
              })}
            </div>
          </div>
        )
      )}

      {/* Toast Feedback */}
      {toast && (
        <div
          className={`rounded-xl px-4 py-3 text-xs font-semibold flex items-center justify-between border ${
            toast.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-rose-50 border-rose-200 text-rose-800"
          }`}
        >
          <span>{toast.text}</span>
          <button type="button" onClick={() => setToast(null)} className="p-1 cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {errorMsg && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-xs font-semibold text-rose-700">
          {errorMsg}
        </div>
      )}

      {/* 2. HEADER & RINGKASAN SKOR KPI HARIAN */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-[#0F1C2E] text-white flex items-center justify-center shrink-0">
              <Target className="w-5 h-5 text-[#00A8E8]" />
            </div>
            <div>
              <h1 className="text-xl font-extrabold text-[#0F1C2E] tracking-tight">
                Dashboard KPI Harian Sales
              </h1>
              <p className="text-xs text-slate-500 mt-0.5">
                {data?.sales.name || "Sales"}
                {data?.sales.regional ? ` · ${data.sales.regional}` : ""} &middot; {dateLabel} (WIB)
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1.5 bg-[#F5F7FA] border border-slate-200 rounded-xl px-3 py-1.5">
              <Calendar className="w-4 h-4 text-slate-500" />
              <input
                type="date"
                aria-label="Pilih tanggal KPI harian"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value || getTodayWibDate())}
                className="bg-transparent text-xs font-semibold text-[#0F1C2E] focus:outline-none"
              />
            </div>
            {data && !data.isToday && (
              <button
                type="button"
                onClick={() => setSelectedDate(data.todayWib)}
                className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Hari Ini
              </button>
            )}
            <button
              type="button"
              onClick={() => void loadData(selectedDate)}
              className="p-2 rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 cursor-pointer"
              title="Refresh data"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
            </button>
            <button
              type="button"
              onClick={() => openLogModal()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#00A8E8] hover:bg-[#0090c7] text-white text-xs font-bold shadow-xs transition cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Catat Aktivitas KPI
            </button>
          </div>
        </div>

        {/* Progress Bar Keseluruhan */}
        <div className="rounded-xl bg-[#F5F7FA] border border-slate-200/80 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="text-2xl font-extrabold text-[#0F1C2E]">
              {summary ? `${summary.achievedCount} / ${summary.totalKpis}` : "0 / 7"}
            </div>
            <div>
              <div className="text-xs font-bold text-[#0F1C2E]">KPI Harian Tercapai</div>
              <div className="text-[11px] text-slate-500">
                Skor kepatuhan harian:{" "}
                <span className="font-bold text-[#0F1C2E]">{summary?.overallPercent ?? 0}%</span>{" "}
                &middot; Total {summary?.totalActivities ?? 0} aktivitas dicatat
              </div>
            </div>
          </div>
          <div className="w-full sm:w-72 space-y-1">
            <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600">
              <span>Progres Keseluruhan</span>
              <span className="font-bold text-[#0F1C2E]">{summary?.overallPercent ?? 0}%</span>
            </div>
            <div className="h-2.5 w-full rounded-full bg-slate-200 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  (summary?.overallPercent ?? 0) >= 100
                    ? "bg-emerald-500"
                    : (summary?.overallPercent ?? 0) >= 50
                      ? "bg-amber-500"
                      : "bg-rose-500"
                }`}
                style={{ width: `${Math.min(100, summary?.overallPercent ?? 0)}%` }}
              />
            </div>
          </div>
        </div>
      </div>

      {/* 3. GRID 7 KARTU TRACKER KPI HARIAN */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {(summary?.kpis || SALES_DAILY_KPIS.map((d) => ({ ...d, actual: 0, remaining: d.target, percent: 0, achieved: false }))).map(
          (kpi) => {
            const barColor =
              kpi.percent >= 100
                ? "bg-emerald-500"
                : kpi.percent >= 50
                  ? "bg-amber-500"
                  : "bg-rose-500";
            const borderAccent = kpi.achieved
              ? "border-emerald-200 bg-white"
              : kpi.percent >= 50
                ? "border-amber-200 bg-white"
                : "border-rose-200 bg-white";

            return (
              <div
                key={kpi.code}
                className={`rounded-2xl border p-4 sm:p-5 shadow-xs flex flex-col justify-between gap-3.5 transition hover:shadow-sm ${borderAccent}`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <span
                      className={`w-7 h-7 rounded-lg text-xs font-extrabold flex items-center justify-center shrink-0 ${
                        kpi.achieved
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-[#0F1C2E] text-white"
                      }`}
                    >
                      {kpi.order}
                    </span>
                    <div>
                      <h3 className="text-sm font-bold text-[#0F1C2E] leading-snug">
                        {kpi.title}
                      </h3>
                      <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                        {kpi.description}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => openLogModal(kpi.code)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#0F1C2E] hover:bg-[#00A8E8] text-white text-xs font-bold transition cursor-pointer shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" /> Catat
                  </button>
                </div>

                <div className="space-y-2 pt-1">
                  <div className="flex items-end justify-between gap-2">
                    <div className="flex items-baseline gap-1.5">
                      <span className="text-2xl font-extrabold text-[#0F1C2E]">
                        {kpi.actual}
                      </span>
                      <span className="text-sm font-bold text-slate-400">
                        / {kpi.target}
                      </span>
                      <span className="text-xs font-semibold text-slate-500 ml-1">
                        ({kpi.percent}%)
                      </span>
                    </div>

                    {kpi.achieved ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-bold">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Tercapai
                      </span>
                    ) : (
                      <span
                        className={`inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold ${
                          kpi.percent < 50
                            ? "bg-rose-100 text-rose-700"
                            : "bg-amber-100 text-amber-800"
                        }`}
                      >
                        Kurang {kpi.remaining} lagi
                      </span>
                    )}
                  </div>

                  <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${barColor}`}
                      style={{ width: `${Math.min(100, kpi.percent)}%` }}
                    />
                  </div>
                </div>
              </div>
            );
          }
        )}
      </div>

      {/* 4. LOG AKTIVITAS KPI HARI INI + EXPORT EXCEL */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-extrabold text-[#0F1C2E] flex items-center gap-2">
              <ClipboardList className="w-4 h-4 text-[#00A8E8]" />
              Log Aktivitas KPI ({dateLabel})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Daftar seluruh aktivitas yang Anda catat pada tanggal terpilih.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!data || exporting}
              onClick={() => void handleExportExcel()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-bold transition cursor-pointer disabled:opacity-50"
            >
              <FileSpreadsheet className="w-4 h-4" />
              {exporting ? "Mengekspor..." : "Export Excel (.xlsx)"}
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="bg-[#0F1C2E] text-white">
                <th className="px-3 py-2.5 rounded-tl-xl font-bold whitespace-nowrap">Jam (WIB)</th>
                <th className="px-3 py-2.5 font-bold whitespace-nowrap">Jenis KPI</th>
                <th className="px-3 py-2.5 font-bold">Nama Account / Klien</th>
                <th className="px-3 py-2.5 font-bold text-center whitespace-nowrap">Jumlah</th>
                <th className="px-3 py-2.5 font-bold">Catatan</th>
                <th className="px-3 py-2.5 rounded-tr-xl font-bold text-center whitespace-nowrap">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                    Memuat log aktivitas...
                  </td>
                </tr>
              ) : !data || data.logs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                    Belum ada aktivitas KPI yang dicatat pada tanggal ini. Klik{" "}
                    <button
                      type="button"
                      onClick={() => openLogModal()}
                      className="text-[#00A8E8] font-bold underline cursor-pointer"
                    >
                      + Catat Aktivitas KPI
                    </button>{" "}
                    untuk mulai mencatat.
                  </td>
                </tr>
              ) : (
                data.logs.map((row) => {
                  const def = SALES_DAILY_KPI_MAP[row.kpi_code as SalesDailyKpiCode];
                  return (
                    <tr key={row.id} className="hover:bg-slate-50/80">
                      <td className="px-3 py-2.5 font-mono text-slate-600 whitespace-nowrap">
                        {formatTimeWib(row.created_at)}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <span className="inline-flex items-center px-2 py-0.5 rounded-lg bg-sky-50 border border-sky-200 text-[#0F1C2E] font-bold text-[11px]">
                          {def ? `#${def.order} ${def.shortTitle}` : row.kpi_code}
                        </span>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="font-bold text-[#0F1C2E]">{row.account_name || "-"}</div>
                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                          {row.pic_contact && <span>PIC: {row.pic_contact}</span>}
                          {row.stage_percent != null && (
                            <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 font-semibold">
                              Stage {row.stage_percent}%
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-center font-extrabold text-[#0F1C2E]">
                        +{row.quantity}
                      </td>
                      <td className="px-3 py-2.5 text-slate-600 max-w-xs">
                        {row.notes || "-"}
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        <button
                          type="button"
                          disabled={deletingId === row.id}
                          onClick={() => void handleDeleteLog(row.id)}
                          className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 transition cursor-pointer disabled:opacity-40"
                          title="Hapus aktivitas"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 5. RINGKASAN PERFORMA BULANAN PRIBADI SALES + SHORTCUT CEPAT */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-extrabold text-[#0F1C2E] flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-[#00A8E8]" />
              Ringkasan Performa Bulanan Pribadi (
              {data ? `${MONTH_NAMES[data.monthlySummary.month]} ${data.monthlySummary.year}` : "Bulan Ini"})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Akumulasi prospek &amp; closing Anda pada bulan berjalan.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/pipeline"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#F5F7FA] hover:bg-sky-50 border border-slate-200 text-xs font-bold text-[#0F1C2E] transition"
            >
              Data Leads &amp; Pipeline <ArrowRight className="w-3.5 h-3.5 text-[#00A8E8]" />
            </Link>
            <Link
              href="/closing-mesin"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0F1C2E] hover:bg-[#1a2d47] text-xs font-bold text-white transition"
            >
              Closing Mesin <ArrowRight className="w-3.5 h-3.5 text-[#00A8E8]" />
            </Link>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="rounded-2xl border border-slate-200 bg-[#F5F7FA] p-4 flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-sky-100 text-sky-700 flex items-center justify-center shrink-0">
              <PhoneCall className="w-5 h-5" />
            </div>
            <div>
              <div className="text-xs font-semibold text-slate-500">Total Call Prospek</div>
              <div className="text-2xl font-extrabold text-[#0F1C2E]">
                {data?.monthlySummary.totalCallProspek ?? 0}
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-[#F5F7FA] p-4 flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
              <TrendingUp className="w-5 h-5" />
            </div>
            <div>
              <div className="text-xs font-semibold text-slate-500">Total Unit Closing</div>
              <div className="text-2xl font-extrabold text-[#0F1C2E]">
                {data?.monthlySummary.totalClosingUnits ?? 0}{" "}
                <span className="text-xs font-semibold text-slate-500">unit</span>
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-[#F5F7FA] p-4 flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center shrink-0">
              <Award className="w-5 h-5" />
            </div>
            <div>
              <div className="text-xs font-semibold text-slate-500">Total Poin Closing</div>
              <div className="text-2xl font-extrabold text-[#0F1C2E]">
                {(data?.monthlySummary.totalClosingPoints ?? 0).toLocaleString("id-ID", {
                  maximumFractionDigits: 2,
                })}{" "}
                <span className="text-xs font-semibold text-slate-500">poin</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* MODAL + CATAT AKTIVITAS KPI */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="bg-white rounded-2xl max-w-lg w-full shadow-xl border border-slate-200 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-[#0F1C2E] text-white px-5 py-4 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-extrabold">Catat Aktivitas KPI Harian</h3>
                <p className="text-[11px] text-slate-300 mt-0.5">Tanggal: {dateLabel}</p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 rounded-lg hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveActivity} className="p-5 space-y-3.5">
              {formError && (
                <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-700">
                  {formError}
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Jenis KPI Harian (1–7) *
                </label>
                <select
                  value={form.kpi_code}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      kpi_code: e.target.value as SalesDailyKpiCode,
                    }))
                  }
                  className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-[#0F1C2E]"
                >
                  {SALES_DAILY_KPIS.map((k) => (
                    <option key={k.code} value={k.code}>
                      #{k.order} {k.title} (Target: {k.target}/hari)
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-slate-500 mt-1">
                  {SALES_DAILY_KPI_MAP[form.kpi_code]?.description}
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Jumlah Aktivitas *
                  </label>
                  <input
                    type="number"
                    min={1}
                    step={1}
                    required
                    value={form.quantity}
                    onChange={(e) => setForm((f) => ({ ...f, quantity: e.target.value }))}
                    className="w-full h-10 px-3 rounded-xl border border-slate-300 text-xs font-bold text-[#0F1C2E]"
                  />
                  <p className="text-[10px] text-slate-500 mt-0.5">
                    Bisa input 1 per 1 atau sekaligus (misal 5 account).
                  </p>
                </div>

                {form.kpi_code === "FOLLOWUP_QUALIFIED" ? (
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Persentase Stage (%) *
                    </label>
                    <input
                      type="number"
                      min={50}
                      max={100}
                      step={5}
                      required
                      value={form.stage_percent}
                      onChange={(e) => setForm((f) => ({ ...f, stage_percent: e.target.value }))}
                      className="w-full h-10 px-3 rounded-xl border border-slate-300 text-xs font-bold text-[#0F1C2E]"
                    />
                  </div>
                ) : (
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Kontak PIC / No HP (Opsional)
                    </label>
                    <input
                      type="text"
                      value={form.pic_contact}
                      onChange={(e) => setForm((f) => ({ ...f, pic_contact: e.target.value }))}
                      placeholder="Contoh: Pak Budi - 0812xxx"
                      className="w-full h-10 px-3 rounded-xl border border-slate-300 text-xs text-[#0F1C2E]"
                    />
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Nama Perusahaan / Account *
                </label>
                <input
                  type="text"
                  required
                  value={form.account_name}
                  onChange={(e) => setForm((f) => ({ ...f, account_name: e.target.value }))}
                  placeholder="Contoh: PT Maju Jaya / 5 Perusahaan Kawasan Industri Cikarang"
                  className="w-full h-10 px-3 rounded-xl border border-slate-300 text-xs text-[#0F1C2E]"
                />
              </div>

              {form.kpi_code === "FOLLOWUP_QUALIFIED" && (
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Kontak PIC / No HP (Opsional)
                  </label>
                  <input
                    type="text"
                    value={form.pic_contact}
                    onChange={(e) => setForm((f) => ({ ...f, pic_contact: e.target.value }))}
                    placeholder="Contoh: Bu Sari - 0813xxx"
                    className="w-full h-10 px-3 rounded-xl border border-slate-300 text-xs text-[#0F1C2E]"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Catatan Singkat (Opsional)
                </label>
                <textarea
                  rows={2}
                  value={form.notes}
                  onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                  placeholder="Hasil komunikasi, jadwal follow up berikutnya, atau kebutuhan mesin..."
                  className="w-full p-3 rounded-xl border border-slate-300 text-xs text-[#0F1C2E]"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-xl bg-[#00A8E8] hover:bg-[#0090c7] text-white text-xs font-bold shadow-xs transition cursor-pointer disabled:opacity-60"
                >
                  {saving ? "Menyimpan..." : "Simpan Aktivitas"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
