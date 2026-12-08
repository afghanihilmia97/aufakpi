import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { getSessionProfile, hasRole, logAudit } from "@/lib/auth-server";

const optUuid = z.preprocess((v) => (v === "" ? null : v), z.string().uuid().nullable().optional());

const createAccountSchema = z.object({
  nip: z.string().trim().min(3, "NIP minimal 3 karakter").max(40),
  password: z.string().min(8, "Password minimal 8 karakter").max(128),
  full_name: z.string().trim().min(2, "Nama lengkap minimal 2 karakter").max(120),
  role: z.enum([
    "SALES",
    "MARKETING",
    "MANAGER_SALES",
    "MANAGER_MARKETING",
    "MANAGER_TEKNISI",
    "KEPALA_TEKNISI",
    "TEKNISI",
    "MANAGER_AR",
    "STAFF_AR",
    "MANAGER_FINANCE",
    "STAFF_FINANCE",
    "ADMINISTRASI",
    "TAX",
    "REGIONAL_1",
    "REGIONAL_2",
    "HRD",
    "OWNER",
    "SEKRETARIS_OWNER",
  ]),
  sales_id: z.string().uuid().optional().nullable(),
  marketing_id: z.string().uuid().optional().nullable(),
  regional_id: z.coerce.number().int().min(1).max(2).optional().default(1),
  branch_id: optUuid,
  branch_ids: z.array(z.string().uuid()).optional(),
});

async function syncUserBranches(admin: ReturnType<typeof getAdminSupabase>, userId: string, branchIds: string[]) {
  const uniqueIds = Array.from(new Set(branchIds.filter(Boolean)));
  const { error: delErr } = await admin.from("tech_user_branches").delete().eq("user_id", userId);
  if (delErr) return;
  if (uniqueIds.length > 0) {
    await admin
      .from("tech_user_branches")
      .insert(uniqueIds.map((branch_id) => ({ user_id: userId, branch_id })));
  }
}

function getAdminSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );
}

export async function GET() {
  const profile = await getSessionProfile();
  if (!hasRole(profile, ["ADMIN"])) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const admin = getAdminSupabase();
  const [usersRes, techsRes, ubRes] = await Promise.all([
    admin.from("users").select("id, nip, full_name, role, is_active, created_at").order("created_at", { ascending: false }),
    admin
      .from("tech_technicians")
      .select("user_id, branch_id, branch:branch_id(id, code, name)")
      .not("user_id", "is", null),
    admin
      .from("tech_user_branches")
      .select("user_id, branch_id, branch:branch_id(id, code, name)"),
  ]);
  if (usersRes.error) return NextResponse.json({ error: usersRes.error.message }, { status: 500 });

  type BranchSummary = { id: string; code: string; name: string };
  const techBranchByUser = new Map<string, BranchSummary | null>();
  for (const t of techsRes.data || []) {
    if (!t.user_id) continue;
    const rel = t.branch as unknown as BranchSummary | BranchSummary[] | null;
    techBranchByUser.set(t.user_id, Array.isArray(rel) ? rel[0] || null : rel);
  }
  const branchesByUser = new Map<string, BranchSummary[]>();
  if (!ubRes.error && Array.isArray(ubRes.data)) {
    for (const row of ubRes.data) {
      if (!row.user_id) continue;
      const rel = row.branch as unknown as BranchSummary | BranchSummary[] | null;
      const bObj = Array.isArray(rel) ? rel[0] || null : rel;
      if (!bObj) continue;
      const list = branchesByUser.get(row.user_id) || [];
      if (!list.some((b) => b.id === bObj.id)) list.push(bObj);
      branchesByUser.set(row.user_id, list);
    }
  }

  const data = (usersRes.data || []).map((u) => {
    const multi = branchesByUser.get(u.id) || [];
    const fallback = techBranchByUser.get(u.id) || null;
    const finalBranches = multi.length > 0 ? multi : fallback ? [fallback] : [];
    return {
      ...u,
      branch_ids: finalBranches.map((b) => b.id),
      branches: finalBranches,
    };
  });

  return NextResponse.json({ data });
}

