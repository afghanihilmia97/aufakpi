import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { getSessionProfile, hasRole, logAudit } from "@/lib/auth-server";
import { getRegionalByBranch } from "@/lib/regional-branches";

const ALLOWED_ROLES = ["ADMIN", "REGIONAL_1", "REGIONAL_2"] as const;

function getAdminSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );
}

const optStr = (max = 200) =>
  z.preprocess((v) => (v === "" ? null : v), z.string().trim().max(max).nullable().optional());

const createEmpSchema = z.object({
  full_name: z.string().trim().min(2, "Nama lengkap wajib diisi").max(160),
  division: z.string().trim().min(2, "Divisi wajib diisi").max(80),
  position: optStr(120),
  branch_name: z.string().trim().min(2, "Cabang wajib dipilih").max(120),
  phone: optStr(40),
  is_active: z.boolean().optional().default(true),
});

const patchEmpSchema = z.object({
  id: z.string().trim().min(4, "ID karyawan tidak valid"),
  full_name: z.string().trim().min(2).max(160).optional(),
  division: z.string().trim().min(2).max(80).optional(),
  position: optStr(120),
  branch_name: z.string().trim().min(2).max(120).optional(),
  phone: optStr(40),
  is_active: z.boolean().optional(),
});

function getLockedRegional(role: string): "Regional 1" | "Regional 2" | null {
  if (role === "REGIONAL_1") return "Regional 1";
  if (role === "REGIONAL_2") return "Regional 2";
  return null;
}

export async function POST(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, [...ALLOWED_ROLES])) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const parsed = createEmpSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Validasi karyawan gagal." }, { status: 400 });
  }

  const lockedReg = getLockedRegional(profile.role);
  if (lockedReg) {
    const targetReg = getRegionalByBranch(parsed.data.branch_name);
    if (targetReg !== lockedReg) {
      return NextResponse.json(
        { error: `Cabang "${parsed.data.branch_name}" di luar wilayah ${lockedReg}.` },
        { status: 403 }
      );
    }
  }

  const admin = getAdminSupabase();
  const payload = {
    full_name: parsed.data.full_name,
    division: parsed.data.division,
    position: parsed.data.position || parsed.data.division,
    branch_name: parsed.data.branch_name,
    phone: parsed.data.phone || null,
    status: parsed.data.is_active ? "AKTIF" : "NONAKTIF",
    employment_type: "PKWT",
    join_date: new Date().toISOString().slice(0, 10),
    created_by: profile.id,
  };

  const { data, error } = await admin.from("hrd_employees").insert(payload).select("*").single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await logAudit({
    actor: profile,
    action: "CREATE",
    entity_type: "hrd_employees",
    entity_id: data.id,
    new_data: payload,
  });

  return NextResponse.json({ data }, { status: 201 });
}

