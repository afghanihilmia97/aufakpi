import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getSessionProfile, logAudit } from "@/lib/auth-server";

const ALLOWED_ROLES = ["ADMIN", "MANAGER_SALES", "REGIONAL_1", "REGIONAL_2", "HRD"];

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
      .from("hrd_leave_requests")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(300),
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
  let leaveRequests = (leaveRes.data || []).map((r) => ({
    ...r,
    approval_stage:
      r.approval_stage ||
      (r.status === "DISETUJUI" ? "APPROVED" : r.status === "DITOLAK" ? "REVISION" : "PENDING_MANAGER"),
  }));

  if (profile.role === "REGIONAL_1" || profile.role === "REGIONAL_2") {
    const regId = profile.role === "REGIONAL_1" ? 1 : 2;
    salesOrders = salesOrders.filter((r) => {
      const s = r.sales as unknown as { regional_id?: number } | null;
      return !s?.regional_id || s.regional_id === regId;
    });
    incentiveBatches = incentiveBatches.filter((b) => !b.regional_id || b.regional_id === regId);
    leaveRequests = leaveRequests.filter((l) => !l.regional_id || l.regional_id === regId);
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
      .from("hrd_leave_requests")
      .select("id, employee_name, approval_stage, status")
      .eq("id", entityId)
      .maybeSingle();
    if (!row) return NextResponse.json({ error: "Pengajuan Cuti tidak ditemukan." }, { status: 404 });
    currentStage =
      row.approval_stage ||
      (row.status === "DISETUJUI" ? "APPROVED" : row.status === "DITOLAK" ? "REVISION" : "PENDING_MANAGER");
    label = row.employee_name;
  }

  // Validasi kewenangan tahap saat ini
  const stageMeta =
    currentStage === "PENDING_MANAGER"
      ? { stageName: "MANAGER", nextStage: "PENDING_REGIONAL", roles: ["ADMIN", "MANAGER_SALES"] }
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
    const leaveUpdates: Record<string, unknown> = {
      approval_stage: nextStatus,
      revision_notes: action === "REVISION" ? notes : null,
    };
    if (nextStatus === "APPROVED") {
      leaveUpdates.status = "DISETUJUI";
      leaveUpdates.approved_by = profile.id;
      leaveUpdates.approved_at = new Date().toISOString();
    } else if (nextStatus === "REVISION") {
      leaveUpdates.status = "DITOLAK";
      leaveUpdates.approved_by = profile.id;
      leaveUpdates.approved_at = new Date().toISOString();
    }
    const { error } = await admin
      .from("hrd_leave_requests")
      .update(leaveUpdates)
      .eq("id", entityId);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  }

  await admin.from("sales_approval_logs").insert({
    entity_type: entityType,
    entity_id: entityId,
    stage: stageMeta.stageName,
    action,
    notes: notes || (action === "APPROVE" ? `Disetujui oleh ${profile.full_name}` : null),
    actor_id: profile.id,
    actor_name: profile.full_name,
    actor_role: profile.role,
  });

  if (action === "APPROVE") {
    await notifyNextStage(
      admin,
      nextStatus,
      profile.id,
      `Approval Menunggu (${entityType.replace("_", " ")}): ${label}`,
      `Telah disetujui ${stageMeta.stageName} (${profile.full_name}), kini menunggu persetujuan Anda.`,
      entityId
    );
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
