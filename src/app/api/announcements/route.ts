import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { getSessionProfile, hasRole, logAudit } from "@/lib/auth-server";
import type { UserRole } from "@/types/database";

const MANAGE_ROLES: UserRole[] = ["ADMIN", "MANAGER_MARKETING", "MANAGER_SALES"];
const VIEW_ROLES: UserRole[] = ["ADMIN", "MANAGER_MARKETING", "MARKETING", "MANAGER_SALES", "SALES"];
const TARGET_ROLE_VALUES = ["SALES", "MARKETING", "MANAGER_SALES", "MANAGER_MARKETING"] as const;

const createAnnouncementSchema = z.object({
  title: z.string().trim().min(3, "Judul pengumuman minimal 3 karakter").max(200),
  content: z.string().trim().min(3, "Isi pengumuman minimal 3 karakter").max(4000),
  category: z.enum(["INFO", "WARNING", "URGENT"]).default("INFO"),
  target_roles: z
    .array(z.enum(TARGET_ROLE_VALUES))
    .min(1, "Pilih minimal 1 target penerima")
    .default(["SALES", "MARKETING", "MANAGER_SALES"]),
  is_active: z.boolean().optional().default(true),
  expires_at: z
    .preprocess((v) => (v === "" || v === undefined ? null : v), z.string().nullable().optional())
    .transform((v) => {
      if (!v) return null;
      // Jika user mengisi YYYY-MM-DD, jadikan akhir hari WIB (+07:00)
      if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return `${v}T23:59:59+07:00`;
      const d = new Date(v);
      return Number.isNaN(d.getTime()) ? null : d.toISOString();
    }),
});

function getAdminSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );
}

export async function GET(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, VIEW_ROLES)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const activeOnly = searchParams.get("activeOnly") === "true";
  const canManage = hasRole(profile, MANAGE_ROLES);

  const admin = getAdminSupabase();
  let query = admin
    .from("announcements")
    .select("*")
    .order("is_active", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(100);

  if (activeOnly) {
    query = query.eq("is_active", true);
  }

  const { data, error } = await query;
  if (error) {
    // Jika tabel belum dimigrasi, kembalikan array kosong agar UI header tidak error
    return NextResponse.json({
      data: [],
      viewer: { role: profile.role, full_name: profile.full_name, canManage },
    });
  }

  const nowMs = Date.now();
  const filtered = (data || []).filter((row) => {
    if (activeOnly) {
      if (!row.is_active) return false;
      if (row.expires_at && new Date(row.expires_at).getTime() <= nowMs) return false;
      // Banner bar untuk ADMIN / MANAGER_MARKETING / MANAGER_SALES menampilkan semua pengumuman aktif;
      // untuk SALES / MARKETING hanya yang menargetkan rolenya
      if (
        profile.role === "ADMIN" ||
        profile.role === "MANAGER_MARKETING" ||
        profile.role === "MANAGER_SALES"
      ) {
        return true;
      }
      const targets = Array.isArray(row.target_roles) ? row.target_roles : [];
      return targets.includes(profile.role);
    }

    if (canManage) return true;
    const targets = Array.isArray(row.target_roles) ? row.target_roles : [];
    return targets.includes(profile.role);
  });

  // Lengkapi jabatan/role pembuat pengumuman dari tabel users
  const creatorIds = Array.from(
    new Set(filtered.map((r) => r.created_by).filter((v): v is string => Boolean(v)))
  );
  const roleMap = new Map<string, string>();
  if (creatorIds.length > 0) {
    const { data: creators } = await admin
      .from("users")
      .select("id, role")
      .in("id", creatorIds);
    for (const c of creators || []) {
      roleMap.set(c.id, c.role);
    }
  }

  const enriched = filtered.map((row) => ({
    ...row,
    created_by_role: row.created_by ? roleMap.get(row.created_by) || null : null,
  }));

  return NextResponse.json({
    data: enriched,
    viewer: { role: profile.role, full_name: profile.full_name, canManage },
  });
}

export async function POST(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, MANAGE_ROLES)) {
    return NextResponse.json(
      { error: "Hanya Admin, Manager Sales, atau Manager Marketing yang dapat membuat pengumuman." },
      { status: 403 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Format JSON tidak valid." }, { status: 400 });
  }

  const parsed = createAnnouncementSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Validasi pengumuman gagal.", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const admin = getAdminSupabase();
  const payload = {
    title: parsed.data.title,
    content: parsed.data.content,
    category: parsed.data.category,
    target_roles: Array.from(new Set(parsed.data.target_roles)),
    is_active: parsed.data.is_active,
    expires_at: parsed.data.expires_at,
    created_by: profile.id,
    created_by_name: profile.full_name,
  };

  const { data, error } = await admin
    .from("announcements")
    .insert(payload)
    .select("*")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  // Broadcast notifikasi otomatis ke user_notifications untuk seluruh user aktif sesuai target_roles
  let notifiedCount = 0;
  try {
    const { data: recipients } = await admin
      .from("users")
      .select("id")
      .eq("is_active", true)
      .in("role", payload.target_roles);

    const notifRows = (recipients || []).map((u) => ({
      user_id: u.id,
      type: "ANNOUNCEMENT",
      title: `[Pengumuman] ${data.title}`,
      message: String(data.content || "").slice(0, 180),
      reference_id: data.id,
      link_url: "/pengumuman",
      is_read: false,
      created_by: profile.id,
    }));

    if (notifRows.length > 0) {
      const { error: nErr } = await admin.from("user_notifications").insert(notifRows);
      if (!nErr) notifiedCount = notifRows.length;
    }
  } catch {
    // Jangan gagalkan simpan pengumuman jika broadcast notifikasi gagal
  }

  await logAudit({
    actor: profile,
    action: "CREATE",
    entity_type: "announcements",
    entity_id: data.id,
    new_data: { ...payload, notified_count: notifiedCount },
  });

  return NextResponse.json({ data, notified_count: notifiedCount }, { status: 201 });
}
