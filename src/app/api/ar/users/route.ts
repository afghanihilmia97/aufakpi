import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionProfile, hasRole, logAudit } from "@/lib/auth-server";
import { AR_MANAGER_ROLES, getArAdminSupabase } from "@/lib/ar-helpers";

const AR_MANAGED_ROLES = ["MANAGER_AR", "STAFF_AR"] as const;

const createArUserSchema = z.object({
  nip: z.string().trim().min(3, "NIP minimal 3 karakter").max(40),
  password: z.string().min(8, "Password minimal 8 karakter").max(128),
  full_name: z.string().trim().min(2, "Nama lengkap minimal 2 karakter").max(120),
  role: z.enum(AR_MANAGED_ROLES),
  branch_ids: z.array(z.string().uuid()).optional(),
});

const patchArUserSchema = z.object({
  id: z.string().uuid("ID akun tidak valid"),
  nip: z.string().trim().min(3, "NIP minimal 3 karakter").max(40).optional(),
  password: z.preprocess(
    (v) => (v === "" ? undefined : v),
    z.string().min(8, "Password baru minimal 8 karakter").max(128).optional()
  ),
  full_name: z.string().trim().min(2).max(120).optional(),
  role: z.enum(AR_MANAGED_ROLES).optional(),
  is_active: z.boolean().optional(),
  branch_ids: z.array(z.string().uuid()).optional(),
});

async function syncUserBranches(
  admin: ReturnType<typeof getArAdminSupabase>,
  userId: string,
  branchIds: string[]
) {
  const uniqueIds = Array.from(new Set(branchIds.filter(Boolean)));
  const { error: delErr } = await admin.from("tech_user_branches").delete().eq("user_id", userId);
  if (delErr) return;
  if (uniqueIds.length > 0) {
    await admin
      .from("tech_user_branches")
      .insert(uniqueIds.map((branch_id) => ({ user_id: userId, branch_id })));
  }
}

export async function GET() {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, AR_MANAGER_ROLES)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const admin = getArAdminSupabase();
  const [usersRes, ubRes, branchesRes] = await Promise.all([
    admin
      .from("users")
      .select("id, nip, full_name, role, is_active, created_at")
      .in("role", [...AR_MANAGED_ROLES])
      .order("created_at", { ascending: false }),
    admin
      .from("tech_user_branches")
      .select("user_id, branch_id, branch:branch_id(id, code, name)"),
    admin
      .from("tech_branches")
      .select("id, code, name")
      .eq("is_active", true)
      .order("name", { ascending: true }),
  ]);

  if (usersRes.error) return NextResponse.json({ error: usersRes.error.message }, { status: 500 });

  type BranchSummary = { id: string; code: string; name: string };
  const branchesByUserId = new Map<string, BranchSummary[]>();
  for (const row of ubRes.data || []) {
    if (!row.user_id) continue;
    const rel = row.branch as unknown as BranchSummary | BranchSummary[] | null;
    const bObj = Array.isArray(rel) ? rel[0] || null : rel;
    if (!bObj) continue;
    const list = branchesByUserId.get(row.user_id) || [];
    if (!list.some((b) => b.id === bObj.id)) list.push(bObj);
    branchesByUserId.set(row.user_id, list);
  }

  const data = (usersRes.data || []).map((u) => {
    const branches = branchesByUserId.get(u.id) || [];
    return {
      ...u,
      branch_ids: branches.map((b) => b.id),
      branches,
    };
  });

  return NextResponse.json({
    viewerRole: profile.role,
    data,
    branches: branchesRes.data || [],
  });
}

export async function POST(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, AR_MANAGER_ROLES)) {
    return NextResponse.json({ error: "Hanya Admin atau Manager AR yang dapat membuat akun AR." }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Format JSON tidak valid." }, { status: 400 });
  }

  const parsed = createArUserSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Validasi gagal." },
      { status: 400 }
    );
  }

  if (profile.role === "MANAGER_AR" && parsed.data.role !== "STAFF_AR") {
    return NextResponse.json(
      { error: "Manager AR hanya dapat membuat akun Staff AR." },
      { status: 403 }
    );
  }

  const branchIds = parsed.data.role === "STAFF_AR" ? Array.from(new Set(parsed.data.branch_ids || [])) : [];
  if (parsed.data.role === "STAFF_AR" && branchIds.length === 0) {
    return NextResponse.json(
      { error: "Pilih minimal 1 wilayah cabang untuk akun Staff AR." },
      { status: 400 }
    );
  }

  const nipUpper = parsed.data.nip.toUpperCase();
  const internalEmail = `${nipUpper.toLowerCase()}@nip.local`;
  const admin = getArAdminSupabase();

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

  if (parsed.data.role === "STAFF_AR") {
    await syncUserBranches(admin, authCreated.user.id, branchIds);
  }

  await logAudit({
    actor: profile,
    action: "CREATE",
    entity_type: "users",
    entity_id: authCreated.user.id,
    new_data: { nip: nipUpper, full_name: parsed.data.full_name, role: parsed.data.role, branch_ids: branchIds },
  });

  return NextResponse.json({ data: { id: authCreated.user.id, nip: nipUpper, role: parsed.data.role } }, { status: 201 });
}

