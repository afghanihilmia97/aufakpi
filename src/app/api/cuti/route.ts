import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { getSessionProfile, logAudit } from "@/lib/auth-server";
import { getRegionalRoleByBranch } from "@/lib/regional-branches";
import { getTechBranchScope } from "@/lib/tech-branch-scope";
import type { UserProfile, UserRole } from "@/types/database";

function getAdminSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );
}

const LEAVE_TYPES = ["Cuti Tahunan", "Cuti Sakit", "Izin Khusus", "Cuti Melahirkan", "Lainnya"] as const;

const createLeaveSchema = z.object({
  leave_type: z.enum(LEAVE_TYPES).default("Cuti Tahunan"),
  start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal mulai wajib YYYY-MM-DD"),
  end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal selesai wajib YYYY-MM-DD"),
  reason: z.string().trim().min(3, "Alasan cuti wajib diisi").max(1500),
  pic_pengganti: z.preprocess((v) => (v === "" ? null : v), z.string().trim().max(160).nullable().optional()),
  attachment_url: z.preprocess((v) => (v === "" ? null : v), z.string().trim().max(1000).nullable().optional()),
});

function calcInclusiveDays(start: string, end: string): number {
  const s = new Date(`${start}T00:00:00Z`).getTime();
  const e = new Date(`${end}T00:00:00Z`).getTime();
  if (Number.isNaN(s) || Number.isNaN(e) || e < s) return 0;
  return Math.floor((e - s) / 86400000) + 1;
}

function resolveDivisionAndManager(role: UserRole): {
  division: string;
  targetManagerRole: string | null;
  requiresKepalaTeknisi: boolean;
  initialStatus: "PENDING_KEPALA_TEKNISI" | "PENDING_MANAGER" | "PENDING_REGIONAL";
} {
  switch (role) {
    case "SALES":
      return { division: "SALES", targetManagerRole: "MANAGER_SALES", requiresKepalaTeknisi: false, initialStatus: "PENDING_MANAGER" };
    case "MARKETING":
      return { division: "MARKETING", targetManagerRole: "MANAGER_MARKETING", requiresKepalaTeknisi: false, initialStatus: "PENDING_MANAGER" };
    case "TEKNISI":
      return { division: "TEKNISI", targetManagerRole: "MANAGER_TEKNISI", requiresKepalaTeknisi: true, initialStatus: "PENDING_KEPALA_TEKNISI" };
    case "KEPALA_TEKNISI":
      return { division: "TEKNISI", targetManagerRole: "MANAGER_TEKNISI", requiresKepalaTeknisi: false, initialStatus: "PENDING_MANAGER" };
    case "STAFF_AR":
      return { division: "AR", targetManagerRole: "MANAGER_AR", requiresKepalaTeknisi: false, initialStatus: "PENDING_MANAGER" };
    case "STAFF_FINANCE":
      return { division: "FINANCE", targetManagerRole: "MANAGER_FINANCE", requiresKepalaTeknisi: false, initialStatus: "PENDING_MANAGER" };
    case "MANAGER_SALES":
      return { division: "SALES", targetManagerRole: null, requiresKepalaTeknisi: false, initialStatus: "PENDING_REGIONAL" };
    case "MANAGER_MARKETING":
      return { division: "MARKETING", targetManagerRole: null, requiresKepalaTeknisi: false, initialStatus: "PENDING_REGIONAL" };
    case "MANAGER_TEKNISI":
      return { division: "TEKNISI", targetManagerRole: null, requiresKepalaTeknisi: false, initialStatus: "PENDING_REGIONAL" };
    case "MANAGER_AR":
      return { division: "AR", targetManagerRole: null, requiresKepalaTeknisi: false, initialStatus: "PENDING_REGIONAL" };
    case "MANAGER_FINANCE":
      return { division: "FINANCE", targetManagerRole: null, requiresKepalaTeknisi: false, initialStatus: "PENDING_REGIONAL" };
    case "ADMINISTRASI":
      return { division: "ADMINISTRASI", targetManagerRole: null, requiresKepalaTeknisi: false, initialStatus: "PENDING_REGIONAL" };
    case "TAX":
      return { division: "TAX", targetManagerRole: null, requiresKepalaTeknisi: false, initialStatus: "PENDING_REGIONAL" };
    case "SEKRETARIS_OWNER":
    case "OWNER":
      return { division: "OWNER", targetManagerRole: null, requiresKepalaTeknisi: false, initialStatus: "PENDING_REGIONAL" };
    case "HRD":
      return { division: "HRD", targetManagerRole: null, requiresKepalaTeknisi: false, initialStatus: "PENDING_REGIONAL" };
    case "REGIONAL_1":
    case "REGIONAL_2":
      return { division: "REGIONAL", targetManagerRole: null, requiresKepalaTeknisi: false, initialStatus: "PENDING_REGIONAL" };
    default:
      return { division: "UMUM", targetManagerRole: null, requiresKepalaTeknisi: false, initialStatus: "PENDING_REGIONAL" };
  }
}

