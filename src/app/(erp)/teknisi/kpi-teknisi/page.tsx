"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Award,
  BarChart3,
  CheckCircle2,
  AlertTriangle,
  SlidersHorizontal,
  FileSpreadsheet,
  FileDown,
  Search,
  Trophy,
  Clock,
  Info,
  X,
  Eye,
  ShieldAlert,
  Loader2,
  Users,
  RotateCcw,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Truck,
} from "lucide-react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip,
  ReferenceLine,
  Cell,
} from "recharts";
import {
  DEFAULT_TECH_KPI_TARGETS,
  MONTH_OPTIONS,
  getKpiMonthName,
  type TechAnnualDetailResponse,
  type TechKpiGrade,
  type TechKpiResponse,
  type TechKpiRow,
} from "@/lib/tech-kpi";
import {
  exportTechAnnualReportExcel,
  exportTechAnnualReportPdf,
  exportTechKpiExcel,
  exportTechKpiPdf,
} from "@/lib/tech-kpi-export";

const GRADE_STYLES: Record<
  TechKpiGrade,
  { badge: string; bar: string; hex: string; label: string }
> = {
  A: {
    badge: "bg-emerald-100 text-emerald-800 border-emerald-200",
    bar: "bg-emerald-500",
    hex: "#10B981",
    label: "Sangat Baik",
  },
  B: {
    badge: "bg-sky-100 text-sky-800 border-sky-200",
    bar: "bg-[#00A8E8]",
    hex: "#00A8E8",
    label: "Baik",
  },
  C: {
    badge: "bg-amber-100 text-amber-800 border-amber-200",
    bar: "bg-amber-500",
    hex: "#F59E0B",
    label: "Cukup",
  },
  D: {
    badge: "bg-rose-100 text-rose-800 border-rose-200",
    bar: "bg-rose-500",
    hex: "#EF4444",
    label: "Perlu Pembinaan",
  },
};

function fmtScore(val: number): string {
  return val.toFixed(1).replace(".", ",");
}

function fmtNumber(val: number): string {
  return new Intl.NumberFormat("id-ID").format(val);
}

function getCurrentWibMonthYear() {
  const now = new Date(Date.now() + 7 * 60 * 60 * 1000);
  return {
    month: now.getUTCMonth() + 1,
    year: now.getUTCFullYear(),
  };
}

