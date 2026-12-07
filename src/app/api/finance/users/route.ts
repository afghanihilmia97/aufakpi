import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionProfile, hasRole, logAudit } from "@/lib/auth-server";
import { FIN_MANAGER_ROLES, getFinAdminSupabase, logFinAudit } from "@/lib/finance-helpers";

const FIN_MANAGED_ROLES = ["MANAGER_FINANCE", "STAFF_FINANCE"] as const;

const createFinUserSchema = z.object({
  nip: z.string().trim().min(3, "NIP minimal 3 karakter").max(40),
  password: z.string().min(8, "Password minimal 8 karakter").max(128),
  full_name: z.string().trim().min(2, "Nama lengkap minimal 2 karakter").max(120),
  role: z.enum(FIN_MANAGED_ROLES),
});

const patchFinUserSchema = z.object({
  id: z.string().uuid("ID akun tidak valid"),
  nip: z.string().trim().min(3).max(40).optional(),
  password: z.preprocess((v) => (v === "" ? undefined : v), z.string().min(8).max(128).optional()),
  full_name: z.string().trim().min(2).max(120).optional(),
  role: z.enum(FIN_MANAGED_ROLES).optional(),
  is_active: z.boolean().optional(),
});

export async function GET() {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, FIN_MANAGER_ROLES)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const admin = getFinAdminSupabase();
  const { data, error } = await admin
    .from("users")
    .select("id, nip, full_name, role, is_active, created_at")
    .in("role", [...FIN_MANAGED_ROLES])
    .order("created_at", { ascending: false });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ viewerRole: profile.role, data: data || [] });
}

export async function POST(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, FIN_MANAGER_ROLES)) {
    return NextResponse.json({ error: "Hanya Admin atau Manager Finance yang dapat membuat akun Finance." }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Format JSON tidak valid." }, { status: 400 });
  }

  const parsed = createFinUserSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Validasi gagal." }, { status: 400 });
  }

  if (profile.role === "MANAGER_FINANCE" && parsed.data.role !== "STAFF_FINANCE") {
    return NextResponse.json({ error: "Manager Finance hanya dapat membuat akun Staff Finance." }, { status: 403 });
  }

  const nipUpper = parsed.data.nip.toUpperCase();
  const internalEmail = `${nipUpper.toLowerCase()}@nip.local`;
  const admin = getFinAdminSupabase();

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

  await logFinAudit({
    admin,
    actor: profile,
    module: "USERS_FINANCE",
    action: "CREATE",
    recordId: authCreated.user.id,
    summary: `Membuat akun ${parsed.data.role} ${parsed.data.full_name} (NIP: ${nipUpper})`,
  });
  await logAudit({
    actor: profile,
    action: "CREATE",
    entity_type: "users",
    entity_id: authCreated.user.id,
    new_data: { nip: nipUpper, full_name: parsed.data.full_name, role: parsed.data.role },
  });

  return NextResponse.json({ data: { id: authCreated.user.id, nip: nipUpper, role: parsed.data.role } }, { status: 201 });
}

export async function PATCH(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, FIN_MANAGER_ROLES)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Format JSON tidak valid." }, { status: 400 });
  }

  const parsed = patchFinUserSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Validasi gagal." }, { status: 400 });
  }

  const admin = getFinAdminSupabase();
  const { data: target } = await admin.from("users").select("id, nip, full_name, role, is_active").eq("id", parsed.data.id).maybeSingle();
  if (!target) return NextResponse.json({ error: "Akun tidak ditemukan." }, { status: 404 });

  if (!FIN_MANAGED_ROLES.includes(target.role as (typeof FIN_MANAGED_ROLES)[number])) {
    return NextResponse.json({ error: "Hanya akun Divisi Finance yang dapat diubah di sini." }, { status: 403 });
  }
  if (profile.role === "MANAGER_FINANCE" && target.role !== "STAFF_FINANCE") {
    return NextResponse.json({ error: "Manager Finance hanya dapat mengubah akun Staff Finance." }, { status: 403 });
  }

  const authUpdates: { email?: string; password?: string } = {};
  const userUpdates: Record<string, unknown> = {};
  if (parsed.data.nip) {
    const nipUpper = parsed.data.nip.toUpperCase();
    authUpdates.email = `${nipUpper.toLowerCase()}@nip.local`;
    userUpdates.nip = nipUpper;
    userUpdates.username = nipUpper.toLowerCase();
    userUpdates.email = authUpdates.email;
  }
  if (parsed.data.password) authUpdates.password = parsed.data.password;
  if (parsed.data.full_name) userUpdates.full_name = parsed.data.full_name;
  if (parsed.data.role && profile.role === "ADMIN") userUpdates.role = parsed.data.role;
  if (typeof parsed.data.is_active === "boolean") userUpdates.is_active = parsed.data.is_active;

  if (Object.keys(authUpdates).length > 0) {
    const { error } = await admin.auth.admin.updateUserById(parsed.data.id, authUpdates);
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  }
  if (Object.keys(userUpdates).length > 0) {
    const { error } = await admin.from("users").update(userUpdates).eq("id", parsed.data.id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  }

  await logFinAudit({
    admin,
    actor: profile,
    module: "USERS_FINANCE",
    action: "UPDATE",
    recordId: parsed.data.id,
    summary: `Memperbarui akun Finance ${target.full_name} (${target.nip})`,
  });

  return NextResponse.json({ updated: true });
}

export async function DELETE(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, FIN_MANAGER_ROLES)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  if (!id) return NextResponse.json({ error: "ID wajib diisi." }, { status: 400 });

  const admin = getFinAdminSupabase();
  const { data: target } = await admin.from("users").select("id, nip, full_name, role").eq("id", id).maybeSingle();
  if (!target) return NextResponse.json({ error: "Akun tidak ditemukan." }, { status: 404 });

  if (!FIN_MANAGED_ROLES.includes(target.role as (typeof FIN_MANAGED_ROLES)[number])) {
    return NextResponse.json({ error: "Hanya akun Divisi Finance yang dapat dihapus di sini." }, { status: 403 });
  }
  if (profile.role === "MANAGER_FINANCE" && target.role !== "STAFF_FINANCE") {
    return NextResponse.json({ error: "Manager Finance hanya dapat menghapus akun Staff Finance." }, { status: 403 });
  }

  const { error } = await admin.auth.admin.deleteUser(id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await logFinAudit({
    admin,
    actor: profile,
    module: "USERS_FINANCE",
    action: "DELETE",
    recordId: id,
    summary: `Menghapus akun Finance ${target.full_name} (${target.nip})`,
  });

  return NextResponse.json({ deleted: true });
}
