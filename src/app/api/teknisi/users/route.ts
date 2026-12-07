import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { getSessionProfile, hasRole, logAudit } from "@/lib/auth-server";
import { getTechBranchScope } from "@/lib/tech-branch-scope";

const ALLOWED_ACTORS = ["ADMIN", "MANAGER_TEKNISI"] as const;
const ASSIGNABLE_VIEWERS = ["ADMIN", "MANAGER_TEKNISI", "KEPALA_TEKNISI", "TEKNISI"] as const;
const MANAGED_ROLES = ["KEPALA_TEKNISI", "TEKNISI"] as const;

const optUuid = z.preprocess((v) => (v === "" ? null : v), z.string().uuid().nullable().optional());

const createTechUserSchema = z.object({
  nip: z.string().trim().min(3, "NIP minimal 3 karakter").max(40),
  password: z.string().min(8, "Password minimal 8 karakter").max(128),
  full_name: z.string().trim().min(2, "Nama lengkap minimal 2 karakter").max(120),
  role: z.enum(MANAGED_ROLES),
  branch_id: optUuid,
  branch_ids: z.array(z.string().uuid()).optional(),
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
  branch_ids: z.array(z.string().uuid()).optional(),
});

function getAdminSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );
}

async function syncUserBranches(admin: ReturnType<typeof getAdminSupabase>, userId: string, branchIds: string[]) {
  const uniqueIds = Array.from(new Set(branchIds.filter(Boolean)));
  const { error: delErr } = await admin.from("tech_user_branches").delete().eq("user_id", userId);
  if (delErr) {
    // Jika tabel belum dimigrasi, jangan gagalkan seluruh request
    return;
  }
  if (uniqueIds.length > 0) {
    await admin
      .from("tech_user_branches")
      .insert(uniqueIds.map((branch_id) => ({ user_id: userId, branch_id })));
  }
}

