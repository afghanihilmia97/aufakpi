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
  is_acoid_manager: z.boolean().optional(),
  lead_sources: z.array(z.string().trim().min(1).max(120)).optional(),
});

async function getAdminDb() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (url && serviceKey) {
    return createClient(url, serviceKey, { auth: { persistSession: false } });
  }
  return await createServerSupabase();
}

function normalizeLeadSources(sources?: string[]): string[] {
  if (!Array.isArray(sources)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const s of sources) {
    const trimmed = s.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(trimmed);
  }
  return result;
}

async function syncAssignedSales(marketingId: string, salesIds: string[]) {
  const db = await getAdminDb();
  const uniqueSalesIds = Array.from(new Set(salesIds));

  // Hapus relasi lama di marketing_sales KHUSUS untuk marketing_id ini saja (tidak mengganggu marketing lain)
  const { error: delErr } = await db
    .from("marketing_sales")
    .delete()
    .eq("marketing_id", marketingId);
  if (delErr) return delErr;

  if (uniqueSalesIds.length > 0) {
    const rows = uniqueSalesIds.map((salesId) => ({
      marketing_id: marketingId,
      sales_id: salesId,
    }));
    const { error: insErr } = await db.from("marketing_sales").insert(rows);
    if (insErr) return insErr;
  }

  // Bersihkan fallback sales.marketing_id lama hanya jika sales tsb sebelumnya menunjuk marketingId ini dan kini dilepas
  const { data: legacyRows } = await db
    .from("sales")
    .select("id")
    .eq("marketing_id", marketingId);
  const removedLegacyIds = (legacyRows || [])
    .map((r) => r.id)
    .filter((sid) => !uniqueSalesIds.includes(sid));
  if (removedLegacyIds.length > 0) {
    await db
      .from("sales")
      .update({ marketing_id: null })
      .in("id", removedLegacyIds)
      .eq("marketing_id", marketingId);
  }

  return null;
}

export async function GET() {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, ["ADMIN", "MANAGER_SALES", "MANAGER_MARKETING", "MARKETING", "SALES"])) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const supabase = await createServerSupabase();

  const [mktRes, salesRes, msRes] = await Promise.all([
    supabase.from("marketing").select("*").order("code"),
    supabase
      .from("sales")
      .select("id, name, sales_code, regional_id, marketing_id, is_active")
      .eq("is_active", true)
      .order("sales_code"),
    supabase.from("marketing_sales").select("marketing_id, sales_id"),
  ]);

  if (mktRes.error) return NextResponse.json({ error: mktRes.error.message }, { status: 500 });
  if (salesRes.error) return NextResponse.json({ error: salesRes.error.message }, { status: 500 });
  if (msRes.error) return NextResponse.json({ error: msRes.error.message }, { status: 500 });

  const salesByMarketing = new Map<string, Set<string>>();
  const marketingsBySales = new Map<string, Set<string>>();

  for (const row of msRes.data || []) {
    if (!row.marketing_id || !row.sales_id) continue;
    if (!salesByMarketing.has(row.marketing_id)) salesByMarketing.set(row.marketing_id, new Set());
    salesByMarketing.get(row.marketing_id)!.add(row.sales_id);

    if (!marketingsBySales.has(row.sales_id)) marketingsBySales.set(row.sales_id, new Set());
    marketingsBySales.get(row.sales_id)!.add(row.marketing_id);
  }

  // Fallback ke sales.marketing_id jika belum tercatat di marketing_sales
  for (const s of salesRes.data || []) {
    if (s.marketing_id) {
      if (!salesByMarketing.has(s.marketing_id)) salesByMarketing.set(s.marketing_id, new Set());
      salesByMarketing.get(s.marketing_id)!.add(s.id);

      if (!marketingsBySales.has(s.id)) marketingsBySales.set(s.id, new Set());
      marketingsBySales.get(s.id)!.add(s.marketing_id);
    }
  }

  const allSales = (salesRes.data || []).map((s) => ({
    ...s,
    marketing_ids: Array.from(marketingsBySales.get(s.id) || []),
  }));
  const salesMap = new Map(allSales.map((s) => [s.id, s]));

  const data = (mktRes.data || []).map((m) => {
    const assignedIds = Array.from(salesByMarketing.get(m.id) || []);
    const assignedSales = assignedIds
      .map((sid) => salesMap.get(sid))
      .filter((s): s is NonNullable<typeof s> => Boolean(s));
    return {
      ...m,
      is_acoid_manager: Boolean(m.is_acoid_manager),
      lead_sources: Array.isArray(m.lead_sources) ? m.lead_sources : [],
      sales: assignedSales,
    };
  });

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

  const supabase = await createServerSupabase();
  const code = parsed.data.code || `MKT-${Date.now().toString().slice(-4)}`;
  const leadSources = normalizeLeadSources(parsed.data.lead_sources);

  const isAcoidManager = Boolean(parsed.data.is_acoid_manager);

  const { data, error } = await supabase
    .from("marketing")
    .insert({
      code,
      name: parsed.data.name,
      email: parsed.data.email || null,
      regional_id: parsed.data.regional_id,
      is_acoid_manager: isAcoidManager,
      lead_sources: leadSources,
    })
    .select()
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  if (parsed.data.sales_ids && parsed.data.sales_ids.length > 0) {
    const syncErr = await syncAssignedSales(data.id, parsed.data.sales_ids);
    if (syncErr) return NextResponse.json({ error: syncErr.message }, { status: 500 });
  }

  await logAudit({
    actor: profile!,
    action: "CREATE",
    entity_type: "marketing",
    entity_id: data.id,
    new_data: { ...data, sales_ids: parsed.data.sales_ids || [], lead_sources: leadSources },
  });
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

  const supabase = await createServerSupabase();
  const updatePayload: Record<string, unknown> = {
    name: parsed.data.name,
    email: parsed.data.email || null,
    regional_id: parsed.data.regional_id,
  };
  if (typeof parsed.data.is_acoid_manager === "boolean") {
    updatePayload.is_acoid_manager = parsed.data.is_acoid_manager;
  }
  if (Array.isArray(parsed.data.lead_sources)) {
    updatePayload.lead_sources = normalizeLeadSources(parsed.data.lead_sources);
  }

  const { data, error } = await supabase
    .from("marketing")
    .update(updatePayload)
    .eq("id", id)
    .select()
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  if (Array.isArray(parsed.data.sales_ids)) {
    const syncErr = await syncAssignedSales(id, parsed.data.sales_ids);
    if (syncErr) return NextResponse.json({ error: syncErr.message }, { status: 500 });
  }

  await logAudit({
    actor: profile!,
    action: "UPDATE",
    entity_type: "marketing",
    entity_id: id,
    new_data: { ...data, sales_ids: parsed.data.sales_ids, lead_sources: updatePayload.lead_sources },
  });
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

  const db = await getAdminDb();
  await db.from("marketing_sales").delete().eq("marketing_id", id);
  await db.from("sales").update({ marketing_id: null }).eq("marketing_id", id);

  const supabase = await createServerSupabase();
  const { error } = await supabase.from("marketing").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await logAudit({ actor: profile!, action: "DELETE", entity_type: "marketing", entity_id: id });
  return NextResponse.json({ deleted: true });
}