async function resolveUserBranchAndRegional(
  admin: ReturnType<typeof getAdminSupabase>,
  profile: UserProfile
): Promise<{ branchName: string; regional: "REGIONAL_1" | "REGIONAL_2" | "PUSAT" }> {
  if (profile.role === "REGIONAL_1") return { branchName: "Regional 1", regional: "REGIONAL_1" };
  if (profile.role === "REGIONAL_2") return { branchName: "Regional 2", regional: "REGIONAL_2" };

  let branchName = "Pusat";
  let regional: "REGIONAL_1" | "REGIONAL_2" | "PUSAT" = "PUSAT";

  const { data: userRow } = await admin
    .from("users")
    .select("regional_id, branch_id")
    .eq("id", profile.id)
    .maybeSingle();

  if (userRow?.regional_id === 2) regional = "REGIONAL_2";
  else if (userRow?.regional_id === 1) regional = "REGIONAL_1";

  // Cek pemetaan cabang dari tech_user_branches -> tech_branches.regional
  const { data: ub } = await admin
    .from("tech_user_branches")
    .select("branch:branch_id(name, regional)")
    .eq("user_id", profile.id)
    .limit(1)
    .maybeSingle();

  if (ub?.branch) {
    const bObj = Array.isArray(ub.branch) ? ub.branch[0] : (ub.branch as { name?: string; regional?: string });
    if (bObj?.name) branchName = bObj.name;
    if (bObj?.name || bObj?.regional) {
      regional = getRegionalRoleByBranch(bObj?.name, undefined, bObj?.regional);
    }
  } else if (userRow?.branch_id) {
    const { data: br } = await admin
      .from("tech_branches")
      .select("name, regional")
      .eq("id", userRow.branch_id)
      .maybeSingle();
    if (br?.name) branchName = br.name;
    if (br?.name || br?.regional) {
      regional = getRegionalRoleByBranch(br?.name, undefined, br?.regional);
    }
  }

  return { branchName, regional };
}

async function ensureQuota(
  admin: ReturnType<typeof getAdminSupabase>,
  userId: string,
  year: number
): Promise<{ annual_quota: number; used_days: number; remaining_days: number; migrationRequired?: boolean }> {
  const { data: existing, error } = await admin
    .from("employee_leave_quotas")
    .select("annual_quota, used_days")
    .eq("user_id", userId)
    .eq("year", year)
    .maybeSingle();

  if (error && /does not exist|relation/i.test(error.message || "")) {
    return { annual_quota: 12, used_days: 0, remaining_days: 12, migrationRequired: true };
  }
  if (existing) {
    return {
      annual_quota: Number(existing.annual_quota ?? 12),
      used_days: Number(existing.used_days ?? 0),
      remaining_days: Math.max(0, Number(existing.annual_quota ?? 12) - Number(existing.used_days ?? 0)),
    };
  }

  await admin
    .from("employee_leave_quotas")
    .insert({ user_id: userId, year, annual_quota: 12, used_days: 0 });
  return { annual_quota: 12, used_days: 0, remaining_days: 12 };
}

async function notifyUsersByRole(
  admin: ReturnType<typeof getAdminSupabase>,
  roles: string[],
  actorId: string,
  title: string,
  message: string,
  linkUrl: string,
  refId?: string
) {
  if (roles.length === 0) return;
  try {
    const { data: users } = await admin
      .from("users")
      .select("id")
      .in("role", roles)
      .eq("is_active", true);
    if (!users || users.length === 0) return;
    const targets = users.filter((u) => u.id !== actorId);
    if (targets.length === 0) return;
    await admin.from("user_notifications").insert(
      targets.map((u) => ({
        user_id: u.id,
        type: "LEAVE_APPROVAL",
        title,
        message,
        reference_id: refId || null,
        link_url: linkUrl,
        is_read: false,
        created_by: actorId,
      }))
    );
  } catch {
    // Non-blocking
  }
}