export async function POST(request: Request) {
  const profile = await getSessionProfile();
  if (!hasRole(profile, ["ADMIN", "MANAGER_SALES", "MANAGER_MARKETING", "MANAGER_TEKNISI", "MANAGER_AR", "MANAGER_FINANCE"])) {
    return NextResponse.json({ error: "Hanya Admin atau Manager yang dapat membuat akun." }, { status: 403 });
  }

  const parsed = createAccountSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Validasi gagal", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  // Manager hanya boleh membuat akun bawahannya: Manager Marketing -> MARKETING, Manager Sales -> SALES, Manager Teknisi -> TEKNISI
  if (profile!.role === "MANAGER_MARKETING" && parsed.data.role !== "MARKETING") {
    return NextResponse.json({ error: "Manager Marketing hanya dapat membuat akun Marketing." }, { status: 403 });
  }
  if (profile!.role === "MANAGER_SALES" && parsed.data.role !== "SALES") {
    return NextResponse.json({ error: "Manager Sales hanya dapat membuat akun Sales." }, { status: 403 });
  }
  if (profile!.role === "MANAGER_TEKNISI" && parsed.data.role !== "TEKNISI" && parsed.data.role !== "KEPALA_TEKNISI") {
    return NextResponse.json({ error: "Manager Teknisi hanya dapat membuat akun Kepala Teknisi atau Teknisi." }, { status: 403 });
  }
  if (profile!.role === "MANAGER_AR" && parsed.data.role !== "STAFF_AR") {
    return NextResponse.json({ error: "Manager AR hanya dapat membuat akun Staff AR." }, { status: 403 });
  }
  if (profile!.role === "MANAGER_FINANCE" && parsed.data.role !== "STAFF_FINANCE") {
    return NextResponse.json({ error: "Manager Finance hanya dapat membuat akun Staff Finance." }, { status: 403 });
  }

  const isBranchScopedRole =
    parsed.data.role === "TEKNISI" ||
    parsed.data.role === "KEPALA_TEKNISI" ||
    parsed.data.role === "STAFF_AR";
  const resolvedBranchIds = isBranchScopedRole
    ? Array.from(
        new Set(
          Array.isArray(parsed.data.branch_ids) && parsed.data.branch_ids.length > 0
            ? parsed.data.branch_ids
            : parsed.data.branch_id
              ? [parsed.data.branch_id]
              : []
        )
      )
    : [];
  if (isBranchScopedRole && resolvedBranchIds.length === 0) {
    return NextResponse.json(
      { error: "Pilih minimal 1 wilayah cabang untuk akun Kepala Teknisi / Teknisi / Staff AR." },
      { status: 400 }
    );
  }
  const primaryBranchId = resolvedBranchIds[0] || null;

  const nipUpper = parsed.data.nip.toUpperCase();
  // Email internal sintetis agar login cukup NIP + Password, sedangkan password tetap di-hash aman oleh Supabase Auth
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

  if (parsed.data.role === "SALES") {
    if (parsed.data.sales_id) {
      await admin.from("sales").update({ user_id: authCreated.user.id }).eq("id", parsed.data.sales_id);
    } else {
      await admin.from("sales").insert({
        sales_code: nipUpper,
        user_id: authCreated.user.id,
        name: parsed.data.full_name,
        username: nipUpper.toLowerCase(),
        regional_id: parsed.data.regional_id,
        default_monthly_target: 150,
        is_active: true,
      });
    }
  }
  if (parsed.data.role === "MARKETING") {
    if (parsed.data.marketing_id) {
      await admin.from("marketing").update({ user_id: authCreated.user.id }).eq("id", parsed.data.marketing_id);
    } else {
      await admin.from("marketing").insert({
        code: nipUpper,
        user_id: authCreated.user.id,
        name: parsed.data.full_name,
        regional_id: parsed.data.regional_id,
        is_active: true,
      });
    }
  }
  if (parsed.data.role === "TEKNISI" || parsed.data.role === "KEPALA_TEKNISI") {
    await admin.from("tech_technicians").insert({
      user_id: authCreated.user.id,
      name: parsed.data.full_name,
      branch_id: primaryBranchId,
      employment_status: "Tetap",
      is_active: true,
    });
    await syncUserBranches(admin, authCreated.user.id, resolvedBranchIds);
  }
  if (parsed.data.role === "STAFF_AR") {
    await syncUserBranches(admin, authCreated.user.id, resolvedBranchIds);
  }

  await logAudit({
    actor: profile!,
    action: "CREATE",
    entity_type: "users",
    entity_id: authCreated.user.id,
    new_data: { nip: nipUpper, full_name: parsed.data.full_name, role: parsed.data.role },
  });

  return NextResponse.json({ data: { id: authCreated.user.id, nip: nipUpper, role: parsed.data.role } }, { status: 201 });
}

