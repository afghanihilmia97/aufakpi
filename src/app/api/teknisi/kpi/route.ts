import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getSessionProfile, hasRole } from "@/lib/auth-server";
import { getTechBranchScope } from "@/lib/tech-branch-scope";
import {
  REGIONAL_1_BRANCH_NAMES,
  REGIONAL_2_BRANCH_NAMES,
} from "@/lib/regional-branches";
import { calculateDurationLabel } from "@/lib/time-utils";
import {
  DEFAULT_TECH_KPI_TARGETS,
  formatMinutesToDuration,
  getShortMonthLabel,
  normalizeTechName,
  resolveKpiGrade,
  type TechAnnualDetailResponse,
  type TechKpiGrade,
  type TechKpiMonthItem,
  type TechKpiResponse,
  type TechKpiRow,
  type TechKpiTargetConfig,
  type TechRepeatCrDetail,
  type TechWithdrawalDetail,
} from "@/lib/tech-kpi";
import type { UserProfile, UserRole } from "@/types/database";

export const dynamic = "force-dynamic";

const ALLOWED_ROLES: UserRole[] = [
  "ADMIN",
  "MANAGER_TEKNISI",
  "KEPALA_TEKNISI",
  "REGIONAL_1",
  "REGIONAL_2",
];

const ALL_11_BRANCHES = [
  ...REGIONAL_1_BRANCH_NAMES,
  ...REGIONAL_2_BRANCH_NAMES,
];

function getAdminSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );
}

function getWibDateParts() {
  const now = new Date(Date.now() + 7 * 60 * 60 * 1000);
  return {
    month: now.getUTCMonth() + 1,
    year: now.getUTCFullYear(),
  };
}

async function resolveAllowedBranches(profile: UserProfile): Promise<{
  unrestricted: boolean;
  allowedBranches: string[];
}> {
  if (profile.role === "ADMIN" || profile.role === "MANAGER_TEKNISI") {
    return { unrestricted: true, allowedBranches: [...ALL_11_BRANCHES] };
  }
  if (profile.role === "REGIONAL_1") {
    return { unrestricted: false, allowedBranches: [...REGIONAL_1_BRANCH_NAMES] };
  }
  if (profile.role === "REGIONAL_2") {
    return { unrestricted: false, allowedBranches: [...REGIONAL_2_BRANCH_NAMES] };
  }
  const scope = await getTechBranchScope(profile);
  return {
    unrestricted: scope.unrestricted,
    allowedBranches: scope.allowedBranchNames,
  };
}

function branchMatches(branchName: string | null | undefined, allowed: string[]): boolean {
  if (!branchName) return false;
  const norm = branchName.trim().toLowerCase();
  return allowed.some((b) => b.trim().toLowerCase() === norm);
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function subtractDaysIso(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d - days));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

function diffDaysIso(startIso: string, endIso: string): number {
  const [y1, m1, d1] = startIso.slice(0, 10).split("-").map(Number);
  const [y2, m2, d2] = endIso.slice(0, 10).split("-").map(Number);
  const t1 = Date.UTC(y1, m1 - 1, d1);
  const t2 = Date.UTC(y2, m2 - 1, d2);
  return Math.round((t2 - t1) / 86_400_000);
}

function extractMonthNum(isoDate: string | null | undefined): number {
  if (!isoDate || isoDate.length < 7) return 0;
  const m = Number(isoDate.slice(5, 7));
  return Number.isInteger(m) && m >= 1 && m <= 12 ? m : 0;
}

async function fetchAllPaginated<T>(
  fetchPage: (
    from: number,
    to: number
  ) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>
): Promise<T[]> {
  const out: T[] = [];
  const pageSize = 1000;
  let from = 0;
  while (true) {
    const { data, error } = await fetchPage(from, from + pageSize - 1);
    if (error) throw new Error(error.message);
    if (!data || data.length === 0) break;
    out.push(...data);
    if (data.length < pageSize) break;
    from += pageSize;
  }
  return out;
}

interface MonthCounters {
  pm: number;
  service: number;
  serviceCallDone: number;
  serviceCallTotal: number;
  repeatCr: number;
  withdrawals: number;
  attendanceDays: number;
  onTimeDays: number;
}

function createEmptyYearMonths(): Record<number, MonthCounters> {
  const map: Record<number, MonthCounters> = {};
  for (let m = 1; m <= 12; m++) {
    map[m] = {
      pm: 0,
      service: 0,
      serviceCallDone: 0,
      serviceCallTotal: 0,
      repeatCr: 0,
      withdrawals: 0,
      attendanceDays: 0,
      onTimeDays: 0,
    };
  }
  return map;
}