async function notifySingleUser(
  admin: ReturnType<typeof getAdminSupabase>,
  userId: string,
  actorId: string,
  title: string,
  message: string,
  linkUrl: string,
  refId?: string
) {
  if (!userId || userId === actorId) return;
  try {
    await admin.from("user_notifications").insert({
      user_id: userId,
      type: "LEAVE_STATUS",
      title,
      message,
      reference_id: refId || null,
      link_url: linkUrl,
      is_read: false,
      created_by: actorId,
    });
  } catch {
    // Non-blocking
  }
}

const MANAGER_ROLES = [
  "MANAGER_SALES",
  "MANAGER_MARKETING",
  "MANAGER_TEKNISI",
  "MANAGER_AR",
  "MANAGER_FINANCE",
];

const TEAM_HISTORY_ROLES = [
  "ADMIN",
  "HRD",
  "REGIONAL_1",
  "REGIONAL_2",
  "MANAGER_TEKNISI",
  "KEPALA_TEKNISI",
  "MANAGER_SALES",
  "MANAGER_MARKETING",
  "MANAGER_AR",
  "MANAGER_FINANCE",
];

const REG1_BRANCH_SET = new Set(["jakarta", "tangerang", "bogor"]);
const REG2_BRANCH_SET = new Set([
  "bandung",
  "cikarang",
  "cirebon",
  "purwakarta",
  "purwokerto",
  "semarang",
  "solo",
  "surabaya",
]);

function canUserActOnLeave(
  profile: UserProfile,
  r: Record<string, unknown>,
  kepalaBranchesLower?: Set<string>
): boolean {
  const role = profile.role;
  if (String(r.user_id || "") === profile.id && role !== "ADMIN") return false;
  const st = String(r.approval_status || "");
  if (st === "PENDING_KEPALA_TEKNISI") {
    if (role === "ADMIN") return true;
    if (role === "KEPALA_TEKNISI") {
      if (!kepalaBranchesLower || kepalaBranchesLower.size === 0) return false;
      const empBranch = String(r.branch_name || "").trim().toLowerCase();
      return kepalaBranchesLower.has(empBranch);
    }
    return false;
  }
  if (st === "PENDING_MANAGER") {
    return role === "ADMIN" || role === String(r.target_manager_role || "");
  }
  if (st === "PENDING_REGIONAL") {
    return (
      role === "ADMIN" ||
      ((role === "REGIONAL_1" || role === "REGIONAL_2") &&
        isRegionalMatch(role, r.regional as string | null))
    );
  }
  if (st === "PENDING_HRD") {
    return role === "ADMIN" || role === "HRD";
  }
  return false;
}

function isRegionalMatch(userRole: string, rowRegional?: string | null): boolean {
  const reg = String(rowRegional || "").trim().toUpperCase();
  if (!reg || reg === "PUSAT") return true;
  return reg === userRole;
}

function getTargetRegionalRoles(rowRegional?: string | null): string[] {
  const reg = String(rowRegional || "").trim().toUpperCase();
  if (reg === "REGIONAL_1") return ["REGIONAL_1"];
  if (reg === "REGIONAL_2") return ["REGIONAL_2"];
  return ["REGIONAL_1", "REGIONAL_2"];
}

