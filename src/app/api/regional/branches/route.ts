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

const optStr = (max = 500) =>
  z.preprocess((v) => (v === "" ? null : v), z.string().trim().max(max).nullable().optional());

const createBranchSchema = z.object({
  code: z.string().trim().min(2, "Kode cabang minimal 2 karakter").max(20).transform((v) => v.toUpperCase()),
  name: z.string().trim().min(2, "Nama cabang wajib diisi").max(120),
  pic: optStr(120),
  address: optStr(500),
  is_active: z.boolean().optional().default(true),
  regional: z.enum(["Regional 1", "Regional 2"]).optional(),
});

const patchBranchSchema = z.object({
  id: z.string().uuid("ID cabang tidak valid"),
  code: z.string().trim().min(2).max(20).transform((v) => v.toUpperCase()).optional(),
  name: z.string().trim().min(2).max(120).optional(),
  pic: optStr(120),
  address: optStr(500),
  is_active: z.boolean().optional(),
  regional: z.enum(["Regional 1", "Regional 2"]).optional(),
});

function getRequiredRegional(role: string): "Regional 1" | "Regional 2" | null {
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

  const parsed = createBranchSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Validasi cabang gagal." }, { status: 400 });
  }

  const lockedReg = getRequiredRegional(profile.role);
  const regional = lockedReg || parsed.data.regional || getRegionalByBranch(parsed.data.name, parsed.data.code);

  const admin = getAdminSupabase();
  const payload = {
    code: parsed.data.code,
    name: parsed.data.name,
    pic: parsed.data.pic || null,
    address: parsed.data.address || null,
    is_active: parsed.data.is_active,
    regional,
  };

  const { data, error } = await admin.from("tech_branches").insert(payload).select("*").single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await logAudit({
    actor: profile,
    action: "CREATE",
    entity_type: "tech_branches",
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

  const parsed = patchBranchSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Validasi update cabang gagal." }, { status: 400 });
  }

  const admin = getAdminSupabase();
  const { data: existing } = await admin.from("tech_branches").select("*").eq("id", parsed.data.id).maybeSingle();
  if (!existing) return NextResponse.json({ error: "Cabang tidak ditemukan." }, { status: 404 });

  const lockedReg = getRequiredRegional(profile.role);
  const existingReg = getRegionalByBranch(existing.name, existing.code, existing.regional);
  if (lockedReg && existingReg !== lockedReg) {
    return NextResponse.json({ error: `Anda hanya dapat mengubah cabang pada wilayah ${lockedReg}.` }, { status: 403 });
  }

  const { id, ...rest } = parsed.data;
  const updatePayload = {
    ...rest,
    ...(lockedReg ? { regional: lockedReg } : {}),
  };

  const { data, error } = await admin.from("tech_branches").update(updatePayload).eq("id", id).select("*").single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await logAudit({
    actor: profile,
    action: "UPDATE",
    entity_type: "tech_branches",
    entity_id: id,
    old_data: existing,
    new_data: updatePayload,
  });

  return NextResponse.json({ data });
}

export async function DELETE(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, [...ALLOWED_ROLES])) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const id = (searchParams.get("id") || "").trim();
  if (!id) return NextResponse.json({ error: "ID cabang wajib diisi." }, { status: 400 });

  const admin = getAdminSupabase();
  const { data: existing } = await admin.from("tech_branches").select("*").eq("id", id).maybeSingle();
  if (!existing) return NextResponse.json({ error: "Cabang tidak ditemukan." }, { status: 404 });

  const lockedReg = getRequiredRegional(profile.role);
  const existingReg = getRegionalByBranch(existing.name, existing.code, existing.regional);
  if (lockedReg && existingReg !== lockedReg) {
    return NextResponse.json({ error: `Anda hanya dapat menghapus cabang pada wilayah ${lockedReg}.` }, { status: 403 });
  }

  const { error } = await admin.from("tech_branches").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await logAudit({
    actor: profile,
    action: "DELETE",
    entity_type: "tech_branches",
    entity_id: id,
    old_data: existing,
  });

  return NextResponse.json({ deleted: true });
}