export async function PATCH(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, AR_MANAGER_ROLES)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Format JSON tidak valid." }, { status: 400 });
  }

  const parsed = patchArUserSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Validasi gagal." },
      { status: 400 }
    );
  }

  const admin = getArAdminSupabase();
  const { data: targetUser } = await admin
    .from("users")
    .select("id, nip, full_name, role, is_active")
    .eq("id", parsed.data.id)
    .maybeSingle();

  if (!targetUser) return NextResponse.json({ error: "Akun tidak ditemukan." }, { status: 404 });

  if (!AR_MANAGED_ROLES.includes(targetUser.role as (typeof AR_MANAGED_ROLES)[number])) {
    return NextResponse.json({ error: "Hanya akun Divisi AR yang dapat diubah dari menu ini." }, { status: 403 });
  }
  if (profile.role === "MANAGER_AR" && targetUser.role !== "STAFF_AR") {
    return NextResponse.json({ error: "Manager AR hanya dapat mengubah akun Staff AR." }, { status: 403 });
  }

  const effectiveRole = parsed.data.role || targetUser.role;
  if (effectiveRole === "STAFF_AR" && parsed.data.branch_ids !== undefined && parsed.data.branch_ids.length === 0) {
    return NextResponse.json({ error: "Pilih minimal 1 wilayah cabang untuk akun Staff AR." }, { status: 400 });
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
  if (parsed.data.password) authUpdates.password = parsed.data.password;
  if (parsed.data.full_name) userUpdates.full_name = parsed.data.full_name;
  if (parsed.data.role && profile.role === "ADMIN") {
    userUpdates.role = parsed.data.role;
    authUpdates.user_metadata = { nip: (userUpdates.nip as string) || targetUser.nip, role: parsed.data.role };
  }
  if (typeof parsed.data.is_active === "boolean") userUpdates.is_active = parsed.data.is_active;

  if (Object.keys(authUpdates).length > 0) {
    const { error: aErr } = await admin.auth.admin.updateUserById(parsed.data.id, authUpdates);
    if (aErr) return NextResponse.json({ error: aErr.message }, { status: 400 });
  }
  if (Object.keys(userUpdates).length > 0) {
    const { error: uErr } = await admin.from("users").update(userUpdates).eq("id", parsed.data.id);
    if (uErr) return NextResponse.json({ error: uErr.message }, { status: 500 });
  }
  if (parsed.data.branch_ids !== undefined) {
    await syncUserBranches(admin, parsed.data.id, effectiveRole === "STAFF_AR" ? parsed.data.branch_ids : []);
  }

  await logAudit({
    actor: profile,
    action: "UPDATE",
    entity_type: "users",
    entity_id: parsed.data.id,
    old_data: targetUser,
    new_data: { ...userUpdates, ...(parsed.data.branch_ids !== undefined ? { branch_ids: parsed.data.branch_ids } : {}) },
  });

  return NextResponse.json({ updated: true });
}

export async function DELETE(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, AR_MANAGER_ROLES)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  if (!id) return NextResponse.json({ error: "ID wajib diisi." }, { status: 400 });

  const admin = getArAdminSupabase();
  const { data: targetUser } = await admin.from("users").select("id, nip, full_name, role").eq("id", id).maybeSingle();
  if (!targetUser) return NextResponse.json({ error: "Akun tidak ditemukan." }, { status: 404 });

  if (!AR_MANAGED_ROLES.includes(targetUser.role as (typeof AR_MANAGED_ROLES)[number])) {
    return NextResponse.json({ error: "Hanya akun Divisi AR yang dapat dihapus dari menu ini." }, { status: 403 });
  }
  if (profile.role === "MANAGER_AR" && targetUser.role !== "STAFF_AR") {
    return NextResponse.json({ error: "Manager AR hanya dapat menghapus akun Staff AR." }, { status: 403 });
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
