import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@supabase/supabase-js";
import { createServerSupabase } from "@/lib/supabase/server";
import { getSessionProfile, hasRole, logAudit } from "@/lib/auth-server";

const marketingSchema = z.object({
  code: z.string().trim().min(2).max(20).optional(),
  name: z.string().trim().min(2, "Nama Marketing wajib diisi").max(120),
  email: z.string().email().optional().or(z.literal("")),
  regional_id: z.coerce.number().int().min(1).max(2),
  sales_ids: z.array(z.string().uuid()).optional(),
});

function getAdminDb() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (url && serviceKey) {
    return createClient(url, serviceKey, { auth: { persistSession: false } });
  }
  return createServerSupabase();
}

async function syncAssignedSales(marketingId: string, salesIds: string[]) {
  const db = getAdminDb();
  // Lepaskan sales lama yang tidak lagi dipilih untuk marketing ini
  const { error: clearErr } = await db
    .from("sales")
    .update({ marketing_id: null })
    .eq("marketing_id", marketingId);
  if (clearErr) return clearErr;

  if (salesIds.length > 0) {
    const { error: assignErr } = await db
      .from("sales")
      .update({ marketing_id: marketingId })
      .in("id", salesIds);
    if (assignErr) return assignErr;
  }
  return null;
}

export async function GET() {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const supabase = createServerSupabase();
  const [mktRes, salesRes] = await Promise.all([
    supabase.from("marketing").select("*").order("code"),
    supabase.from("sales").select("id, name, sales_code, regional_id, marketing_id, is_active").eq("is_active", true).order("sales_code"),
  ]);
  if (mktRes.error) return NextResponse.json({ error: mktRes.error.message }, { status: 500 });
  if (salesRes.error) return NextResponse.json({ error: salesRes.error.message }, { status: 500 });

  const allSales = salesRes.data || [];
  const data = (mktRes.data || []).map((m) => ({
    ...m,
    sales: allSales.filter((s) => s.marketing_id === m.id),
  }));

  return NextResponse.json({ data, all_sales: allSales });
}

export async function POST(request: Request) {
  const profile = await getSessionProfile();
  if (!hasRole(profile, ["ADMIN", "MANAGER_MARKETING"])) {
    return NextResponse.json({ error: "Hanya Admin atau Manager Marketing yang dapat menambah Marketing." }, { status: 403 });
  }

  const body = await request.json();
  const parsed = marketingSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Validasi gagal", details: parsed.error.flatten() }, { status: 400 });

  const supabase = createServerSupabase();
  const code = parsed.data.code || `MKT-${Date.now().toString().slice(-4)}`;
  const { data, error } = await supabase
    .from("marketing")
    .insert({ code, name: parsed.data.name, email: parsed.data.email || null, regional_id: parsed.data.regional_id })
    .select()
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  if (parsed.data.sales_ids && parsed.data.sales_ids.length > 0) {
    const syncErr = await syncAssignedSales(data.id, parsed.data.sales_ids);
    if (syncErr) return NextResponse.json({ error: syncErr.message }, { status: 500 });
  }

  await logAudit({ actor: profile!, action: "CREATE", entity_type: "marketing", entity_id: data.id, new_data: { ...data, sales_ids: parsed.data.sales_ids || [] } });
  return NextResponse.json({ data }, { status: 201 });
}

export async function PATCH(request: Request) {
  const profile = await getSessionProfile();
  if (!hasRole(profile, ["ADMIN", "MANAGER_MARKETING"])) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await request.json();
  const { id, ...rest } = body;
  const parsed = marketingSchema.safeParse(rest);
  if (!id || !parsed.success) return NextResponse.json({ error: "Data tidak valid." }, { status: 400 });

  const supabase = createServerSupabase();
  const { data, error } = await supabase
    .from("marketing")
    .update({ name: parsed.data.name, email: parsed.data.email || null, regional_id: parsed.data.regional_id })
    .eq("id", id)
    .select()
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  if (Array.isArray(parsed.data.sales_ids)) {
    const syncErr = await syncAssignedSales(id, parsed.data.sales_ids);
    if (syncErr) return NextResponse.json({ error: syncErr.message }, { status: 500 });
  }

  await logAudit({ actor: profile!, action: "UPDATE", entity_type: "marketing", entity_id: id, new_data: { ...data, sales_ids: parsed.data.sales_ids } });
  return NextResponse.json({ data });
}

export async function DELETE(request: Request) {
  const profile = await getSessionProfile();
  if (!hasRole(profile, ["ADMIN", "MANAGER_MARKETING"])) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  if (!id) return NextResponse.json({ error: "ID wajib diisi." }, { status: 400 });

  const db = getAdminDb();
  await db.from("sales").update({ marketing_id: null }).eq("marketing_id", id);

  const supabase = createServerSupabase();
  const { error } = await supabase.from("marketing").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await logAudit({ actor: profile!, action: "DELETE", entity_type: "marketing", entity_id: id });
  return NextResponse.json({ deleted: true });
}
