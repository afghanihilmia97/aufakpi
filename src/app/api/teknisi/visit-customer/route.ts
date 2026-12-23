import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { getSessionProfile, hasRole, logAudit } from "@/lib/auth-server";
import { getTechBranchScope, isBranchNameAllowed } from "@/lib/tech-branch-scope";
import { matchesYearMonth } from "@/lib/month-filter";
import type { UserProfile, UserRole } from "@/types/database";

const ALLOWED_ROLES: UserRole[] = ["ADMIN", "MANAGER_TEKNISI", "KEPALA_TEKNISI"];

const optStr = (max = 2000) =>
  z.preprocess((v) => (v === "" ? null : v), z.string().trim().max(max).nullable().optional());
const optUuid = z.preprocess((v) => (v === "" ? null : v), z.string().uuid().nullable().optional());

const createCustomerVisitSchema = z.object({
  visit_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal visit wajib format YYYY-MM-DD"),
  rental_machine_id: optUuid,
  client_name: z.string().trim().min(2, "Nama klien / PT wajib diisi").max(200),
  branch_name: z.string().trim().min(2, "Cabang wajib dipilih").max(120),
  location: optStr(300),
  machine_type: optStr(120),
  sn: optStr(100),
  pic_name: optStr(120),
  pic_phone: optStr(60),
  visitor_name: z.string().trim().min(2, "Nama Kepala Teknisi / PIC wajib diisi").max(160),
  visit_purpose: z.string().trim().min(2).max(160).default("Cek Kepuasan & Relasi"),
  satisfaction_level: z.enum(["PUAS", "CUKUP", "KELUHAN"]).default("PUAS"),
  status: z.enum(["TERJADWAL", "SELESAI", "DIBATALKAN"]).default("TERJADWAL"),
  notes: optStr(3000),
  photo_url: optStr(1000),
});

function getAdminSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );
}

async function notifyManagerComplaint(params: {
  admin: ReturnType<typeof getAdminSupabase>;
  actor: UserProfile;
  visit: {
    id: string;
    client_name: string;
    branch_name: string;
    visitor_name: string;
    notes?: string | null;
  };
}) {
  try {
    const { admin, actor, visit } = params;
    const { data: managers } = await admin
      .from("users")
      .select("id")
      .eq("role", "MANAGER_TEKNISI")
      .eq("is_active", true);

    const targets = (managers || []).map((m) => m.id).filter((id) => id !== actor.id);
    if (targets.length === 0) return;

    const notePreview = visit.notes ? ` Catatan: ${visit.notes.slice(0, 140)}` : "";
    await admin.from("user_notifications").insert(
      targets.map((uid) => ({
        user_id: uid,
        type: "CUSTOMER_COMPLAINT",
        title: `Keluhan Customer Existing: ${visit.client_name}`,
        message: `${visit.visitor_name} (${visit.branch_name}) mencatat keluhan saat visit customer.${notePreview}`,
        reference_id: visit.id,
        link_url: "/teknisi/visit-customer",
        is_read: false,
        created_by: actor.id,
      }))
    );
  } catch {
    // Jangan gagalkan simpan visit jika notifikasi gagal
  }
}