export async function GET(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(request.url);
  const assignableMode = searchParams.get("assignable") === "1";

  if (assignableMode) {
    if (!hasRole(profile, [...ASSIGNABLE_VIEWERS])) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
  } else if (!hasRole(profile, [...ALLOWED_ACTORS])) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const admin = getAdminSupabase();
  let usersQuery = admin
    .from("users")
    .select("id, nip, full_name, role, is_active, created_at")
    .in("role", [...MANAGED_ROLES])
    .order("created_at", { ascending: false });

  if (assignableMode) {
    usersQuery = usersQuery.eq("is_active", true);
  }

  const [usersRes, techsRes, ubRes] = await Promise.all([
    usersQuery,
    admin
      .from("tech_technicians")
      .select("id, user_id, phone, branch_id, branch:branch_id(id, code, name)")
      .not("user_id", "is", null),
    admin
      .from("tech_user_branches")
      .select("user_id, branch_id, branch:branch_id(id, code, name)"),
  ]);

  if (usersRes.error) return NextResponse.json({ error: usersRes.error.message }, { status: 500 });

  type BranchSummary = { id: string; code: string; name: string };

  const techByUserId = new Map<
    string,
    { technician_id: string; phone: string | null; branch_id: string | null; branch: BranchSummary | null }
  >();
  for (const t of techsRes.data || []) {
    if (!t.user_id) continue;
    const rawBranch = t.branch as unknown as BranchSummary | BranchSummary[] | null;
    const branchObj = Array.isArray(rawBranch) ? rawBranch[0] || null : rawBranch;
    techByUserId.set(t.user_id, {
      technician_id: t.id,
      phone: (t as { phone?: string | null }).phone || null,
      branch_id: t.branch_id || null,
      branch: branchObj,
    });
  }

  const branchesByUserId = new Map<string, BranchSummary[]>();
  if (!ubRes.error && Array.isArray(ubRes.data)) {
    for (const row of ubRes.data) {
      if (!row.user_id) continue;
      const rawBranch = row.branch as unknown as BranchSummary | BranchSummary[] | null;
      const branchObj = Array.isArray(rawBranch) ? rawBranch[0] || null : rawBranch;
      if (!branchObj) continue;
      const list = branchesByUserId.get(row.user_id) || [];
      if (!list.some((b) => b.id === branchObj.id)) {
        list.push(branchObj);
      }
      branchesByUserId.set(row.user_id, list);
    }
  }

  let merged = (usersRes.data || []).map((u) => {
    const info = techByUserId.get(u.id);
    const multiBranches = branchesByUserId.get(u.id) || [];
    const finalBranches =
      multiBranches.length > 0 ? multiBranches : info?.branch ? [info.branch] : [];
    const primaryBranch = info?.branch || finalBranches[0] || null;
    return {
      ...u,
      technician_id: info?.technician_id || null,
      phone: info?.phone || null,
      branch_id: info?.branch_id || primaryBranch?.id || null,
      branch: primaryBranch,
      branch_ids: finalBranches.map((b) => b.id),
      branches: finalBranches,
    };
  });

  if (assignableMode) {
    const scope = await getTechBranchScope(profile);
    if (!scope.unrestricted) {
      if (scope.allowedBranchIds.length === 0) {
        merged = [];
      } else {
        const allowedSet = new Set(scope.allowedBranchIds);
        merged = merged.filter((u) => u.branch_ids.some((bid) => allowedSet.has(bid)));
      }
    }
  }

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

  const resolvedBranchIds = Array.from(
    new Set(
      Array.isArray(parsed.data.branch_ids) && parsed.data.branch_ids.length > 0
        ? parsed.data.branch_ids
        : parsed.data.branch_id
          ? [parsed.data.branch_id]
          : []
    )
  );
  if (resolvedBranchIds.length === 0) {
    return NextResponse.json(
      { error: "Pilih minimal 1 wilayah cabang untuk akun Kepala Teknisi / Teknisi." },
      { status: 400 }
    );
  }
  const primaryBranchId = resolvedBranchIds[0] || null;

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

  // Tautkan / buat baris di tech_technicians (simpan cabang utama pertama untuk backward compatibility)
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
        branch_id: primaryBranchId,
        is_active: true,
      })
      .eq("id", existingTech.id);
  } else {
    await admin.from("tech_technicians").insert({
      user_id: authCreated.user.id,
      name: parsed.data.full_name,
      branch_id: primaryBranchId,
      employment_status: "Tetap",
      is_active: true,
    });
  }

  await syncUserBranches(admin, authCreated.user.id, resolvedBranchIds);

  await logAudit({
    actor: profile,
    action: "CREATE",
    entity_type: "users",
    entity_id: authCreated.user.id,
    new_data: {
      nip: nipUpper,
      full_name: parsed.data.full_name,
      role: parsed.data.role,
      branch_id: primaryBranchId,
      branch_ids: resolvedBranchIds,
    },
  });

  return NextResponse.json(
    {
      data: {
        id: authCreated.user.id,
        nip: nipUpper,
        full_name: parsed.data.full_name,
        role: parsed.data.role,
        branch_id: primaryBranchId,
        branch_ids: resolvedBranchIds,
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

  const hasBranchUpdate = parsed.data.branch_ids !== undefined || parsed.data.branch_id !== undefined;
  const resolvedBranchIds = hasBranchUpdate
    ? Array.from(
        new Set(
          Array.isArray(parsed.data.branch_ids)
            ? parsed.data.branch_ids
            : parsed.data.branch_id
              ? [parsed.data.branch_id]
              : []
        )
      )
    : null;
  if (resolvedBranchIds !== null && resolvedBranchIds.length === 0) {
    return NextResponse.json(
      { error: "Pilih minimal 1 wilayah cabang untuk akun Kepala Teknisi / Teknisi." },
      { status: 400 }
    );
  }
  const primaryBranchId = resolvedBranchIds !== null ? resolvedBranchIds[0] || null : undefined;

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

  // Sinkronkan perubahan ke tech_technicians (cabang utama)
  const techUpdates: Record<string, unknown> = {};
  if (parsed.data.full_name) techUpdates.name = parsed.data.full_name;
  if (primaryBranchId !== undefined) techUpdates.branch_id = primaryBranchId;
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
        branch_id: primaryBranchId ?? null,
        employment_status: "Tetap",
        is_active: typeof parsed.data.is_active === "boolean" ? parsed.data.is_active : targetUser.is_active,
      });
    }
  }

  if (resolvedBranchIds !== null) {
    await syncUserBranches(admin, parsed.data.id, resolvedBranchIds);
  }

  await logAudit({
    actor: profile,
    action: "UPDATE",
    entity_type: "users",
    entity_id: parsed.data.id,
    old_data: targetUser,
    new_data: {
      ...userUpdates,
      ...(primaryBranchId !== undefined ? { branch_id: primaryBranchId } : {}),
      ...(resolvedBranchIds !== null ? { branch_ids: resolvedBranchIds } : {}),
    },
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
