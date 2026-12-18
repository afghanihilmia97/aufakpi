import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getSessionProfile, logAudit } from "@/lib/auth-server";
import { getTechBranchScope } from "@/lib/tech-branch-scope";

const ALLOWED_ROLES = [
  "ADMIN",
  "MANAGER_SALES",
  "MANAGER_MARKETING",
  "MANAGER_TEKNISI",
  "KEPALA_TEKNISI",
  "MANAGER_AR",
  "MANAGER_FINANCE",
  "REGIONAL_1",
  "REGIONAL_2",
  "HRD",
];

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

function getAdminSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );
}

async function notifyNextStage(
  admin: ReturnType<typeof getAdminSupabase>,
  nextStage: string,
  actorId: string,
  title: string,
  message: string,
  entityId: string
) {
  const targetRoles =
    nextStage === "PENDING_REGIONAL"
      ? ["REGIONAL_1", "REGIONAL_2"]
      : nextStage === "PENDING_HRD"
        ? ["HRD"]
        : [];
  if (targetRoles.length === 0) return;
  try {
    const { data: users } = await admin
      .from("users")
      .select("id")
      .in("role", targetRoles)
      .eq("is_active", true);
    if (!users || users.length === 0) return;
    await admin.from("user_notifications").insert(
      users
        .filter((u) => u.id !== actorId)
        .map((u) => ({
          user_id: u.id,
          type: "APPROVAL_QUEUE",
          title,
          message,
          reference_id: entityId,
          link_url: "/approval-center",
          is_read: false,
          created_by: actorId,
        }))
    );
  } catch {
    // Non-blocking
  }
}