export default function TechKpiPage() {
  const initial = useMemo(() => getCurrentWibMonthYear(), []);
  const [month, setMonth] = useState<number | "ALL">(initial.month);
  const [year, setYear] = useState<number>(initial.year);
  const [branch, setBranch] = useState<string>("ALL");
  const [gradeFilter, setGradeFilter] = useState<"ALL" | TechKpiGrade>("ALL");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [annualTableView, setAnnualTableView] = useState<"summary" | "matrix">("summary");
  const [withdrawalsSort, setWithdrawalsSort] = useState<"none" | "desc" | "asc">("none");

  const [data, setData] = useState<TechKpiResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [forbidden, setForbidden] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>("");
  const [exportingExcel, setExportingExcel] = useState<boolean>(false);

  // Detail modal + Rapor 1 Tahun tab
  const [selectedRow, setSelectedRow] = useState<TechKpiRow | null>(null);
  const [detailTab, setDetailTab] = useState<"period" | "annual">("period");
  const [annualDetailCache, setAnnualDetailCache] = useState<
    Record<string, TechAnnualDetailResponse>
  >({});
  const [loadingAnnualDetail, setLoadingAnnualDetail] = useState<boolean>(false);
  const [annualDetailError, setAnnualDetailError] = useState<string>("");
  const [exportingAnnualReport, setExportingAnnualReport] = useState<boolean>(false);

  // Target & Weights modal
  const [showTargetModal, setShowTargetModal] = useState<boolean>(false);
  const [targetScopeMode, setTargetScopeMode] = useState<"DEFAULT" | "TECH">("DEFAULT");
  const [selectedTechIdForTarget, setSelectedTechIdForTarget] = useState<string>("");
  const [techPickerQuery, setTechPickerQuery] = useState<string>("");
  const [savingTargets, setSavingTargets] = useState<boolean>(false);
  const [resettingTarget, setResettingTarget] = useState<boolean>(false);
  const [targetError, setTargetError] = useState<string>("");
  const [targetSuccess, setTargetSuccess] = useState<string>("");
  const [targetForm, setTargetForm] = useState({
    target_pm_monthly: DEFAULT_TECH_KPI_TARGETS.target_pm_monthly,
    target_service_monthly: DEFAULT_TECH_KPI_TARGETS.target_service_monthly,
    max_repeat_cr_monthly: DEFAULT_TECH_KPI_TARGETS.max_repeat_cr_monthly,
    repeat_cr_window_days: DEFAULT_TECH_KPI_TARGETS.repeat_cr_window_days,
    weight_pm: DEFAULT_TECH_KPI_TARGETS.weight_pm,
    weight_service: DEFAULT_TECH_KPI_TARGETS.weight_service,
    weight_service_call: DEFAULT_TECH_KPI_TARGETS.weight_service_call,
    weight_attendance: DEFAULT_TECH_KPI_TARGETS.weight_attendance,
    weight_repeat_cr: DEFAULT_TECH_KPI_TARGETS.weight_repeat_cr,
  });

  const yearOptions = useMemo(() => {
    const cur = initial.year;
    return [cur - 2, cur - 1, cur, cur + 1];
  }, [initial.year]);

  const loadKpi = useCallback(async () => {
    setLoading(true);
    setErrorMsg("");
    setForbidden(false);
    try {
      const qs = new URLSearchParams({
        month: String(month),
        year: String(year),
        branch,
      });
      const res = await fetch(`/api/teknisi/kpi?${qs.toString()}`, {
        cache: "no-store",
      });
      if (res.status === 403 || res.status === 401) {
        setForbidden(true);
        setLoading(false);
        return;
      }
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json?.error || "Gagal memuat data KPI teknisi.");
      }
      setData(json as TechKpiResponse);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Terjadi kesalahan.");
    } finally {
      setLoading(false);
    }
  }, [month, year, branch]);

  useEffect(() => {
    loadKpi();
  }, [loadKpi]);

  const isAnnual = month === "ALL";

  const openDetailModal = (row: TechKpiRow, initialTab: "period" | "annual" = "period") => {
    setSelectedRow(row);
    setDetailTab(initialTab);
    setAnnualDetailError("");
  };

  // Muat Rapor 1 Tahun (Jan-Des) saat tab Rapor 1 Tahun dibuka pada modal detail
  useEffect(() => {
    if (!selectedRow || detailTab !== "annual") return;
    const cacheKey = `${selectedRow.technicianId}-${year}`;

    // Jika data sudah tersedia dari mode 1 Tahun Full, langsung gunakan tanpa fetch ulang
    if (selectedRow.monthlyBreakdown && selectedRow.monthlyBreakdown.length === 12) {
      if (!annualDetailCache[cacheKey]) {
        const totals = selectedRow.monthlyBreakdown.reduce(
          (acc, m) => ({
            pm: acc.pm + m.pm,
            service: acc.service + m.service,
            serviceCallDone: acc.serviceCallDone + m.serviceCallDone,
            serviceCallTotal: acc.serviceCallTotal + m.serviceCallTotal,
            repeatCr: acc.repeatCr + m.repeatCr,
            withdrawals: acc.withdrawals + (m.withdrawals || 0),
            attendanceDays: acc.attendanceDays + m.attendanceDays,
            onTimeDays: acc.onTimeDays + m.onTimeDays,
          }),
          {
            pm: 0,
            service: 0,
            serviceCallDone: 0,
            serviceCallTotal: 0,
            repeatCr: 0,
            withdrawals: 0,
            attendanceDays: 0,
            onTimeDays: 0,
          }
        );
        setAnnualDetailCache((prev) => ({
          ...prev,
          [cacheKey]: {
            year,
            technicianId: selectedRow.technicianId,
            name: selectedRow.name,
            branch: selectedRow.branch,
            hasCustomTarget: selectedRow.hasCustomTarget,
            appliedTarget: selectedRow.appliedTarget,
            activeMonthsCount: selectedRow.activeMonthsCount || 0,
            avgScore: selectedRow.totalScore,
            annualGrade: selectedRow.grade,
            annualGradeLabel: selectedRow.gradeLabel,
            totals,
            monthlyBreakdown: selectedRow.monthlyBreakdown!,
            withdrawalDetails: selectedRow.withdrawalDetails || [],
          },
        }));
      }
      return;
    }

    if (annualDetailCache[cacheKey]) return;

    let cancelled = false;
    setLoadingAnnualDetail(true);
    setAnnualDetailError("");
    fetch(
      `/api/teknisi/kpi?year=${year}&technician_id=${encodeURIComponent(
        selectedRow.technicianId
      )}&mode=annual_detail`,
      { cache: "no-store" }
    )
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) throw new Error(json?.error || "Gagal memuat rapor 1 tahun.");
        if (!cancelled) {
          setAnnualDetailCache((prev) => ({
            ...prev,
            [cacheKey]: json as TechAnnualDetailResponse,
          }));
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setAnnualDetailError(
            err instanceof Error ? err.message : "Gagal memuat rapor 1 tahun."
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingAnnualDetail(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedRow, detailTab, year, annualDetailCache]);

  const currentAnnualDetail = selectedRow
    ? annualDetailCache[`${selectedRow.technicianId}-${year}`] || null
    : null;

  const filteredRows = useMemo(() => {
    if (!data) return [];
    const q = searchQuery.trim().toLowerCase();
    const list = data.rows.filter((r) => {
      if (gradeFilter !== "ALL" && r.grade !== gradeFilter) return false;
      if (q) {
        const hitName = r.name.toLowerCase().includes(q);
        const hitBranch = r.branch.toLowerCase().includes(q);
        if (!hitName && !hitBranch) return false;
      }
      return true;
    });
    if (withdrawalsSort === "desc") {
      return [...list].sort((a, b) => {
        if (b.withdrawalsCount !== a.withdrawalsCount) {
          return b.withdrawalsCount - a.withdrawalsCount;
        }
        return a.rank - b.rank;
      });
    }
    if (withdrawalsSort === "asc") {
      return [...list].sort((a, b) => {
        if (a.withdrawalsCount !== b.withdrawalsCount) {
          return a.withdrawalsCount - b.withdrawalsCount;
        }
        return a.rank - b.rank;
      });
    }
    return list;
  }, [data, gradeFilter, searchQuery, withdrawalsSort]);

  const chartData = useMemo(() => {
    const limit = branch !== "ALL" ? 15 : 10;
    return filteredRows.slice(0, limit).map((r) => ({
      name: r.name.length > 20 ? `${r.name.slice(0, 19)}...` : r.name,
      fullName: r.name,
      branch: r.branch,
      score: r.totalScore,
      grade: r.grade,
      pm: `${r.actualPm}/${r.targetPm}`,
      service: `${r.actualService}/${r.targetService}`,
    }));
  }, [filteredRows, branch]);

  const applyTargetToForm = useCallback(
    (mode: "DEFAULT" | "TECH", techId: string) => {
      const def = data?.targets || DEFAULT_TECH_KPI_TARGETS;
      const custom =
        mode === "TECH" && techId
          ? data?.customTargetsMap?.[`TECH:${techId}`]
          : undefined;
      const src = custom || def;
      setTargetForm({
        target_pm_monthly: src.target_pm_monthly,
        target_service_monthly: src.target_service_monthly,
        max_repeat_cr_monthly: src.max_repeat_cr_monthly,
        repeat_cr_window_days: src.repeat_cr_window_days,
        weight_pm: src.weight_pm,
        weight_service: src.weight_service,
        weight_service_call: src.weight_service_call,
        weight_attendance: src.weight_attendance,
        weight_repeat_cr: src.weight_repeat_cr,
      });
    },
    [data]
  );

  const openTargetModal = (techRow?: TechKpiRow) => {
    setTargetError("");
    setTargetSuccess("");
    setTechPickerQuery("");
    if (techRow) {
      setTargetScopeMode("TECH");
      setSelectedTechIdForTarget(techRow.technicianId);
      applyTargetToForm("TECH", techRow.technicianId);
    } else {
      setTargetScopeMode("DEFAULT");
      setSelectedTechIdForTarget("");
      applyTargetToForm("DEFAULT", "");
    }
    setShowTargetModal(true);
  };

  const selectedTechForTarget = useMemo(() => {
    if (!data || !selectedTechIdForTarget) return null;
    return data.rows.find((r) => r.technicianId === selectedTechIdForTarget) || null;
  }, [data, selectedTechIdForTarget]);

  const pickerTechnicians = useMemo(() => {
    if (!data) return [];
    const q = techPickerQuery.trim().toLowerCase();
    const list = [...data.rows].sort((a, b) => a.name.localeCompare(b.name, "id"));
    if (!q) return list;
    return list.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        r.branch.toLowerCase().includes(q)
    );
  }, [data, techPickerQuery]);

  const selectedTechHasCustom = Boolean(
    targetScopeMode === "TECH" &&
      selectedTechIdForTarget &&
      data?.customTargetsMap?.[`TECH:${selectedTechIdForTarget}`]
  );

  const totalWeight =
    Number(targetForm.weight_pm || 0) +
    Number(targetForm.weight_service || 0) +
    Number(targetForm.weight_service_call || 0) +
    Number(targetForm.weight_attendance || 0) +
    Number(targetForm.weight_repeat_cr || 0);

  const handleSaveTargets = async (e: React.FormEvent) => {
    e.preventDefault();
    if (targetScopeMode === "TECH" && !selectedTechIdForTarget) {
      setTargetError("Pilih teknisi terlebih dahulu untuk target khusus.");
      return;
    }
    if (totalWeight !== 100) {
      setTargetError("Total bobot harus tepat 100% sebelum disimpan.");
      return;
    }
    setSavingTargets(true);
    setTargetError("");
    setTargetSuccess("");
    try {
      const scope_key =
        targetScopeMode === "TECH" ? `TECH:${selectedTechIdForTarget}` : "DEFAULT";
      const res = await fetch("/api/teknisi/kpi/targets", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scope_key, ...targetForm }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json?.error || "Gagal menyimpan target KPI.");
      }
      setTargetSuccess(
        targetScopeMode === "TECH" && selectedTechForTarget
          ? `Target khusus untuk ${selectedTechForTarget.name} berhasil disimpan.`
          : "Target & bobot default global berhasil diperbarui."
      );
      await loadKpi();
      setTimeout(() => {
        setShowTargetModal(false);
      }, 650);
    } catch (err) {
      setTargetError(err instanceof Error ? err.message : "Gagal menyimpan.");
    } finally {
      setSavingTargets(false);
    }
  };

  const handleResetTechTarget = async () => {
    if (targetScopeMode !== "TECH" || !selectedTechIdForTarget) return;
    setResettingTarget(true);
    setTargetError("");
    setTargetSuccess("");
    try {
      const scopeKey = `TECH:${selectedTechIdForTarget}`;
      const res = await fetch(
        `/api/teknisi/kpi/targets?scope_key=${encodeURIComponent(scopeKey)}`,
        { method: "DELETE" }
      );
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json?.error || "Gagal mereset target teknisi.");
      }
      setTargetSuccess(
        selectedTechForTarget
          ? `Target ${selectedTechForTarget.name} berhasil dikembalikan ke Default Global.`
          : "Target teknisi berhasil dikembalikan ke Default Global."
      );
      await loadKpi();
      applyTargetToForm("DEFAULT", "");
      setTimeout(() => {
        setShowTargetModal(false);
      }, 650);
    } catch (err) {
      setTargetError(err instanceof Error ? err.message : "Gagal mereset target.");
    } finally {
      setResettingTarget(false);
    }
  };

  const activeBranchLabel =
    branch === "ALL"
      ? data && data.allowedBranches.length === 1
        ? data.allowedBranches[0]
        : "Semua Cabang"
      : branch;

  const handleExportExcel = async () => {
    if (!data || filteredRows.length === 0) return;
    setExportingExcel(true);
    try {
      await exportTechKpiExcel({
        month,
        year,
        branchLabel: activeBranchLabel,
        targets: data.targets,
        rows: filteredRows,
        avgScore: data.summary.avgScore,
      });
    } finally {
      setExportingExcel(false);
    }
  };

  const handleExportPdf = () => {
    if (!data || filteredRows.length === 0) return;
    exportTechKpiPdf({
      month,
      year,
      branchLabel: activeBranchLabel,
      targets: data.targets,
      rows: filteredRows,
      avgScore: data.summary.avgScore,
    });
  };

  if (forbidden) {
    return (
      <div className="p-6 max-w-2xl mx-auto">
        <div className="bg-white border border-rose-200 rounded-2xl p-6 text-center shadow-sm">
          <ShieldAlert className="w-10 h-10 text-rose-500 mx-auto mb-3" />
          <h2 className="text-lg font-bold text-[#0F1C2E]">Akses Terbatas</h2>
          <p className="text-sm text-slate-600 mt-1">
            Halaman KPI Performa Teknisi hanya tersedia untuk Admin, Manager Teknisi, Kepala Teknisi, dan Kepala Regional.
          </p>
        </div>
      </div>
    );
  }

  const targets = data?.targets || DEFAULT_TECH_KPI_TARGETS;

  return (
    <div className="p-4 sm:p-6 space-y-5 bg-[#F5F7FA] min-h-screen">
      {/* Header */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-[#0F1C2E] text-white flex items-center justify-center shrink-0">
            <Award className="w-5 h-5 text-[#00A8E8]" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-[#0F1C2E] tracking-tight">
              KPI Performa Teknisi
            </h1>
            <p className="text-sm text-slate-600 mt-0.5">
              Penilaian objektif performa teknisi berdasarkan realisasi PM, Service Sewa, Service Call, dan Kehadiran.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {data?.canEditTargets && (
            <button
              type="button"
              onClick={() => openTargetModal()}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#0F1C2E] text-white text-xs font-semibold hover:bg-[#1a2d47] transition-colors shadow-sm"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-[#00A8E8]" />
              Atur Target &amp; Bobot
            </button>
          )}
          <button
            type="button"
            onClick={handleExportExcel}
            disabled={loading || exportingExcel || filteredRows.length === 0}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 disabled:opacity-50 transition-colors shadow-sm"
          >
            {exportingExcel ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <FileSpreadsheet className="w-3.5 h-3.5" />
            )}
            Export Excel (.xlsx)
          </button>
          <button
            type="button"
            onClick={handleExportPdf}
            disabled={loading || filteredRows.length === 0}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white border border-slate-300 text-[#0F1C2E] text-xs font-semibold hover:bg-slate-50 disabled:opacity-50 transition-colors"
          >
            <FileDown className="w-3.5 h-3.5 text-[#00A8E8]" />
            Export PDF
          </button>
        </div>
      </div>

      {/* 4 Summary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
              Rata-rata Skor KPI Tim
            </span>
            <BarChart3 className="w-4 h-4 text-[#00A8E8]" />
          </div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="text-2xl font-bold text-[#0F1C2E]">
              {data ? fmtScore(data.summary.avgScore) : "-"}
            </span>
            <span className="text-xs font-medium text-slate-500">/ 100</span>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            {data ? `${data.summary.totalTechnicians} teknisi aktif` : "Memuat data..."} (
            {isAnnual ? `Tahun ${year} (Jan-Des)` : `${getKpiMonthName(month)} ${year}`})
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
              {isAnnual ? `Top Performer Tahun ${year}` : "Top Performer Bulan Ini"}
            </span>
            <Trophy className="w-4 h-4 text-amber-500" />
          </div>
          <div className="mt-2">
            <p className="text-base font-bold text-[#0F1C2E] truncate">
              {data?.summary.topPerformer?.name || "-"}
            </p>
            <div className="flex items-center gap-2 mt-1">
              {data?.summary.topPerformer ? (
                <>
                  <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-medium">
                    {data.summary.topPerformer.branch}
                  </span>
                  <span className="text-xs font-bold text-emerald-700">
                    Skor {fmtScore(data.summary.topPerformer.score)}
                  </span>
                </>
              ) : (
                <span className="text-xs text-slate-400">Belum ada data</span>
              )}
            </div>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
              Mencapai Target (&gt;= 70)
            </span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-emerald-700">
              {data ? data.summary.achievedTargetCount : "-"}
            </span>
            <span className="text-xs text-slate-500">teknisi</span>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            {data && data.summary.totalTechnicians > 0
              ? `${Math.round((data.summary.achievedTargetCount / data.summary.totalTechnicians) * 100)}% dari total tim (Grade A & B)`
              : "Grade A & B"}
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
              Perlu Pembinaan (&lt; 55)
            </span>
            <AlertTriangle className="w-4 h-4 text-rose-500" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-rose-600">
              {data ? data.summary.needsCoachingCount : "-"}
            </span>
            <span className="text-xs text-slate-500">teknisi</span>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Prioritas evaluasi 1-on-1 (Grade D)
          </p>
        </div>
      </div>

      {/* Active Target & Weight Strip */}
      <div className="bg-[#0F1C2E] text-white rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
          <span className="font-semibold text-[#00A8E8] uppercase tracking-wider text-[11px]">
            Parameter Aktif:
          </span>
          <span>
            PM: <strong>{targets.target_pm_monthly}/bln</strong> ({targets.weight_pm}%)
          </span>
          <span>
            Service Sewa: <strong>{targets.target_service_monthly}/bln</strong> ({targets.weight_service}%)
          </span>
          <span>
            Service Call: <strong>{targets.weight_service_call}%</strong>
          </span>
          <span>
            Kehadiran Tepat Waktu: <strong>{targets.weight_attendance}%</strong>
          </span>
          <span>
            CR Berulang: <strong>maks {targets.max_repeat_cr_monthly}x / {targets.repeat_cr_window_days} hr</strong> ({targets.weight_repeat_cr}%)
          </span>
        </div>
        {targets.updated_by && (
          <span className="text-[11px] text-slate-300">
            Diperbarui oleh {targets.updated_by}
          </span>
        )}
      </div>

      {/* Filter Bar */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-sm">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 uppercase mb-1">
              Bulan
            </label>
            <select
              value={String(month)}
              onChange={(e) => {
                const v = e.target.value;
                setMonth(v === "ALL" ? "ALL" : Number(v));
              }}
              className="w-full h-9 px-3 rounded-xl border border-slate-300 text-sm text-[#0F1C2E] bg-white focus:outline-none focus:ring-2 focus:ring-[#00A8E8]"
            >
              <option value="ALL">Semua Bulan (1 Tahun Full)</option>
              {MONTH_OPTIONS.map((m) => (
                <option key={m.value} value={String(m.value)}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-500 uppercase mb-1">
              Tahun
            </label>
            <select
              value={year}
              onChange={(e) => setYear(Number(e.target.value))}
              className="w-full h-9 px-3 rounded-xl border border-slate-300 text-sm text-[#0F1C2E] bg-white focus:outline-none focus:ring-2 focus:ring-[#00A8E8]"
            >
              {yearOptions.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-500 uppercase mb-1">
              Cabang
            </label>
            <select
              value={branch}
              onChange={(e) => setBranch(e.target.value)}
              disabled={(data?.allowedBranches.length ?? 0) <= 1}
              className="w-full h-9 px-3 rounded-xl border border-slate-300 text-sm text-[#0F1C2E] bg-white disabled:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-[#00A8E8]"
            >
              {(data?.allowedBranches.length ?? 0) > 1 && (
                <option value="ALL">Semua Cabang ({data?.allowedBranches.length})</option>
              )}
              {(data?.allowedBranches || []).map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-500 uppercase mb-1">
              Grade
            </label>
            <select
              value={gradeFilter}
              onChange={(e) => setGradeFilter(e.target.value as "ALL" | TechKpiGrade)}
              className="w-full h-9 px-3 rounded-xl border border-slate-300 text-sm text-[#0F1C2E] bg-white focus:outline-none focus:ring-2 focus:ring-[#00A8E8]"
            >
              <option value="ALL">Semua Grade</option>
              <option value="A">Grade A (&gt;= 85)</option>
              <option value="B">Grade B (70 - 84,9)</option>
              <option value="C">Grade C (55 - 69,9)</option>
              <option value="D">Grade D (&lt; 55)</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-500 uppercase mb-1">
              Cari Teknisi
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari nama teknisi..."
                className="w-full h-9 pl-9 pr-3 rounded-xl border border-slate-300 text-sm text-[#0F1C2E] focus:outline-none focus:ring-2 focus:ring-[#00A8E8]"
              />
            </div>
          </div>
        </div>
      </div>

      {errorMsg && (
        <div className="bg-rose-50 border border-rose-200 text-rose-700 rounded-xl px-4 py-3 text-sm">
          {errorMsg}
        </div>
      )}

      {/* Horizontal Bar Chart (Recharts) */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-4">
          <div>
            <h2 className="text-base font-bold text-[#0F1C2E]">
              Grafik Skor KPI {branch !== "ALL" ? `Cabang ${branch}` : "Top 10 Teknisi"}
            </h2>
            <p className="text-xs text-slate-500">
              Garis putus-putus menunjukkan batas target Baik (70) dan Sangat Baik (85).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-[11px]">
            {(["A", "B", "C", "D"] as TechKpiGrade[]).map((g) => (
              <span key={g} className="inline-flex items-center gap-1.5 text-slate-600">
                <span
                  className="w-2.5 h-2.5 rounded-sm inline-block"
                  style={{ backgroundColor: GRADE_STYLES[g].hex }}
                />
                Grade {g}
              </span>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="h-64 flex items-center justify-center text-slate-400 text-sm gap-2">
            <Loader2 className="w-4 h-4 animate-spin" />
            Menghitung KPI teknisi...
          </div>
        ) : chartData.length === 0 ? (
          <div className="h-48 flex flex-col items-center justify-center text-slate-400 text-sm">
            <Users className="w-8 h-8 mb-2 opacity-40" />
            Belum ada data teknisi untuk filter yang dipilih.
          </div>
        ) : (
          <div style={{ height: Math.max(250, chartData.length * 36 + 50) }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={chartData}
                layout="vertical"
                margin={{ top: 24, right: 28, left: 10, bottom: 8 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
                <XAxis
                  type="number"
                  domain={[0, 100]}
                  tick={{ fontSize: 11, fill: "#64748B" }}
                  tickCount={6}
                />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={145}
                  tick={{ fontSize: 11, fill: "#0F1C2E", fontWeight: 600 }}
                />
                <RechartsTooltip
                  cursor={{ fill: "#F1F5F9" }}
                  content={({ active, payload }) => {
                    if (!active || !payload || !payload.length) return null;
                    const item = payload[0].payload as (typeof chartData)[number];
                    return (
                      <div className="bg-white border border-slate-200 rounded-xl shadow-lg p-3 text-xs">
                        <p className="font-bold text-[#0F1C2E]">{item.fullName}</p>
                        <p className="text-slate-500 mb-1.5">Cabang {item.branch}</p>
                        <p className="font-semibold text-[#0F1C2E]">
                          Skor KPI: <span className="text-[#00A8E8]">{fmtScore(item.score)} / 100</span> (Grade {item.grade})
                        </p>
                        <p className="text-slate-600 mt-0.5">
                          PM: {item.pm} | Service: {item.service}
                        </p>
                      </div>
                    );
                  }}
                />
                <ReferenceLine
                  x={70}
                  stroke="#00A8E8"
                  strokeDasharray="4 4"
                  label={{
                    value: "Target 70",
                    position: "top",
                    fill: "#00A8E8",
                    fontSize: 10,
                    fontWeight: 600,
                  }}
                />
                <ReferenceLine
                  x={85}
                  stroke="#10B981"
                  strokeDasharray="4 4"
                  label={{
                    value: "85 (A)",
                    position: "top",
                    fill: "#10B981",
                    fontSize: 10,
                    fontWeight: 600,
                  }}
                />
                <Bar dataKey="score" radius={[0, 6, 6, 0]} barSize={22}>
                  {chartData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={GRADE_STYLES[entry.grade].hex} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* Ranking Table / Matriks 12 Bulan */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[#0F1C2E]">
              {isAnnual
                ? annualTableView === "matrix"
                  ? `Matriks Skor KPI 12 Bulan (Jan-Des ${year})`
                  : `Ringkasan KPI Tahunan (${year})`
                : "Ranking KPI Per Teknisi"}
            </h2>
            {isAnnual && (
              <p className="text-[11px] text-slate-500 mt-0.5">
                Rata-rata skor tahunan dihitung dari bulan-bulan yang memiliki aktivitas agar bulan mendatang tidak menurunkan skor.
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {isAnnual && (
              <div className="inline-flex rounded-xl bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => setAnnualTableView("summary")}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    annualTableView === "summary"
                      ? "bg-[#0F1C2E] text-white shadow-xs"
                      : "text-slate-600 hover:text-[#0F1C2E]"
                  }`}
                >
                  Ringkasan Tahunan
                </button>
                <button
                  type="button"
                  onClick={() => setAnnualTableView("matrix")}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    annualTableView === "matrix"
                      ? "bg-[#0F1C2E] text-white shadow-xs"
                      : "text-slate-600 hover:text-[#0F1C2E]"
                  }`}
                >
                  Matriks 12 Bulan (Jan-Des)
                </button>
              </div>
            )}
            <span className="text-xs font-medium text-slate-500">
              Menampilkan {filteredRows.length} teknisi
            </span>
          </div>
        </div>

        {isAnnual && annualTableView === "matrix" ? (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-[#0F1C2E] text-white text-[11px] uppercase tracking-wider">
                <tr>
                  <th className="px-3 py-3 text-center w-12 sticky left-0 bg-[#0F1C2E] z-10">
                    Rank
                  </th>
                  <th className="px-3 py-3 min-w-[180px] sticky left-12 bg-[#0F1C2E] z-10">
                    Nama Teknisi &amp; Cabang
                  </th>
                  {MONTH_OPTIONS.map((m) => (
                    <th key={m.value} className="px-2 py-3 text-center min-w-[54px]">
                      {m.short}
                    </th>
                  ))}
                  <th className="px-3 py-3 text-center min-w-[74px]">Rata-rata</th>
                  <th className="px-3 py-3 text-center min-w-[60px]">Grade</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan={16} className="px-4 py-12 text-center text-slate-400">
                      <Loader2 className="w-5 h-5 animate-spin inline-block mr-2" />
                      Memuat matriks 12 bulan...
                    </td>
                  </tr>
                ) : filteredRows.length === 0 ? (
                  <tr>
                    <td colSpan={16} className="px-4 py-12 text-center text-slate-400">
                      Tidak ada teknisi yang sesuai dengan filter.
                    </td>
                  </tr>
                ) : (
                  filteredRows.map((row) => {
                    const gradeStyle = GRADE_STYLES[row.grade];
                    const mb = row.monthlyBreakdown || [];
                    return (
                      <tr
                        key={row.technicianId}
                        onClick={() => openDetailModal(row, "annual")}
                        className="hover:bg-sky-50/40 cursor-pointer transition-colors"
                      >
                        <td className="px-3 py-2.5 text-center font-bold text-slate-600 sticky left-0 bg-white">
                          #{row.rank}
                        </td>
                        <td className="px-3 py-2.5 sticky left-12 bg-white border-r border-slate-100">
                          <div className="flex items-center gap-1.5">
                            <span className="font-semibold text-[#0F1C2E] truncate max-w-[140px]">
                              {row.name}
                            </span>
                            {row.hasCustomTarget && (
                              <span className="px-1 py-0.5 rounded bg-sky-100 text-sky-800 text-[9px] font-bold">
                                Custom
                              </span>
                            )}
                          </div>
                          <span className="text-[10px] text-slate-500">{row.branch}</span>
                        </td>
                        {MONTH_OPTIONS.map((m) => {
                          const item = mb.find((x) => x.month === m.value);
                          if (!item || !item.hasActivity) {
                            return (
                              <td
                                key={m.value}
                                className="px-2 py-2.5 text-center text-slate-300"
                              >
                                -
                              </td>
                            );
                          }
                          const cellCls =
                            item.grade === "A"
                              ? "bg-emerald-50 text-emerald-800 font-bold"
                              : item.grade === "B"
                                ? "bg-sky-50 text-sky-800 font-bold"
                                : item.grade === "C"
                                  ? "bg-amber-50 text-amber-800 font-semibold"
                                  : "bg-rose-50 text-rose-800 font-semibold";
                          return (
                            <td
                              key={m.value}
                              title={`${m.label} ${year}: Skor ${fmtScore(item.score)} (PM: ${item.pm}, Service: ${item.service}, CR Ulang: ${item.repeatCr})`}
                              className={`px-2 py-2.5 text-center tabular-nums ${cellCls}`}
                            >
                              {fmtScore(item.score)}
                            </td>
                          );
                        })}
                        <td className="px-3 py-2.5 text-center font-extrabold text-[#0F1C2E] bg-slate-50/70">
                          {fmtScore(row.totalScore)}
                        </td>
                        <td className="px-3 py-2.5 text-center bg-slate-50/70">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold border ${gradeStyle.badge}`}
                          >
                            {row.grade}
                          </span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-[#0F1C2E] text-white text-xs uppercase tracking-wider">
              <tr>
                <th className="px-4 py-3 text-center w-16">Rank</th>
                <th className="px-4 py-3">Nama Teknisi &amp; Cabang</th>
                <th className="px-4 py-3 text-center">Laporan PM</th>
                <th className="px-4 py-3 text-center">Laporan Service</th>
                <th className="px-4 py-3 text-center">Service Call Selesai</th>
                <th className="px-4 py-3 text-center">
                  <button
                    type="button"
                    onClick={() =>
                      setWithdrawalsSort((prev) =>
                        prev === "none" ? "desc" : prev === "desc" ? "asc" : "none"
                      )
                    }
                    className="inline-flex items-center gap-1 hover:text-[#00A8E8] transition-colors cursor-pointer uppercase"
                    title="Urutkan berdasarkan jumlah Tarik Mesin"
                  >
                    Tarik Mesin
                    {withdrawalsSort === "desc" ? (
                      <ArrowDown className="w-3.5 h-3.5 text-[#00A8E8]" />
                    ) : withdrawalsSort === "asc" ? (
                      <ArrowUp className="w-3.5 h-3.5 text-[#00A8E8]" />
                    ) : (
                      <ArrowUpDown className="w-3.5 h-3.5 opacity-60" />
                    )}
                  </button>
                </th>
                <th className="px-4 py-3 text-center">CR Berulang</th>
                <th className="px-4 py-3 text-center">Rata-rata Durasi</th>
                <th className="px-4 py-3 text-center">Kehadiran</th>
                <th className="px-4 py-3 w-40">Skor KPI</th>
                <th className="px-4 py-3 text-center">Grade</th>
                <th className="px-4 py-3 text-center w-24">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={12} className="px-4 py-12 text-center text-slate-400">
                    <Loader2 className="w-5 h-5 animate-spin inline-block mr-2" />
                    Memuat ranking KPI teknisi...
                  </td>
                </tr>
              ) : filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={12} className="px-4 py-12 text-center text-slate-400">
                    Tidak ada teknisi yang sesuai dengan filter.
                  </td>
                </tr>
              ) : (
                filteredRows.map((row) => {
                  const gradeStyle = GRADE_STYLES[row.grade];
                  return (
                    <tr
                      key={row.technicianId}
                      onClick={() => openDetailModal(row, "period")}
                      className="hover:bg-sky-50/40 cursor-pointer transition-colors"
                    >
                      <td className="px-4 py-3 text-center">
                        {row.rank === 1 ? (
                          <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-amber-100 text-amber-700 font-bold text-xs border border-amber-300">
                            #1
                          </span>
                        ) : row.rank === 2 ? (
                          <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-slate-200 text-slate-700 font-bold text-xs border border-slate-300">
                            #2
                          </span>
                        ) : row.rank === 3 ? (
                          <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-orange-100 text-orange-800 font-bold text-xs border border-orange-300">
                            #3
                          </span>
                        ) : (
                          <span className="text-xs font-semibold text-slate-500">
                            {row.rank}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <p className="font-semibold text-[#0F1C2E]">{row.name}</p>
                          {row.hasCustomTarget && (
                            <span className="px-1.5 py-0.5 rounded-md bg-sky-100 text-sky-800 border border-sky-200 text-[10px] font-bold">
                              Custom
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500">{row.branch}</p>
                      </td>
                      <td className="px-4 py-3 text-center">
                        <div className="inline-flex items-center gap-1">
                          <span className="font-semibold text-[#0F1C2E]">
                            {row.actualPm}
                          </span>
                          <span className="text-xs text-slate-400">/ {row.targetPm}</span>
                        </div>
                        {row.pmTotalCopy > 0 && (
                          <p className="text-[11px] text-slate-500">
                            {fmtNumber(row.pmTotalCopy)} copy
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <span className="font-semibold text-[#0F1C2E]">
                          {row.actualService}
                        </span>
                        <span className="text-xs text-slate-400"> / {row.targetService}</span>
                      </td>
                      <td className="px-4 py-3 text-center">
                        <span className="font-semibold text-[#0F1C2E]">
                          {row.completedCalls}
                        </span>
                        <span className="text-xs text-slate-400"> / {row.totalCalls}</span>
                        <p className="text-[11px] text-slate-500">
                          {Math.round(row.scoreCall)}%
                        </p>
                      </td>
                      <td className="px-4 py-3 text-center">
                        {row.withdrawalsCount > 0 ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-sky-100 text-[#0F1C2E] border border-sky-200 whitespace-nowrap">
                            {row.withdrawalsCount} unit
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-slate-100 text-slate-500">
                            0
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-center">
                        {row.repeatCrCount === 0 ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200 whitespace-nowrap">
                            0x (Tuntas)
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-rose-100 text-rose-800 border border-rose-200 whitespace-nowrap">
                            {row.repeatCrCount}x Berulang
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-center text-xs text-slate-700">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5 text-slate-400" />
                          {row.avgDurationLabel}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-center">
                        {row.hasAttendanceData ? (
                          <div>
                            <span className="font-semibold text-[#0F1C2E] text-xs">
                              {row.onTimeDays}/{row.attendanceDays} hr
                            </span>
                            <p className="text-[11px] text-slate-500">
                              {Math.round(row.scoreAttendance)}% tepat waktu
                            </p>
                          </div>
                        ) : (
                          <span
                            title="Belum ada data absensi harian pada bulan ini sehingga skor kehadiran dihitung 0."
                            className="inline-flex items-center gap-1 text-xs text-slate-400 cursor-help"
                          >
                            - <Info className="w-3.5 h-3.5" />
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-between mb-1">
                          <span className="font-bold text-[#0F1C2E]">
                            {fmtScore(row.totalScore)}
                          </span>
                          <span className="text-[10px] text-slate-400">/ 100</span>
                        </div>
                        <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full ${gradeStyle.bar}`}
                            style={{ width: `${Math.min(100, row.totalScore)}%` }}
                          />
                        </div>
                      </td>
                      <td className="px-4 py-3 text-center">
                        <span
                          className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold border ${gradeStyle.badge}`}
                        >
                          {row.grade}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-center">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openDetailModal(row, "period");
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-[#0F1C2E] hover:text-white text-[#0F1C2E] text-xs font-semibold transition-colors"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            Detail
                          </button>
                          {data?.canEditTargets && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openTargetModal(row);
                              }}
                              title={`Atur target khusus untuk ${row.name}`}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-sky-50 hover:bg-[#00A8E8] hover:text-white text-sky-800 border border-sky-200 text-xs font-semibold transition-colors whitespace-nowrap"
                            >
                              <SlidersHorizontal className="w-3 h-3" />
                              Atur Target
                            </button>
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
        )}
      </div>

      {/* Modal Detail KPI per Teknisi (2 Tab: Periode Aktif & Rapor 1 Tahun) */}
      {selectedRow && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setSelectedRow(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-3xl w-full shadow-2xl border border-slate-200 overflow-hidden max-h-[92vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-[#0F1C2E] text-white px-5 py-4 flex items-center justify-between">
              <div>
                <p className="text-[11px] text-[#00A8E8] font-semibold uppercase tracking-wider">
                  Rincian Evaluasi KPI ({isAnnual ? `Tahun ${year}` : `${getKpiMonthName(month)} ${year}`})
                </p>
                <h3 className="text-lg font-bold mt-0.5">
                  {selectedRow.name} ({selectedRow.branch})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedRow(null)}
                className="p-1.5 rounded-lg hover:bg-white/10 text-slate-300"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* 2 Tabs */}
            <div className="px-5 pt-3 bg-slate-50 border-b border-slate-200 flex items-center gap-2">
              <button
                type="button"
                onClick={() => setDetailTab("period")}
                className={`px-4 py-2 text-xs font-bold rounded-t-xl border-b-2 transition-colors ${
                  detailTab === "period"
                    ? "border-[#00A8E8] text-[#0F1C2E] bg-white"
                    : "border-transparent text-slate-500 hover:text-[#0F1C2E]"
                }`}
              >
                Rincian Periode Aktif
              </button>
              <button
                type="button"
                onClick={() => setDetailTab("annual")}
                className={`px-4 py-2 text-xs font-bold rounded-t-xl border-b-2 transition-colors ${
                  detailTab === "annual"
                    ? "border-[#00A8E8] text-[#0F1C2E] bg-white"
                    : "border-transparent text-slate-500 hover:text-[#0F1C2E]"
                }`}
              >
                Rapor 1 Tahun (Jan-Des {year})
              </button>
            </div>

            {detailTab === "annual" ? (
              <div className="p-5 overflow-y-auto space-y-4">
                {loadingAnnualDetail ? (
                  <div className="py-14 flex items-center justify-center text-slate-500 text-sm gap-2">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Memuat rapor 12 bulan {selectedRow.name}...
                  </div>
                ) : annualDetailError ? (
                  <div className="rounded-xl bg-rose-50 border border-rose-200 p-4 text-xs text-rose-700">
                    {annualDetailError}
                  </div>
                ) : currentAnnualDetail ? (
                  <>
                    {/* Header Ringkasan & Tombol Export Rapor */}
                    <div className="flex flex-wrap items-center justify-between gap-3 bg-[#F5F7FA] rounded-xl p-4 border border-slate-200/80">
                      <div>
                        <p className="text-xs text-slate-500">
                          Rata-rata Skor Tahun {year} ({currentAnnualDetail.activeMonthsCount} bulan aktif)
                        </p>
                        <div className="flex items-baseline gap-2 mt-1">
                          <span className="text-3xl font-extrabold text-[#0F1C2E]">
                            {fmtScore(currentAnnualDetail.avgScore)}
                          </span>
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-xs font-bold border ${
                              GRADE_STYLES[currentAnnualDetail.annualGrade].badge
                            }`}
                          >
                            Grade {currentAnnualDetail.annualGrade} ({currentAnnualDetail.annualGradeLabel})
                          </span>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={exportingAnnualReport}
                          onClick={async () => {
                            setExportingAnnualReport(true);
                            try {
                              await exportTechAnnualReportExcel(currentAnnualDetail);
                            } finally {
                              setExportingAnnualReport(false);
                            }
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50"
                        >
                          <FileSpreadsheet className="w-3.5 h-3.5" />
                          Export Rapor (.xlsx)
                        </button>
                        <button
                          type="button"
                          onClick={() => exportTechAnnualReportPdf(currentAnnualDetail)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#0F1C2E] hover:bg-[#1a2d47] text-white text-xs font-semibold"
                        >
                          <FileDown className="w-3.5 h-3.5 text-[#00A8E8]" />
                          Cetak Rapor PDF
                        </button>
                      </div>
                    </div>

                    {/* Grafik Tren 12 Bulan */}
                    <div className="rounded-xl border border-slate-200 p-4 bg-white">
                      <h4 className="text-xs font-bold text-[#0F1C2E] uppercase tracking-wider mb-3">
                        Tren Skor KPI 12 Bulan (Jan-Des {year})
                      </h4>
                      <div className="h-52">
                        <ResponsiveContainer width="100%" height="100%">
                          <AreaChart
                            data={currentAnnualDetail.monthlyBreakdown.map((m) => ({
                              label: m.label,
                              score: m.hasActivity ? m.score : null,
                              pm: m.pm,
                              service: m.service,
                              repeatCr: m.repeatCr,
                            }))}
                            margin={{ top: 18, right: 20, left: -12, bottom: 0 }}
                          >
                            <defs>
                              <linearGradient id="kpiTrendGrad" x1="0" y1="0" x2="0" y2="1">
                                <stop offset="5%" stopColor="#00A8E8" stopOpacity={0.35} />
                                <stop offset="95%" stopColor="#00A8E8" stopOpacity={0.02} />
                              </linearGradient>
                            </defs>
                            <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                            <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#475569" }} />
                            <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: "#64748B" }} />
                            <RechartsTooltip
                              content={({ active, payload }) => {
                                if (!active || !payload || !payload.length) return null;
                                const p = payload[0].payload as {
                                  label: string;
                                  score: number | null;
                                  pm: number;
                                  service: number;
                                  repeatCr: number;
                                };
                                return (
                                  <div className="bg-white border border-slate-200 rounded-xl shadow-md p-2.5 text-xs">
                                    <p className="font-bold text-[#0F1C2E]">{p.label} {year}</p>
                                    <p className="text-[#00A8E8] font-bold">
                                      Skor: {p.score !== null ? fmtScore(p.score) : "-"}
                                    </p>
                                    <p className="text-slate-600 text-[11px]">
                                      PM: {p.pm} | Service: {p.service} | CR Ulang: {p.repeatCr}x
                                    </p>
                                  </div>
                                );
                              }}
                            />
                            <ReferenceLine
                              y={70}
                              stroke="#00A8E8"
                              strokeDasharray="4 4"
                              label={{ value: "70", position: "right", fill: "#00A8E8", fontSize: 10 }}
                            />
                            <ReferenceLine
                              y={85}
                              stroke="#10B981"
                              strokeDasharray="4 4"
                              label={{ value: "85", position: "right", fill: "#10B981", fontSize: 10 }}
                            />
                            <Area
                              type="monotone"
                              dataKey="score"
                              stroke="#00A8E8"
                              strokeWidth={2.5}
                              fill="url(#kpiTrendGrad)"
                              connectNulls
                              dot={{ r: 4, fill: "#0F1C2E", stroke: "#00A8E8", strokeWidth: 2 }}
                            />
                          </AreaChart>
                        </ResponsiveContainer>
                      </div>
                    </div>

                    {/* Tabel Rincian 12 Bulan */}
                    <div className="rounded-xl border border-slate-200 overflow-x-auto">
                      <table className="w-full text-xs text-left">
                        <thead className="bg-[#0F1C2E] text-white text-[11px] uppercase">
                          <tr>
                            <th className="px-3 py-2.5">Bulan</th>
                            <th className="px-3 py-2.5 text-center">PM</th>
                            <th className="px-3 py-2.5 text-center">Service (CR)</th>
                            <th className="px-3 py-2.5 text-center">Service Call</th>
                            <th className="px-3 py-2.5 text-center">Tarik Mesin</th>
                            <th className="px-3 py-2.5 text-center">CR Berulang</th>
                            <th className="px-3 py-2.5 text-center">Kehadiran</th>
                            <th className="px-3 py-2.5 text-center">Skor KPI</th>
                            <th className="px-3 py-2.5 text-center">Grade</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {currentAnnualDetail.monthlyBreakdown.map((m) => (
                            <tr
                              key={m.month}
                              className={m.hasActivity ? "bg-white" : "bg-slate-50/50 text-slate-400"}
                            >
                              <td className="px-3 py-2 font-semibold text-[#0F1C2E]">
                                {getKpiMonthName(m.month)}
                              </td>
                              <td className="px-3 py-2 text-center">{m.pm}</td>
                              <td className="px-3 py-2 text-center">{m.service}</td>
                              <td className="px-3 py-2 text-center">
                                {m.serviceCallDone}/{m.serviceCallTotal}
                              </td>
                              <td className="px-3 py-2 text-center">
                                {m.withdrawals > 0 ? (
                                  <span className="font-bold text-[#0F1C2E]">
                                    {m.withdrawals}
                                  </span>
                                ) : (
                                  "0"
                                )}
                              </td>
                              <td className="px-3 py-2 text-center">
                                {m.repeatCr > 0 ? (
                                  <span className="text-rose-700 font-bold">{m.repeatCr}x</span>
                                ) : (
                                  "0x"
                                )}
                              </td>
                              <td className="px-3 py-2 text-center">
                                {m.hasAttendanceData
                                  ? `${m.onTimeDays}/${m.attendanceDays} (${Math.round(m.attendanceRate)}%)`
                                  : "-"}
                              </td>
                              <td className="px-3 py-2 text-center font-bold text-[#0F1C2E]">
                                {m.hasActivity ? fmtScore(m.score) : "-"}
                              </td>
                              <td className="px-3 py-2 text-center">
                                {m.hasActivity ? (
                                  <span
                                    className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                      GRADE_STYLES[m.grade].badge
                                    }`}
                                  >
                                    {m.grade}
                                  </span>
                                ) : (
                                  "-"
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot className="bg-[#E8F1FA] font-bold text-[#0F1C2E] border-t-2 border-slate-200">
                          <tr>
                            <td className="px-3 py-2.5">
                              Total / Rata-rata 1 Tahun
                            </td>
                            <td className="px-3 py-2.5 text-center">
                              {currentAnnualDetail.totals.pm}
                            </td>
                            <td className="px-3 py-2.5 text-center">
                              {currentAnnualDetail.totals.service}
                            </td>
                            <td className="px-3 py-2.5 text-center">
                              {currentAnnualDetail.totals.serviceCallDone}/
                              {currentAnnualDetail.totals.serviceCallTotal}
                            </td>
                            <td className="px-3 py-2.5 text-center">
                              {currentAnnualDetail.totals.withdrawals} unit
                            </td>
                            <td className="px-3 py-2.5 text-center">
                              {currentAnnualDetail.totals.repeatCr}x
                            </td>
                            <td className="px-3 py-2.5 text-center">
                              {currentAnnualDetail.totals.attendanceDays > 0
                                ? `${currentAnnualDetail.totals.onTimeDays}/${currentAnnualDetail.totals.attendanceDays} hr`
                                : "-"}
                            </td>
                            <td className="px-3 py-2.5 text-center text-sm">
                              {fmtScore(currentAnnualDetail.avgScore)}
                            </td>
                            <td className="px-3 py-2.5 text-center">
                              <span
                                className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                  GRADE_STYLES[currentAnnualDetail.annualGrade].badge
                                }`}
                              >
                                {currentAnnualDetail.annualGrade}
                              </span>
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>

                    {/* Daftar Detail Tarik Mesin Setahun */}
                    <div className="rounded-xl border border-slate-200 p-4 bg-white space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0F1C2E] uppercase tracking-wider">
                          <Truck className="w-3.5 h-3.5 text-[#00A8E8]" />
                          Detail Tarik Mesin Tahun {year} ({currentAnnualDetail.totals.withdrawals} unit)
                        </span>
                        <span className="text-[11px] text-slate-500">Metrik monitoring</span>
                      </div>
                      {currentAnnualDetail.withdrawalDetails &&
                      currentAnnualDetail.withdrawalDetails.length > 0 ? (
                        <div className="rounded-lg border border-slate-200 overflow-x-auto">
                          <table className="w-full text-[11px] text-left">
                            <thead className="bg-slate-100 text-[#0F1C2E] font-semibold">
                              <tr>
                                <th className="px-2.5 py-1.5">Tanggal Tarik</th>
                                <th className="px-2.5 py-1.5">Serial Number</th>
                                <th className="px-2.5 py-1.5">Tipe Mesin</th>
                                <th className="px-2.5 py-1.5">Klien / PT</th>
                                <th className="px-2.5 py-1.5">Cabang</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {currentAnnualDetail.withdrawalDetails.map((w) => (
                                <tr key={w.id}>
                                  <td className="px-2.5 py-1.5 whitespace-nowrap text-slate-700">
                                    {w.withdrawal_date}
                                  </td>
                                  <td className="px-2.5 py-1.5 font-mono font-semibold text-[#0F1C2E]">
                                    {w.sn}
                                  </td>
                                  <td className="px-2.5 py-1.5 text-slate-700">{w.machine_type}</td>
                                  <td className="px-2.5 py-1.5 text-slate-700">{w.client_pt}</td>
                                  <td className="px-2.5 py-1.5 text-slate-600">{w.branch_name}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      ) : (
                        <p className="text-xs text-slate-500">
                          Belum ada penarikan mesin tercatat untuk teknisi ini pada tahun {year}.
                        </p>
                      )}
                    </div>
                  </>
                ) : null}
              </div>
            ) : (
            <div className="p-5 overflow-y-auto space-y-4">
              {/* Total Score Header */}
              <div className="flex flex-wrap items-center justify-between gap-4 bg-[#F5F7FA] rounded-xl p-4 border border-slate-200/80">
                <div>
                  <span className="text-xs text-slate-500 font-medium">
                    Peringkat #{selectedRow.rank} | Total Kunjungan: {selectedRow.totalVisits}
                  </span>
                  <div className="flex items-baseline gap-2 mt-1">
                    <span className="text-3xl font-extrabold text-[#0F1C2E]">
                      {fmtScore(selectedRow.totalScore)}
                    </span>
                    <span className="text-sm text-slate-500">/ 100 poin</span>
                  </div>
                </div>
                <span
                  className={`px-3.5 py-1.5 rounded-xl text-sm font-bold border ${GRADE_STYLES[selectedRow.grade].badge}`}
                >
                  Grade {selectedRow.grade} ({selectedRow.gradeLabel})
                </span>
              </div>

              {/* 4 Component Breakdown Cards */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                    Komponen Perhitungan Skor
                  </h4>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                      selectedRow.hasCustomTarget
                        ? "bg-sky-100 text-sky-800"
                        : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    {selectedRow.hasCustomTarget ? "Target Khusus Teknisi" : "Target Default Global"}
                  </span>
                </div>

                {/* PM */}
                <div className="border border-slate-200 rounded-xl p-3.5">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[#0F1C2E] text-sm">
                      1. Laporan PM (Bobot {selectedRow.appliedTarget.weight_pm}%)
                    </span>
                    <span className="font-bold text-[#00A8E8] text-sm">
                      +{fmtScore(selectedRow.weightedPm)} poin
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 mt-1">
                    Realisasi <strong>{selectedRow.actualPm}</strong> dari target{" "}
                    <strong>{selectedRow.targetPm}</strong> PM (Skor komponen:{" "}
                    {fmtScore(selectedRow.scorePm)} / 100).
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1">
                    Rumus: min(100, ({selectedRow.actualPm} / {selectedRow.targetPm}) x 100) x {selectedRow.appliedTarget.weight_pm}% = {fmtScore(selectedRow.weightedPm)}
                  </p>
                  <div className="mt-2 pt-2 border-t border-slate-100 flex flex-wrap gap-4 text-[11px] text-slate-600">
                    <span>Copy BW: <strong>{fmtNumber(selectedRow.pmBwCopy)}</strong></span>
                    <span>Copy Warna: <strong>{fmtNumber(selectedRow.pmColorCopy)}</strong></span>
                    <span>Total Copy: <strong>{fmtNumber(selectedRow.pmTotalCopy)}</strong></span>
                  </div>
                </div>

                {/* Service Sewa */}
                <div className="border border-slate-200 rounded-xl p-3.5">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[#0F1C2E] text-sm">
                      2. Laporan Service Sewa (Bobot {selectedRow.appliedTarget.weight_service}%)
                    </span>
                    <span className="font-bold text-[#00A8E8] text-sm">
                      +{fmtScore(selectedRow.weightedService)} poin
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 mt-1">
                    Realisasi <strong>{selectedRow.actualService}</strong> dari target{" "}
                    <strong>{selectedRow.targetService}</strong> service (Skor komponen:{" "}
                    {fmtScore(selectedRow.scoreService)} / 100).
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1">
                    Rumus: min(100, ({selectedRow.actualService} / {selectedRow.targetService}) x 100) x {selectedRow.appliedTarget.weight_service}% = {fmtScore(selectedRow.weightedService)}
                  </p>
                </div>

                {/* Service Call */}
                <div className="border border-slate-200 rounded-xl p-3.5">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[#0F1C2E] text-sm">
                      3. Penyelesaian Service Call (Bobot {selectedRow.appliedTarget.weight_service_call}%)
                    </span>
                    <span className="font-bold text-[#00A8E8] text-sm">
                      +{fmtScore(selectedRow.weightedCall)} poin
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 mt-1">
                    {selectedRow.totalCalls > 0 ? (
                      <>
                        Tiket selesai <strong>{selectedRow.completedCalls}</strong> dari{" "}
                        <strong>{selectedRow.totalCalls}</strong> tiket (Skor komponen:{" "}
                        {fmtScore(selectedRow.scoreCall)} / 100).
                      </>
                    ) : (
                      <>
                        Tidak ada tiket Service Call yang tertunda bulan ini (otomatis skor 100 / 100).
                      </>
                    )}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1">
                    Rumus: {fmtScore(selectedRow.scoreCall)} x {selectedRow.appliedTarget.weight_service_call}% = {fmtScore(selectedRow.weightedCall)}
                  </p>
                </div>

                {/* Kehadiran */}
                <div className="border border-slate-200 rounded-xl p-3.5">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[#0F1C2E] text-sm">
                      4. Kehadiran &amp; Ketepatan Waktu (Bobot {selectedRow.appliedTarget.weight_attendance}%)
                    </span>
                    <span className="font-bold text-[#00A8E8] text-sm">
                      +{fmtScore(selectedRow.weightedAttendance)} poin
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 mt-1">
                    {selectedRow.hasAttendanceData ? (
                      <>
                        Hadir <strong>{selectedRow.attendanceDays} hari</strong>, tepat waktu{" "}
                        <strong>{selectedRow.onTimeDays} hari</strong>, terlambat{" "}
                        <strong>{selectedRow.lateDays} hari</strong> (Skor komponen:{" "}
                        {fmtScore(selectedRow.scoreAttendance)} / 100).
                      </>
                    ) : (
                      <>
                        Belum ada data absensi harian yang tercatat bulan ini (skor kehadiran 0).
                      </>
                    )}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1">
                    Rumus: {fmtScore(selectedRow.scoreAttendance)} x {selectedRow.appliedTarget.weight_attendance}% = {fmtScore(selectedRow.weightedAttendance)}
                  </p>
                </div>

                {/* Laporan CR Berulang */}
                <div className="border border-slate-200 rounded-xl p-3.5">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[#0F1C2E] text-sm">
                      5. Laporan CR Berulang (Bobot {selectedRow.appliedTarget.weight_repeat_cr}%)
                    </span>
                    <span className="font-bold text-[#00A8E8] text-sm">
                      +{fmtScore(selectedRow.weightedRepeatCr)} poin
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 mt-1">
                    {selectedRow.repeatCrCount === 0 ? (
                      <>
                        <strong>0x CR Berulang</strong> dalam rentang {selectedRow.repeatCrWindowDays} hari pada SN sama (Skor komponen: 100,0 / 100).
                      </>
                    ) : (
                      <>
                        Tercatat <strong>{selectedRow.repeatCrCount}x CR Berulang</strong> (batas maks.{" "}
                        <strong>{selectedRow.maxRepeatCr}x/bulan</strong> dalam rentang{" "}
                        <strong>&lt;= {selectedRow.repeatCrWindowDays} hari</strong> pada SN sama; Skor komponen:{" "}
                        {fmtScore(selectedRow.scoreRepeatCr)} / 100).
                      </>
                    )}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1">
                    Rumus:{" "}
                    {selectedRow.repeatCrCount === 0
                      ? `100 x ${selectedRow.appliedTarget.weight_repeat_cr}% = ${fmtScore(selectedRow.weightedRepeatCr)}`
                      : `max(0, (1 - ${selectedRow.repeatCrCount}/${selectedRow.maxRepeatCr}) x 100) x ${selectedRow.appliedTarget.weight_repeat_cr}% = ${fmtScore(selectedRow.weightedRepeatCr)}`}
                  </p>

                  {selectedRow.repeatCrDetails.length > 0 && (
                    <div className="mt-3 pt-3 border-t border-slate-100">
                      <p className="text-[11px] font-bold text-rose-700 uppercase tracking-wider mb-2">
                        Daftar Mesin CR Berulang ({selectedRow.repeatCrDetails.length})
                      </p>
                      <div className="rounded-lg border border-rose-200 overflow-x-auto">
                        <table className="w-full text-[11px] text-left">
                          <thead className="bg-rose-50 text-rose-900 font-semibold">
                            <tr>
                              <th className="px-2.5 py-1.5">SN</th>
                              <th className="px-2.5 py-1.5">Nama Klien</th>
                              <th className="px-2.5 py-1.5">Tanggal CR</th>
                              <th className="px-2.5 py-1.5 text-center">Selisih</th>
                              <th className="px-2.5 py-1.5">Keluhan</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-rose-100 bg-white">
                            {selectedRow.repeatCrDetails.map((d, idx) => (
                              <tr key={`${d.sn}-${d.repeat_date}-${idx}`}>
                                <td className="px-2.5 py-1.5 font-mono font-semibold text-[#0F1C2E]">
                                  {d.sn}
                                </td>
                                <td className="px-2.5 py-1.5 text-slate-700">
                                  {d.client_name}
                                  {d.repeat_technician &&
                                    d.repeat_technician.toLowerCase() !==
                                      d.prev_technician.toLowerCase() && (
                                      <span className="block text-[10px] text-slate-500">
                                        CR ulang oleh: {d.repeat_technician}
                                      </span>
                                    )}
                                </td>
                                <td className="px-2.5 py-1.5 whitespace-nowrap text-slate-700">
                                  {d.prev_date} -&gt; {d.repeat_date}
                                </td>
                                <td className="px-2.5 py-1.5 text-center font-semibold text-rose-700 whitespace-nowrap">
                                  {d.days_apart} hr
                                </td>
                                <td className="px-2.5 py-1.5 text-slate-600 max-w-[180px] truncate" title={d.complaint}>
                                  {d.complaint}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Monitoring Tarik Mesin (Informasional) */}
              <div className="border border-slate-200 rounded-xl p-3.5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-[#0F1C2E] text-sm">
                    <Truck className="w-4 h-4 text-[#00A8E8]" />
                    Tarik Mesin (Monitoring)
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full bg-sky-100 text-[#0F1C2E] text-xs font-bold">
                    {selectedRow.withdrawalsCount} unit
                  </span>
                </div>
                {selectedRow.withdrawalDetails && selectedRow.withdrawalDetails.length > 0 ? (
                  <div className="rounded-lg border border-slate-200 overflow-x-auto">
                    <table className="w-full text-[11px] text-left">
                      <thead className="bg-slate-100 text-[#0F1C2E] font-semibold">
                        <tr>
                          <th className="px-2.5 py-1.5">Tanggal Tarik</th>
                          <th className="px-2.5 py-1.5">Serial Number</th>
                          <th className="px-2.5 py-1.5">Tipe Mesin</th>
                          <th className="px-2.5 py-1.5">Klien / PT</th>
                          <th className="px-2.5 py-1.5">Cabang</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 bg-white">
                        {selectedRow.withdrawalDetails.map((w) => (
                          <tr key={w.id}>
                            <td className="px-2.5 py-1.5 whitespace-nowrap text-slate-700">
                              {w.withdrawal_date}
                            </td>
                            <td className="px-2.5 py-1.5 font-mono font-semibold text-[#0F1C2E]">
                              {w.sn}
                            </td>
                            <td className="px-2.5 py-1.5 text-slate-700">{w.machine_type}</td>
                            <td className="px-2.5 py-1.5 text-slate-700">{w.client_pt}</td>
                            <td className="px-2.5 py-1.5 text-slate-600">{w.branch_name}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="text-xs text-slate-500">
                    Tidak ada penarikan mesin tercatat pada periode ini.
                  </p>
                )}
              </div>

              <div className="bg-slate-50 rounded-xl px-4 py-3 text-xs text-slate-600 flex items-center justify-between">
                <span>Rata-rata Durasi Pengerjaan (PM + Service)</span>
                <strong className="text-[#0F1C2E]">{selectedRow.avgDurationLabel}</strong>
              </div>
            </div>
            )}
          </div>
        </div>
      )}

      {/* Modal Atur Target & Bobot KPI */}
      {showTargetModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowTargetModal(false)}
        >
          <div
            className="bg-white rounded-2xl max-w-lg w-full shadow-2xl border border-slate-200 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-[#0F1C2E] text-white px-5 py-4 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <SlidersHorizontal className="w-4 h-4 text-[#00A8E8]" />
                <h3 className="text-base font-bold">Atur Target &amp; Bobot KPI Teknisi</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowTargetModal(false)}
                className="p-1.5 rounded-lg hover:bg-white/10 text-slate-300"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveTargets} className="p-5 space-y-4 max-h-[82vh] overflow-y-auto">
              {/* Pilih Cakupan Pengaturan */}
              <div className="space-y-2.5">
                <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider">
                  Pilih Cakupan Pengaturan
                </label>
                <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-100">
                  <button
                    type="button"
                    onClick={() => {
                      setTargetScopeMode("DEFAULT");
                      setTargetError("");
                      setTargetSuccess("");
                      applyTargetToForm("DEFAULT", "");
                    }}
                    className={`py-2 px-3 rounded-lg text-xs font-semibold transition-colors ${
                      targetScopeMode === "DEFAULT"
                        ? "bg-[#0F1C2E] text-white shadow-sm"
                        : "text-slate-600 hover:text-[#0F1C2E]"
                    }`}
                  >
                    Default Global (Semua)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTargetScopeMode("TECH");
                      setTargetError("");
                      setTargetSuccess("");
                      const nextId =
                        selectedTechIdForTarget || data?.rows[0]?.technicianId || "";
                      setSelectedTechIdForTarget(nextId);
                      applyTargetToForm("TECH", nextId);
                    }}
                    className={`py-2 px-3 rounded-lg text-xs font-semibold transition-colors ${
                      targetScopeMode === "TECH"
                        ? "bg-[#0F1C2E] text-white shadow-sm"
                        : "text-slate-600 hover:text-[#0F1C2E]"
                    }`}
                  >
                    Khusus Per Teknisi
                  </button>
                </div>

                {targetScopeMode === "TECH" && (
                  <div className="rounded-xl border border-slate-200 bg-[#F5F7FA] p-3 space-y-2">
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={techPickerQuery}
                        onChange={(e) => setTechPickerQuery(e.target.value)}
                        placeholder="Cari nama teknisi atau cabang..."
                        className="w-full h-9 pl-8 pr-3 rounded-lg border border-slate-300 bg-white text-xs text-[#0F1C2E] focus:outline-none focus:ring-2 focus:ring-[#00A8E8]"
                      />
                    </div>

                    <div className="max-h-36 overflow-y-auto divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
                      {pickerTechnicians.length === 0 ? (
                        <p className="p-3 text-center text-xs text-slate-400">
                          Teknisi tidak ditemukan.
                        </p>
                      ) : (
                        pickerTechnicians.map((t) => {
                          const isSelected = t.technicianId === selectedTechIdForTarget;
                          return (
                            <button
                              key={t.technicianId}
                              type="button"
                              onClick={() => {
                                setSelectedTechIdForTarget(t.technicianId);
                                setTargetError("");
                                setTargetSuccess("");
                                applyTargetToForm("TECH", t.technicianId);
                              }}
                              className={`w-full px-3 py-2 text-left flex items-center justify-between gap-2 text-xs transition-colors ${
                                isSelected
                                  ? "bg-sky-50 text-[#0F1C2E] font-semibold"
                                  : "hover:bg-slate-50 text-slate-700"
                              }`}
                            >
                              <div className="min-w-0">
                                <span className="block truncate">{t.name}</span>
                                <span className="text-[11px] text-slate-500 font-normal">
                                  Cabang {t.branch}
                                </span>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                {t.hasCustomTarget && (
                                  <span className="px-1.5 py-0.5 rounded bg-sky-100 text-sky-800 border border-sky-200 text-[10px] font-bold">
                                    Custom
                                  </span>
                                )}
                                {isSelected && (
                                  <CheckCircle2 className="w-4 h-4 text-[#00A8E8]" />
                                )}
                              </div>
                            </button>
                          );
                        })
                      )}
                    </div>

                    {selectedTechForTarget && (
                      <p className="text-[11px] text-slate-600">
                        Mengatur target untuk{" "}
                        <strong className="text-[#0F1C2E]">
                          {selectedTechForTarget.name}
                        </strong>{" "}
                        ({selectedTechForTarget.branch})
                        {selectedTechHasCustom
                          ? " (saat ini menggunakan target Custom)."
                          : " (saat ini mengikuti Default Global)."}
                      </p>
                    )}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Target PM / Bulan
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={1000}
                    required
                    value={targetForm.target_pm_monthly}
                    onChange={(e) =>
                      setTargetForm((f) => ({
                        ...f,
                        target_pm_monthly: Number(e.target.value),
                      }))
                    }
                    className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm text-[#0F1C2E] focus:outline-none focus:ring-2 focus:ring-[#00A8E8]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Target Service / Bulan
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={1000}
                    required
                    value={targetForm.target_service_monthly}
                    onChange={(e) =>
                      setTargetForm((f) => ({
                        ...f,
                        target_service_monthly: Number(e.target.value),
                      }))
                    }
                    className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm text-[#0F1C2E] focus:outline-none focus:ring-2 focus:ring-[#00A8E8]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Batas Maks. CR Berulang / Bulan
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    required
                    value={targetForm.max_repeat_cr_monthly}
                    onChange={(e) =>
                      setTargetForm((f) => ({
                        ...f,
                        max_repeat_cr_monthly: Number(e.target.value),
                      }))
                    }
                    className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm text-[#0F1C2E] focus:outline-none focus:ring-2 focus:ring-[#00A8E8]"
                  />
                  <p className="text-[10px] text-slate-500 mt-0.5">0x = skor 100</p>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Rentang Hari CR Berulang (Hari)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={60}
                    required
                    value={targetForm.repeat_cr_window_days}
                    onChange={(e) =>
                      setTargetForm((f) => ({
                        ...f,
                        repeat_cr_window_days: Number(e.target.value),
                      }))
                    }
                    className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm text-[#0F1C2E] focus:outline-none focus:ring-2 focus:ring-[#00A8E8]"
                  />
                  <p className="text-[10px] text-slate-500 mt-0.5">
                    SN sama dalam &lt;= {targetForm.repeat_cr_window_days || 7} hari
                  </p>
                </div>
              </div>

              <div className="border-t border-slate-100 pt-3">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-bold text-slate-600 uppercase tracking-wider">
                    Bobot Penilaian (%)
                  </span>
                  <span
                    className={`text-xs font-bold px-2.5 py-0.5 rounded-full ${
                      totalWeight === 100
                        ? "bg-emerald-100 text-emerald-700"
                        : "bg-rose-100 text-rose-700"
                    }`}
                  >
                    Total Bobot: {totalWeight}%
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Bobot Laporan PM (%)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      required
                      value={targetForm.weight_pm}
                      onChange={(e) =>
                        setTargetForm((f) => ({ ...f, weight_pm: Number(e.target.value) }))
                      }
                      className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm text-[#0F1C2E]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Bobot Laporan Service (%)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      required
                      value={targetForm.weight_service}
                      onChange={(e) =>
                        setTargetForm((f) => ({
                          ...f,
                          weight_service: Number(e.target.value),
                        }))
                      }
                      className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm text-[#0F1C2E]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Bobot Service Call (%)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      required
                      value={targetForm.weight_service_call}
                      onChange={(e) =>
                        setTargetForm((f) => ({
                          ...f,
                          weight_service_call: Number(e.target.value),
                        }))
                      }
                      className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm text-[#0F1C2E]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Bobot Kehadiran (%)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      required
                      value={targetForm.weight_attendance}
                      onChange={(e) =>
                        setTargetForm((f) => ({
                          ...f,
                          weight_attendance: Number(e.target.value),
                        }))
                      }
                      className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm text-[#0F1C2E]"
                    />
                  </div>
                  <div className="col-span-2">
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Bobot CR Berulang (%)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      required
                      value={targetForm.weight_repeat_cr}
                      onChange={(e) =>
                        setTargetForm((f) => ({
                          ...f,
                          weight_repeat_cr: Number(e.target.value),
                        }))
                      }
                      className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm text-[#0F1C2E]"
                    />
                  </div>
                </div>
              </div>

              {targetError && (
                <div className="bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-xl px-3 py-2">
                  {targetError}
                </div>
              )}
              {targetSuccess && (
                <div className="bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs rounded-xl px-3 py-2">
                  {targetSuccess}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                <div>
                  {selectedTechHasCustom && (
                    <button
                      type="button"
                      disabled={resettingTarget || savingTargets}
                      onClick={handleResetTechTarget}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-rose-300 text-rose-700 bg-rose-50/50 hover:bg-rose-100 text-xs font-semibold disabled:opacity-50"
                    >
                      {resettingTarget ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <RotateCcw className="w-3.5 h-3.5" />
                      )}
                      Reset ke Default
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowTargetModal(false)}
                    className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={
                      savingTargets ||
                      resettingTarget ||
                      totalWeight !== 100 ||
                      (targetScopeMode === "TECH" && !selectedTechIdForTarget)
                    }
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#0F1C2E] text-white text-xs font-semibold hover:bg-[#1a2d47] disabled:opacity-50"
                  >
                    {savingTargets && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    {targetScopeMode === "TECH" && selectedTechForTarget
                      ? `Simpan Target ${selectedTechForTarget.name.split(" ")[0]}`
                      : "Simpan Target Default"}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
