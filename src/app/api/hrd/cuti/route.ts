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

function calcDays(start: string, end: string): number {
  const s = new Date(`${start}T00:00:00Z`).getTime();
  const e = new Date(`${end}T00:00:00Z`).getTime();
  if (Number.isNaN(s) || Number.isNaN(e) || e < s) return 1;
  return Math.floor((e - s) / 86400000) + 1;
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
  const [leaveRes, empRes, branchRes] = await Promise.all([
    admin.from("hrd_leave_requests").select("*").order("created_at", { ascending: false }).limit(3000),
    admin.from("hrd_employees").select("id, full_name, division, branch_name").eq("status", "AKTIF").order("full_name", { ascending: true }).limit(3000),
    admin.from("tech_branches").select("id, code, name").eq("is_active", true).order("name", { ascending: true }),
  ]);

  if (leaveRes.error) return NextResponse.json({ error: leaveRes.error.message }, { status: 500 });

  let rows = leaveRes.data || [];
  if (branch !== "ALL") rows = rows.filter((r) => String(r.branch_name || "").toLowerCase() === branch.toLowerCase());
  if (status !== "ALL") rows = rows.filter((r) => r.status === status);
  if (year || month) rows = rows.filter((r) => matchesYearMonth(r.start_date, year, month));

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
  const startDate = String(body.start_date || "").trim();
  const endDate = String(body.end_date || startDate).trim();
  if (!employeeName || !startDate) {
    return NextResponse.json({ error: "Karyawan dan tanggal mulai wajib diisi" }, { status: 400 });
  }

  const totalDays = Number(body.total_days || 0) > 0 ? Number(body.total_days) : calcDays(startDate, endDate);

  const admin = getAdminSupabase();
  const { data, error } = await admin
    .from("hrd_leave_requests")
    .insert({
      employee_id: body.employee_id || null,
      employee_name: employeeName,
      division: body.division || null,
      branch_name: body.branch_name || "Pusat",
      leave_type: body.leave_type || "CUTI_TAHUNAN",
      start_date: startDate,
      end_date: endDate,
      total_days: totalDays,
      reason: body.reason || null,
      status: "MENUNGGU",
      attachment_url: body.attachment_url || null,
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
  if (body.status) {
    updates.status = body.status;
    if (body.status === "DISETUJUI" || body.status === "DITOLAK") {
      updates.approved_by = profile.id;
      updates.approved_at = new Date().toISOString();
    }
  }
  if (body.reason !== undefined) updates.reason = body.reason;
  if (body.attachment_url !== undefined) updates.attachment_url = body.attachment_url || null;

  const admin = getAdminSupabase();
  const { data, error } = await admin.from("hrd_leave_requests").update(updates).eq("id", id).select("*").single();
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
  const { error } = await admin.from("hrd_leave_requests").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ success: true });
}
