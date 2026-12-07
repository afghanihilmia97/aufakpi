import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { getSessionProfile, hasRole, logAudit } from "@/lib/auth-server";
import type { UserRole } from "@/types/database";

const ALLOWED_ROLES: UserRole[] = ["ADMIN", "ADMINISTRASI"];

const optStr = (max = 1500) =>
  z.preprocess((v) => (v === "" ? null : v), z.string().trim().max(max).nullable().optional());
const optDate = z.preprocess(
  (v) => (v === "" ? null : v),
  z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional()
);

const createAssetSchema = z.object({
  asset_name: z.string().trim().min(2, "Nama aset wajib diisi").max(200),
  category: z.enum(["KENDARAAN", "SEWA_RUKO", "INVENTARIS", "LEGALITAS"]).default("KENDARAAN"),
  branch_name: z.string().trim().min(2, "Cabang wajib dipilih").max(120),
  plate_or_code: optStr(100),
  pic_name: optStr(160),
  expiry_date: optDate,
  status: z.enum(["AKTIF", "PERAWATAN", "NONAKTIF"]).default("AKTIF"),
  notes: optStr(1500),
  file_url: optStr(1000),
});

const patchAssetSchema = createAssetSchema.partial().extend({
  id: z.string().uuid("ID aset tidak valid"),
});

function getAdminSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );
}

function diffDaysFromToday(targetIso?: string | null): number | null {
  if (!targetIso) return null;
  const now = new Date();
  const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const t = new Date(`${targetIso.slice(0, 10)}T00:00:00Z`).getTime();
  if (Number.isNaN(t)) return null;
  return Math.floor((t - todayUtc) / 86400000);
}

export async function GET() {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, ALLOWED_ROLES)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const admin = getAdminSupabase();
  const [branchesRes, assetsRes] = await Promise.all([
    admin.from("tech_branches").select("id, code, name").eq("is_active", true).order("name", { ascending: true }),
    admin.from("adm_ga_assets").select("*").order("expiry_date", { ascending: true, nullsFirst: false }).limit(2000),
  ]);

  if (assetsRes.error) return NextResponse.json({ error: assetsRes.error.message }, { status: 500 });

  const assets = (assetsRes.data || []).map((a) => ({
    ...a,
    days_left: diffDaysFromToday(a.expiry_date),
  }));

  return NextResponse.json({
    branches: branchesRes.data || [],
    assets,
  });
}

export async function POST(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, ALLOWED_ROLES)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Format JSON tidak valid." }, { status: 400 });
  }

  const parsed = createAssetSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Validasi aset gagal." }, { status: 400 });
  }

  const admin = getAdminSupabase();
  const { data, error } = await admin.from("adm_ga_assets").insert(parsed.data).select("*").single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await logAudit({ actor: profile, action: "CREATE", entity_type: "adm_ga_assets", entity_id: data.id, new_data: parsed.data });
  return NextResponse.json({ data }, { status: 201 });
}

export async function PATCH(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, ALLOWED_ROLES)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Format JSON tidak valid." }, { status: 400 });
  }

  const parsed = patchAssetSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Validasi update gagal." }, { status: 400 });
  }

  const { id, ...updates } = parsed.data;
  const admin = getAdminSupabase();
  const { data, error } = await admin.from("adm_ga_assets").update(updates).eq("id", id).select("*").single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await logAudit({ actor: profile, action: "UPDATE", entity_type: "adm_ga_assets", entity_id: id, new_data: updates });
  return NextResponse.json({ data });
}

export async function DELETE(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, ALLOWED_ROLES)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  if (!id) return NextResponse.json({ error: "ID wajib diisi." }, { status: 400 });

  const admin = getAdminSupabase();
  const { error } = await admin.from("adm_ga_assets").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await logAudit({ actor: profile, action: "DELETE", entity_type: "adm_ga_assets", entity_id: id });
  return NextResponse.json({ deleted: true });
}