export async function GET(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(request.url);
  const year = Number(searchParams.get("year") || new Date().getFullYear());
  const scopeParam = searchParams.get("scope") || "";

  const admin = getAdminSupabase();
  const quota = await ensureQuota(admin, profile.id, year);

  const [myRes, allRes] = await Promise.all([
    admin
      .from("employee_leave_requests")
      .select("*")
      .eq("user_id", profile.id)
      .order("created_at", { ascending: false })
      .limit(200),
    admin
      .from("employee_leave_requests")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(2000),
  ]);

  const migrationRequired =
    Boolean(quota.migrationRequired) ||
    Boolean(myRes.error && /does not exist|relation/i.test(myRes.error.message || ""));

  if (migrationRequired) {
    return NextResponse.json({
      viewer: {
        id: profile.id,
        role: profile.role,
        full_name: profile.full_name,
        isApprover: false,
        hasTeamAccess: false,
      },
      myQuota: { year, annual_quota: 12, used_days: 0, remaining_days: 12 },
      myRequests: [],
      teamRequests: [],
      teamPendingCount: 0,
      approvalQueue: [],
      allRequests: [],
      quotas: [],
      migrationRequired: true,
    });
  }

  const allRows = allRes.data || [];
  const role = profile.role;
  const isManager = MANAGER_ROLES.includes(role);
  const isRegional = role === "REGIONAL_1" || role === "REGIONAL_2";
  const isHrdOrAdmin = role === "HRD" || role === "ADMIN";
  const isApprover = isManager || isRegional || isHrdOrAdmin || role === "KEPALA_TEKNISI";
  const hasTeamAccess = TEAM_HISTORY_ROLES.includes(role);

  let kepalaBranchesLower = new Set<string>();
  let managerTeknisiAssignedLower = new Set<string>();

  if (role === "KEPALA_TEKNISI") {
    const techScope = await getTechBranchScope(profile);
    kepalaBranchesLower = new Set(
      techScope.allowedBranchNames.map((b) => b.trim().toLowerCase()).filter(Boolean)
    );
    if (kepalaBranchesLower.size === 0) {
      const resolved = await resolveUserBranchAndRegional(admin, profile);
      if (resolved.branchName && resolved.branchName !== "Pusat") {
        kepalaBranchesLower.add(resolved.branchName.trim().toLowerCase());
      }
    }
  } else if (role === "MANAGER_TEKNISI") {
    const { data: ubRows } = await admin
      .from("tech_user_branches")
      .select("branch:branch_id(name)")
      .eq("user_id", profile.id);
    for (const ub of ubRows || []) {
      const rel = ub.branch as unknown as { name?: string } | { name?: string }[] | null;
      const bObj = Array.isArray(rel) ? rel[0] : rel;
      if (bObj?.name) managerTeknisiAssignedLower.add(bObj.name.trim().toLowerCase());
    }
  }

  const approvalQueue = allRows.filter((r) =>
    canUserActOnLeave(profile, r as Record<string, unknown>, kepalaBranchesLower)
  );

  // Pemetaan cakupan bawahan (Riwayat Cuti Tim Saya) - semua status, urut created_at DESC
  let teamRequests: (Record<string, unknown> & { can_approve: boolean })[] = [];
  if (hasTeamAccess) {
    const filteredTeam = allRows.filter((r) => {
      const empRole = String(r.employee_role || "").trim().toUpperCase();
      const empBranch = String(r.branch_name || "").trim().toLowerCase();
      const empReg = String(r.regional || "").trim().toUpperCase();

      if (role === "HRD" || role === "ADMIN") return true;
      if (role === "MANAGER_TEKNISI") {
        if (empRole !== "TEKNISI" && empRole !== "KEPALA_TEKNISI") return false;
        if (managerTeknisiAssignedLower.size > 0) {
          return managerTeknisiAssignedLower.has(empBranch);
        }
        return true;
      }
      if (role === "KEPALA_TEKNISI") {
        if (empRole !== "TEKNISI") return false;
        if (kepalaBranchesLower.size === 0) return false;
        return kepalaBranchesLower.has(empBranch);
      }
      if (role === "MANAGER_SALES") return empRole === "SALES";
      if (role === "MANAGER_MARKETING") return empRole === "MARKETING";
      if (role === "MANAGER_AR") return empRole === "STAFF_AR";
      if (role === "MANAGER_FINANCE") return empRole === "STAFF_FINANCE";
      if (role === "REGIONAL_1") {
        if (REG2_BRANCH_SET.has(empBranch)) return false;
        return REG1_BRANCH_SET.has(empBranch) || empReg === "REGIONAL_1";
      }
      if (role === "REGIONAL_2") {
        if (REG1_BRANCH_SET.has(empBranch)) return false;
        return REG2_BRANCH_SET.has(empBranch) || empReg === "REGIONAL_2";
      }
      return false;
    });

    teamRequests = filteredTeam.map((r) => ({
      ...(r as Record<string, unknown>),
      can_approve: canUserActOnLeave(profile, r as Record<string, unknown>, kepalaBranchesLower),
    }));
  }

  const teamPendingCount = teamRequests.filter((r) => r.can_approve).length;

  if (scopeParam === "team") {
    return NextResponse.json({
      viewer: {
        id: profile.id,
        role: profile.role,
        full_name: profile.full_name,
        isApprover,
        hasTeamAccess,
      },
      teamRequests,
      teamPendingCount,
    });
  }

  // Khusus HRD / ADMIN: sertakan daftar kuota karyawan untuk penyesuaian
  let quotas: { user_id: string; full_name: string; role: string; annual_quota: number; used_days: number }[] = [];
  if (isHrdOrAdmin && scopeParam === "hrd") {
    const [usersRes, qRes] = await Promise.all([
      admin.from("users").select("id, full_name, role").eq("is_active", true).order("full_name", { ascending: true }).limit(500),
      admin.from("employee_leave_quotas").select("user_id, annual_quota, used_days").eq("year", year),
    ]);
    const qMap = new Map<string, { annual_quota: number; used_days: number }>();
    for (const q of qRes.data || []) {
      qMap.set(q.user_id, { annual_quota: q.annual_quota, used_days: q.used_days });
    }
    quotas = (usersRes.data || []).map((u) => {
      const found = qMap.get(u.id);
      return {
        user_id: u.id,
        full_name: u.full_name,
        role: u.role,
        annual_quota: found ? found.annual_quota : 12,
        used_days: found ? found.used_days : 0,
      };
    });
  }

  return NextResponse.json({
    viewer: {
      id: profile.id,
      role: profile.role,
      full_name: profile.full_name,
      isApprover,
      hasTeamAccess,
    },
    myQuota: { year, ...quota },
    myRequests: myRes.data || [],
    teamRequests,
    teamPendingCount,
    approvalQueue,
    allRequests: isHrdOrAdmin ? allRows : [],
    quotas,
    migrationRequired: false,
  });
}

