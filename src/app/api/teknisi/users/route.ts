import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { getSessionProfile, hasRole, logAudit } from "@/lib/auth-server";

const ALLOWED_ACTORS = ["ADMIN", "MANAGER_TEKNISI"] as const;
const MANAGED_ROLES = ["KEPALA_TEKNISI", "TEKNISI"] as const;

const optUuid = z.preprocess((v) => (v === "" ? null : v), z.string().uuid().nullable().optional());

const createTechUserSchema = z.object({
  nip: z.string().trim().min(3, "NIP minimal 3 karakter").max(40),
  password: z.string().min(8, "Password minimal 8 karakter").max(128),
  full_name: z.string().trim().min(2, "Nama lengkap minimal 2 karakter").max(120),
  role: z.enum(MANAGED_ROLES),
  branch_id: optUuid,
});

const patchTechUserSchema = z.object({
  id: z.string().uuid("ID akun tidak valid"),
  nip: z.string().trim().min(3, "NIP minimal 3 karakter").max(40).optional(),
  password: z
    .preprocess((v) => (v === "" ? undefined : v), z.string().min(8, "Password baru minimal 8 karakter").max(128).optional()),
  full_name: z.string().trim().min(2, "Nama lengkap minimal 2 karakter").max(120).optional(),
  role: z.enum(MANAGED_ROLES).optional(),
  is_active: z.boolean().optional(),
  branch_id: optUuid,
});

function getAdminSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );
}

export async function GET() {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, [...ALLOWED_ACTORS])) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const admin = getAdminSupabase();
  const [usersRes, techsRes] = await Promise.all([
    admin
      .from("users")
      .select("id, nip, full_name, role, is_active, created_at")
      .in("role", [...MANAGED_ROLES])
      .order("created_at", { ascending: false }),
    admin
      .from("tech_technicians")
      .select("id, user_id, branch_id, branch:branch_id(id, code, name)")
      .not("user_id", "is", null),
  ]);

  if (usersRes.error) return NextResponse.json({ error: usersRes.error.message }, { status: 500 });

  const techByUserId = new Map<string, { technician_id: string; branch_id: string | null; branch: { id: string; code: string; name: string } | null }>();
  for (const t of techsRes.data || []) {
    if (!t.user_id) continue;
    const rawBranch = t.branch as unknown as { id: string; code: string; name: string } | { id: string; code: string; name: string }[] | null;
    const branchObj = Array.isArray(rawBranch) ? rawBranch[0] || null : rawBranch;
    techByUserId.set(t.user_id, {
      technician_id: t.id,
      branch_id: t.branch_id || null,
      branch: branchObj,
    });
  }

  const merged = (usersRes.data || []).map((u) => {
    const info = techByUserId.get(u.id);
    return {
      ...u,
      technician_id: info?.technician_id || null,
      branch_id: info?.branch_id || null,
      branch: info?.branch || null,
    };
  });

  return NextResponse.json({ data: merged });
}

export async function POST(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, [...ALLOWED_ACTORS])) {
    return NextResponse.json({ error: "Hanya Admin atau Manager Teknisi yang dapat membuat akun divisi Teknisi." }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Format JSON tidak valid." }, { status: 400 });
  }

  const parsed = createTechUserSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Validasi gagal.", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const nipUpper = parsed.data.nip.toUpperCase();
  const internalEmail = `${nipUpper.toLowerCase()}@nip.local`;
  const admin = getAdminSupabase();

  const { data: authCreated, error: authErr } = await admin.auth.admin.createUser({
    email: internalEmail,
    password: parsed.data.password,
    email_confirm: true,
    user_metadata: { nip: nipUpper, role: parsed.data.role },
  });

  if (authErr || !authCreated.user) {
    return NextResponse.json({ error: authErr?.message || "Gagal membuat akun auth." }, { status: 400 });
  }

  const { error: userErr } = await admin.from("users").insert({
    id: authCreated.user.id,
    nip: nipUpper,
    username: nipUpper.toLowerCase(),
    full_name: parsed.data.full_name,
    email: internalEmail,
    role: parsed.data.role,
    is_active: true,
  });

  if (userErr) {
    await admin.auth.admin.deleteUser(authCreated.user.id);
    return NextResponse.json({ error: userErr.message }, { status: 500 });
  }

  // Tautkan / buat baris di tech_technicians
  const { data: existingTech } = await admin
    .from("tech_technicians")
    .select("id")
    .is("user_id", null)
    .ilike("name", parsed.data.full_name)
    .maybeSingle();

  if (existingTech?.id) {
    await admin
      .from("tech_technicians")
      .update({
        user_id: authCreated.user.id,
        ...(parsed.data.branch_id !== undefined ? { branch_id: parsed.data.branch_id } : {}),
        is_active: true,
      })
      .eq("id", existingTech.id);
  } else {
    await admin.from("tech_technicians").insert({
      user_id: authCreated.user.id,
      name: parsed.data.full_name,
      branch_id: parsed.data.branch_id || null,
      employment_status: "Tetap",
      is_active: true,
    });
  }

  await logAudit({
    actor: profile,
    action: "CREATE",
    entity_type: "users",
    entity_id: authCreated.user.id,
    new_data: {
      nip: nipUpper,
      full_name: parsed.data.full_name,
      role: parsed.data.role,
      branch_id: parsed.data.branch_id || null,
    },
  });

  return NextResponse.json(
    {
      data: {
        id: authCreated.user.id,
        nip: nipUpper,
        full_name: parsed.data.full_name,
        role: parsed.data.role,
        branch_id: parsed.data.branch_id || null,
      },
    },
    { status: 201 }
  );
}

