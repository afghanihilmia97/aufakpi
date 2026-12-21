import { NextResponse } from "next/server";
import { createServerSupabase } from "@/lib/supabase/server";
import { getSessionProfile } from "@/lib/auth-server";
import { getMarketingAllowedSalesIds } from "@/lib/marketing-access";

function normPhone(p: string | null | undefined) {
  let d = String(p || "").replace(/\D/g, "");
  if (d.startsWith("0")) d = "62" + d.slice(1);
  return d;
}

export async function GET(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!["ADMIN", "MANAGER_MARKETING", "MARKETING"].includes(profile.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const contactId = searchParams.get("contactId");
  const salesId = searchParams.get("salesId");

  const supabase = await createServerSupabase();

  let allowedSalesIds: string[] | null = null;
  if (profile.role === "MARKETING") {
    allowedSalesIds = await getMarketingAllowedSalesIds(supabase, profile.marketing_id);
    if (allowedSalesIds.length === 0) return NextResponse.json({ contacts: [], devices: [], sales: [] });
  }

  if (contactId) {
    let msgQuery = supabase
      .from("whatsapp_messages")
      .select("*")
      .eq("contact_id", contactId)
      .order("sent_at", { ascending: true });
    if (allowedSalesIds) msgQuery = msgQuery.in("sales_id", allowedSalesIds);
    const { data: messages, error } = await msgQuery;
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ messages: messages || [] });
  }

  let q = supabase
    .from("whatsapp_contacts")
    .select("*, sales:sales_id(id, name, regional_id)")
    .order("last_message_at", { ascending: false });

  if (allowedSalesIds) {
    q = q.in("sales_id", allowedSalesIds);
  } else if (salesId && salesId !== "ALL") {
    q = q.eq("sales_id", salesId);
  }

  let salesQuery = supabase.from("sales").select("id, name, regional_id").eq("is_active", true).order("name");
  if (allowedSalesIds) salesQuery = salesQuery.in("id", allowedSalesIds);

  const [contactsRes, devicesRes, salesRes] = await Promise.all([
    q,
    supabase
      .from("whatsapp_devices")
      .select("id, sales_id, phone_number_id, display_phone, label, provider, is_active, created_at, connection_status, fonnte_package, fonnte_quota, fonnte_expired, fonnte_messages, webhook_synced_at, last_status_checked_at, sales:sales_id(id, name, regional_id)")
      .order("created_at", { ascending: false }),
    salesQuery,
  ]);

  const warning = contactsRes.error?.message || devicesRes.error?.message || null;
  const rawContacts = contactsRes.data || [];

  // Tarik sales_pipeline hanya untuk sales yang punya kontak WA aktif (paginated, bebas batas 1.000 baris)
  const pipeSet = new Set<string>();
  const uniqueContactSales = Array.from(new Set(rawContacts.map((c) => c.sales_id).filter(Boolean)));
  if (uniqueContactSales.length > 0) {
    let from = 0;
    const PAGE = 1000;
    while (from < 20000) {
      const { data: pRows, error: pErr } = await supabase
        .from("sales_pipeline")
        .select("sales_id, no_wha")
        .in("sales_id", uniqueContactSales)
        .range(from, from + PAGE - 1);
      if (pErr || !pRows || pRows.length === 0) break;
      for (const p of pRows) {
        const tail = normPhone(p.no_wha).slice(-9);
        if (tail.length >= 7) pipeSet.add(`${p.sales_id}::${tail}`);
      }
      if (pRows.length < PAGE) break;
      from += PAGE;
    }
  }

  const contacts = rawContacts.map((c) => ({
    ...c,
    in_pipeline: pipeSet.has(`${c.sales_id}::${normPhone(c.phone_number).slice(-9)}`),
  }));

  return NextResponse.json({
    contacts,
    devices: devicesRes.data || [],
    sales: salesRes.data || [],
    warning,
  });
}

export async function PATCH(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!["ADMIN", "MANAGER_MARKETING", "MARKETING"].includes(profile.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await request.json();
  if (!body.id) return NextResponse.json({ error: "ID kontak wajib diisi" }, { status: 400 });

  const supabase = await createServerSupabase();

  // Cegah IDOR: role MARKETING hanya boleh mengubah kontak milik sales yang dipegangnya
  if (profile.role === "MARKETING") {
    if (!profile.marketing_id) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    const [{ data: mySales }, { data: targetContact }] = await Promise.all([
      supabase.from("sales").select("id").eq("marketing_id", profile.marketing_id),
      supabase.from("whatsapp_contacts").select("sales_id").eq("id", body.id).maybeSingle(),
    ]);
    const allowedIds = new Set((mySales || []).map((s) => s.id));
    if (!targetContact || !allowedIds.has(targetContact.sales_id)) {
      return NextResponse.json({ error: "Anda tidak memiliki akses ke kontak WA sales ini." }, { status: 403 });
    }
  }

  const updates: Record<string, unknown> = {};
  if (body.lead_status !== undefined) updates.lead_status = String(body.lead_status).slice(0, 30);
  if (body.non_lead_tag !== undefined) updates.non_lead_tag = body.non_lead_tag ? String(body.non_lead_tag).slice(0, 60) : null;
  if (body.custom_label !== undefined) updates.custom_label = body.custom_label ? String(body.custom_label).slice(0, 80) : null;
  if (body.interest !== undefined) updates.interest = body.interest ? String(body.interest).slice(0, 500) : null;

  const { data, error } = await supabase
    .from("whatsapp_contacts")
    .update(updates)
    .eq("id", body.id)
    .select()
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ data });
}
