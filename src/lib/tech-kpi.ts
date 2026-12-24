export type TechKpiGrade = "A" | "B" | "C" | "D";

export interface TechKpiTargetConfig {
  scope_key: string;
  target_pm_monthly: number;
  target_service_monthly: number;
  max_repeat_cr_monthly: number;
  repeat_cr_window_days: number;
  weight_pm: number;
  weight_service: number;
  weight_service_call: number;
  weight_attendance: number;
  weight_repeat_cr: number;
  updated_by: string | null;
  updated_at: string | null;
}

export interface TechRepeatCrDetail {
  sn: string;
  client_name: string;
  prev_date: string;
  repeat_date: string;
  days_apart: number;
  complaint: string;
  prev_technician: string;
  repeat_technician: string;
}

export interface TechWithdrawalDetail {
  id: string;
  withdrawal_date: string;
  sn: string;
  machine_type: string;
  client_pt: string;
  branch_name: string;
}

export interface TechKpiMonthItem {
  month: number;
  label: string;
  pm: number;
  service: number;
  serviceCallDone: number;
  serviceCallTotal: number;
  repeatCr: number;
  withdrawals: number;
  attendanceDays: number;
  onTimeDays: number;
  attendanceRate: number;
  hasAttendanceData: boolean;
  score: number;
  grade: TechKpiGrade;
  gradeLabel: string;
  hasActivity: boolean;
}

export interface TechAnnualDetailResponse {
  year: number;
  technicianId: string;
  name: string;
  branch: string;
  hasCustomTarget: boolean;
  appliedTarget: TechKpiTargetConfig;
  activeMonthsCount: number;
  avgScore: number;
  annualGrade: TechKpiGrade;
  annualGradeLabel: string;
  totals: {
    pm: number;
    service: number;
    serviceCallDone: number;
    serviceCallTotal: number;
    repeatCr: number;
    withdrawals: number;
    attendanceDays: number;
    onTimeDays: number;
  };
  monthlyBreakdown: TechKpiMonthItem[];
  withdrawalDetails: TechWithdrawalDetail[];
}

export interface TechKpiRow {
  rank: number;
  technicianId: string;
  userId: string | null;
  name: string;
  branch: string;
  phone: string | null;
  actualPm: number;
  targetPm: number;
  pmBwCopy: number;
  pmColorCopy: number;
  pmTotalCopy: number;
  pmAvgDurationMinutes: number | null;
  scorePm: number;
  weightedPm: number;
  actualService: number;
  targetService: number;
  serviceAvgDurationMinutes: number | null;
  scoreService: number;
  weightedService: number;
  avgDurationMinutes: number | null;
  avgDurationLabel: string;
  completedCalls: number;
  totalCalls: number;
  scoreCall: number;
  weightedCall: number;
  attendanceDays: number;
  onTimeDays: number;
  lateDays: number;
  hasAttendanceData: boolean;
  scoreAttendance: number;
  weightedAttendance: number;
  repeatCrCount: number;
  maxRepeatCr: number;
  repeatCrWindowDays: number;
  scoreRepeatCr: number;
  weightedRepeatCr: number;
  repeatCrDetails: TechRepeatCrDetail[];
  withdrawalsCount: number;
  withdrawalDetails: TechWithdrawalDetail[];
  totalVisits: number;
  totalScore: number;
  grade: TechKpiGrade;
  gradeLabel: string;
  hasCustomTarget: boolean;
  appliedTarget: TechKpiTargetConfig;
  activeMonthsCount?: number;
  monthlyBreakdown?: TechKpiMonthItem[];
}

export interface TechKpiResponse {
  month: number | "ALL";
  isAnnual: boolean;
  year: number;
  selectedBranch: string;
  allowedBranches: string[];
  canEditTargets: boolean;
  targets: TechKpiTargetConfig;
  customTargetsMap: Record<string, TechKpiTargetConfig>;
  summary: {
    totalTechnicians: number;
    avgScore: number;
    topPerformer: { name: string; branch: string; score: number } | null;
    achievedTargetCount: number;
    needsCoachingCount: number;
    gradeCounts: Record<TechKpiGrade, number>;
  };
  rows: TechKpiRow[];
}

export const DEFAULT_TECH_KPI_TARGETS: TechKpiTargetConfig = {
  scope_key: "DEFAULT",
  target_pm_monthly: 30,
  target_service_monthly: 15,
  max_repeat_cr_monthly: 3,
  repeat_cr_window_days: 7,
  weight_pm: 35,
  weight_service: 25,
  weight_service_call: 15,
  weight_attendance: 10,
  weight_repeat_cr: 15,
  updated_by: null,
  updated_at: null,
};

export const MONTH_OPTIONS = [
  { value: 1, label: "Januari", short: "Jan" },
  { value: 2, label: "Februari", short: "Feb" },
  { value: 3, label: "Maret", short: "Mar" },
  { value: 4, label: "April", short: "Apr" },
  { value: 5, label: "Mei", short: "Mei" },
  { value: 6, label: "Juni", short: "Jun" },
  { value: 7, label: "Juli", short: "Jul" },
  { value: 8, label: "Agustus", short: "Agu" },
  { value: 9, label: "September", short: "Sep" },
  { value: 10, label: "Oktober", short: "Okt" },
  { value: 11, label: "November", short: "Nov" },
  { value: 12, label: "Desember", short: "Des" },
] as const;

export function getKpiMonthName(month: number | "ALL"): string {
  if (month === "ALL") return "Semua Bulan (Jan-Des)";
  return MONTH_OPTIONS.find((m) => m.value === month)?.label || `Bulan ${month}`;
}

export function getShortMonthLabel(month: number): string {
  return MONTH_OPTIONS.find((m) => m.value === month)?.short || `B${month}`;
}

export function resolveKpiGrade(score: number): { grade: TechKpiGrade; label: string } {
  if (score >= 85) return { grade: "A", label: "Sangat Baik" };
  if (score >= 70) return { grade: "B", label: "Baik" };
  if (score >= 55) return { grade: "C", label: "Cukup" };
  return { grade: "D", label: "Perlu Pembinaan" };
}

export function formatMinutesToDuration(minutes: number | null): string {
  if (minutes === null || !Number.isFinite(minutes)) return "-";
  const rounded = Math.round(minutes);
  if (rounded <= 0) return "0 mnt";
  if (rounded < 60) return `${rounded} mnt`;
  const h = Math.floor(rounded / 60);
  const m = rounded % 60;
  return m === 0 ? `${h} jam` : `${h} jam ${m} mnt`;
}

export function normalizeTechName(name: string | null | undefined): string {
  return String(name || "")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
}
