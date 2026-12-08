import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { getSessionProfile, hasRole } from "@/lib/auth-server";
import { matchesAnyYearMonth } from "@/lib/month-filter";
import type { UserRole } from "@/types/database";

const optStr = (max = 200) =>
  z.preprocess((v) => (v === "" ? null : v), z.string().trim().max(max).nullable().optional());
const optDate = z.preprocess(
  (v) => (v === "" ? null : v),
  z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal wajib YYYY-MM-DD").nullable().optional()
);

const employeeCreateSchema = z.object({
  nip: optStr(40),
  full_name: z.string().trim().min(2, "Nama lengkap minimal 2 karakter").max(160),
  division: z.string().trim().min(2).max(60).default("Teknisi"),
  position: optStr(120),
  branch_name: z.string().trim().min(2).max(80).default("Pusat"),
  employment_type: z.enum(["PKWT", "PKWTT", "MAGANG"]).default("PKWT"),
  join_date: optDate,
  contract_end_date: optDate,
  birth_date: optDate,
  phone: optStr(40),
  base_salary: z.coerce.number().min(0).max(1_000_000_000).default(0),
  status: z.enum(["AKTIF", "RESIGN", "NONAKTIF"]).default("AKTIF"),
  notes: optStr(2000),
});

const employeePatchSchema = employeeCreateSchema.partial().extend({
  id: z.string().uuid("ID karyawan tidak valid"),
});

const ALLOWED_ROLES: UserRole[] = ["ADMIN", "HRD"];

function getAdminSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );
}

function mapRoleToDivision(role?: string | null): string {
  const r = String(role || "").toUpperCase();
  if (r.includes("TEKNISI")) return "Teknisi";
  if (r.includes("SALES")) return "Sales";
  if (r.includes("MARKETING")) return "Marketing";
  if (r.includes("AR")) return "AR";
  if (r.includes("FINANCE")) return "Finance";
  if (r.includes("ADMINISTRASI")) return "Administrasi";
  if (r.includes("TAX")) return "Tax";
  if (r.includes("HRD")) return "HRD";
  return "Administrasi";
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
  const [empRes, branchRes] = await Promise.all([
    admin.from("hrd_employees").select("*").order("full_name", { ascending: true }).limit(5000),
    admin.from("tech_branches").select("id, code, name").eq("is_active", true).order("name", { ascending: true }),
  ]);

  if (empRes.error) return NextResponse.json({ error: empRes.error.message }, { status: 500 });

  let rows = empRes.data || [];
  if (branch !== "ALL") rows = rows.filter((r) => String(r.branch_name || "").toLowerCase() === branch.toLowerCase());
  if (division !== "ALL") rows = rows.filter((r) => r.division === division);
  if (status !== "ALL") rows = rows.filter((r) => r.status === status);
  if (year || month) {
    rows = rows.filter((r) => matchesAnyYearMonth(r as Record<string, unknown>, ["join_date", "created_at"], year, month));
  }

  return NextResponse.json({ data: rows, branches: branchRes.data || [] });
}