export async function PATCH(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, [...ALLOWED_ROLES])) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const parsed = patchEmpSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Validasi update karyawan gagal." }, { status: 400 });
  }

  const lockedReg = getLockedRegional(profile.role);
  const lockedRegId = lockedReg === "Regional 1" ? 1 : lockedReg === "Regional 2" ? 2 : null;
  const admin = getAdminSupabase();
  const rawId = parsed.data.id;

  if (parsed.data.branch_name && lockedReg) {
    if (getRegionalByBranch(parsed.data.branch_name) !== lockedReg) {
      return NextResponse.json(
        { error: `Cabang "${parsed.data.branch_name}" di luar wilayah ${lockedReg}.` },
        { status: 403 }
      );
    }
  }

  if (rawId.startsWith("hrd-")) {
    const id = rawId.slice(4);
    const { data: existing } = await admin.from("hrd_employees").select("*").eq("id", id).maybeSingle();
    if (!existing) return NextResponse.json({ error: "Data karyawan tidak ditemukan." }, { status: 404 });
    if (lockedReg && getRegionalByBranch(existing.branch_name) !== lockedReg) {
      return NextResponse.json({ error: "Karyawan berada di luar wilayah Regional Anda." }, { status: 403 });
    }
    const upd: Record<string, unknown> = {};
    if (parsed.data.full_name) upd.full_name = parsed.data.full_name;
    if (parsed.data.division) upd.division = parsed.data.division;
    if (parsed.data.position !== undefined) upd.position = parsed.data.position;
    if (parsed.data.branch_name) upd.branch_name = parsed.data.branch_name;
    if (parsed.data.phone !== undefined) upd.phone = parsed.data.phone;
    if (typeof parsed.data.is_active === "boolean") upd.status = parsed.data.is_active ? "AKTIF" : "NONAKTIF";

    const { data, error } = await admin.from("hrd_employees").update(upd).eq("id", id).select("*").single();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    await logAudit({ actor: profile, action: "UPDATE", entity_type: "hrd_employees", entity_id: id, new_data: upd });
    return NextResponse.json({ data });
  }

  if (rawId.startsWith("tech-")) {
    const id = rawId.slice(5);
    const { data: existing } = await admin
      .from("tech_technicians")
      .select("*, branch:branch_id(id, code, name, regional)")
      .eq("id", id)
      .maybeSingle();
    if (!existing) return NextResponse.json({ error: "Data teknisi tidak ditemukan." }, { status: 404 });
    const bObj = Array.isArray(existing.branch) ? existing.branch[0] : existing.branch;
    if (lockedReg && bObj && getRegionalByBranch(bObj.name, bObj.code, bObj.regional) !== lockedReg) {
      return NextResponse.json({ error: "Teknisi berada di luar wilayah Regional Anda." }, { status: 403 });
    }
    const upd: Record<string, unknown> = {};
    if (parsed.data.full_name) upd.name = parsed.data.full_name;
    if (parsed.data.phone !== undefined) upd.phone = parsed.data.phone;
    if (typeof parsed.data.is_active === "boolean") upd.is_active = parsed.data.is_active;
    if (parsed.data.branch_name) {
      const { data: br } = await admin
        .from("tech_branches")
        .select("id")
        .ilike("name", parsed.data.branch_name)
        .maybeSingle();
      if (br?.id) upd.branch_id = br.id;
    }
    const { data, error } = await admin.from("tech_technicians").update(upd).eq("id", id).select("*").single();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    await logAudit({ actor: profile, action: "UPDATE", entity_type: "tech_technicians", entity_id: id, new_data: upd });
    return NextResponse.json({ data });
  }

  if (rawId.startsWith("sls-")) {
    const id = rawId.slice(4);
    const { data: existing } = await admin.from("sales").select("*").eq("id", id).maybeSingle();
    if (!existing) return NextResponse.json({ error: "Data sales tidak ditemukan." }, { status: 404 });
    if (lockedRegId && Number(existing.regional_id) !== lockedRegId) {
      return NextResponse.json({ error: "Sales berada di luar wilayah Regional Anda." }, { status: 403 });
    }
    const upd: Record<string, unknown> = {};
    if (parsed.data.full_name) upd.name = parsed.data.full_name;
    if (typeof parsed.data.is_active === "boolean") upd.is_active = parsed.data.is_active;
    const { data, error } = await admin.from("sales").update(upd).eq("id", id).select("*").single();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    await logAudit({ actor: profile, action: "UPDATE", entity_type: "sales", entity_id: id, new_data: upd });
    return NextResponse.json({ data });
  }

  if (rawId.startsWith("mkt-")) {
    const id = rawId.slice(4);
    const { data: existing } = await admin.from("marketing").select("*").eq("id", id).maybeSingle();
    if (!existing) return NextResponse.json({ error: "Data marketing tidak ditemukan." }, { status: 404 });
    if (lockedRegId && Number(existing.regional_id) !== lockedRegId) {
      return NextResponse.json({ error: "Marketing berada di luar wilayah Regional Anda." }, { status: 403 });
    }
    const upd: Record<string, unknown> = {};
    if (parsed.data.full_name) upd.name = parsed.data.full_name;
    if (typeof parsed.data.is_active === "boolean") upd.is_active = parsed.data.is_active;
    const { data, error } = await admin.from("marketing").update(upd).eq("id", id).select("*").single();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    await logAudit({ actor: profile, action: "UPDATE", entity_type: "marketing", entity_id: id, new_data: upd });
    return NextResponse.json({ data });
  }

  if (rawId.startsWith("usr-")) {
    const id = rawId.slice(4);
    const upd: Record<string, unknown> = {};
    if (parsed.data.full_name) upd.full_name = parsed.data.full_name;
    if (typeof parsed.data.is_active === "boolean") upd.is_active = parsed.data.is_active;
    const { data, error } = await admin.from("users").update(upd).eq("id", id).select("id, full_name, is_active").single();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    await logAudit({ actor: profile, action: "UPDATE", entity_type: "users", entity_id: id, new_data: upd });
    return NextResponse.json({ data });
  }

  return NextResponse.json({ error: "Format ID karyawan tidak dikenali." }, { status: 400 });
}