export async function GET(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, ALLOWED_ROLES)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const branchParam = (searchParams.get("branch") || "ALL").trim();
  const yearParam = (searchParams.get("year") || "").trim();
  const monthParam = (searchParams.get("month") || searchParams.get("period") || "").trim();
  const statusParam = (searchParams.get("status") || "ALL").trim();
  const includeMachines = searchParams.get("includeMachines") !== "0";

  const scope = await getTechBranchScope(profile);
  const admin = getAdminSupabase();

  let visitsQuery = admin
    .from("tech_customer_visits")
    .select(
      "id, visit_date, rental_machine_id, client_name, branch_name, location, machine_type, sn, pic_name, pic_phone, visitor_name, visit_purpose, satisfaction_level, status, notes, photo_url, created_at"
    )
    .order("visit_date", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(5000);

  if (statusParam !== "ALL") {
    visitsQuery = visitsQuery.eq("status", statusParam);
  }

  async function loadAllScopedMachines() {
    if (!includeMachines) return [];
    const list: {
      id: string;
      sn: string;
      machine_type: string;
      client_pt: string;
      address: string | null;
      branch_name: string;
    }[] = [];
    for (let from = 0; from < 10000; from += 1000) {
      let mq = admin
        .from("tech_rental_machines")
        .select("id, sn, machine_type, client_pt, address, branch_name")
        .order("client_pt", { ascending: true })
        .range(from, from + 999);
      if (!scope.unrestricted && scope.allowedBranchNames.length > 0) {
        mq = mq.in("branch_name", scope.allowedBranchNames);
      }
      const { data: chunk, error: mErr } = await mq;
      if (mErr || !chunk || chunk.length === 0) break;
      list.push(...chunk);
      if (chunk.length < 1000) break;
    }
    return list;
  }

  const [branchesRes, visitsRes, allMachines] = await Promise.all([
    admin
      .from("tech_branches")
      .select("id, code, name, is_active")
      .eq("is_active", true)
      .order("name", { ascending: true }),
    visitsQuery,
    loadAllScopedMachines(),
  ]);

  if (visitsRes.error) return NextResponse.json({ error: visitsRes.error.message }, { status: 500 });

  const rawBranches = branchesRes.data || [];
  const branches = scope.unrestricted
    ? rawBranches
    : rawBranches.filter((b) => scope.allowedBranchIds.includes(b.id) || isBranchNameAllowed(scope, b.name));

  let rows = visitsRes.data || [];
  if (yearParam || monthParam) {
    rows = rows.filter((r) => matchesYearMonth(r.visit_date || r.created_at, yearParam, monthParam));
  }
  if (!scope.unrestricted) {
    rows = rows.filter((r) => isBranchNameAllowed(scope, r.branch_name));
  }
  if (branchParam !== "ALL") {
    rows = rows.filter((r) => String(r.branch_name || "").trim().toLowerCase() === branchParam.toLowerCase());
  }

  const rentalMachines = allMachines.filter((m) =>
    scope.unrestricted ? true : isBranchNameAllowed(scope, m.branch_name)
  );

  return NextResponse.json({
    viewer: {
      id: profile.id,
      role: profile.role,
      full_name: profile.full_name,
      allowed_branches: scope.unrestricted ? null : scope.allowedBranchNames,
    },
    branches,
    ...(includeMachines ? { rentalMachines } : {}),
    data: rows,
  });
}

export async function POST(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, ALLOWED_ROLES)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Format JSON tidak valid." }, { status: 400 });
  }

  const parsed = createCustomerVisitSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Validasi data visit customer gagal." },
      { status: 400 }
    );
  }

  const scope = await getTechBranchScope(profile);
  if (!scope.unrestricted) {
    if (scope.allowedBranchNames.length === 0) {
      return NextResponse.json(
        { error: "Wilayah cabang akun Anda belum diatur. Hubungi Manager Teknisi." },
        { status: 403 }
      );
    }
    if (!isBranchNameAllowed(scope, parsed.data.branch_name)) {
      return NextResponse.json(
        { error: "Anda tidak memiliki izin menambah visit customer di luar cabang wilayah Anda." },
        { status: 403 }
      );
    }
  }

  const admin = getAdminSupabase();
  const payload = {
    ...parsed.data,
    created_by: profile.id,
  };

  const { data, error } = await admin.from("tech_customer_visits").insert(payload).select("*").single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  if (data.satisfaction_level === "KELUHAN") {
    await notifyManagerComplaint({ admin, actor: profile, visit: data });
  }

  await logAudit({
    actor: profile,
    action: "CREATE",
    entity_type: "tech_customer_visits",
    entity_id: data.id,
    new_data: payload,
  });

  return NextResponse.json({ data }, { status: 201 });
}
