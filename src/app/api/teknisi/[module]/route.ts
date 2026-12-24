import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { createServerSupabase } from "@/lib/supabase/server";
import { getSessionProfile, hasRole, logAudit } from "@/lib/auth-server";
import { TECH_MODULES } from "@/lib/teknisi-schemas";
import { getTechBranchScope, isBranchIdAllowed, isBranchNameAllowed } from "@/lib/tech-branch-scope";
import { matchesAnyYearMonth } from "@/lib/month-filter";
import { checkRentalDuplicates } from "@/lib/rental-duplicate-check";
import type { UserProfile, UserRole } from "@/types/database";

const READ_ROLES: UserRole[] = ["ADMIN", "MANAGER_TEKNISI", "KEPALA_TEKNISI", "TEKNISI"];
const MANAGER_ROLES: UserRole[] = ["ADMIN", "MANAGER_TEKNISI"];
const LEAD_ROLES: UserRole[] = ["ADMIN", "MANAGER_TEKNISI", "KEPALA_TEKNISI"];
const TEKNISI_OPERATIONAL_MODULES = new Set([
  "part-replacements",
  "service-calls",
  "service-reports",
  "pm-reports",
  "overtime-logs",
  "operational-claims",
]);
const SELF_ONLY_TEKNISI_MODULES = new Set(["overtime-logs", "operational-claims"]);

function isOwnedByTeknisi(record: Record<string, unknown>, profile: UserProfile): boolean {
  const createdBy = typeof record.created_by === "string" ? record.created_by.trim() : "";
  if (createdBy) {
    return createdBy === profile.id;
  }
  const recName = typeof record.technician_name === "string" ? record.technician_name.trim().toLowerCase() : "";
  const profileName = (profile.full_name || "").trim().toLowerCase();
  return Boolean(recName && profileName && recName === profileName);
}

function getAllowedWriteRoles(moduleSlug: string, managerOnlyWrite?: boolean): UserRole[] {
  if (moduleSlug === "branches") return [...MANAGER_ROLES];
  if (moduleSlug === "technicians") return [...LEAD_ROLES];
  if (managerOnlyWrite) return [...MANAGER_ROLES];
  if (TEKNISI_OPERATIONAL_MODULES.has(moduleSlug)) return [...READ_ROLES];
  return [...LEAD_ROLES];
}

function getServiceSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return null;
  return createClient(url, serviceKey, { auth: { persistSession: false } });
}

async function sendServiceCallNotification(params: {
  actor: UserProfile;
  record: Record<string, unknown>;
  isUpdate?: boolean;
}) {
  try {
    const assignedUserId = typeof params.record.assigned_user_id === "string" ? params.record.assigned_user_id : "";
    const shouldNotify = params.record.notify_assigned_user !== false;
    if (!assignedUserId || !shouldNotify) return;

    const admin = getServiceSupabase();
    if (!admin) return;

    const clientName = String(params.record.client_name || "Klien").trim();
    const machineType = String(params.record.machine_type || "").trim();
    const branchName = String(params.record.branch_name || "").trim();
    const issue = String(params.record.issue || "").trim().slice(0, 140);
    const refId = String(params.record.id || "");

    const title = params.isUpdate
      ? `Penugasan Service Call: ${clientName}`
      : `Service Call Baru: ${clientName}`;
    const summaryParts = [
      machineType ? `Mesin: ${machineType}` : null,
      branchName ? `Cabang: ${branchName}` : null,
      issue ? `Keluhan: ${issue}` : null,
    ].filter(Boolean);

    await admin.from("user_notifications").insert({
      user_id: assignedUserId,
      type: "SERVICE_CALL",
      title,
      message: summaryParts.join(" • ") || "Ada tiket Service Call baru yang ditugaskan ke Anda.",
      reference_id: refId || null,
      link_url: refId ? `/teknisi/service-call?highlight=${refId}` : "/teknisi/service-call",
      is_read: false,
      created_by: params.actor.id,
    });
  } catch {
    // Jangan gagalkan simpan Service Call jika notifikasi gagal ditulis
  }
}