export async function POST(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const parsed = createLeaveSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Validasi pengajuan cuti gagal." },
      { status: 400 }
    );
  }

  const totalDays = calcInclusiveDays(parsed.data.start_date, parsed.data.end_date);
  if (totalDays <= 0) {
    return NextResponse.json({ error: "Tanggal selesai tidak boleh lebih awal dari tanggal mulai." }, { status: 400 });
  }

  const admin = getAdminSupabase();
  const year = Number(parsed.data.start_date.slice(0, 4)) || new Date().getFullYear();
  const quota = await ensureQuota(admin, profile.id, year);

  if (parsed.data.leave_type === "Cuti Tahunan" && totalDays > quota.remaining_days) {
    return NextResponse.json(
      { error: `Sisa kuota Cuti Tahunan Anda hanya ${quota.remaining_days} hari (diajukan ${totalDays} hari).` },
      { status: 400 }
    );
  }

  const { division, targetManagerRole, requiresKepalaTeknisi, initialStatus } = resolveDivisionAndManager(profile.role);
  const { branchName, regional } = await resolveUserBranchAndRegional(admin, profile);

  const now = new Date();
  const yyyy = String(now.getFullYear());
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const { count } = await admin
    .from("employee_leave_requests")
    .select("id", { count: "exact", head: true })
    .gte("created_at", `${yyyy}-${mm}-01T00:00:00Z`);
  const seq = String((count || 0) + 1).padStart(4, "0");
  const requestNumber = `CUTI/AJI/${yyyy}/${mm}/${seq}`;

  const payload = {
    request_number: requestNumber,
    user_id: profile.id,
    employee_name: (profile.full_name || "").trim() || "Karyawan",
    employee_role: profile.role,
    division: division || "UMUM",
    branch_name: branchName || "Pusat",
    regional: regional || "PUSAT",
    leave_type: parsed.data.leave_type,
    start_date: parsed.data.start_date,
    end_date: parsed.data.end_date,
    total_days: totalDays,
    reason: parsed.data.reason,
    pic_pengganti: parsed.data.pic_pengganti || null,
    attachment_url: parsed.data.attachment_url || null,
    target_manager_role: targetManagerRole,
    requires_kepala_teknisi: requiresKepalaTeknisi,
    kepala_teknisi_status: requiresKepalaTeknisi ? "PENDING" : null,
    approval_status: initialStatus,
  };

  const { data, error } = await admin
    .from("employee_leave_requests")
    .insert(payload)
    .select("*")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  // Kirim notifikasi lonceng ke approver tahap pertama
  if (initialStatus === "PENDING_KEPALA_TEKNISI") {
    await notifyUsersByRole(
      admin,
      ["KEPALA_TEKNISI"],
      profile.id,
      `Pengajuan Cuti Baru (Teknisi): ${payload.employee_name}`,
      `${requestNumber} • ${parsed.data.leave_type} (${totalDays} hari: ${parsed.data.start_date} s/d ${parsed.data.end_date}) menunggu ACC Kepala Teknisi.`,
      "/cuti",
      data.id
    );
  } else if (initialStatus === "PENDING_MANAGER" && targetManagerRole) {
    await notifyUsersByRole(
      admin,
      [targetManagerRole],
      profile.id,
      `Pengajuan Cuti Baru: ${payload.employee_name}`,
      `${requestNumber} • ${parsed.data.leave_type} (${totalDays} hari: ${parsed.data.start_date} s/d ${parsed.data.end_date}) menunggu ACC Manager.`,
      "/cuti",
      data.id
    );
  } else {
    const regRoles = getTargetRegionalRoles(payload.regional);
    await notifyUsersByRole(
      admin,
      regRoles,
      profile.id,
      `Pengajuan Cuti Baru: ${payload.employee_name}`,
      `${requestNumber} • ${parsed.data.leave_type} (${totalDays} hari) menunggu persetujuan Regional Head.`,
      "/approval-center",
      data.id
    );
  }

  await logAudit({
    actor: profile,
    action: "CREATE",
    entity_type: "employee_leave_requests",
    entity_id: data.id,
    new_data: payload,
  });

  return NextResponse.json({ data }, { status: 201 });
}