export async function DELETE(request: Request) {
  const profile = await getSessionProfile();
  if (!hasRole(profile, ["ADMIN"])) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  if (!id) return NextResponse.json({ error: "ID wajib diisi." }, { status: 400 });
  if (id === profile!.id) return NextResponse.json({ error: "Tidak dapat menghapus akun Admin sendiri." }, { status: 400 });

  const admin = getAdminSupabase();
  const { error } = await admin.auth.admin.deleteUser(id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await logAudit({ actor: profile!, action: "DELETE", entity_type: "users", entity_id: id });
  return NextResponse.json({ deleted: true });
}

export async function PATCH(request: Request) {
  const profile = await getSessionProfile();
  if (!hasRole(profile, ["ADMIN"])) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const { id, nip, password, is_active, role, branch_id, branch_ids } = await request.json();
  if (!id) return NextResponse.json({ error: "ID wajib diisi." }, { status: 400 });
  if (id === profile!.id && is_active === false) {
    return NextResponse.json({ error: "Tidak dapat menonaktifkan akun Admin sendiri." }, { status: 400 });
  }

  const admin = getAdminSupabase();
  const hasBranchUpdate = branch_ids !== undefined || branch_id !== undefined;
  let resolvedBranchIds: string[] | null = null;
  if (hasBranchUpdate) {
    const rawIds: string[] = Array.isArray(branch_ids)
      ? branch_ids.map((x: unknown) => String(x)).filter(Boolean)
      : branch_id
        ? [String(branch_id)]
        : [];
    resolvedBranchIds = Array.from(new Set(rawIds));
    if (resolvedBranchIds.length === 0) {
      return NextResponse.json(
        { error: "Pilih minimal 1 wilayah cabang untuk akun Kepala Teknisi / Teknisi." },
        { status: 400 }
      );
    }
  }

  const authUpdates: { email?: string; password?: string } = {};
  const userUpdates: Record<string, unknown> = {};

  if (nip) {
    const nipUpper = String(nip).trim().toUpperCase();
    authUpdates.email = `${nipUpper.toLowerCase()}@nip.local`;
    userUpdates.nip = nipUpper;
    userUpdates.username = nipUpper.toLowerCase();
    userUpdates.email = authUpdates.email;
  }
  if (password !== undefined && String(password).trim() !== "") {
    if (String(password).length < 8 || String(password).length > 128) {
      return NextResponse.json({ error: "Password baru minimal 8 karakter." }, { status: 400 });
    }
    authUpdates.password = String(password);
  }
  if (typeof is_active === "boolean") {
    userUpdates.is_active = is_active;
  }
  if (role && createAccountSchema.shape.role.safeParse(role).success) {
    userUpdates.role = role;
  }

  if (Object.keys(authUpdates).length > 0) {
    const { error: aErr } = await admin.auth.admin.updateUserById(id, authUpdates);
    if (aErr) return NextResponse.json({ error: aErr.message }, { status: 400 });
  }
  if (Object.keys(userUpdates).length > 0) {
    const { error: uErr } = await admin.from("users").update(userUpdates).eq("id", id);
    if (uErr) return NextResponse.json({ error: uErr.message }, { status: 500 });
  }

  if (resolvedBranchIds !== null) {
    const primaryBranchId = resolvedBranchIds[0] || null;
    const { data: uRow } = await admin.from("users").select("role, full_name, is_active").eq("id", id).maybeSingle();
    if (uRow?.role === "TEKNISI" || uRow?.role === "KEPALA_TEKNISI") {
      const { data: linkedTech } = await admin
        .from("tech_technicians")
        .select("id")
        .eq("user_id", id)
        .maybeSingle();
      if (linkedTech?.id) {
        await admin.from("tech_technicians").update({ branch_id: primaryBranchId }).eq("id", linkedTech.id);
      } else {
        await admin.from("tech_technicians").insert({
          user_id: id,
          name: uRow?.full_name || "Teknisi",
          branch_id: primaryBranchId,
          employment_status: "Tetap",
          is_active: uRow?.is_active ?? true,
        });
      }
    }
    await syncUserBranches(admin, id, resolvedBranchIds);
  }

  await logAudit({
    actor: profile!,
    action: "UPDATE",
    entity_type: "users",
    entity_id: id,
    new_data: { ...userUpdates, ...(resolvedBranchIds !== null ? { branch_ids: resolvedBranchIds } : {}) },
  });
  return NextResponse.json({ updated: true });
}