export async function GET(request: Request, { params }: { params: Promise<{ module: string }> }) {
  const { module: moduleSlug } = await params;
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, [...READ_ROLES])) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const mod = TECH_MODULES[moduleSlug];
  if (!mod) return NextResponse.json({ error: "Modul tidak ditemukan." }, { status: 404 });

  const { searchParams } = new URL(request.url);
  const branchParam = searchParams.get("branch");
  const branchIdParam = searchParams.get("branchId");
  const yearParam = searchParams.get("year") || "";
  const monthParam = searchParams.get("month") || "";
  const clientParam = (searchParams.get("client") || "").trim();
  const snParam = (searchParams.get("sn") || "").trim();

  const scope = await getTechBranchScope(profile);
  const viewerPayload = {
    role: profile.role,
    full_name: profile.full_name,
    id: profile.id,
    allowed_branches: scope.unrestricted ? null : scope.allowedBranchNames,
  };

  // Khusus daftar cabang (/api/teknisi/branches): gunakan service role agar tidak terblokir RLS untuk role TEKNISI
  if (moduleSlug === "branches") {
    const adminDb = getServiceSupabase() || (await createServerSupabase());
    let bQuery = adminDb
      .from("tech_branches")
      .select("id, code, name, regional, address, pic, is_active")
      .order("name", { ascending: true });
    if (!scope.unrestricted) {
      if (scope.allowedBranchIds.length === 0) {
        return NextResponse.json(
          { data: [], viewer: viewerPayload },
          { headers: { "Cache-Control": "private, max-age=300, stale-while-revalidate=600" } }
        );
      }
      bQuery = bQuery.in("id", scope.allowedBranchIds);
    }
    const { data: bData, error: bErr } = await bQuery;
    if (bErr) return NextResponse.json({ error: bErr.message }, { status: 500 });
    return NextResponse.json(
      { data: bData || [], viewer: viewerPayload },
      { headers: { "Cache-Control": "private, max-age=300, stale-while-revalidate=600" } }
    );
  }

  // Jika user ter-scope wilayah tapi belum punya cabang terdaftar, kembalikan kosong
  if (!scope.unrestricted && scope.allowedBranchIds.length === 0 && scope.allowedBranchNames.length === 0) {
    return NextResponse.json({ data: [], viewer: viewerPayload });
  }

  // Validasi parameter filter agar tidak bisa mengintip cabang di luar wilayahnya
  if (!scope.unrestricted && mod.branchColumn && branchParam && branchParam !== "ALL") {
    if (!isBranchNameAllowed(scope, branchParam)) {
      return NextResponse.json({ data: [], viewer: viewerPayload });
    }
  }
  if (!scope.unrestricted && moduleSlug === "technicians" && branchIdParam && branchIdParam !== "ALL") {
    if (!isBranchIdAllowed(scope, branchIdParam)) {
      return NextResponse.json({ data: [], viewer: viewerPayload });
    }
  }

  const supabase = await createServerSupabase();
  const PAGE_SIZE = 1000;
  const MAX_ROWS = 10000;
  const allRows: unknown[] = [];

  for (let from = 0; from < MAX_ROWS; from += PAGE_SIZE) {
    let query = supabase.from(mod.table).select(mod.select);

    for (const ord of mod.orderBy) {
      query = query.order(ord.column, { ascending: ord.ascending });
    }

    if (moduleSlug === "branches") {
      if (!scope.unrestricted) {
        query = query.in("id", scope.allowedBranchIds);
      }
    } else if (moduleSlug === "technicians") {
      if (branchIdParam && branchIdParam !== "ALL") {
        query = query.eq("branch_id", branchIdParam);
      } else if (!scope.unrestricted) {
        query = query.in("branch_id", scope.allowedBranchIds);
      }
    } else if (mod.branchColumn) {
      if (branchParam && branchParam !== "ALL") {
        query = query.eq(mod.branchColumn, branchParam);
      } else if (!scope.unrestricted) {
        query = query.in(mod.branchColumn, scope.allowedBranchNames);
      }
    }

    const { data, error } = await query.range(from, from + PAGE_SIZE - 1);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    if (!data || data.length === 0) break;
    allRows.push(...data);
    if (data.length < PAGE_SIZE) break;
  }

  const selfScopedRows =
    profile.role === "TEKNISI" && SELF_ONLY_TEKNISI_MODULES.has(moduleSlug)
      ? allRows.filter((row) => isOwnedByTeknisi(row as Record<string, unknown>, profile))
      : allRows;

  // Filter khusus histori klien pada modul service-reports (cocokkan nama klien normalized ATAU SN normalized)
  const clientScopedRows =
    moduleSlug === "service-reports" && (clientParam || snParam)
      ? selfScopedRows.filter((row) => {
          const rec = row as Record<string, unknown>;
          const recClient = String(rec.client_name ?? "").trim().toLowerCase().replace(/\s+/g, " ");
          const targetClient = clientParam.toLowerCase().replace(/\s+/g, " ");
          if (targetClient && recClient === targetClient) return true;
          const recSn = String(rec.sn ?? "").trim().toUpperCase().replace(/\s+/g, "");
          const targetSn = snParam.toUpperCase().replace(/\s+/g, "");
          if (targetSn && recSn && recSn === targetSn) return true;
          return false;
        })
      : selfScopedRows;

  const finalRows =
    (yearParam || monthParam) && mod.dateColumns && mod.dateColumns.length > 0
      ? clientScopedRows.filter((row) =>
          matchesAnyYearMonth(row as Record<string, unknown>, mod.dateColumns!, yearParam, monthParam)
        )
      : clientScopedRows;

  // Cegah kebocoran payload base64 (data:image/...) pada daftar tabel
  const safeRows = finalRows.map((row) => {
    const rec = row as Record<string, unknown>;
    const hasBase64File = typeof rec.file_url === "string" && rec.file_url.startsWith("data:image");
    const hasBase64Sig = typeof rec.signature_url === "string" && rec.signature_url.startsWith("data:image");
    if (!hasBase64File && !hasBase64Sig) return rec;
    return {
      ...rec,
      ...(hasBase64File ? { file_url: null, has_photo: true } : {}),
      ...(hasBase64Sig ? { signature_url: null, has_signature: true } : {}),
    };
  });

  return NextResponse.json({
    data: safeRows,
    viewer: viewerPayload,
  });
}

