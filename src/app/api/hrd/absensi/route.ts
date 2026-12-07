import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getSessionProfile, hasRole } from "@/lib/auth-server";
import { matchesYearMonth } from "@/lib/month-filter";
import type { UserRole } from "@/types/database";

const ALLOWED_ROLES: UserRole[] = ["ADMIN", "HRD"];

function getAdminSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );
}

export async function GET(req: NextRequest) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, ALLOWED_ROLES)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const sp = req.nextUrl.searchParams;
  const branch = (sp.get("branch") || "ALL").trim();
  const status = (sp.get("status") || "ALL").trim();
  const year = (sp.get("year") || "").trim();
  const month = (sp.get("month") || "").trim();

  const admin = getAdminSupabase();
  const [attRes, empRes, branchRes] = await Promise.all([
    admin.from("hrd_attendance").select("*").order("attendance_date", { ascending: false }).order("created_at", { ascending: false }).limit(5000),
    admin.from("hrd_employees").select("id, full_name, division, branch_name, status").eq("status", "AKTIF").order("full_name", { ascending: true }).limit(3000),
    admin.from("tech_branches").select("id, code, name").eq("is_active", true).order("name", { ascending: true }),
  ]);

  if (attRes.error) return NextResponse.json({ error: attRes.error.message }, { status: 500 });

  let rows = attRes.data || [];
  if (branch !== "ALL") rows = rows.filter((r) => String(r.branch_name || "").toLowerCase() === branch.toLowerCase());
  if (status !== "ALL") rows = rows.filter((r) => r.status === status);
  if (year || month) rows = rows.filter((r) => matchesYearMonth(r.attendance_date, year, month));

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
  const employeeName = String(body.employee_name || "").trim();
  if (!employeeName) return NextResponse.json({ error: "Karyawan wajib dipilih" }, { status: 400 });

  const admin = getAdminSupabase();
  const { data, error } = await admin
    .from("hrd_attendance")
    .insert({
      employee_id: body.employee_id || null,
      employee_name: employeeName,
      division: body.division || null,
      branch_name: body.branch_name || "Pusat",
      attendance_date: body.attendance_date || new Date().toISOString().slice(0, 10),
      check_in: body.check_in || null,
      check_out: body.check_out || null,
      status: body.status || "HADIR",
      notes: body.notes || null,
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
  const id = String(body.id || "").trim();
  if (!id) return NextResponse.json({ error: "ID wajib diisi" }, { status: 400 });

  const updates: Record<string, unknown> = {};
  for (const k of ["attendance_date", "check_in", "check_out", "status", "notes"]) {
    if (body[k] !== undefined) updates[k] = body[k] === "" ? null : body[k];
  }

  const admin = getAdminSupabase();
  const { data, error } = await admin.from("hrd_attendance").update(updates).eq("id", id).select("*").single();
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
  const { error } = await admin.from("hrd_attendance").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ success: true });
}