export async function DELETE(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, [...ALLOWED_ROLES])) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const rawId = (searchParams.get("id") || "").trim();
  if (!rawId) return NextResponse.json({ error: "ID karyawan wajib diisi." }, { status: 400 });

  const lockedReg = getLockedRegional(profile.role);
  const lockedRegId = lockedReg === "Regional 1" ? 1 : lockedReg === "Regional 2" ? 2 : null;
  const admin = getAdminSupabase();

  if (rawId.startsWith("hrd-")) {
    const id = rawId.slice(4);
    const { data: existing } = await admin.from("hrd_employees").select("*").eq("id", id).maybeSingle();
    if (!existing) return NextResponse.json({ error: "Karyawan tidak ditemukan." }, { status: 404 });
    if (lockedReg && getRegionalByBranch(existing.branch_name) !== lockedReg) {
      return NextResponse.json({ error: "Karyawan di luar wilayah Regional Anda." }, { status: 403 });
    }
    const { error } = await admin.from("hrd_employees").delete().eq("id", id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    await logAudit({ actor: profile, action: "DELETE", entity_type: "hrd_employees", entity_id: id, old_data: existing });
    return NextResponse.json({ deleted: true });
  }

  if (rawId.startsWith("tech-")) {
    const id = rawId.slice(5);
    const { data: existing } = await admin
      .from("tech_technicians")
      .select("*, branch:branch_id(id, code, name, regional)")
      .eq("id", id)
      .maybeSingle();
    if (!existing) return NextResponse.json({ error: "Teknisi tidak ditemukan." }, { status: 404 });
    const bObj = Array.isArray(existing.branch) ? existing.branch[0] : existing.branch;
    if (lockedReg && bObj && getRegionalByBranch(bObj.name, bObj.code, bObj.regional) !== lockedReg) {
      return NextResponse.json({ error: "Teknisi di luar wilayah Regional Anda." }, { status: 403 });
    }
    const { error } = await admin.from("tech_technicians").delete().eq("id", id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    await logAudit({ actor: profile, action: "DELETE", entity_type: "tech_technicians", entity_id: id, old_data: existing });
    return NextResponse.json({ deleted: true });
  }

  if (rawId.startsWith("sls-")) {
    const id = rawId.slice(4);
    const { data: existing } = await admin.from("sales").select("*").eq("id", id).maybeSingle();
    if (!existing) return NextResponse.json({ error: "Sales tidak ditemukan." }, { status: 404 });
    if (lockedRegId && Number(existing.regional_id) !== lockedRegId) {
      return NextResponse.json({ error: "Sales di luar wilayah Regional Anda." }, { status: 403 });
    }
    const { error } = await admin.from("sales").delete().eq("id", id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    await logAudit({ actor: profile, action: "DELETE", entity_type: "sales", entity_id: id, old_data: existing });
    return NextResponse.json({ deleted: true });
  }

  if (rawId.startsWith("mkt-")) {
    const id = rawId.slice(4);
    const { data: existing } = await admin.from("marketing").select("*").eq("id", id).maybeSingle();
    if (!existing) return NextResponse.json({ error: "Marketing tidak ditemukan." }, { status: 404 });
    if (lockedRegId && Number(existing.regional_id) !== lockedRegId) {
      return NextResponse.json({ error: "Marketing di luar wilayah Regional Anda." }, { status: 403 });
    }
    const { error } = await admin.from("marketing").delete().eq("id", id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    await logAudit({ actor: profile, action: "DELETE", entity_type: "marketing", entity_id: id, old_data: existing });
    return NextResponse.json({ deleted: true });
  }

  if (rawId.startsWith("usr-")) {
    const id = rawId.slice(4);
    const { error } = await admin.from("users").update({ is_active: false }).eq("id", id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    await logAudit({ actor: profile, action: "DEACTIVATE", entity_type: "users", entity_id: id });
    return NextResponse.json({ deleted: true });
  }

  return NextResponse.json({ error: "Format ID karyawan tidak dikenali." }, { status: 400 });
}