export async function POST(request: Request, { params }: { params: Promise<{ module: string }> }) {
  const { module: moduleSlug } = await params;
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const mod = TECH_MODULES[moduleSlug];
  if (!mod) return NextResponse.json({ error: "Modul tidak ditemukan." }, { status: 404 });

  const allowedWriteRoles = getAllowedWriteRoles(moduleSlug, mod.managerOnlyWrite);
  if (!hasRole(profile, allowedWriteRoles)) {
    return NextResponse.json({ error: "Anda tidak memiliki izin menambah data pada modul ini." }, { status: 403 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Format JSON tidak valid." }, { status: 400 });
  }

  const autoDeleteRental = body.auto_delete_rental !== false;
  const rentalMachineId = typeof body.rental_machine_id === "string" ? body.rental_machine_id.trim() : "";
  const confirmDuplicateNoBukti = body.confirm_duplicate_no_bukti === true;

  const parsed = mod.createSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Validasi data gagal.", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const payload: Record<string, unknown> = { ...parsed.data };
  if (moduleSlug === "part-replacements") {
    const cStart = payload.counter_awal;
    const cEnd = payload.counter_akhir;
    if (typeof cStart === "number" && typeof cEnd === "number" && cEnd >= cStart) {
      payload.lifetime_part = cEnd - cStart;
    } else {
      payload.lifetime_part = null;
    }
  }

  const scope = await getTechBranchScope(profile);
  if (!scope.unrestricted) {
    if (scope.allowedBranchIds.length === 0 && scope.allowedBranchNames.length === 0) {
      return NextResponse.json(
        { error: "Wilayah cabang akun Anda belum diatur. Hubungi Manager Teknisi untuk mengatur cabang di menu Users & Akses." },
        { status: 403 }
      );
    }
    if (mod.branchColumn && !isBranchNameAllowed(scope, payload[mod.branchColumn] ? String(payload[mod.branchColumn]) : null)) {
      return NextResponse.json({ error: "Anda tidak memiliki izin menambah data di luar cabang wilayah Anda." }, { status: 403 });
    }
    if (moduleSlug === "technicians" && !isBranchIdAllowed(scope, payload.branch_id ? String(payload.branch_id) : null)) {
      return NextResponse.json({ error: "Anda tidak memiliki izin menambah teknisi di luar cabang wilayah Anda." }, { status: 403 });
    }
  }

  if (mod.hasCreatedBy) {
    payload.created_by = profile.id;
  }

  // Penguncian privasi Monitoring Lembur & Claim Operasional untuk Role TEKNISI
  if (profile.role === "TEKNISI" && SELF_ONLY_TEKNISI_MODULES.has(moduleSlug)) {
    payload.technician_name = profile.full_name;
    payload.status = "Pending";
  }

  // Validasi duplikat Mesin Sewa: SN = hard block, No. Bukti = soft confirmation
  if (moduleSlug === "rental-machines") {
    const dup = await checkRentalDuplicates({
      sn: payload.sn ? String(payload.sn) : null,
      noBukti: payload.no_bukti ? String(payload.no_bukti) : null,
    });
    if (dup.duplicateSn) {
      return NextResponse.json(
        {
          code: "DUPLICATE_SN",
          error: `Serial Number ${dup.duplicateSn.sn} sudah terdaftar di ${dup.duplicateSn.client_pt} (Cabang ${dup.duplicateSn.branch_name}).`,
          duplicateSn: dup.duplicateSn,
        },
        { status: 409 }
      );
    }
    if (dup.duplicateNoBukti.length > 0 && !confirmDuplicateNoBukti) {
      return NextResponse.json(
        {
          code: "DUPLICATE_NO_BUKTI",
          error: `No. Bukti ${String(payload.no_bukti || "").trim()} sudah dipakai pada ${dup.totalNoBuktiMatches} unit lain.`,
          matches: dup.duplicateNoBukti,
          totalNoBuktiMatches: dup.totalNoBuktiMatches,
        },
        { status: 409 }
      );
    }
  }

  const supabase = await createServerSupabase();
  const writeDb = getServiceSupabase() || supabase;
  const { data, error } = await writeDb
    .from(mod.table)
    .insert(payload)
    .select(mod.select)
    .maybeSingle();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!data) {
    return NextResponse.json(
      { error: "Anda tidak memiliki izin menambahkan data pada modul ini." },
      { status: 403 }
    );
  }

  const createdRow = data as unknown as Record<string, unknown>;
  if (moduleSlug === "service-calls") {
    await sendServiceCallNotification({ actor: profile, record: createdRow, isUpdate: false });
  }

  let deletedFromRental = false;
  let deletedSn: string | null = null;
  if (moduleSlug === "machine-withdrawals" && autoDeleteRental) {
    const adminDb = getServiceSupabase() || supabase;
    const targetSn = String(payload.sn || "").trim();
    if (rentalMachineId) {
      const { data: removed } = await adminDb
        .from("tech_rental_machines")
        .delete()
        .eq("id", rentalMachineId)
        .select("id, sn")
        .maybeSingle();
      if (removed?.id) {
        deletedFromRental = true;
        deletedSn = removed.sn || targetSn || null;
      }
    }
    if (!deletedFromRental && targetSn) {
      const { data: candidates } = await adminDb
        .from("tech_rental_machines")
        .select("id, sn")
        .ilike("sn", targetSn)
        .limit(20);
      const exactMatches = (candidates || []).filter(
        (r) => String(r.sn || "").trim().toUpperCase() === targetSn.toUpperCase()
      );
      if (exactMatches.length > 0) {
        const idsToRemove = exactMatches.map((r) => r.id);
        const { error: rmErr } = await adminDb
          .from("tech_rental_machines")
          .delete()
          .in("id", idsToRemove);
        if (!rmErr) {
          deletedFromRental = true;
          deletedSn = exactMatches[0].sn || targetSn;
        }
      }
    }
  }

  await logAudit({
    actor: profile,
    action: "CREATE",
    entity_type: mod.table,
    entity_id: String(createdRow?.id || ""),
    new_data: {
      ...payload,
      ...(moduleSlug === "machine-withdrawals" ? { deleted_from_rental: deletedFromRental, deleted_sn: deletedSn } : {}),
    },
  });

  return NextResponse.json(
    {
      data,
      ...(moduleSlug === "machine-withdrawals"
        ? { deleted_from_rental: deletedFromRental, deleted_sn: deletedSn }
        : {}),
    },
    { status: 201 }
  );
}

export async function PATCH(request: Request, { params }: { params: Promise<{ module: string }> }) {
  const { module: moduleSlug } = await params;
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const mod = TECH_MODULES[moduleSlug];
  if (!mod) return NextResponse.json({ error: "Modul tidak ditemukan." }, { status: 404 });

  const allowedWriteRoles = getAllowedWriteRoles(moduleSlug, mod.managerOnlyWrite);
  if (!hasRole(profile, allowedWriteRoles)) {
    return NextResponse.json({ error: "Anda tidak memiliki izin mengubah data pada modul ini." }, { status: 403 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Format JSON tidak valid." }, { status: 400 });
  }

  const id = typeof body.id === "string" ? body.id : "";
  if (!id) return NextResponse.json({ error: "ID wajib diisi." }, { status: 400 });
  const confirmDuplicateNoBukti = body.confirm_duplicate_no_bukti === true;

  const rest = { ...body };
  delete rest.id;
  delete rest.total_amount;
  delete rest.created_at;
  delete rest.created_by;
  delete rest.confirm_duplicate_no_bukti;

  const parsed = mod.updateSchema.safeParse(rest);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Validasi update gagal.", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const supabase = await createServerSupabase();
  const { data: existing } = await supabase.from(mod.table).select("*").eq("id", id).maybeSingle();
  if (!existing) return NextResponse.json({ error: "Data tidak ditemukan." }, { status: 404 });

  const scope = await getTechBranchScope(profile);
  if (!scope.unrestricted) {
    if (scope.allowedBranchIds.length === 0 && scope.allowedBranchNames.length === 0) {
      return NextResponse.json(
        { error: "Wilayah cabang akun Anda belum diatur. Hubungi Manager Teknisi untuk mengatur cabang di menu Users & Akses." },
        { status: 403 }
      );
    }
    const existingRecord = existing as Record<string, unknown>;
    if (mod.branchColumn && !isBranchNameAllowed(scope, existingRecord[mod.branchColumn] ? String(existingRecord[mod.branchColumn]) : null)) {
      return NextResponse.json({ error: "Anda tidak memiliki izin mengubah data di luar cabang wilayah Anda." }, { status: 403 });
    }
    if (moduleSlug === "technicians" && !isBranchIdAllowed(scope, existingRecord.branch_id ? String(existingRecord.branch_id) : null)) {
      return NextResponse.json({ error: "Anda tidak memiliki izin mengubah teknisi di luar cabang wilayah Anda." }, { status: 403 });
    }
    const incomingData = parsed.data as Record<string, unknown>;
    if (mod.branchColumn && incomingData[mod.branchColumn] !== undefined && !isBranchNameAllowed(scope, incomingData[mod.branchColumn] ? String(incomingData[mod.branchColumn]) : null)) {
      return NextResponse.json({ error: "Anda tidak memiliki izin memindahkan data ke cabang di luar wilayah Anda." }, { status: 403 });
    }
    if (moduleSlug === "technicians" && incomingData.branch_id !== undefined && !isBranchIdAllowed(scope, incomingData.branch_id ? String(incomingData.branch_id) : null)) {
      return NextResponse.json({ error: "Anda tidak memiliki izin memindahkan teknisi ke cabang di luar wilayah Anda." }, { status: 403 });
    }
  }

  if (profile.role === "TEKNISI" && SELF_ONLY_TEKNISI_MODULES.has(moduleSlug)) {
    if (!isOwnedByTeknisi(existing as Record<string, unknown>, profile)) {
      return NextResponse.json(
        { error: "Anda hanya dapat mengubah data lembur / claim operasional milik Anda sendiri." },
        { status: 403 }
      );
    }
  }

  const updateData: Record<string, unknown> = { ...parsed.data };
  if (profile.role === "TEKNISI" && SELF_ONLY_TEKNISI_MODULES.has(moduleSlug)) {
    if (updateData.technician_name !== undefined) {
      updateData.technician_name = profile.full_name;
    }
    delete updateData.status;
  }
  if (moduleSlug === "part-replacements") {
    const existingRow = existing as Record<string, unknown>;
    const effStart =
      updateData.counter_awal !== undefined ? updateData.counter_awal : existingRow.counter_awal;
    const effEnd =
      updateData.counter_akhir !== undefined ? updateData.counter_akhir : existingRow.counter_akhir;
    if (
      effStart !== null &&
      effStart !== undefined &&
      effEnd !== null &&
      effEnd !== undefined &&
      Number(effEnd) >= Number(effStart)
    ) {
      updateData.lifetime_part = Number(effEnd) - Number(effStart);
    } else if (updateData.counter_awal !== undefined || updateData.counter_akhir !== undefined) {
      updateData.lifetime_part = null;
    }
  }

  // Validasi duplikat Mesin Sewa saat Edit (exclude baris sendiri)
  if (moduleSlug === "rental-machines") {
    const existingRow = existing as Record<string, unknown>;
    const effectiveSn = updateData.sn !== undefined ? updateData.sn : existingRow.sn;
    const effectiveNoBukti =
      updateData.no_bukti !== undefined ? updateData.no_bukti : existingRow.no_bukti;
    const dup = await checkRentalDuplicates({
      sn: effectiveSn ? String(effectiveSn) : null,
      noBukti: effectiveNoBukti ? String(effectiveNoBukti) : null,
      excludeId: id,
    });
    if (dup.duplicateSn) {
      return NextResponse.json(
        {
          code: "DUPLICATE_SN",
          error: `Serial Number ${dup.duplicateSn.sn} sudah terdaftar di ${dup.duplicateSn.client_pt} (Cabang ${dup.duplicateSn.branch_name}).`,
          duplicateSn: dup.duplicateSn,
        },
        { status: 409 }
      );
    }
    if (dup.duplicateNoBukti.length > 0 && !confirmDuplicateNoBukti) {
      return NextResponse.json(
        {
          code: "DUPLICATE_NO_BUKTI",
          error: `No. Bukti ${String(effectiveNoBukti || "").trim()} sudah dipakai pada ${dup.totalNoBuktiMatches} unit lain.`,
          matches: dup.duplicateNoBukti,
          totalNoBuktiMatches: dup.totalNoBuktiMatches,
        },
        { status: 409 }
      );
    }
  }

  const writeDb = getServiceSupabase() || supabase;
  const { data, error } = await writeDb
    .from(mod.table)
    .update(updateData)
    .eq("id", id)
    .select(mod.select)
    .maybeSingle();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!data) {
    return NextResponse.json(
      { error: "Anda tidak memiliki izin mengubah tiket atau data tersebut." },
      { status: 403 }
    );
  }

  if (moduleSlug === "service-calls") {
    const updatedRow = data as unknown as Record<string, unknown>;
    const existingRow = existing as Record<string, unknown>;
    const prevAssigned = String(existingRow.assigned_user_id || "");
    const nextAssigned = String(updatedRow.assigned_user_id || "");
    const shouldNotify = updatedRow.notify_assigned_user !== false;
    if (nextAssigned && shouldNotify && nextAssigned !== prevAssigned) {
      await sendServiceCallNotification({ actor: profile, record: updatedRow, isUpdate: true });
    }
  }

  await logAudit({
    actor: profile,
    action: "UPDATE",
    entity_type: mod.table,
    entity_id: id,
    old_data: existing,
    new_data: parsed.data,
  });

  return NextResponse.json({ data });
}

export async function DELETE(request: Request, { params }: { params: Promise<{ module: string }> }) {
  const { module: moduleSlug } = await params;
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, [...MANAGER_ROLES])) {
    return NextResponse.json({ error: "Hanya Admin atau Manager Teknisi yang dapat menghapus data." }, { status: 403 });
  }

  const mod = TECH_MODULES[moduleSlug];
  if (!mod) return NextResponse.json({ error: "Modul tidak ditemukan." }, { status: 404 });

  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  if (!id) return NextResponse.json({ error: "ID wajib diisi." }, { status: 400 });

  const supabase = await createServerSupabase();
  const { data: existing } = await supabase.from(mod.table).select("*").eq("id", id).maybeSingle();
  if (!existing) return NextResponse.json({ error: "Data tidak ditemukan." }, { status: 404 });

  const { error } = await supabase.from(mod.table).delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await logAudit({
    actor: profile,
    action: "DELETE",
    entity_type: mod.table,
    entity_id: id,
    old_data: existing,
  });

  return NextResponse.json({ deleted: true });
}