interface TechBucket {
  technicianId: string;
  userId: string | null;
  name: string;
  branch: string;
  phone: string | null;
  actualPm: number;
  pmBwCopy: number;
  pmColorCopy: number;
  pmDurSum: number;
  pmDurCount: number;
  actualService: number;
  serviceDurSum: number;
  serviceDurCount: number;
  completedCalls: number;
  totalCalls: number;
  attendanceDays: number;
  onTimeDays: number;
  lateDays: number;
  repeatCrCount: number;
  repeatCrDetails: TechRepeatCrDetail[];
  withdrawalsCount: number;
  withdrawalDetails: TechWithdrawalDetail[];
  byMonth: Record<number, MonthCounters>;
}

function computeComponentScores(
  counts: {
    actualPm: number;
    actualService: number;
    completedCalls: number;
    totalCalls: number;
    attendanceDays: number;
    onTimeDays: number;
    repeatCrCount: number;
  },
  appliedTarget: TechKpiTargetConfig
) {
  const scorePmRaw =
    appliedTarget.target_pm_monthly > 0
      ? Math.min(100, (counts.actualPm / appliedTarget.target_pm_monthly) * 100)
      : 0;
  const scoreServiceRaw =
    appliedTarget.target_service_monthly > 0
      ? Math.min(100, (counts.actualService / appliedTarget.target_service_monthly) * 100)
      : 0;
  const scoreCallRaw =
    counts.totalCalls > 0 ? (counts.completedCalls / counts.totalCalls) * 100 : 100;
  const scoreAttendanceRaw =
    counts.attendanceDays > 0
      ? Math.min(100, (counts.onTimeDays / counts.attendanceDays) * 100)
      : 0;
  const scoreRepeatCrRaw =
    counts.repeatCrCount === 0
      ? 100
      : Math.max(
          0,
          Math.round(
            (1 -
              counts.repeatCrCount /
                Math.max(1, appliedTarget.max_repeat_cr_monthly)) *
              100
          )
        );

  const weightedPm = round1((scorePmRaw * appliedTarget.weight_pm) / 100);
  const weightedService = round1((scoreServiceRaw * appliedTarget.weight_service) / 100);
  const weightedCall = round1((scoreCallRaw * appliedTarget.weight_service_call) / 100);
  const weightedAttendance = round1(
    (scoreAttendanceRaw * appliedTarget.weight_attendance) / 100
  );
  const weightedRepeatCr = round1(
    (scoreRepeatCrRaw * appliedTarget.weight_repeat_cr) / 100
  );

  const totalScore = round1(
    (scorePmRaw * appliedTarget.weight_pm +
      scoreServiceRaw * appliedTarget.weight_service +
      scoreCallRaw * appliedTarget.weight_service_call +
      scoreAttendanceRaw * appliedTarget.weight_attendance +
      scoreRepeatCrRaw * appliedTarget.weight_repeat_cr) /
      100
  );

  return {
    scorePmRaw,
    scoreServiceRaw,
    scoreCallRaw,
    scoreAttendanceRaw,
    scoreRepeatCrRaw,
    weightedPm,
    weightedService,
    weightedCall,
    weightedAttendance,
    weightedRepeatCr,
    totalScore,
  };
}

function buildMonthlyBreakdown(
  byMonth: Record<number, MonthCounters>,
  appliedTarget: TechKpiTargetConfig
): { breakdown: TechKpiMonthItem[]; activeMonthsCount: number; avgScore: number } {
  const breakdown: TechKpiMonthItem[] = [];
  let activeSum = 0;
  let activeCount = 0;

  for (let m = 1; m <= 12; m++) {
    const mc = byMonth[m];
    const hasActivity =
      mc.pm > 0 ||
      mc.service > 0 ||
      mc.serviceCallTotal > 0 ||
      mc.attendanceDays > 0 ||
      mc.repeatCr > 0;

    const scores = computeComponentScores(
      {
        actualPm: mc.pm,
        actualService: mc.service,
        completedCalls: mc.serviceCallDone,
        totalCalls: mc.serviceCallTotal,
        attendanceDays: mc.attendanceDays,
        onTimeDays: mc.onTimeDays,
        repeatCrCount: mc.repeatCr,
      },
      appliedTarget
    );

    const score = hasActivity ? scores.totalScore : 0;
    const { grade, label: gradeLabel } = resolveKpiGrade(score);

    if (hasActivity) {
      activeSum += score;
      activeCount += 1;
    }

    breakdown.push({
      month: m,
      label: getShortMonthLabel(m),
      pm: mc.pm,
      service: mc.service,
      serviceCallDone: mc.serviceCallDone,
      serviceCallTotal: mc.serviceCallTotal,
      repeatCr: mc.repeatCr,
      withdrawals: mc.withdrawals,
      attendanceDays: mc.attendanceDays,
      onTimeDays: mc.onTimeDays,
      attendanceRate: mc.attendanceDays > 0 ? round1((mc.onTimeDays / mc.attendanceDays) * 100) : 0,
      hasAttendanceData: mc.attendanceDays > 0,
      score,
      grade,
      gradeLabel,
      hasActivity,
    });
  }

  const avgScore = activeCount > 0 ? round1(activeSum / activeCount) : 0;
  return { breakdown, activeMonthsCount: activeCount, avgScore };
}

