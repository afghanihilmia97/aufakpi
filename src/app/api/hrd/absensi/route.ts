import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { getSessionProfile, hasRole } from "@/lib/auth-server";
import { matchesYearMonth } from "@/lib/month-filter";
import type { UserRole } from "@/types/database";

const optStr = (max = 200) =>
  z.preprocess((v) => (v === "" ? null : v), z.string().trim().max(max).nullable().optional());
const optUuid = z.preprocess((v) => (v === "" ? null : v), z.string().uuid().nullable().optional());

const STATUS_ENUM = z.enum(["HADIR", "TERLAMBAT", "DINAS_LUAR", "IZIN", "SAKIT", "CUTI", "ALPHA"]);

const attendanceCreateSchema = z.object({
  employee_id: optUuid,
  employee_name: z.string().trim().min(2, "Karyawan wajib dipilih").max(160),
  division: optStr(60),
  branch_name: z.string().trim().min(2).max(80).default("Pusat"),
  attendance_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .default(() => new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10)),
  check_in: optStr(20),
  check_out: optStr(20),
  work_mode: z.enum(["KANTOR", "DINAS_LUAR"]).optional().default("KANTOR"),
  status: STATUS_ENUM.default("HADIR"),
  notes: optStr(1000),
});

const attendancePatchSchema = z.object({
  id: z.string().uuid("ID absensi tidak valid"),
  attendance_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  check_in: optStr(20),
  check_out: optStr(20),
  work_mode: z.enum(["KANTOR", "DINAS_LUAR"]).optional(),
  status: STATUS_ENUM.optional(),
  notes: optStr(1000),
});

const ALLOWED_ROLES: UserRole[] = ["ADMIN", "HRD"];

function getAdminSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );
}

function calcLateMinutes(checkIn?: string | null): number {
  if (!checkIn) return 0;
  const match = String(checkIn).match(/^(\d{1,2}):(\d{2})/);
  if (!match) return 0;
  const total = Number(match[1]) * 60 + Number(match[2]);
  return Math.max(0, total - 8 * 60);
}

export async function GET(req: NextRequest) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, ALLOWED_ROLES)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const sp = req.nextUrl.searchParams;
  const branch = (sp.get("branch") || "ALL").trim();
  const division = (sp.get("division") || "ALL").trim();
  const status = (sp.get("status") || "ALL").trim();
  const year = (sp.get("year") || "").trim();
  const month = (sp.get("month") || "").trim();

  const admin = getAdminSupabase();
  const [attRes, empRes, branchRes] = await Promise.all([
    admin
      .from("employee_attendances")
      .select("*")
      .order("attendance_date", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(5000),
    admin
      .from("hrd_employees")
      .select("id, full_name, division, branch_name, status")
      .eq("status", "AKTIF")
      .order("full_name", { ascending: true })
      .limit(3000),
    admin
      .from("tech_branches")
      .select("id, code, name")
      .eq("is_active", true)
      .order("name", { ascending: true }),
  ]);

  if (attRes.error) return NextResponse.json({ error: attRes.error.message }, { status: 500 });

  let rows = attRes.data || [];
  if (branch !== "ALL") {
    rows = rows.filter((r) => String(r.branch_name || "").toLowerCase() === branch.toLowerCase());
  }
  if (division !== "ALL") {
    rows = rows.filter((r) => String(r.division || "").toLowerCase() === division.toLowerCase());
  }
  if (status !== "ALL") {
    rows = rows.filter((r) => r.status === status);
  }
  if (year || month) {
    rows = rows.filter((r) => matchesYearMonth(r.attendance_date, year, month));
  }

  return NextResponse.json({
    data: rows,
    employees: empRes.data || [],
    branches: branchRes.data || [],
  });
}

export async function POST(req: NextRequest) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, ALLOWED_ROLES)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await req.json();
  const parsed = attendanceCreateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Validasi absensi gagal" },
      { status: 400 }
    );
  }

  const lateMinutes =
    parsed.data.status === "TERLAMBAT" || parsed.data.status === "HADIR"
      ? calcLateMinutes(parsed.data.check_in)
      : 0;

  const admin = getAdminSupabase();
  const { data, error } = await admin
    .from("employee_attendances")
    .insert({
      ...parsed.data,
      late_minutes: lateMinutes,
      early_leave_minutes: 0,
      source: "MANUAL_HRD",
      created_by: profile.id,
    })
    .select("*")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ data }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, ALLOWED_ROLES)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await req.json();
  const parsed = attendancePatchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Validasi update gagal" },
      { status: 400 }
    );
  }

  const { id, ...updates } = parsed.data;
  const payload: Record<string, unknown> = {
    ...updates,
    updated_at: new Date().toISOString(),
  };
  if (updates.check_in !== undefined) {
    payload.late_minutes = calcLateMinutes(updates.check_in);
  }

  const admin = getAdminSupabase();
  const { data, error } = await admin
    .from("employee_attendances")
    .update(payload)
    .eq("id", id)
    .select("*")
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ data });
}

export async function DELETE(req: NextRequest) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, ALLOWED_ROLES)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const id = req.nextUrl.searchParams.get("id");
  if (!id) return NextResponse.json({ error: "ID wajib diisi" }, { status: 400 });

  const admin = getAdminSupabase();
  const { error } = await admin.from("employee_attendances").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ success: true });
}