export async function POST(req: NextRequest) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, ALLOWED_ROLES)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await req.json();
  const admin = getAdminSupabase();

  // 1-klik Sinkron dari Data Teknisi & Akun Login (users)
  if (body.action === "sync_from_existing") {
    const [existingRes, techsRes, usersRes] = await Promise.all([
      admin.from("hrd_employees").select("nip, full_name").limit(5000),
      admin
        .from("tech_technicians")
        .select("name, join_date, employment_status, birth_date, phone, is_active, branch:branch_id(name)")
        .limit(2000),
      admin.from("users").select("nip, full_name, role, is_active").limit(2000),
    ]);

    const existingNames = new Set(
      (existingRes.data || []).map((e) => String(e.full_name || "").trim().toLowerCase())
    );
    const existingNips = new Set(
      (existingRes.data || []).map((e) => String(e.nip || "").trim().toUpperCase()).filter(Boolean)
    );

    const toInsert: Record<string, unknown>[] = [];

    for (const t of techsRes.data || []) {
      const key = String(t.name || "").trim().toLowerCase();
      if (!key || existingNames.has(key)) continue;
      existingNames.add(key);
      const bRel = t.branch as unknown as { name?: string } | { name?: string }[] | null;
      const bName = (Array.isArray(bRel) ? bRel[0]?.name : bRel?.name) || "Pusat";
      toInsert.push({
        full_name: t.name.trim(),
        division: "Teknisi",
        position: "Teknisi Lapangan",
        branch_name: bName,
        employment_type: t.employment_status === "Tetap" ? "PKWTT" : "PKWT",
        join_date: t.join_date || null,
        birth_date: t.birth_date || null,
        phone: t.phone || null,
        status: t.is_active ? "AKTIF" : "NONAKTIF",
      });
    }

    for (const u of usersRes.data || []) {
      const nipKey = String(u.nip || "").trim().toUpperCase();
      const nameKey = String(u.full_name || "").trim().toLowerCase();
      if (!nameKey || existingNames.has(nameKey) || (nipKey && existingNips.has(nipKey))) continue;
      if (u.role === "ADMIN") continue;
      existingNames.add(nameKey);
      if (nipKey) existingNips.add(nipKey);
      toInsert.push({
        nip: nipKey || null,
        full_name: u.full_name.trim(),
        division: mapRoleToDivision(u.role),
        position: String(u.role || "").replace(/_/g, " "),
        branch_name: "Pusat",
        employment_type: "PKWT",
        status: u.is_active ? "AKTIF" : "NONAKTIF",
      });
    }

    if (toInsert.length === 0) {
      return NextResponse.json({ inserted: 0, message: "Semua data Teknisi & Akun Login sudah tersinkronisasi." });
    }

    const { error } = await admin.from("hrd_employees").insert(toInsert);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({
      inserted: toInsert.length,
      message: `${toInsert.length} karyawan baru berhasil disinkronkan dari Data Teknisi & Akun Login.`,
    });
  }

  // Import Bulk Excel/CSV
  if (body.action === "import_bulk" && Array.isArray(body.rows)) {
    const cleanRows = body.rows
      .filter((r: Record<string, unknown>) => String(r.full_name || "").trim().length >= 2)
      .map((r: Record<string, unknown>) => ({
        nip: String(r.nip || "").trim().toUpperCase() || null,
        full_name: String(r.full_name || "").trim(),
        division: String(r.division || "Teknisi").trim(),
        position: String(r.position || "").trim() || null,
        branch_name: String(r.branch_name || "Pusat").trim(),
        employment_type: ["PKWT", "PKWTT", "MAGANG"].includes(String(r.employment_type || "").toUpperCase())
          ? String(r.employment_type).toUpperCase()
          : "PKWT",
        join_date: /^\d{4}-\d{2}-\d{2}$/.test(String(r.join_date || "")) ? String(r.join_date) : null,
        contract_end_date: /^\d{4}-\d{2}-\d{2}$/.test(String(r.contract_end_date || ""))
          ? String(r.contract_end_date)
          : null,
        birth_date: /^\d{4}-\d{2}-\d{2}$/.test(String(r.birth_date || "")) ? String(r.birth_date) : null,
        phone: String(r.phone || "").trim() || null,
        base_salary: Math.max(0, Number(r.base_salary || 0)),
        status: ["AKTIF", "RESIGN", "NONAKTIF"].includes(String(r.status || "").toUpperCase())
          ? String(r.status).toUpperCase()
          : "AKTIF",
        notes: String(r.notes || "").trim() || null,
      }));

    if (cleanRows.length === 0) {
      return NextResponse.json({ error: "Tidak ada baris valid untuk diimpor." }, { status: 400 });
    }
    const { error } = await admin.from("hrd_employees").insert(cleanRows);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ inserted: cleanRows.length, message: `${cleanRows.length} karyawan berhasil diimpor.` });
  }

  // Tambah 1 karyawan
  const parsed = employeeCreateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Validasi karyawan gagal" }, { status: 400 });
  }

  const { data, error } = await admin
    .from("hrd_employees")
    .insert({
      ...parsed.data,
      nip: parsed.data.nip ? parsed.data.nip.toUpperCase() : null,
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
  const parsed = employeePatchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Validasi update gagal" }, { status: 400 });
  }

  const { id, ...rest } = parsed.data;
  const updates: Record<string, unknown> = { ...rest, updated_at: new Date().toISOString() };
  if (typeof rest.nip === "string") updates.nip = rest.nip.toUpperCase();

  const admin = getAdminSupabase();
  const { data, error } = await admin.from("hrd_employees").update(updates).eq("id", id).select("*").single();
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
  const { error } = await admin.from("hrd_employees").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ success: true });
}