export async function GET(request: NextRequest) {
  try {
    const profile = await getSessionProfile();
    if (!profile) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!hasRole(profile, ALLOWED_ROLES)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const wibNow = getWibDateParts();

    const modeParam = (searchParams.get("mode") || "").trim().toLowerCase();
    const isAnnualDetailMode = modeParam === "annual_detail";
    const targetTechnicianId = (searchParams.get("technician_id") || "").trim();

    const rawMonthParam = (searchParams.get("month") || "").trim().toUpperCase();
    const isAnnual = isAnnualDetailMode || rawMonthParam === "ALL";
    const parsedMonth = Number(rawMonthParam);
    const month: number | "ALL" = isAnnual
      ? "ALL"
      : Number.isInteger(parsedMonth) && parsedMonth >= 1 && parsedMonth <= 12
        ? parsedMonth
        : wibNow.month;

    const rawYear = Number(searchParams.get("year"));
    const year =
      Number.isInteger(rawYear) && rawYear >= 2020 && rawYear <= 2100
        ? rawYear
        : wibNow.year;

    const { allowedBranches } = await resolveAllowedBranches(profile);
    const requestedBranch = (searchParams.get("branch") || "ALL").trim();

    let selectedBranch = "ALL";
    let effectiveBranches = allowedBranches;

    if (!isAnnualDetailMode) {
      if (requestedBranch && requestedBranch !== "ALL") {
        const matched = allowedBranches.find(
          (b) => b.toLowerCase() === requestedBranch.toLowerCase()
        );
        if (matched) {
          selectedBranch = matched;
          effectiveBranches = [matched];
        }
      } else if (allowedBranches.length === 1) {
        selectedBranch = allowedBranches[0];
        effectiveBranches = [allowedBranches[0]];
      }
    }

    const startDate = isAnnual
      ? `${year}-01-01`
      : `${year}-${String(month).padStart(2, "0")}-01`;
    const endDate = isAnnual
      ? `${year}-12-31`
      : `${year}-${String(month).padStart(2, "0")}-${String(
          new Date(year, month as number, 0).getDate()
        ).padStart(2, "0")}`;

    const admin = getAdminSupabase();

    // 1. Target (DEFAULT + semua TECH:*) & master teknisi
    const [targetRes, techRes] = await Promise.all([
      admin
        .from("tech_kpi_targets")
        .select(
          "scope_key, target_pm_monthly, target_service_monthly, max_repeat_cr_monthly, repeat_cr_window_days, weight_pm, weight_service, weight_service_call, weight_attendance, weight_repeat_cr, updated_by, updated_at"
        ),
      admin
        .from("tech_technicians")
        .select("id, user_id, name, phone, is_active, branch:branch_id(id, name)")
        .eq("is_active", true)
        .order("name", { ascending: true }),
    ]);

    if (techRes.error) {
      return NextResponse.json({ error: techRes.error.message }, { status: 500 });
    }

    const toTargetConfig = (raw: Record<string, unknown>): TechKpiTargetConfig => ({
      scope_key: String(raw.scope_key || "DEFAULT"),
      target_pm_monthly: Number(raw.target_pm_monthly) || 30,
      target_service_monthly: Number(raw.target_service_monthly) || 15,
      max_repeat_cr_monthly: Number(raw.max_repeat_cr_monthly) || 3,
      repeat_cr_window_days: Number(raw.repeat_cr_window_days) || 7,
      weight_pm: Number(raw.weight_pm ?? 35),
      weight_service: Number(raw.weight_service ?? 25),
      weight_service_call: Number(raw.weight_service_call ?? 15),
      weight_attendance: Number(raw.weight_attendance ?? 10),
      weight_repeat_cr: Number(raw.weight_repeat_cr ?? 15),
      updated_by: raw.updated_by ? String(raw.updated_by) : null,
      updated_at: raw.updated_at ? String(raw.updated_at) : null,
    });

    let targets: TechKpiTargetConfig = { ...DEFAULT_TECH_KPI_TARGETS };
    const customTargetsMap: Record<string, TechKpiTargetConfig> = {};

    for (const row of targetRes.data || []) {
      const cfg = toTargetConfig(row as Record<string, unknown>);
      if (cfg.scope_key === "DEFAULT") {
        targets = cfg;
      } else if (cfg.scope_key.startsWith("TECH:")) {
        customTargetsMap[cfg.scope_key] = cfg;
      }
    }

    const bucketsByName = new Map<string, TechBucket>();
    const bucketsByUserId = new Map<string, TechBucket>();
    const bucketsById = new Map<string, TechBucket>();

    for (const row of techRes.data || []) {
      const rel = row.branch as unknown as { name?: string } | { name?: string }[] | null;
      const bObj = Array.isArray(rel) ? rel[0] : rel;
      const branchName = String(bObj?.name || "").trim();
      if (effectiveBranches.length > 0 && !branchMatches(branchName, effectiveBranches)) {
        continue;
      }
      if (effectiveBranches.length === 0) continue;

      if (isAnnualDetailMode && targetTechnicianId && String(row.id) !== targetTechnicianId) {
        continue;
      }

      const name = String(row.name || "").trim();
      const normName = normalizeTechName(name);
      if (!normName) continue;

      const bucket: TechBucket = {
        technicianId: String(row.id),
        userId: row.user_id ? String(row.user_id) : null,
        name,
        branch: branchName || "Pusat",
        phone: row.phone ? String(row.phone) : null,
        actualPm: 0,
        pmBwCopy: 0,
        pmColorCopy: 0,
        pmDurSum: 0,
        pmDurCount: 0,
        actualService: 0,
        serviceDurSum: 0,
        serviceDurCount: 0,
        completedCalls: 0,
        totalCalls: 0,
        attendanceDays: 0,
        onTimeDays: 0,
        lateDays: 0,
        repeatCrCount: 0,
        repeatCrDetails: [],
        withdrawalsCount: 0,
        withdrawalDetails: [],
        byMonth: createEmptyYearMonths(),
      };
      bucketsByName.set(normName, bucket);
      bucketsById.set(bucket.technicianId, bucket);
      if (bucket.userId) {
        bucketsByUserId.set(bucket.userId, bucket);
      }
    }

    if (isAnnualDetailMode && (!targetTechnicianId || !bucketsById.has(targetTechnicianId))) {
      return NextResponse.json(
        { error: "Teknisi tidak ditemukan atau di luar wilayah akses Anda." },
        { status: 404 }
      );
    }

    // Lookback window maksimum untuk deteksi CR berulang lintas batas bulan/tahun
    const maxWindowDays = Math.min(
      60,
      Math.max(
        7,
        targets.repeat_cr_window_days,
        ...Object.values(customTargetsMap).map((t) => t.repeat_cr_window_days)
      )
    );
    const serviceLookbackStart = subtractDaysIso(startDate, maxWindowDays);

    // 2. Tarik 5 sumber metrik secara paralel (hanya kolom yang diperlukan)
    const [pmRows, serviceRows, callRows, attendanceRows, withdrawalRows] = await Promise.all([
      fetchAllPaginated<{
        technician_name: string | null;
        tanggal: string | null;
        time_in: string | null;
        time_out: string | null;
        counter_start: number | null;
        counter_end: number | null;
        counter_color_awal: number | null;
        counter_color_akhir: number | null;
      }>((from, to) =>
        admin
          .from("tech_pm_reports")
          .select(
            "technician_name, tanggal, time_in, time_out, counter_start, counter_end, counter_color_awal, counter_color_akhir"
          )
          .gte("tanggal", startDate)
          .lte("tanggal", endDate)
          .range(from, to)
      ),
      fetchAllPaginated<{
        technician_name: string | null;
        report_date: string | null;
        jam_masuk: string | null;
        jam_keluar: string | null;
        sn: string | null;
        client_name: string | null;
        issue: string | null;
        created_at: string | null;
      }>((from, to) =>
        admin
          .from("tech_service_reports")
          .select(
            "technician_name, report_date, jam_masuk, jam_keluar, sn, client_name, issue, created_at"
          )
          .gte("report_date", serviceLookbackStart)
          .lte("report_date", endDate)
          .range(from, to)
      ),
      fetchAllPaginated<{
        technician_name: string | null;
        assigned_user_id: string | null;
        status: string | null;
        tanggal: string | null;
      }>((from, to) =>
        admin
          .from("tech_service_calls")
          .select("technician_name, assigned_user_id, status, tanggal")
          .gte("tanggal", startDate)
          .lte("tanggal", endDate)
          .range(from, to)
      ),
      fetchAllPaginated<{
        user_id: string | null;
        employee_name: string | null;
        attendance_date: string | null;
        late_minutes: number | null;
        status: string | null;
      }>((from, to) =>
        admin
          .from("employee_attendances")
          .select("user_id, employee_name, attendance_date, late_minutes, status")
          .gte("attendance_date", startDate)
          .lte("attendance_date", endDate)
          .range(from, to)
      ),
      fetchAllPaginated<{
        id: string;
        withdrawal_date: string | null;
        sn: string | null;
        machine_type: string | null;
        client_pt: string | null;
        branch_name: string | null;
        teknisi_id: string | null;
        teknisi_name: string | null;
      }>((from, to) =>
        admin
          .from("tech_machine_withdrawals")
          .select(
            "id, withdrawal_date, sn, machine_type, client_pt, branch_name, teknisi_id, teknisi_name"
          )
          .gte("withdrawal_date", startDate)
          .lte("withdrawal_date", endDate)
          .order("withdrawal_date", { ascending: false })
          .range(from, to)
      ),
    ]);

    // Agregasi PM
    for (const pm of pmRows) {
      const bucket = bucketsByName.get(normalizeTechName(pm.technician_name));
      if (!bucket) continue;
      bucket.actualPm += 1;
      const mNum = extractMonthNum(pm.tanggal);
      if (mNum > 0) bucket.byMonth[mNum].pm += 1;

      const bwStart = Number(pm.counter_start || 0);
      const bwEnd = Number(pm.counter_end || 0);
      if (bwEnd > bwStart && bwStart >= 0) {
        bucket.pmBwCopy += bwEnd - bwStart;
      }
      const cStart = Number(pm.counter_color_awal || 0);
      const cEnd = Number(pm.counter_color_akhir || 0);
      if (cEnd > cStart && cStart >= 0) {
        bucket.pmColorCopy += cEnd - cStart;
      }
      const dur = calculateDurationLabel(pm.time_in, pm.time_out);
      if (!dur.isInvalid && dur.minutes !== null && dur.minutes >= 0 && dur.minutes <= 720) {
        bucket.pmDurSum += dur.minutes;
        bucket.pmDurCount += 1;
      }
    }

    // Agregasi Service Sewa + Deteksi CR Berulang
    const serviceBySn = new Map<
      string,
      {
        sn: string;
        client_name: string;
        report_date: string;
        technician_name: string;
        issue: string;
        created_at: string;
      }[]
    >();

    for (const srv of serviceRows) {
      const rDate = String(srv.report_date || "").slice(0, 10);
      if (rDate >= startDate && rDate <= endDate) {
        const bucket = bucketsByName.get(normalizeTechName(srv.technician_name));
        if (bucket) {
          bucket.actualService += 1;
          const mNum = extractMonthNum(rDate);
          if (mNum > 0) bucket.byMonth[mNum].service += 1;

          const dur = calculateDurationLabel(srv.jam_masuk, srv.jam_keluar);
          if (!dur.isInvalid && dur.minutes !== null && dur.minutes >= 0 && dur.minutes <= 720) {
            bucket.serviceDurSum += dur.minutes;
            bucket.serviceDurCount += 1;
          }
        }
      }

      const normSn = String(srv.sn || "").trim().toUpperCase();
      if (normSn && normSn !== "-" && normSn !== "N/A" && rDate.length === 10) {
        const list = serviceBySn.get(normSn) || [];
        list.push({
          sn: normSn,
          client_name: String(srv.client_name || "-").trim(),
          report_date: rDate,
          technician_name: String(srv.technician_name || "-").trim(),
          issue: String(srv.issue || "-").trim(),
          created_at: String(srv.created_at || ""),
        });
        serviceBySn.set(normSn, list);
      }
    }

    for (const snList of serviceBySn.values()) {
      if (snList.length < 2) continue;
      snList.sort((a, b) => {
        const dCmp = a.report_date.localeCompare(b.report_date);
        if (dCmp !== 0) return dCmp;
        return a.created_at.localeCompare(b.created_at);
      });

      for (let i = 1; i < snList.length; i++) {
        const prev = snList[i - 1];
        const curr = snList[i];
        if (curr.report_date < startDate || curr.report_date > endDate) continue;

        const daysApart = diffDaysIso(prev.report_date, curr.report_date);
        if (daysApart < 0) continue;

        const prevBucket = bucketsByName.get(normalizeTechName(prev.technician_name));
        if (!prevBucket) continue;

        const prevTarget =
          customTargetsMap[`TECH:${prevBucket.technicianId}`] || targets;
        if (daysApart <= prevTarget.repeat_cr_window_days) {
          prevBucket.repeatCrCount += 1;
          const mNum = extractMonthNum(curr.report_date);
          if (mNum > 0) prevBucket.byMonth[mNum].repeatCr += 1;

          prevBucket.repeatCrDetails.push({
            sn: curr.sn,
            client_name: curr.client_name || prev.client_name || "-",
            prev_date: prev.report_date,
            repeat_date: curr.report_date,
            days_apart: daysApart,
            complaint: curr.issue || "-",
            prev_technician: prev.technician_name,
            repeat_technician: curr.technician_name,
          });
        }
      }
    }

    // Agregasi Service Call
    for (const call of callRows) {
      const bucket =
        (call.assigned_user_id ? bucketsByUserId.get(call.assigned_user_id) : undefined) ||
        bucketsByName.get(normalizeTechName(call.technician_name));
      if (!bucket) continue;
      bucket.totalCalls += 1;
      const isDone = String(call.status || "").trim().toLowerCase() === "selesai";
      if (isDone) bucket.completedCalls += 1;
      const mNum = extractMonthNum(call.tanggal);
      if (mNum > 0) {
        bucket.byMonth[mNum].serviceCallTotal += 1;
        if (isDone) bucket.byMonth[mNum].serviceCallDone += 1;
      }
    }

    // Agregasi Absensi
    const PRESENT_STATUSES = new Set(["HADIR", "TERLAMBAT", "DINAS_LUAR"]);
    for (const att of attendanceRows) {
      const bucket =
        (att.user_id ? bucketsByUserId.get(att.user_id) : undefined) ||
        bucketsByName.get(normalizeTechName(att.employee_name));
      if (!bucket) continue;

      const statusUpper = String(att.status || "").trim().toUpperCase();
      if (!PRESENT_STATUSES.has(statusUpper)) continue;

      bucket.attendanceDays += 1;
      const lateMin = Number(att.late_minutes || 0);
      const isLate =
        statusUpper === "TERLAMBAT" || (statusUpper !== "DINAS_LUAR" && lateMin > 0);
      if (isLate) {
        bucket.lateDays += 1;
      } else {
        bucket.onTimeDays += 1;
      }

      const mNum = extractMonthNum(att.attendance_date);
      if (mNum > 0) {
        bucket.byMonth[mNum].attendanceDays += 1;
        if (!isLate) bucket.byMonth[mNum].onTimeDays += 1;
      }
    }

    // Agregasi Tarik Mesin (prioritas teknisi_id, fallback teknisi_name)
    for (const w of withdrawalRows) {
      const tid = String(w.teknisi_id || "").trim();
      const bucket =
        (tid ? bucketsById.get(tid) || bucketsByUserId.get(tid) : undefined) ||
        bucketsByName.get(normalizeTechName(w.teknisi_name));
      if (!bucket) continue;

      bucket.withdrawalsCount += 1;
      const mNum = extractMonthNum(w.withdrawal_date);
      if (mNum > 0) {
        bucket.byMonth[mNum].withdrawals += 1;
      }
      bucket.withdrawalDetails.push({
        id: String(w.id),
        withdrawal_date: String(w.withdrawal_date || "").slice(0, 10) || "-",
        sn: String(w.sn || "-").trim(),
        machine_type: String(w.machine_type || "-").trim(),
        client_pt: String(w.client_pt || "-").trim(),
        branch_name: String(w.branch_name || "-").trim(),
      });
    }

    // Mode khusus Rapor 1 Tahun (1 teknisi)
    if (isAnnualDetailMode) {
      const b = bucketsById.get(targetTechnicianId)!;
      const customTarget = customTargetsMap[`TECH:${b.technicianId}`];
      const appliedTarget = customTarget || targets;
      const { breakdown, activeMonthsCount, avgScore } = buildMonthlyBreakdown(
        b.byMonth,
        appliedTarget
      );
      const { grade: annualGrade, label: annualGradeLabel } = resolveKpiGrade(avgScore);

      const detailPayload: TechAnnualDetailResponse = {
        year,
        technicianId: b.technicianId,
        name: b.name,
        branch: b.branch,
        hasCustomTarget: Boolean(customTarget),
        appliedTarget,
        activeMonthsCount,
        avgScore,
        annualGrade,
        annualGradeLabel,
        totals: {
          pm: b.actualPm,
          service: b.actualService,
          serviceCallDone: b.completedCalls,
          serviceCallTotal: b.totalCalls,
          repeatCr: b.repeatCrCount,
          withdrawals: b.withdrawalsCount,
          attendanceDays: b.attendanceDays,
          onTimeDays: b.onTimeDays,
        },
        monthlyBreakdown: breakdown,
        withdrawalDetails: b.withdrawalDetails,
      };

      return NextResponse.json(detailPayload, {
        headers: { "Cache-Control": "no-store" },
      });
    }

    // Hitung skor KPI & ranking (mode bulanan atau 1 tahun full)
    const computedRows: TechKpiRow[] = [];
    for (const b of bucketsByName.values()) {
      const customKey = `TECH:${b.technicianId}`;
      const customTarget = customTargetsMap[customKey];
      const appliedTarget = customTarget || targets;
      const hasCustomTarget = Boolean(customTarget);

      const pmAvg = b.pmDurCount > 0 ? Math.round(b.pmDurSum / b.pmDurCount) : null;
      const srvAvg =
        b.serviceDurCount > 0 ? Math.round(b.serviceDurSum / b.serviceDurCount) : null;
      const totalDurCount = b.pmDurCount + b.serviceDurCount;
      const combinedAvg =
        totalDurCount > 0
          ? Math.round((b.pmDurSum + b.serviceDurSum) / totalDurCount)
          : null;

      if (isAnnual) {
        const { breakdown, activeMonthsCount, avgScore } = buildMonthlyBreakdown(
          b.byMonth,
          appliedTarget
        );
        const effMonths = Math.max(1, activeMonthsCount);
        const annualTargetPm = appliedTarget.target_pm_monthly * effMonths;
        const annualTargetService = appliedTarget.target_service_monthly * effMonths;
        const annualMaxRepeatCr = appliedTarget.max_repeat_cr_monthly * effMonths;

        const aggScores = computeComponentScores(
          {
            actualPm: b.actualPm,
            actualService: b.actualService,
            completedCalls: b.completedCalls,
            totalCalls: b.totalCalls,
            attendanceDays: b.attendanceDays,
            onTimeDays: b.onTimeDays,
            repeatCrCount: b.repeatCrCount,
          },
          {
            ...appliedTarget,
            target_pm_monthly: annualTargetPm,
            target_service_monthly: annualTargetService,
            max_repeat_cr_monthly: annualMaxRepeatCr,
          }
        );

        const { grade, label: gradeLabel } = resolveKpiGrade(avgScore);

        computedRows.push({
          rank: 0,
          technicianId: b.technicianId,
          userId: b.userId,
          name: b.name,
          branch: b.branch,
          phone: b.phone,
          actualPm: b.actualPm,
          targetPm: annualTargetPm,
          pmBwCopy: b.pmBwCopy,
          pmColorCopy: b.pmColorCopy,
          pmTotalCopy: b.pmBwCopy + b.pmColorCopy,
          pmAvgDurationMinutes: pmAvg,
          scorePm: round1(aggScores.scorePmRaw),
          weightedPm: aggScores.weightedPm,
          actualService: b.actualService,
          targetService: annualTargetService,
          serviceAvgDurationMinutes: srvAvg,
          scoreService: round1(aggScores.scoreServiceRaw),
          weightedService: aggScores.weightedService,
          avgDurationMinutes: combinedAvg,
          avgDurationLabel: formatMinutesToDuration(combinedAvg),
          completedCalls: b.completedCalls,
          totalCalls: b.totalCalls,
          scoreCall: round1(aggScores.scoreCallRaw),
          weightedCall: aggScores.weightedCall,
          attendanceDays: b.attendanceDays,
          onTimeDays: b.onTimeDays,
          lateDays: b.lateDays,
          hasAttendanceData: b.attendanceDays > 0,
          scoreAttendance: round1(aggScores.scoreAttendanceRaw),
          weightedAttendance: aggScores.weightedAttendance,
          repeatCrCount: b.repeatCrCount,
          maxRepeatCr: annualMaxRepeatCr,
          repeatCrWindowDays: appliedTarget.repeat_cr_window_days,
          scoreRepeatCr: round1(aggScores.scoreRepeatCrRaw),
          weightedRepeatCr: aggScores.weightedRepeatCr,
          repeatCrDetails: b.repeatCrDetails,
          withdrawalsCount: b.withdrawalsCount,
          withdrawalDetails: b.withdrawalDetails,
          totalVisits: b.actualPm + b.actualService + b.completedCalls,
          totalScore: avgScore,
          grade,
          gradeLabel,
          hasCustomTarget,
          appliedTarget,
          activeMonthsCount,
          monthlyBreakdown: breakdown,
        });
      } else {
        const scores = computeComponentScores(
          {
            actualPm: b.actualPm,
            actualService: b.actualService,
            completedCalls: b.completedCalls,
            totalCalls: b.totalCalls,
            attendanceDays: b.attendanceDays,
            onTimeDays: b.onTimeDays,
            repeatCrCount: b.repeatCrCount,
          },
          appliedTarget
        );
        const { grade, label: gradeLabel } = resolveKpiGrade(scores.totalScore);

        computedRows.push({
          rank: 0,
          technicianId: b.technicianId,
          userId: b.userId,
          name: b.name,
          branch: b.branch,
          phone: b.phone,
          actualPm: b.actualPm,
          targetPm: appliedTarget.target_pm_monthly,
          pmBwCopy: b.pmBwCopy,
          pmColorCopy: b.pmColorCopy,
          pmTotalCopy: b.pmBwCopy + b.pmColorCopy,
          pmAvgDurationMinutes: pmAvg,
          scorePm: round1(scores.scorePmRaw),
          weightedPm: scores.weightedPm,
          actualService: b.actualService,
          targetService: appliedTarget.target_service_monthly,
          serviceAvgDurationMinutes: srvAvg,
          scoreService: round1(scores.scoreServiceRaw),
          weightedService: scores.weightedService,
          avgDurationMinutes: combinedAvg,
          avgDurationLabel: formatMinutesToDuration(combinedAvg),
          completedCalls: b.completedCalls,
          totalCalls: b.totalCalls,
          scoreCall: round1(scores.scoreCallRaw),
          weightedCall: scores.weightedCall,
          attendanceDays: b.attendanceDays,
          onTimeDays: b.onTimeDays,
          lateDays: b.lateDays,
          hasAttendanceData: b.attendanceDays > 0,
          scoreAttendance: round1(scores.scoreAttendanceRaw),
          weightedAttendance: scores.weightedAttendance,
          repeatCrCount: b.repeatCrCount,
          maxRepeatCr: appliedTarget.max_repeat_cr_monthly,
          repeatCrWindowDays: appliedTarget.repeat_cr_window_days,
          scoreRepeatCr: round1(scores.scoreRepeatCrRaw),
          weightedRepeatCr: scores.weightedRepeatCr,
          repeatCrDetails: b.repeatCrDetails,
          withdrawalsCount: b.withdrawalsCount,
          withdrawalDetails: b.withdrawalDetails,
          totalVisits: b.actualPm + b.actualService + b.completedCalls,
          totalScore: scores.totalScore,
          grade,
          gradeLabel,
          hasCustomTarget,
          appliedTarget,
        });
      }
    }

    computedRows.sort((a, b) => {
      if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
      if (b.totalVisits !== a.totalVisits) return b.totalVisits - a.totalVisits;
      return a.name.localeCompare(b.name, "id");
    });

    computedRows.forEach((r, idx) => {
      r.rank = idx + 1;
    });

    const gradeCounts: Record<TechKpiGrade, number> = { A: 0, B: 0, C: 0, D: 0 };
    let scoreSum = 0;
    let achievedTargetCount = 0;
    let needsCoachingCount = 0;

    for (const r of computedRows) {
      gradeCounts[r.grade] += 1;
      scoreSum += r.totalScore;
      if (r.totalScore >= 70) achievedTargetCount += 1;
      if (r.totalScore < 55) needsCoachingCount += 1;
    }

    const totalTechnicians = computedRows.length;
    const avgScore = totalTechnicians > 0 ? round1(scoreSum / totalTechnicians) : 0;
    const top = computedRows[0] || null;

    const payload: TechKpiResponse = {
      month,
      isAnnual,
      year,
      selectedBranch,
      allowedBranches,
      canEditTargets:
        profile.role === "ADMIN" || profile.role === "MANAGER_TEKNISI",
      targets,
      customTargetsMap,
      summary: {
        totalTechnicians,
        avgScore,
        topPerformer: top
          ? { name: top.name, branch: top.branch, score: top.totalScore }
          : null,
        achievedTargetCount,
        needsCoachingCount,
        gradeCounts,
      },
      rows: computedRows,
    };

    return NextResponse.json(payload, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    console.error("[GET /api/teknisi/kpi]", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal memuat KPI teknisi." },
      { status: 500 }
    );
  }
}
