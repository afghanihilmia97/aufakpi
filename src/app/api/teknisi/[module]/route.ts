import { NextResponse } from "next/server";
import { createServerSupabase } from "@/lib/supabase/server";
import { getSessionProfile, hasRole, logAudit } from "@/lib/auth-server";
import { TECH_MODULES } from "@/lib/teknisi-schemas";
import type { UserRole } from "@/types/database";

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

function getAllowedWriteRoles(moduleSlug: string, managerOnlyWrite?: boolean): UserRole[] {
  if (moduleSlug === "branches") return [...MANAGER_ROLES];
  if (moduleSlug === "technicians") return [...LEAD_ROLES];
  if (managerOnlyWrite) return [...MANAGER_ROLES];
  if (TEKNISI_OPERATIONAL_MODULES.has(moduleSlug)) return [...READ_ROLES];
  return [...LEAD_ROLES];
}

export async function GET(request: Request, { params }: { params: { module: string } }) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, [...READ_ROLES])) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const mod = TECH_MODULES[params.module];
  if (!mod) return NextResponse.json({ error: "Modul tidak ditemukan." }, { status: 404 });

  const { searchParams } = new URL(request.url);
  const branchParam = searchParams.get("branch");
  const branchIdParam = searchParams.get("branchId");

  const supabase = createServerSupabase();
  const PAGE_SIZE = 1000;
  const MAX_ROWS = 10000;
  const allRows: unknown[] = [];

  for (let from = 0; from < MAX_ROWS; from += PAGE_SIZE) {
    let query = supabase.from(mod.table).select(mod.select);

    for (const ord of mod.orderBy) {
      query = query.order(ord.column, { ascending: ord.ascending });
    }

    if (mod.branchColumn && branchParam && branchParam !== "ALL") {
      query = query.eq(mod.branchColumn, branchParam);
    }
    if (params.module === "technicians" && branchIdParam && branchIdParam !== "ALL") {
      query = query.eq("branch_id", branchIdParam);
    }

    const { data, error } = await query.range(from, from + PAGE_SIZE - 1);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    if (!data || data.length === 0) break;
    allRows.push(...data);
    if (data.length < PAGE_SIZE) break;
  }

  return NextResponse.json({
    data: allRows,
    viewer: { role: profile.role, full_name: profile.full_name, id: profile.id },
  });
}

export async function POST(request: Request, { params }: { params: { module: string } }) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const mod = TECH_MODULES[params.module];
  if (!mod) return NextResponse.json({ error: "Modul tidak ditemukan." }, { status: 404 });

  const allowedWriteRoles = getAllowedWriteRoles(params.module, mod.managerOnlyWrite);
  if (!hasRole(profile, allowedWriteRoles)) {
    return NextResponse.json({ error: "Anda tidak memiliki izin menambah data pada modul ini." }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Format JSON tidak valid." }, { status: 400 });
  }

  const parsed = mod.createSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Validasi data gagal.", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const payload: Record<string, unknown> = { ...parsed.data };
  if (mod.hasCreatedBy) {
    payload.created_by = profile.id;
  }

  const supabase = createServerSupabase();
  const { data, error } = await supabase
    .from(mod.table)
    .insert(payload)
    .select(mod.select)
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const createdRow = data as unknown as Record<string, unknown>;
  await logAudit({
    actor: profile,
    action: "CREATE",
    entity_type: mod.table,
    entity_id: String(createdRow?.id || ""),
    new_data: payload,
  });

  return NextResponse.json({ data }, { status: 201 });
}

export async function PATCH(request: Request, { params }: { params: { module: string } }) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const mod = TECH_MODULES[params.module];
  if (!mod) return NextResponse.json({ error: "Modul tidak ditemukan." }, { status: 404 });

  const allowedWriteRoles = getAllowedWriteRoles(params.module, mod.managerOnlyWrite);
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

  const rest = { ...body };
  delete rest.id;
  delete rest.total_amount;
  delete rest.created_at;
  delete rest.created_by;

  const parsed = mod.updateSchema.safeParse(rest);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Validasi update gagal.", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const supabase = createServerSupabase();
  const { data: existing } = await supabase.from(mod.table).select("*").eq("id", id).maybeSingle();
  if (!existing) return NextResponse.json({ error: "Data tidak ditemukan." }, { status: 404 });

  const { data, error } = await supabase
    .from(mod.table)
    .update(parsed.data)
    .eq("id", id)
    .select(mod.select)
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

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

export async function DELETE(request: Request, { params }: { params: { module: string } }) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, [...MANAGER_ROLES])) {
    return NextResponse.json({ error: "Hanya Admin atau Manager Teknisi yang dapat menghapus data." }, { status: 403 });
  }

  const mod = TECH_MODULES[params.module];
  if (!mod) return NextResponse.json({ error: "Modul tidak ditemukan." }, { status: 404 });

  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  if (!id) return NextResponse.json({ error: "ID wajib diisi." }, { status: 400 });

  const supabase = createServerSupabase();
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
