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
  normalizeTechName,
  resolveKpiGrade,
  type TechKpiGrade,
  type TechKpiResponse,
  type TechKpiRow,
  type TechKpiTargetConfig,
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

async function fetchAllPaginated<T>(
  fetchPage: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>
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

    const rawMonth = Number(searchParams.get("month"));
    const rawYear = Number(searchParams.get("year"));
    const month =
      Number.isInteger(rawMonth) && rawMonth >= 1 && rawMonth <= 12
        ? rawMonth
        : wibNow.month;
    const year =
      Number.isInteger(rawYear) && rawYear >= 2020 && rawYear <= 2100
        ? rawYear
        : wibNow.year;

    const { allowedBranches } = await resolveAllowedBranches(profile);
    const requestedBranch = (searchParams.get("branch") || "ALL").trim();

    let selectedBranch = "ALL";
    let effectiveBranches = allowedBranches;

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

    const lastDay = new Date(year, month, 0).getDate();
    const mm = String(month).padStart(2, "0");
    const startDate = `${year}-${mm}-01`;
    const endDate = `${year}-${mm}-${String(lastDay).padStart(2, "0")}`;

    const admin = getAdminSupabase();

    // 1. Target (DEFAULT + semua TECH:*) & master teknisi
    const [targetRes, techRes] = await Promise.all([
      admin
        .from("tech_kpi_targets")
        .select(
          "scope_key, target_pm_monthly, target_service_monthly, weight_pm, weight_service, weight_service_call, weight_attendance, updated_by, updated_at"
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
      weight_pm: Number(raw.weight_pm ?? 40),
      weight_service: Number(raw.weight_service ?? 30),
      weight_service_call: Number(raw.weight_service_call ?? 15),
      weight_attendance: Number(raw.weight_attendance ?? 15),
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

    for (const row of techRes.data || []) {
      const rel = row.branch as unknown as { name?: string } | { name?: string }[] | null;
      const bObj = Array.isArray(rel) ? rel[0] : rel;
      const branchName = String(bObj?.name || "").trim();
      if (effectiveBranches.length > 0 && !branchMatches(branchName, effectiveBranches)) {
        continue;
      }
      if (effectiveBranches.length === 0) continue;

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
      };
      bucketsByName.set(normName, bucket);
      if (bucket.userId) {
        bucketsByUserId.set(bucket.userId, bucket);
      }
    }

    // 2. Tarik 4 sumber metrik secara paralel (hanya kolom yang diperlukan)
    const [pmRows, serviceRows, callRows, attendanceRows] = await Promise.all([
      fetchAllPaginated<{
        technician_name: string | null;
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
            "technician_name, time_in, time_out, counter_start, counter_end, counter_color_awal, counter_color_akhir"
          )
          .gte("tanggal", startDate)
          .lte("tanggal", endDate)
          .range(from, to)
      ),
      fetchAllPaginated<{
        technician_name: string | null;
        jam_masuk: string | null;
        jam_keluar: string | null;
      }>((from, to) =>
        admin
          .from("tech_service_reports")
          .select("technician_name, jam_masuk, jam_keluar")
          .gte("report_date", startDate)
          .lte("report_date", endDate)
          .range(from, to)
      ),
      fetchAllPaginated<{
        technician_name: string | null;
        assigned_user_id: string | null;
        status: string | null;
      }>((from, to) =>
        admin
          .from("tech_service_calls")
          .select("technician_name, assigned_user_id, status")
          .gte("tanggal", startDate)
          .lte("tanggal", endDate)
          .range(from, to)
      ),
      fetchAllPaginated<{
        user_id: string | null;
        employee_name: string | null;
        late_minutes: number | null;
        status: string | null;
      }>((from, to) =>
        admin
          .from("employee_attendances")
          .select("user_id, employee_name, late_minutes, status")
          .gte("attendance_date", startDate)
          .lte("attendance_date", endDate)
          .range(from, to)
      ),
    ]);

    // Agregasi PM
    for (const pm of pmRows) {
      const bucket = bucketsByName.get(normalizeTechName(pm.technician_name));
      if (!bucket) continue;
      bucket.actualPm += 1;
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

    // Agregasi Service Sewa
    for (const srv of serviceRows) {
      const bucket = bucketsByName.get(normalizeTechName(srv.technician_name));
      if (!bucket) continue;
      bucket.actualService += 1;
      const dur = calculateDurationLabel(srv.jam_masuk, srv.jam_keluar);
      if (!dur.isInvalid && dur.minutes !== null && dur.minutes >= 0 && dur.minutes <= 720) {
        bucket.serviceDurSum += dur.minutes;
        bucket.serviceDurCount += 1;
      }
    }

    // Agregasi Service Call
    for (const call of callRows) {
      const bucket =
        (call.assigned_user_id ? bucketsByUserId.get(call.assigned_user_id) : undefined) ||
        bucketsByName.get(normalizeTechName(call.technician_name));
      if (!bucket) continue;
      bucket.totalCalls += 1;
      if (String(call.status || "").trim().toLowerCase() === "selesai") {
        bucket.completedCalls += 1;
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
      const isLate = statusUpper === "TERLAMBAT" || (statusUpper !== "DINAS_LUAR" && lateMin > 0);
      if (isLate) {
        bucket.lateDays += 1;
      } else {
        bucket.onTimeDays += 1;
      }
    }

    // Hitung skor KPI & ranking (gunakan target khusus TECH:<id> jika ada, else DEFAULT)
    const computedRows: TechKpiRow[] = [];
    for (const b of bucketsByName.values()) {
      const customKey = `TECH:${b.technicianId}`;
      const customTarget = customTargetsMap[customKey];
      const appliedTarget = customTarget || targets;
      const hasCustomTarget = Boolean(customTarget);

      const scorePmRaw =
        appliedTarget.target_pm_monthly > 0
          ? Math.min(100, (b.actualPm / appliedTarget.target_pm_monthly) * 100)
          : 0;
      const scoreServiceRaw =
        appliedTarget.target_service_monthly > 0
          ? Math.min(100, (b.actualService / appliedTarget.target_service_monthly) * 100)
          : 0;
      const scoreCallRaw =
        b.totalCalls > 0 ? (b.completedCalls / b.totalCalls) * 100 : 100;
      const scoreAttendanceRaw =
        b.attendanceDays > 0
          ? Math.min(100, (b.onTimeDays / b.attendanceDays) * 100)
          : 0;

      const weightedPm = round1((scorePmRaw * appliedTarget.weight_pm) / 100);
      const weightedService = round1((scoreServiceRaw * appliedTarget.weight_service) / 100);
      const weightedCall = round1((scoreCallRaw * appliedTarget.weight_service_call) / 100);
      const weightedAttendance = round1(
        (scoreAttendanceRaw * appliedTarget.weight_attendance) / 100
      );

      const totalScore = round1(
        (scorePmRaw * appliedTarget.weight_pm +
          scoreServiceRaw * appliedTarget.weight_service +
          scoreCallRaw * appliedTarget.weight_service_call +
          scoreAttendanceRaw * appliedTarget.weight_attendance) /
          100
      );

      const { grade, label: gradeLabel } = resolveKpiGrade(totalScore);

      const pmAvg = b.pmDurCount > 0 ? Math.round(b.pmDurSum / b.pmDurCount) : null;
      const srvAvg =
        b.serviceDurCount > 0 ? Math.round(b.serviceDurSum / b.serviceDurCount) : null;
      const totalDurCount = b.pmDurCount + b.serviceDurCount;
      const combinedAvg =
        totalDurCount > 0
          ? Math.round((b.pmDurSum + b.serviceDurSum) / totalDurCount)
          : null;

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
        scorePm: round1(scorePmRaw),
        weightedPm,
        actualService: b.actualService,
        targetService: appliedTarget.target_service_monthly,
        serviceAvgDurationMinutes: srvAvg,
        scoreService: round1(scoreServiceRaw),
        weightedService,
        avgDurationMinutes: combinedAvg,
        avgDurationLabel: formatMinutesToDuration(combinedAvg),
        completedCalls: b.completedCalls,
        totalCalls: b.totalCalls,
        scoreCall: round1(scoreCallRaw),
        weightedCall,
        attendanceDays: b.attendanceDays,
        onTimeDays: b.onTimeDays,
        lateDays: b.lateDays,
        hasAttendanceData: b.attendanceDays > 0,
        scoreAttendance: round1(scoreAttendanceRaw),
        weightedAttendance,
        totalVisits: b.actualPm + b.actualService + b.completedCalls,
        totalScore,
        grade,
        gradeLabel,
        hasCustomTarget,
        appliedTarget,
      });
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