export async function GET() {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!ALLOWED_ROLES.includes(profile.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const admin = getAdminSupabase();
  const [soRes, batchRes, leaveRes, logsRes] = await Promise.all([
    admin
      .from("sales_transactions")
      .select("*, sales:sales_id(id, name, sales_code, regional_id)")
      .order("transaction_date", { ascending: false })
      .limit(300),
    admin
      .from("sales_incentive_batches")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(200),
    admin
      .from("employee_leave_requests")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(500),
    admin
      .from("sales_approval_logs")
      .select("*")
      .order("created_at", { ascending: true })
      .limit(1000),
  ]);

  const migrationRequired = Boolean(
    (batchRes.error && /does not exist|relation/i.test(batchRes.error.message || "")) ||
      (logsRes.error && /does not exist|relation/i.test(logsRes.error.message || ""))
  );

  let salesOrders = (soRes.data || []).map((r) => ({
    ...r,
    so_number:
      r.so_number ||
      `SO/AJI/${String(r.transaction_date || "").slice(0, 4)}/${String(r.transaction_date || "").slice(5, 7)}/${String(r.id).slice(0, 4).toUpperCase()}`,
    so_approval_status: r.so_approval_status || "PENDING_MANAGER",
  }));
  let incentiveBatches = batchRes.error ? [] : batchRes.data || [];
  let leaveRequests = (leaveRes.error ? [] : leaveRes.data || []).map((r) => ({
    ...r,
    approval_stage: r.approval_status || "PENDING_MANAGER",
  }));

  if (profile.role === "REGIONAL_1" || profile.role === "REGIONAL_2") {
    const regId = profile.role === "REGIONAL_1" ? 1 : 2;
    salesOrders = salesOrders.filter((r) => {
      const s = r.sales as unknown as { regional_id?: number } | null;
      return !s?.regional_id || s.regional_id === regId;
    });
    incentiveBatches = incentiveBatches.filter((b) => !b.regional_id || b.regional_id === regId);
    leaveRequests = leaveRequests.filter((l) => isRegionalMatch(profile.role, l.regional));
  } else if (profile.role.startsWith("MANAGER_")) {
    leaveRequests = leaveRequests.filter((l) => l.target_manager_role === profile.role);
  } else if (profile.role === "KEPALA_TEKNISI") {
    const scope = await getTechBranchScope(profile);
    const allowedSet = new Set(scope.allowedBranchNames.map((b) => b.trim().toLowerCase()));
    salesOrders = [];
    incentiveBatches = [];
    leaveRequests = leaveRequests.filter(
      (l) =>
        String(l.employee_role || "").toUpperCase() === "TEKNISI" &&
        allowedSet.has(String(l.branch_name || "").trim().toLowerCase())
    );
  }

  return NextResponse.json({
    viewer: { id: profile.id, role: profile.role, full_name: profile.full_name },
    salesOrders,
    incentiveBatches,
    leaveRequests,
    logs: logsRes.error ? [] : logsRes.data || [],
    migrationRequired,
  });
}

export async function POST(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!ALLOWED_ROLES.includes(profile.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await request.json();
  const entityType = String(body?.entity_type || "");
  const entityId = String(body?.entity_id || "");
  const action = String(body?.action || ""); // APPROVE | REVISION
  const notes = typeof body?.notes === "string" ? body.notes.trim() : "";

  if (!["SALES_ORDER", "INCENTIVE_BATCH", "LEAVE_REQUEST"].includes(entityType) || !entityId) {
    return NextResponse.json({ error: "Parameter approval tidak valid." }, { status: 400 });
  }
  if (!["APPROVE", "REVISION"].includes(action)) {
    return NextResponse.json({ error: "Aksi harus APPROVE atau REVISION." }, { status: 400 });
  }
  if (action === "REVISION" && notes.length < 3) {
    return NextResponse.json({ error: "Catatan revisi wajib diisi minimal 3 karakter." }, { status: 400 });
  }

  const admin = getAdminSupabase();
  let currentStage = "PENDING_MANAGER";
  let label = entityId;

  let leaveRowData: Record<string, unknown> | null = null;
  if (entityType === "SALES_ORDER") {
    const { data: row } = await admin
      .from("sales_transactions")
      .select("id, so_number, so_approval_status, customer_name, instansi")
      .eq("id", entityId)
      .maybeSingle();
    if (!row) return NextResponse.json({ error: "Sales Order tidak ditemukan." }, { status: 404 });
    currentStage = row.so_approval_status || "PENDING_MANAGER";
    label = row.so_number || row.instansi || row.customer_name || entityId;
  } else if (entityType === "INCENTIVE_BATCH") {
    const { data: row } = await admin
      .from("sales_incentive_batches")
      .select("id, batch_number, status")
      .eq("id", entityId)
      .maybeSingle();
    if (!row) return NextResponse.json({ error: "Batch Insentif tidak ditemukan." }, { status: 404 });
    currentStage = row.status || "PENDING_REGIONAL";
    label = row.batch_number;
  } else {
    const { data: row } = await admin
      .from("employee_leave_requests")
      .select("*")
      .eq("id", entityId)
      .maybeSingle();
    if (!row) return NextResponse.json({ error: "Pengajuan Cuti tidak ditemukan." }, { status: 404 });
    if (row.user_id === profile.id && profile.role !== "ADMIN") {
      return NextResponse.json({ error: "Anda tidak dapat menyetujui pengajuan cuti Anda sendiri." }, { status: 403 });
    }
    leaveRowData = row;
    currentStage = row.approval_status || "PENDING_MANAGER";
    label = `${row.request_number || ""} - ${row.employee_name || ""}`.trim();
  }

  // Validasi kewenangan tahap saat ini
  const managerRolesForStage =
    entityType === "LEAVE_REQUEST" && leaveRowData?.target_manager_role
      ? ["ADMIN", String(leaveRowData.target_manager_role)]
      : ["ADMIN", "MANAGER_SALES"];
  const stageMeta =
    currentStage === "PENDING_KEPALA_TEKNISI"
      ? { stageName: "KEPALA_TEKNISI", nextStage: "PENDING_MANAGER", roles: ["ADMIN", "KEPALA_TEKNISI"] }
      : currentStage === "PENDING_MANAGER"
        ? { stageName: "MANAGER", nextStage: "PENDING_REGIONAL", roles: managerRolesForStage }
        : currentStage === "PENDING_REGIONAL"
          ? { stageName: "REGIONAL", nextStage: "PENDING_HRD", roles: ["ADMIN", "REGIONAL_1", "REGIONAL_2"] }
          : currentStage === "PENDING_HRD"
            ? { stageName: "HRD", nextStage: "APPROVED", roles: ["ADMIN", "HRD"] }
            : null;

  if (!stageMeta) {
    return NextResponse.json({ error: `Dokumen sudah berstatus akhir (${currentStage}).` }, { status: 400 });
  }
  if (!stageMeta.roles.includes(profile.role)) {
    return NextResponse.json(
      { error: `Role Anda (${profile.role}) tidak berwenang memproses tahap ${stageMeta.stageName}.` },
      { status: 403 }
    );
  }
  if (
    entityType === "LEAVE_REQUEST" &&
    stageMeta.stageName === "KEPALA_TEKNISI" &&
    profile.role === "KEPALA_TEKNISI"
  ) {
    const scope = await getTechBranchScope(profile);
    const allowedSet = new Set(scope.allowedBranchNames.map((b) => b.trim().toLowerCase()));
    if (!allowedSet.has(String(leaveRowData?.branch_name || "").trim().toLowerCase())) {
      return NextResponse.json(
        { error: "Pengajuan cuti ini berada di luar cabang wilayah Anda." },
        { status: 403 }
      );
    }
  }
  if (
    entityType === "LEAVE_REQUEST" &&
    stageMeta.stageName === "REGIONAL" &&
    profile.role !== "ADMIN" &&
    !isRegionalMatch(profile.role, String(leaveRowData?.regional || ""))
  ) {
    return NextResponse.json({ error: "Pengajuan cuti ini berada di luar wilayah Regional Anda." }, { status: 403 });
  }

  const nextStatus = action === "APPROVE" ? stageMeta.nextStage : "REVISION";

  if (entityType === "SALES_ORDER") {
    const { error } = await admin
      .from("sales_transactions")
      .update({
        so_approval_status: nextStatus,
        so_revision_notes: action === "REVISION" ? notes : null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", entityId);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  } else if (entityType === "INCENTIVE_BATCH") {
    const { error } = await admin
      .from("sales_incentive_batches")
      .update({
        status: nextStatus,
        revision_notes: action === "REVISION" ? notes : null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", entityId);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  } else {
    const nowIso = new Date().toISOString();
    const leaveUpdates: Record<string, unknown> = {
      approval_status: nextStatus,
      revision_notes: action === "REVISION" ? notes : null,
      rejected_by_role: action === "REVISION" ? profile.role : null,
      updated_at: nowIso,
    };
    if (stageMeta.stageName === "KEPALA_TEKNISI") {
      leaveUpdates.kepala_teknisi_status = action === "APPROVE" ? "APPROVED" : "REVISION";
      leaveUpdates.kepala_teknisi_name = profile.full_name;
      leaveUpdates.kepala_teknisi_at = nowIso;
      leaveUpdates.kepala_teknisi_notes = notes || null;
    } else if (action === "APPROVE" && stageMeta.stageName === "MANAGER") {
      leaveUpdates.manager_approved_by = profile.id;
      leaveUpdates.manager_approved_name = profile.full_name;
      leaveUpdates.manager_approved_at = nowIso;
    } else if (action === "APPROVE" && stageMeta.stageName === "REGIONAL") {
      leaveUpdates.regional_approved_by = profile.id;
      leaveUpdates.regional_approved_name = profile.full_name;
      leaveUpdates.regional_approved_at = nowIso;
    } else if (action === "APPROVE" && stageMeta.stageName === "HRD") {
      leaveUpdates.hrd_approved_by = profile.id;
      leaveUpdates.hrd_approved_name = profile.full_name;
      leaveUpdates.hrd_approved_at = nowIso;
    }
    const { error } = await admin
      .from("employee_leave_requests")
      .update(leaveUpdates)
      .eq("id", entityId);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    // Jika APPROVED final oleh HRD dan jenis Cuti Tahunan -> potong kuota
    if (nextStatus === "APPROVED" && leaveRowData?.leave_type === "Cuti Tahunan" && leaveRowData?.user_id) {
      const yr = Number(String(leaveRowData.start_date || "").slice(0, 4)) || new Date().getFullYear();
      const { data: q } = await admin
        .from("employee_leave_quotas")
        .select("annual_quota, used_days")
        .eq("user_id", String(leaveRowData.user_id))
        .eq("year", yr)
        .maybeSingle();
      await admin.from("employee_leave_quotas").upsert(
        {
          user_id: String(leaveRowData.user_id),
          year: yr,
          annual_quota: Number(q?.annual_quota ?? 12),
          used_days: Number(q?.used_days ?? 0) + Number(leaveRowData.total_days || 1),
          updated_at: nowIso,
        },
        { onConflict: "user_id,year" }
      );
    }

    // Notifikasi lonceng ke pengaju jika APPROVED final atau REVISION
    if ((nextStatus === "APPROVED" || nextStatus === "REVISION") && leaveRowData?.user_id) {
      try {
        await admin.from("user_notifications").insert({
          user_id: String(leaveRowData.user_id),
          type: "LEAVE_STATUS",
          title:
            nextStatus === "APPROVED"
              ? `Pengajuan Cuti Disetujui (${String(leaveRowData.request_number || "")})`
              : `Pengajuan Cuti Perlu Revisi (${String(leaveRowData.request_number || "")})`,
          message:
            nextStatus === "APPROVED"
              ? "Cuti Anda telah disetujui final oleh HRD. Form Cuti PDF siap diunduh di /cuti."
              : `Catatan dari ${profile.full_name} (${stageMeta.stageName}): ${notes}`,
          reference_id: entityId,
          link_url: "/cuti",
          is_read: false,
          created_by: profile.id,
        });
      } catch {
        // Non-blocking
      }
    }
  }

  await admin.from("sales_approval_logs").insert({
    entity_type: entityType,
    document_type: entityType,
    entity_id: entityId,
    stage: stageMeta.stageName,
    action,
    notes: notes || (action === "APPROVE" ? `Disetujui oleh ${profile.full_name}` : null),
    actor_id: profile.id,
    actor_name: profile.full_name,
    actor_role: profile.role,
  });

  if (action === "APPROVE") {
    if (entityType === "LEAVE_REQUEST" && nextStatus === "PENDING_REGIONAL") {
      const regRoles = getTargetRegionalRoles(String(leaveRowData?.regional || ""));
      try {
        const { data: users } = await admin.from("users").select("id").in("role", regRoles).eq("is_active", true);
        if (users && users.length > 0) {
          await admin.from("user_notifications").insert(
            users
              .filter((u) => u.id !== profile.id)
              .map((u) => ({
                user_id: u.id,
                type: "APPROVAL_QUEUE",
                title: `Cuti Menunggu ACC Regional: ${label}`,
                message: `Telah disetujui ${stageMeta.stageName} (${profile.full_name}), kini menunggu persetujuan Regional Head.`,
                reference_id: entityId,
                link_url: "/approval-center",
                is_read: false,
                created_by: profile.id,
              }))
          );
        }
      } catch {
        // Non-blocking
      }
    } else {
      await notifyNextStage(
        admin,
        nextStatus,
        profile.id,
        `Approval Menunggu (${entityType.replace("_", " ")}): ${label}`,
        `Telah disetujui ${stageMeta.stageName} (${profile.full_name}), kini menunggu persetujuan Anda.`,
        entityId
      );
    }
  }

  await logAudit({
    actor: profile,
    action: `${action}_${stageMeta.stageName}`,
    entity_type: entityType,
    entity_id: entityId,
    new_data: { status: nextStatus, notes: notes || null },
  });

  return NextResponse.json({ status: nextStatus });
}

const CRUD_ROLES = ["ADMIN", "REGIONAL_1", "REGIONAL_2"];

async function verifyEntityScope(
  admin: ReturnType<typeof getAdminSupabase>,
  role: string,
  entityType: string,
  entityId: string
): Promise<{ ok: boolean; error?: string; status?: number; existing?: Record<string, unknown> }> {
  const regId = role === "REGIONAL_1" ? 1 : role === "REGIONAL_2" ? 2 : null;

  if (entityType === "SALES_ORDER") {
    const { data: row } = await admin
      .from("sales_transactions")
      .select("*, sales:sales_id(id, name, regional_id)")
      .eq("id", entityId)
      .maybeSingle();
    if (!row) return { ok: false, error: "Sales Order tidak ditemukan.", status: 404 };
    const s = row.sales as unknown as { regional_id?: number } | null;
    if (regId && s?.regional_id && Number(s.regional_id) !== regId) {
      return { ok: false, error: "Sales Order berada di luar wilayah Regional Anda.", status: 403 };
    }
    return { ok: true, existing: row as Record<string, unknown> };
  }

  if (entityType === "INCENTIVE_BATCH") {
    const { data: row } = await admin
      .from("sales_incentive_batches")
      .select("*")
      .eq("id", entityId)
      .maybeSingle();
    if (!row) return { ok: false, error: "Batch Insentif tidak ditemukan.", status: 404 };
    if (regId && row.regional_id && Number(row.regional_id) !== regId) {
      return { ok: false, error: "Batch Insentif berada di luar wilayah Regional Anda.", status: 403 };
    }
    return { ok: true, existing: row as Record<string, unknown> };
  }

  if (entityType === "LEAVE_REQUEST") {
    const { data: row } = await admin
      .from("employee_leave_requests")
      .select("*")
      .eq("id", entityId)
      .maybeSingle();
    if (!row) return { ok: false, error: "Pengajuan Cuti tidak ditemukan.", status: 404 };
    if ((role === "REGIONAL_1" || role === "REGIONAL_2") && !isRegionalMatch(role, row.regional)) {
      return { ok: false, error: "Pengajuan Cuti berada di luar wilayah Regional Anda.", status: 403 };
    }
    return { ok: true, existing: row as Record<string, unknown> };
  }

  return { ok: false, error: "Tipe dokumen tidak valid.", status: 400 };
}

export async function PATCH(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!CRUD_ROLES.includes(profile.role)) {
    return NextResponse.json({ error: "Hanya Admin atau Regional Head yang dapat mengedit dokumen di Antrean Approval." }, { status: 403 });
  }

  const body = await request.json();
  const entityType = String(body?.entity_type || "");
  const entityId = String(body?.entity_id || "");
  const updates = (body?.updates || {}) as Record<string, unknown>;
  const editNotes = typeof body?.edit_notes === "string" ? body.edit_notes.trim() : "Koreksi data oleh Regional/Admin";

  if (!["SALES_ORDER", "INCENTIVE_BATCH", "LEAVE_REQUEST"].includes(entityType) || !entityId) {
    return NextResponse.json({ error: "Parameter edit tidak valid." }, { status: 400 });
  }

  const admin = getAdminSupabase();
  const check = await verifyEntityScope(admin, profile.role, entityType, entityId);
  if (!check.ok) {
    return NextResponse.json({ error: check.error }, { status: check.status || 400 });
  }

  const nowIso = new Date().toISOString();
  if (entityType === "SALES_ORDER") {
    const payload: Record<string, unknown> = {};
    if (typeof updates.customer_name === "string") payload.customer_name = updates.customer_name.trim();
    if (typeof updates.instansi === "string") payload.instansi = updates.instansi.trim();
    if (updates.nilai_transaksi !== undefined) payload.nilai_transaksi = Math.max(0, Number(updates.nilai_transaksi) || 0);
    if (typeof updates.so_approval_status === "string" && updates.so_approval_status) {
      payload.so_approval_status = updates.so_approval_status;
    }
    if (typeof updates.so_revision_notes === "string") payload.so_revision_notes = updates.so_revision_notes.trim() || null;

    const { error } = await admin.from("sales_transactions").update(payload).eq("id", entityId);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  } else if (entityType === "INCENTIVE_BATCH") {
    const payload: Record<string, unknown> = { updated_at: nowIso };
    if (typeof updates.period_month === "string" && updates.period_month) payload.period_month = updates.period_month.trim();
    if (updates.total_amount !== undefined) payload.total_amount = Math.max(0, Number(updates.total_amount) || 0);
    if (typeof updates.status === "string" && updates.status) payload.status = updates.status;
    if (typeof updates.revision_notes === "string") payload.revision_notes = updates.revision_notes.trim() || null;

    const { error } = await admin.from("sales_incentive_batches").update(payload).eq("id", entityId);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  } else if (entityType === "LEAVE_REQUEST") {
    const payload: Record<string, unknown> = { updated_at: nowIso };
    if (typeof updates.leave_type === "string" && updates.leave_type) payload.leave_type = updates.leave_type;
    if (typeof updates.start_date === "string" && updates.start_date) payload.start_date = updates.start_date;
    if (typeof updates.end_date === "string" && updates.end_date) payload.end_date = updates.end_date;
    if (updates.total_days !== undefined) payload.total_days = Math.max(1, Number(updates.total_days) || 1);
    if (typeof updates.reason === "string") payload.reason = updates.reason.trim();
    if (typeof updates.approval_status === "string" && updates.approval_status) {
      payload.approval_status = updates.approval_status;
    }
    if (typeof updates.revision_notes === "string") payload.revision_notes = updates.revision_notes.trim() || null;

    const { error } = await admin.from("employee_leave_requests").update(payload).eq("id", entityId);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  }

  try {
    await admin.from("sales_approval_logs").insert({
      entity_type: entityType,
      entity_id: entityId,
      stage: profile.role === "ADMIN" ? "ADMIN" : "REGIONAL",
      action: "EDIT",
      notes: editNotes,
      actor_id: profile.id,
      actor_name: profile.full_name,
      actor_role: profile.role,
    });
  } catch {
    // Non-blocking
  }

  await logAudit({
    actor: profile,
    action: "EDIT_APPROVAL_ENTITY",
    entity_type: entityType,
    entity_id: entityId,
    new_data: updates,
  });

  return NextResponse.json({ updated: true });
}

export async function DELETE(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!CRUD_ROLES.includes(profile.role)) {
    return NextResponse.json({ error: "Hanya Admin atau Regional Head yang dapat menghapus dokumen di Antrean Approval." }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const entityType = (searchParams.get("entity_type") || "").trim();
  const entityId = (searchParams.get("entity_id") || "").trim();

  if (!["SALES_ORDER", "INCENTIVE_BATCH", "LEAVE_REQUEST"].includes(entityType) || !entityId) {
    return NextResponse.json({ error: "Parameter hapus tidak valid." }, { status: 400 });
  }

  const admin = getAdminSupabase();
  const check = await verifyEntityScope(admin, profile.role, entityType, entityId);
  if (!check.ok) {
    return NextResponse.json({ error: check.error }, { status: check.status || 400 });
  }

  const tableName =
    entityType === "SALES_ORDER"
      ? "sales_transactions"
      : entityType === "INCENTIVE_BATCH"
        ? "sales_incentive_batches"
        : "employee_leave_requests";

  const { error } = await admin.from(tableName).delete().eq("id", entityId);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  try {
    await admin.from("sales_approval_logs").insert({
      entity_type: entityType,
      entity_id: entityId,
      stage: profile.role === "ADMIN" ? "ADMIN" : "REGIONAL",
      action: "DELETE",
      notes: `Dihapus oleh ${profile.full_name} (${profile.role})`,
      actor_id: profile.id,
      actor_name: profile.full_name,
      actor_role: profile.role,
    });
  } catch {
    // Non-blocking
  }

  await logAudit({
    actor: profile,
    action: "DELETE_APPROVAL_ENTITY",
    entity_type: entityType,
    entity_id: entityId,
    old_data: check.existing,
  });

  return NextResponse.json({ deleted: true });
}
