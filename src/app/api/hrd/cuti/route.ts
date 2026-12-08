import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { getSessionProfile, hasRole } from "@/lib/auth-server";
import { matchesYearMonth } from "@/lib/month-filter";
import type { UserRole } from "@/types/database";

const optStr = (max = 1000) =>
  z.preprocess((v) => (v === "" ? null : v), z.string().trim().max(max).nullable().optional());
const optUuid = z.preprocess((v) => (v === "" ? null : v), z.string().uuid().nullable().optional());

const leaveCreateSchema = z.object({
  employee_id: optUuid,
  employee_name: z.string().trim().min(2, "Karyawan wajib dipilih").max(160),
  division: optStr(60),
  branch_name: z.string().trim().min(2).max(80).default("Pusat"),
  leave_type: z.enum(["CUTI_TAHUNAN", "IZIN", "SAKIT", "CUTI_KHUSUS"]).default("CUTI_TAHUNAN"),
  start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal mulai tidak valid"),
  end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal selesai tidak valid").optional(),
  total_days: z.coerce.number().int().min(1).max(365).optional(),
  reason: optStr(1500),
  attachment_url: optStr(1000),
});

const leavePatchSchema = z.object({
  id: z.string().uuid("ID pengajuan tidak valid"),
  status: z.enum(["MENUNGGU", "DISETUJUI", "DITOLAK"]).optional(),
  reason: optStr(1500),
  attachment_url: optStr(1000),
});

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
  const parsed = leaveCreateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Validasi pengajuan cuti gagal" }, { status: 400 });
  }

  const endDate = parsed.data.end_date || parsed.data.start_date;
  const totalDays = parsed.data.total_days || calcDays(parsed.data.start_date, endDate);

  const admin = getAdminSupabase();
  const { data, error } = await admin
    .from("hrd_leave_requests")
    .insert({
      employee_id: parsed.data.employee_id || null,
      employee_name: parsed.data.employee_name,
      division: parsed.data.division || null,
      branch_name: parsed.data.branch_name,
      leave_type: parsed.data.leave_type,
      start_date: parsed.data.start_date,
      end_date: endDate,
      total_days: totalDays,
      reason: parsed.data.reason || null,
      status: "MENUNGGU",
      attachment_url: parsed.data.attachment_url || null,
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
  const parsed = leavePatchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Validasi update gagal" }, { status: 400 });
  }

  const updates: Record<string, unknown> = {};
  if (parsed.data.status) {
    updates.status = parsed.data.status;
    if (parsed.data.status === "DISETUJUI" || parsed.data.status === "DITOLAK") {
      updates.approved_by = profile.id;
      updates.approved_at = new Date().toISOString();
    }
  }
  if (parsed.data.reason !== undefined) updates.reason = parsed.data.reason;
  if (parsed.data.attachment_url !== undefined) updates.attachment_url = parsed.data.attachment_url;

  const admin = getAdminSupabase();
  const { data, error } = await admin.from("hrd_leave_requests").update(updates).eq("id", parsed.data.id).select("*").single();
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