export async function PATCH(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, [...ALLOWED_ACTORS])) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Format JSON tidak valid." }, { status: 400 });
  }

  const parsed = patchTechUserSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Validasi gagal.", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const admin = getAdminSupabase();
  const { data: targetUser, error: fetchErr } = await admin
    .from("users")
    .select("id, nip, full_name, role, is_active")
    .eq("id", parsed.data.id)
    .maybeSingle();

  if (fetchErr || !targetUser) {
    return NextResponse.json({ error: "Akun tidak ditemukan." }, { status: 404 });
  }

  // Tolak keras jika target bukan role KEPALA_TEKNISI atau TEKNISI
  if (!MANAGED_ROLES.includes(targetUser.role as (typeof MANAGED_ROLES)[number])) {
    return NextResponse.json(
      { error: "Ditolak: hanya akun Kepala Teknisi dan Teknisi yang dapat diubah dari menu ini." },
      { status: 403 }
    );
  }

  const authUpdates: { email?: string; password?: string; user_metadata?: Record<string, unknown> } = {};
  const userUpdates: Record<string, unknown> = {};

  if (parsed.data.nip) {
    const nipUpper = parsed.data.nip.toUpperCase();
    authUpdates.email = `${nipUpper.toLowerCase()}@nip.local`;
    userUpdates.nip = nipUpper;
    userUpdates.username = nipUpper.toLowerCase();
    userUpdates.email = authUpdates.email;
  }
  if (parsed.data.password) {
    authUpdates.password = parsed.data.password;
  }
  if (parsed.data.full_name) {
    userUpdates.full_name = parsed.data.full_name;
  }
  if (parsed.data.role) {
    userUpdates.role = parsed.data.role;
    authUpdates.user_metadata = {
      nip: (userUpdates.nip as string) || targetUser.nip,
      role: parsed.data.role,
    };
  }
  if (typeof parsed.data.is_active === "boolean") {
    userUpdates.is_active = parsed.data.is_active;
  }

  if (Object.keys(authUpdates).length > 0) {
    const { error: aErr } = await admin.auth.admin.updateUserById(parsed.data.id, authUpdates);
    if (aErr) return NextResponse.json({ error: aErr.message }, { status: 400 });
  }
  if (Object.keys(userUpdates).length > 0) {
    const { error: uErr } = await admin.from("users").update(userUpdates).eq("id", parsed.data.id);
    if (uErr) return NextResponse.json({ error: uErr.message }, { status: 500 });
  }

  // Sinkronkan perubahan ke tech_technicians
  const techUpdates: Record<string, unknown> = {};
  if (parsed.data.full_name) techUpdates.name = parsed.data.full_name;
  if (parsed.data.branch_id !== undefined) techUpdates.branch_id = parsed.data.branch_id;
  if (typeof parsed.data.is_active === "boolean") techUpdates.is_active = parsed.data.is_active;

  if (Object.keys(techUpdates).length > 0) {
    const { data: linkedTech } = await admin
      .from("tech_technicians")
      .select("id")
      .eq("user_id", parsed.data.id)
      .maybeSingle();

    if (linkedTech?.id) {
      await admin.from("tech_technicians").update(techUpdates).eq("id", linkedTech.id);
    } else {
      await admin.from("tech_technicians").insert({
        user_id: parsed.data.id,
        name: parsed.data.full_name || targetUser.full_name,
        branch_id: parsed.data.branch_id ?? null,
        employment_status: "Tetap",
        is_active: typeof parsed.data.is_active === "boolean" ? parsed.data.is_active : targetUser.is_active,
      });
    }
  }

  await logAudit({
    actor: profile,
    action: "UPDATE",
    entity_type: "users",
    entity_id: parsed.data.id,
    old_data: targetUser,
    new_data: { ...userUpdates, ...(parsed.data.branch_id !== undefined ? { branch_id: parsed.data.branch_id } : {}) },
  });

  return NextResponse.json({ updated: true });
}

export async function DELETE(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, [...ALLOWED_ACTORS])) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  if (!id) return NextResponse.json({ error: "ID wajib diisi." }, { status: 400 });

  const admin = getAdminSupabase();
  const { data: targetUser, error: fetchErr } = await admin
    .from("users")
    .select("id, nip, full_name, role")
    .eq("id", id)
    .maybeSingle();

  if (fetchErr || !targetUser) {
    return NextResponse.json({ error: "Akun tidak ditemukan." }, { status: 404 });
  }

  // Tolak keras jika target bukan role KEPALA_TEKNISI atau TEKNISI
  if (!MANAGED_ROLES.includes(targetUser.role as (typeof MANAGED_ROLES)[number])) {
    return NextResponse.json(
      { error: "Ditolak: hanya akun Kepala Teknisi dan Teknisi yang dapat dihapus dari menu ini." },
      { status: 403 }
    );
  }

  const { error } = await admin.auth.admin.deleteUser(id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await logAudit({
    actor: profile,
    action: "DELETE",
    entity_type: "users",
    entity_id: id,
    old_data: targetUser,
  });

  return NextResponse.json({ deleted: true });
}
