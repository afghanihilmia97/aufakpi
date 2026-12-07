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

function computeGrade(score: number): string {
  if (score >= 85) return "A";
  if (score >= 75) return "B";
  if (score >= 60) return "C";
  return "D";
}

export async function GET(req: NextRequest) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, ALLOWED_ROLES)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const sp = req.nextUrl.searchParams;
  const branch = (sp.get("branch") || "ALL").trim();
  const year = (sp.get("year") || "").trim();
  const month = (sp.get("month") || "").trim();

  const admin = getAdminSupabase();
  const [evalRes, empRes, branchRes] = await Promise.all([
    admin.from("hrd_kpi_evaluations").select("*").order("eval_period", { ascending: false }).order("created_at", { ascending: false }).limit(3000),
    admin.from("hrd_employees").select("id, full_name, division, branch_name").eq("status", "AKTIF").order("full_name", { ascending: true }).limit(3000),
    admin.from("tech_branches").select("id, code, name").eq("is_active", true).order("name", { ascending: true }),
  ]);

  if (evalRes.error) return NextResponse.json({ error: evalRes.error.message }, { status: 500 });

  let rows = evalRes.data || [];
  if (branch !== "ALL") rows = rows.filter((r) => String(r.branch_name || "").toLowerCase() === branch.toLowerCase());
  if (year || month) rows = rows.filter((r) => matchesYearMonth(r.eval_period, year, month));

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
  const evalPeriod = String(body.eval_period || "").trim();
  if (!employeeName || !evalPeriod) {
    return NextResponse.json({ error: "Karyawan dan periode evaluasi wajib diisi" }, { status: 400 });
  }

  const att = Math.max(0, Math.min(100, Number(body.attendance_score || 0)));
  const perf = Math.max(0, Math.min(100, Number(body.performance_score || 0)));
  const attit = Math.max(0, Math.min(100, Number(body.attitude_score || 0)));
  const totalScore = Math.round(((att + perf + attit) / 3) * 100) / 100;
  const grade = computeGrade(totalScore);

  const admin = getAdminSupabase();
  const { data, error } = await admin
    .from("hrd_kpi_evaluations")
    .insert({
      employee_id: body.employee_id || null,
      employee_name: employeeName,
      division: body.division || null,
      branch_name: body.branch_name || "Pusat",
      eval_period: evalPeriod,
      attendance_score: att,
      performance_score: perf,
      attitude_score: attit,
      total_score: totalScore,
      grade,
      notes: body.notes || null,
      evaluator_name: body.evaluator_name || profile.full_name || "HRD",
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

  const att = Math.max(0, Math.min(100, Number(body.attendance_score || 0)));
  const perf = Math.max(0, Math.min(100, Number(body.performance_score || 0)));
  const attit = Math.max(0, Math.min(100, Number(body.attitude_score || 0)));
  const totalScore = Math.round(((att + perf + attit) / 3) * 100) / 100;
  const grade = computeGrade(totalScore);

  const admin = getAdminSupabase();
  const { data, error } = await admin
    .from("hrd_kpi_evaluations")
    .update({
      attendance_score: att,
      performance_score: perf,
      attitude_score: attit,
      total_score: totalScore,
      grade,
      notes: body.notes ?? null,
    })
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
  const { error } = await admin.from("hrd_kpi_evaluations").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ success: true });
}