export async function PATCH(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await request.json();
  const action = String(body?.action || "");
  const admin = getAdminSupabase();

  // 1. HRD / ADMIN: Penyesuaian Kuota Cuti Tahunan Karyawan
  if (action === "ADJUST_QUOTA") {
    if (!["ADMIN", "HRD"].includes(profile.role)) {
      return NextResponse.json({ error: "Hanya HRD atau Admin yang dapat mengubah kuota cuti." }, { status: 403 });
    }
    const targetUserId = String(body?.user_id || "");
    const year = Number(body?.year || new Date().getFullYear());
    const annualQuota = Math.max(0, Math.min(60, Number(body?.annual_quota ?? 12)));
    const usedDays = Math.max(0, Math.min(60, Number(body?.used_days ?? 0)));
    if (!targetUserId) return NextResponse.json({ error: "Karyawan wajib dipilih." }, { status: 400 });

    const { error } = await admin.from("employee_leave_quotas").upsert(
      {
        user_id: targetUserId,
        year,
        annual_quota: annualQuota,
        used_days: usedDays,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id,year" }
    );
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ updated: true });
  }

  const id = String(body?.id || "");
  if (!id) return NextResponse.json({ error: "ID pengajuan cuti wajib diisi." }, { status: 400 });

  const { data: existing } = await admin
    .from("employee_leave_requests")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (!existing) return NextResponse.json({ error: "Pengajuan cuti tidak ditemukan." }, { status: 404 });

  // 2. PENGAJU: Edit & Ajukan Ulang (saat status REVISION)
  if (action === "RESUBMIT") {
    if (existing.user_id !== profile.id && profile.role !== "ADMIN") {
      return NextResponse.json({ error: "Hanya pengaju asli yang dapat mengajukan ulang cuti ini." }, { status: 403 });
    }
    if (existing.approval_status !== "REVISION") {
      return NextResponse.json({ error: "Hanya pengajuan berstatus REVISION yang dapat diajukan ulang." }, { status: 400 });
    }
    const parsed = createLeaveSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message || "Validasi gagal." }, { status: 400 });
    }
    const totalDays = calcInclusiveDays(parsed.data.start_date, parsed.data.end_date);
    if (totalDays <= 0) {
      return NextResponse.json({ error: "Rentang tanggal cuti tidak valid." }, { status: 400 });
    }
    const year = Number(parsed.data.start_date.slice(0, 4)) || new Date().getFullYear();
    const quota = await ensureQuota(admin, existing.user_id, year);
    if (parsed.data.leave_type === "Cuti Tahunan" && totalDays > quota.remaining_days) {
      return NextResponse.json({ error: `Sisa kuota Cuti Tahunan hanya ${quota.remaining_days} hari.` }, { status: 400 });
    }

    let nextStatus = existing.target_manager_role ? "PENDING_MANAGER" : "PENDING_REGIONAL";
    const resubmitExtras: Record<string, unknown> = {};
    if (existing.requires_kepala_teknisi) {
      const rejRole = String(existing.rejected_by_role || "").toUpperCase();
      if (rejRole === "KEPALA_TEKNISI" || existing.kepala_teknisi_status !== "APPROVED") {
        nextStatus = "PENDING_KEPALA_TEKNISI";
        resubmitExtras.kepala_teknisi_status = "PENDING";
      } else if (rejRole === "MANAGER_TEKNISI") {
        nextStatus = "PENDING_MANAGER";
      } else if (rejRole === "REGIONAL_1" || rejRole === "REGIONAL_2") {
        nextStatus = "PENDING_REGIONAL";
      } else if (rejRole === "HRD") {
        nextStatus = "PENDING_HRD";
      } else {
        nextStatus = "PENDING_KEPALA_TEKNISI";
        resubmitExtras.kepala_teknisi_status = "PENDING";
      }
    }
    const { data: updated, error } = await admin
      .from("employee_leave_requests")
      .update({
        leave_type: parsed.data.leave_type,
        start_date: parsed.data.start_date,
        end_date: parsed.data.end_date,
        total_days: totalDays,
        reason: parsed.data.reason,
        pic_pengganti: parsed.data.pic_pengganti || null,
        attachment_url: parsed.data.attachment_url ?? existing.attachment_url,
        approval_status: nextStatus,
        revision_notes: null,
        rejected_by_role: null,
        ...resubmitExtras,
        updated_at: new Date().toISOString(),
      })
      .eq("id", id)
      .select("*")
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ data: updated });
  }

  // 3. APPROVE / REVISION / REJECT (3 Tahap: Manager -> Regional -> HRD)
  if (!["APPROVE", "REVISION", "REJECT"].includes(action)) {
    return NextResponse.json({ error: "Aksi tidak dikenal." }, { status: 400 });
  }

  const notes = typeof body?.notes === "string" ? body.notes.trim() : "";
  if ((action === "REVISION" || action === "REJECT") && notes.length < 3) {
    return NextResponse.json({ error: "Catatan alasan wajib diisi minimal 3 karakter." }, { status: 400 });
  }
  if (existing.user_id === profile.id && profile.role !== "ADMIN") {
    return NextResponse.json({ error: "Anda tidak dapat menyetujui pengajuan cuti Anda sendiri." }, { status: 403 });
  }

  const cur = existing.approval_status;
  let stageName = "";
  let nextStatus = "";
  const extraUpdates: Record<string, unknown> = { updated_at: new Date().toISOString() };
  const nowIso = new Date().toISOString();

  if (cur === "PENDING_KEPALA_TEKNISI") {
    let allowed = profile.role === "ADMIN";
    if (!allowed && profile.role === "KEPALA_TEKNISI") {
      const techScope = await getTechBranchScope(profile);
      const allowedSet = new Set(
        techScope.allowedBranchNames.map((b) => b.trim().toLowerCase()).filter(Boolean)
      );
      if (allowedSet.size === 0) {
        const resolved = await resolveUserBranchAndRegional(admin, profile);
        if (resolved.branchName && resolved.branchName !== "Pusat") {
          allowedSet.add(resolved.branchName.trim().toLowerCase());
        }
      }
      allowed = allowedSet.has(String(existing.branch_name || "").trim().toLowerCase());
    }
    if (!allowed) {
      return NextResponse.json(
        { error: "Bukan wewenang Kepala Teknisi cabang ini untuk memproses pengajuan." },
        { status: 403 }
      );
    }
    stageName = "KEPALA_TEKNISI";
    nextStatus = action === "APPROVE" ? "PENDING_MANAGER" : action === "REVISION" ? "REVISION" : "REJECTED";
    extraUpdates.kepala_teknisi_status =
      action === "APPROVE" ? "APPROVED" : action === "REVISION" ? "REVISION" : "REJECTED";
    extraUpdates.kepala_teknisi_name = profile.full_name;
    extraUpdates.kepala_teknisi_at = nowIso;
    extraUpdates.kepala_teknisi_notes = notes || null;
  } else if (cur === "PENDING_MANAGER") {
    const allowed = profile.role === "ADMIN" || profile.role === existing.target_manager_role;
    if (!allowed) return NextResponse.json({ error: "Bukan wewenang Manager Divisi untuk pengajuan ini." }, { status: 403 });
    stageName = "MANAGER";
    nextStatus = action === "APPROVE" ? "PENDING_REGIONAL" : action === "REVISION" ? "REVISION" : "REJECTED";
    if (action === "APPROVE") {
      extraUpdates.manager_approved_by = profile.id;
      extraUpdates.manager_approved_name = profile.full_name;
      extraUpdates.manager_approved_at = nowIso;
    }
  } else if (cur === "PENDING_REGIONAL") {
    const regOk = profile.role === "ADMIN" || isRegionalMatch(profile.role, existing.regional);
    if (!regOk) return NextResponse.json({ error: "Bukan wewenang Regional Head wilayah ini." }, { status: 403 });
    stageName = "REGIONAL";
    nextStatus = action === "APPROVE" ? "PENDING_HRD" : action === "REVISION" ? "REVISION" : "REJECTED";
    if (action === "APPROVE") {
      extraUpdates.regional_approved_by = profile.id;
      extraUpdates.regional_approved_name = profile.full_name;
      extraUpdates.regional_approved_at = nowIso;
    }
  } else if (cur === "PENDING_HRD") {
    if (!["ADMIN", "HRD"].includes(profile.role)) {
      return NextResponse.json({ error: "Hanya HRD atau Admin yang dapat melakukan persetujuan final." }, { status: 403 });
    }
    stageName = "HRD";
    nextStatus = action === "APPROVE" ? "APPROVED" : action === "REVISION" ? "REVISION" : "REJECTED";
    if (action === "APPROVE") {
      extraUpdates.hrd_approved_by = profile.id;
      extraUpdates.hrd_approved_name = profile.full_name;
      extraUpdates.hrd_approved_at = nowIso;
    }
  } else {
    return NextResponse.json({ error: `Pengajuan sudah berstatus ${cur}.` }, { status: 400 });
  }

  extraUpdates.approval_status = nextStatus;
  if (action === "REVISION" || action === "REJECT") {
    extraUpdates.revision_notes = notes;
    extraUpdates.rejected_by_role = profile.role;
  } else {
    extraUpdates.revision_notes = null;
  }

  const { data: updated, error: updErr } = await admin
    .from("employee_leave_requests")
    .update(extraUpdates)
    .eq("id", id)
    .select("*")
    .single();

  if (updErr) return NextResponse.json({ error: updErr.message }, { status: 500 });

  // Jika APPROVED final oleh HRD dan jenis = Cuti Tahunan -> tambah used_days di employee_leave_quotas
  if (nextStatus === "APPROVED" && existing.leave_type === "Cuti Tahunan") {
    const year = Number(String(existing.start_date || "").slice(0, 4)) || new Date().getFullYear();
    const q = await ensureQuota(admin, existing.user_id, year);
    await admin.from("employee_leave_quotas").upsert(
      {
        user_id: existing.user_id,
        year,
        annual_quota: q.annual_quota,
        used_days: q.used_days + Number(existing.total_days || 1),
        updated_at: nowIso,
      },
      { onConflict: "user_id,year" }
    );
  }

  // Catat log ke sales_approval_logs dengan document_type = 'LEAVE_REQUEST'
  try {
    await admin.from("sales_approval_logs").insert({
      entity_type: "LEAVE_REQUEST",
      document_type: "LEAVE_REQUEST",
      entity_id: id,
      stage: stageName,
      action,
      notes: notes || `Disetujui tahap ${stageName} oleh ${profile.full_name}`,
      actor_id: profile.id,
      actor_name: profile.full_name,
      actor_role: profile.role,
    });
  } catch {
    // Non-blocking
  }

  // Kirim notifikasi lonceng ke tahap berikutnya atau pengaju
  if (nextStatus === "PENDING_MANAGER" && existing.target_manager_role) {
    await notifyUsersByRole(
      admin,
      [String(existing.target_manager_role)],
      profile.id,
      `Cuti Menunggu ACC Manager Teknisi: ${existing.employee_name}`,
      `${existing.request_number} telah disetujui Kepala Teknisi (${profile.full_name}), menunggu persetujuan Manager Teknisi.`,
      "/cuti",
      id
    );
  } else if (nextStatus === "PENDING_REGIONAL") {
    const regRoles = getTargetRegionalRoles(existing.regional);
    await notifyUsersByRole(
      admin,
      regRoles,
      profile.id,
      `Cuti Menunggu ACC Regional: ${existing.employee_name}`,
      `${existing.request_number} telah disetujui Manager (${profile.full_name}), menunggu persetujuan Regional Head.`,
      "/approval-center",
      id
    );
  } else if (nextStatus === "PENDING_HRD") {
    await notifyUsersByRole(
      admin,
      ["HRD"],
      profile.id,
      `Cuti Menunggu ACC Final HRD: ${existing.employee_name}`,
      `${existing.request_number} telah disetujui Regional Head (${profile.full_name}), menunggu ACC final HRD.`,
      "/hrd/cuti",
      id
    );
  } else if (nextStatus === "APPROVED") {
    await notifySingleUser(
      admin,
      existing.user_id,
      profile.id,
      `Pengajuan Cuti Disetujui (${existing.request_number})`,
      `Cuti Anda (${existing.start_date} s/d ${existing.end_date}) telah disetujui final oleh HRD. Form Cuti PDF siap diunduh.`,
      "/cuti",
      id
    );
  } else {
    await notifySingleUser(
      admin,
      existing.user_id,
      profile.id,
      `Pengajuan Cuti ${nextStatus === "REVISION" ? "Perlu Revisi" : "Ditolak"} (${existing.request_number})`,
      `Catatan dari ${profile.full_name} (${stageName}): ${notes}`,
      "/cuti",
      id
    );
  }

  await logAudit({
    actor: profile,
    action: `${action}_${stageName}`,
    entity_type: "employee_leave_requests",
    entity_id: id,
    new_data: { approval_status: nextStatus, notes: notes || null },
  });

  return NextResponse.json({ data: updated });
}
