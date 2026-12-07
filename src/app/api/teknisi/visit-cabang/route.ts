import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { getSessionProfile, hasRole, logAudit } from "@/lib/auth-server";
import { getTechBranchScope, isBranchNameAllowed } from "@/lib/tech-branch-scope";
import type { UserProfile, UserRole } from "@/types/database";

const READ_ROLES: UserRole[] = ["ADMIN", "MANAGER_TEKNISI", "KEPALA_TEKNISI"];
const WRITE_ROLES: UserRole[] = ["ADMIN", "MANAGER_TEKNISI"];

const optStr = (max = 2000) =>
  z.preprocess((v) => (v === "" ? null : v), z.string().trim().max(max).nullable().optional());
const optDate = z.preprocess(
  (v) => (v === "" ? null : v),
  z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal wajib YYYY-MM-DD").nullable().optional()
);

const createVisitSchema = z.object({
  visit_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal kunjungan wajib format YYYY-MM-DD"),
  visit_end_date: optDate,
  branch_name: z.string().trim().min(2, "Cabang tujuan wajib dipilih").max(120),
  visitor_name: z.string().trim().min(2, "Nama PIC / Manager wajib diisi").max(160),
  agenda: z.string().trim().min(3, "Agenda kunjungan minimal 3 karakter").max(2000),
  status: z.enum(["TERJADWAL", "BERLANGSUNG", "SELESAI", "DIBATALKAN"]).default("TERJADWAL"),
  result_notes: optStr(3000),
  photo_url: optStr(1000),
  notify_branch_head: z.boolean().optional().default(true),
});

function getAdminSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );
}

async function notifyBranchHeads(params: {
  admin: ReturnType<typeof getAdminSupabase>;
  actor: UserProfile;
  visit: {
    id: string;
    visit_date: string;
    visit_end_date?: string | null;
    branch_name: string;
    visitor_name: string;
    agenda: string;
  };
}) {
  try {
    const { admin, actor, visit } = params;
    const { data: branchRow } = await admin
      .from("tech_branches")
      .select("id, name")
      .ilike("name", visit.branch_name.trim())
      .maybeSingle();

    if (!branchRow?.id) return 0;

    const [ubRes, techRes, kepalaRes] = await Promise.all([
      admin.from("tech_user_branches").select("user_id").eq("branch_id", branchRow.id),
      admin.from("tech_technicians").select("user_id").eq("branch_id", branchRow.id).not("user_id", "is", null),
      admin.from("users").select("id").eq("role", "KEPALA_TEKNISI").eq("is_active", true),
    ]);

    const kepalaIdSet = new Set((kepalaRes.data || []).map((u) => u.id));
    const targetUserIds = new Set<string>();
    for (const r of ubRes.data || []) {
      if (r.user_id && kepalaIdSet.has(r.user_id)) targetUserIds.add(r.user_id);
    }
    for (const r of techRes.data || []) {
      if (r.user_id && kepalaIdSet.has(r.user_id)) targetUserIds.add(r.user_id);
    }

    if (targetUserIds.size === 0) return 0;

    const dateLabel = visit.visit_end_date
      ? `${visit.visit_date} s/d ${visit.visit_end_date}`
      : visit.visit_date;
    const msg = `${visit.visitor_name} menjadwalkan visit pada ${dateLabel}. Agenda: ${visit.agenda.slice(0, 140)}`;

    const notifications = Array.from(targetUserIds).map((uid) => ({
      user_id: uid,
      type: "BRANCH_VISIT",
      title: `Jadwal Visit Manager: ${visit.branch_name}`,
      message: msg,
      reference_id: visit.id,
      link_url: "/teknisi/visit-cabang",
      is_read: false,
      created_by: actor.id,
    }));

    await admin.from("user_notifications").insert(notifications);
    return notifications.length;
  } catch {
    return 0;
  }
}

export async function GET(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, READ_ROLES)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const branchParam = (searchParams.get("branch") || "ALL").trim();
  const periodParam = (searchParams.get("month") || searchParams.get("period") || "").trim();
  const statusParam = (searchParams.get("status") || "ALL").trim();

  const scope = await getTechBranchScope(profile);
  const admin = getAdminSupabase();

  let visitsQuery = admin
    .from("tech_branch_visits")
    .select("*")
    .order("visit_date", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(3000);

  if (/^\d{4}-\d{2}$/.test(periodParam)) {
    const [y, m] = periodParam.split("-").map(Number);
    const startDate = `${periodParam}-01`;
    const nextMonth = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10);
    visitsQuery = visitsQuery.gte("visit_date", startDate).lt("visit_date", nextMonth);
  }
  if (statusParam !== "ALL") {
    visitsQuery = visitsQuery.eq("status", statusParam);
  }

  const [branchesRes, visitsRes] = await Promise.all([
    admin.from("tech_branches").select("id, code, name, is_active").eq("is_active", true).order("name", { ascending: true }),
    visitsQuery,
  ]);

  if (visitsRes.error) return NextResponse.json({ error: visitsRes.error.message }, { status: 500 });

  const rawBranches = branchesRes.data || [];
  const branches = scope.unrestricted
    ? rawBranches
    : rawBranches.filter((b) => scope.allowedBranchIds.includes(b.id) || isBranchNameAllowed(scope, b.name));

  let rows = visitsRes.data || [];
  if (!scope.unrestricted) {
    rows = rows.filter((r) => isBranchNameAllowed(scope, r.branch_name));
  }
  if (branchParam !== "ALL") {
    rows = rows.filter((r) => String(r.branch_name || "").trim().toLowerCase() === branchParam.toLowerCase());
  }

  return NextResponse.json({
    viewer: {
      id: profile.id,
      role: profile.role,
      full_name: profile.full_name,
      canWrite: hasRole(profile, WRITE_ROLES),
    },
    branches,
    data: rows,
  });
}

export async function POST(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, WRITE_ROLES)) {
    return NextResponse.json(
      { error: "Hanya Admin atau Manager Teknisi yang dapat membuat jadwal visit cabang." },
      { status: 403 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Format JSON tidak valid." }, { status: 400 });
  }

  const parsed = createVisitSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Validasi jadwal visit gagal." },
      { status: 400 }
    );
  }

  const { notify_branch_head, ...fields } = parsed.data;
  if (fields.visit_end_date && fields.visit_end_date < fields.visit_date) {
    return NextResponse.json(
      { error: "Tanggal selesai tidak boleh lebih awal dari tanggal kunjungan." },
      { status: 400 }
    );
  }

  const admin = getAdminSupabase();
  const payload = {
    ...fields,
    created_by: profile.id,
  };

  const { data, error } = await admin.from("tech_branch_visits").insert(payload).select("*").single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  let notifiedCount = 0;
  if (notify_branch_head !== false) {
    notifiedCount = await notifyBranchHeads({ admin, actor: profile, visit: data });
  }

  await logAudit({
    actor: profile,
    action: "CREATE",
    entity_type: "tech_branch_visits",
    entity_id: data.id,
    new_data: { ...payload, notified_branch_heads: notifiedCount },
  });

  return NextResponse.json({ data, notified_count: notifiedCount }, { status: 201 });
}
