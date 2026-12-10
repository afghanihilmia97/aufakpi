import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getSessionProfile, hasRole } from "@/lib/auth-server";
import type { UserRole } from "@/types/database";

const ALLOWED_ROLES: UserRole[] = ["ADMIN", "HRD"];

function getAdminSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );
}

function diffDaysFromToday(dateStr?: string | null): number | null {
  if (!dateStr) return null;
  const now = new Date();
  const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const target = new Date(`${String(dateStr).slice(0, 10)}T00:00:00Z`).getTime();
  if (Number.isNaN(target)) return null;
  return Math.floor((target - todayUtc) / 86400000);
}

export async function GET(req: NextRequest) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, ALLOWED_ROLES)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const sp = req.nextUrl.searchParams;
  const summaryOnly = sp.get("summaryOnly") === "1";
  const branchParam = (sp.get("branch") || "ALL").trim();
  const admin = getAdminSupabase();

  if (summaryOnly) {
    const { count } = await admin
      .from("employee_leave_requests")
      .select("id", { count: "exact", head: true })
      .eq("approval_status", "PENDING_HRD");
    return NextResponse.json({ pendingLeavesCount: count || 0 });
  }

  const wibNow = new Date(Date.now() + 7 * 60 * 60 * 1000);
  const todayIso = wibNow.toISOString().slice(0, 10);

  const [empRes, attRes, leaveRes, branchRes] = await Promise.all([
    admin.from("hrd_employees").select("*").order("full_name", { ascending: true }).limit(3000),
    admin.from("employee_attendances").select("*").eq("attendance_date", todayIso).limit(3000),
    admin.from("employee_leave_requests").select("*").order("created_at", { ascending: false }).limit(1000),
    admin.from("tech_branches").select("id, code, name").eq("is_active", true).order("name", { ascending: true }),
  ]);

  if (empRes.error) return NextResponse.json({ error: empRes.error.message }, { status: 500 });

  const matchBranch = (b?: string | null) =>
    branchParam === "ALL" || String(b || "").trim().toLowerCase() === branchParam.toLowerCase();

  const employees = (empRes.data || []).filter((e) => matchBranch(e.branch_name));
  const activeEmployees = employees.filter((e) => e.status === "AKTIF");
  const todayAttendance = (attRes.data || []).filter((a) => matchBranch(a.branch_name));
  const leaves = (leaveRes.data || []).filter((l) => matchBranch(l.branch_name));

  // Breakdown divisi
  const teknisiCount = activeEmployees.filter((e) => e.division === "Teknisi").length;
  const salesCount = activeEmployees.filter((e) => e.division === "Sales").length;
  const officeCount = Math.max(0, activeEmployees.length - teknisiCount - salesCount);

  // Sebaran Karyawan per Divisi (grafik bar)
  const divMap = new Map<string, number>();
  for (const e of activeEmployees) {
    const d = e.division || "Lainnya";
    divMap.set(d, (divMap.get(d) || 0) + 1);
  }
  const divisionDistribution = Array.from(divMap.entries())
    .map(([division, total]) => ({ division, total }))
    .sort((a, b) => b.total - a.total);

  // Kehadiran Hari Ini (real-time dari employee_attendances + employee_leave_requests APPROVED)
  const hadirToday = todayAttendance.filter((a) => a.status === "HADIR" || a.status === "DINAS_LUAR").length;
  const terlambatToday = todayAttendance.filter((a) => a.status === "TERLAMBAT").length;
  const izinToday = todayAttendance.filter((a) => a.status === "IZIN" || a.status === "SAKIT").length;
  const approvedLeavesToday = leaves.filter(
    (l) =>
      l.approval_status === "APPROVED" &&
      String(l.start_date || "") <= todayIso &&
      String(l.end_date || "") >= todayIso
  ).length;
  const attCutiToday = todayAttendance.filter((a) => a.status === "CUTI").length;
  const cutiToday = Math.max(approvedLeavesToday, attCutiToday);
  const totalMasukToday = hadirToday + terlambatToday;
  const attendancePct =
    activeEmployees.length > 0
      ? Math.min(100, Math.round((totalMasukToday / activeEmployees.length) * 1000) / 10)
      : 0;

  // Pengajuan Cuti Menunggu Tahap 3 HRD (dari employee_leave_requests)
  const pendingLeaves = leaves
    .filter((l) => l.approval_status === "PENDING_HRD")
    .map((l) => ({
      ...l,
      status: l.approval_status,
    }));

  // Kontrak PKWT Habis (H-30 atau sudah lewat)
  const expiringContracts = activeEmployees
    .filter((e) => e.employment_type === "PKWT" && e.contract_end_date)
    .map((e) => ({
      id: e.id,
      nip: e.nip || "-",
      full_name: e.full_name,
      division: e.division,
      position: e.position || "-",
      branch_name: e.branch_name,
      contract_end_date: e.contract_end_date as string,
      days_left: diffDaysFromToday(e.contract_end_date) ?? 999,
    }))
    .filter((e) => e.days_left <= 30)
    .sort((a, b) => a.days_left - b.days_left);

  return NextResponse.json({
    branches: branchRes.data || [],
    kpi: {
      totalActiveEmployees: activeEmployees.length,
      teknisiCount,
      salesCount,
      officeCount,
      attendancePct,
      hadirToday,
      terlambatToday,
      izinToday,
      cutiToday,
      pendingLeavesCount: pendingLeaves.length,
      expiringContractsCount: expiringContracts.length,
    },
    divisionDistribution,
    expiringContracts: expiringContracts.slice(0, 12),
    pendingLeaves: pendingLeaves.slice(0, 20),
  });
}
