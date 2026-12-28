import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { createServerSupabase } from "@/lib/supabase/server";
import { getSessionProfile } from "@/lib/auth-server";
import { getMarketingAllowedSalesIds } from "@/lib/marketing-access";

export const dynamic = "force-dynamic";

const INBOX_ROLES = ["ADMIN", "MANAGER_SALES", "MANAGER_MARKETING", "MARKETING", "SALES"];
const AUDIT_ROLES = ["ADMIN", "MANAGER_SALES", "MANAGER_MARKETING", "MARKETING"];
const RESTORE_ROLES = ["ADMIN", "MANAGER_SALES", "MANAGER_MARKETING"];

function getAdminSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );
}

function normPhone(p: string | null | undefined) {
  let d = String(p || "").replace(/\D/g, "");
  if (d.startsWith("0")) d = "62" + d.slice(1);
  return d;
}

export async function GET(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!INBOX_ROLES.includes(profile.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const contactId = searchParams.get("contactId");
  const salesId = searchParams.get("salesId");

  const sessionSupabase = await createServerSupabase();
  const admin = getAdminSupabase();

  const isSalesOnly = profile.role === "SALES";
  const canViewDeleteLogs = AUDIT_ROLES.includes(profile.role);
  const canRestoreDeleted = RESTORE_ROLES.includes(profile.role);

  let allowedSalesIds: string[] | null = null;
  if (profile.role === "MARKETING") {
    allowedSalesIds = await getMarketingAllowedSalesIds(sessionSupabase, profile.marketing_id);
    if (allowedSalesIds.length === 0) {
      return NextResponse.json({
        contacts: [],
        devices: [],
        sales: [],
        viewerRole: profile.role,
        canViewDeleteLogs,
        canRestoreDeleted,
        deleteLogsCount: 0,
      });
    }
  } else if (isSalesOnly) {
    if (!profile.sales_id) {
      return NextResponse.json({
        contacts: [],
        devices: [],
        sales: [],
        viewerRole: profile.role,
        canViewDeleteLogs: false,
        canRestoreDeleted: false,
        deleteLogsCount: 0,
      });
    }
    allowedSalesIds = [profile.sales_id];
  }

  if (contactId) {
    let msgQuery = admin
      .from("whatsapp_messages")
      .select(
        "id, contact_id, sales_id, wa_message_id, direction, sender_name, body, sent_at, is_deleted, deleted_at, deleted_by_id, deleted_by_name, deleted_by_role, deleted_source, delete_reason"
      )
      .eq("contact_id", contactId)
      .order("sent_at", { ascending: true });
    if (allowedSalesIds) msgQuery = msgQuery.in("sales_id", allowedSalesIds);
    // Role SALES tidak melihat pesan yang sudah soft-deleted
    if (isSalesOnly) msgQuery = msgQuery.eq("is_deleted", false);

    const { data: messages, error } = await msgQuery;
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ messages: messages || [] });
  }

  let q = admin
    .from("whatsapp_contacts")
    .select(
      "id, sales_id, phone_number, contact_name, interest, lead_status, non_lead_tag, custom_label, needs_reply, last_message, last_message_at, created_at, is_deleted, deleted_at, deleted_by_name, deleted_by_role, delete_reason, sales:sales_id(id, name, regional_id)"
    )
    .order("last_message_at", { ascending: false });

  if (isSalesOnly) {
    q = q.eq("is_deleted", false);
  }
  if (allowedSalesIds) {
    q = q.in("sales_id", allowedSalesIds);
  } else if (salesId && salesId !== "ALL") {
    q = q.eq("sales_id", salesId);
  }

  let salesQuery = admin
    .from("sales")
    .select("id, name, regional_id")
    .eq("is_active", true)
    .order("name");
  if (allowedSalesIds) salesQuery = salesQuery.in("id", allowedSalesIds);

  let devicesQuery = admin
    .from("whatsapp_devices")
    .select(
      "id, sales_id, phone_number_id, display_phone, label, provider, is_active, created_at, connection_status, fonnte_package, fonnte_quota, fonnte_expired, fonnte_messages, webhook_synced_at, last_status_checked_at, sales:sales_id(id, name, regional_id)"
    )
    .order("created_at", { ascending: false });
  if (allowedSalesIds) devicesQuery = devicesQuery.in("sales_id", allowedSalesIds);

  const deleteCountPromise = canViewDeleteLogs
    ? admin
        .from("wa_chat_delete_logs")
        .select("id", { count: "exact", head: true })
    : Promise.resolve({ count: 0, error: null });

  const [contactsRes, devicesRes, salesRes, deleteCountRes] = await Promise.all([
    q,
    devicesQuery,
    salesQuery,
    deleteCountPromise,
  ]);

  const warning = contactsRes.error?.message || devicesRes.error?.message || null;
  const rawContacts = contactsRes.data || [];

  const pipeSet = new Set<string>();
  const uniqueContactSales = Array.from(new Set(rawContacts.map((c) => c.sales_id).filter(Boolean)));
  if (uniqueContactSales.length > 0) {
    let from = 0;
    const PAGE = 1000;
    while (from < 20000) {
      const { data: pRows, error: pErr } = await admin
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
    viewerRole: profile.role,
    canViewDeleteLogs,
    canRestoreDeleted,
    deleteLogsCount: canViewDeleteLogs ? Number(deleteCountRes.count || 0) : 0,
  });
}

export async function PATCH(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!AUDIT_ROLES.includes(profile.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await request.json();
  if (!body.id) return NextResponse.json({ error: "ID kontak wajib diisi" }, { status: 400 });

  const sessionSupabase = await createServerSupabase();
  const admin = getAdminSupabase();

  if (profile.role === "MARKETING") {
    if (!profile.marketing_id) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    const [{ data: mySales }, { data: targetContact }] = await Promise.all([
      sessionSupabase.from("sales").select("id").eq("marketing_id", profile.marketing_id),
      admin.from("whatsapp_contacts").select("sales_id").eq("id", body.id).maybeSingle(),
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

  const { data, error } = await admin
    .from("whatsapp_contacts")
    .update(updates)
    .eq("id", body.id)
    .select()
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ data });
}

// Soft-Delete Pesan / Percakapan WA (DILARANG Hard Delete) + Insert Audit Log ke wa_chat_delete_logs
export async function DELETE(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!INBOX_ROLES.includes(profile.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = (await request.json().catch(() => ({}))) as {
    scope?: "MESSAGE" | "CONTACT";
    messageId?: string;
    contactId?: string;
    reason?: string;
  };

  const scope = body.scope === "CONTACT" ? "CONTACT" : "MESSAGE";
  const reason = String(body.reason || "").trim().slice(0, 500) || null;
  const nowIso = new Date().toISOString();

  const sessionSupabase = await createServerSupabase();
  const admin = getAdminSupabase();

  let allowedSalesIds: Set<string> | null = null;
  if (profile.role === "MARKETING") {
    const ids = await getMarketingAllowedSalesIds(sessionSupabase, profile.marketing_id);
    allowedSalesIds = new Set(ids);
  } else if (profile.role === "SALES") {
    allowedSalesIds = profile.sales_id ? new Set([profile.sales_id]) : new Set();
  }

  const deletedByName = profile.full_name || profile.email || "User";
  const deletedByRole = profile.role;

  if (scope === "MESSAGE") {
    const messageId = String(body.messageId || "").trim();
    if (!messageId) {
      return NextResponse.json({ error: "messageId wajib diisi." }, { status: 400 });
    }

    const { data: msg, error: msgErr } = await admin
      .from("whatsapp_messages")
      .select("id, contact_id, sales_id, direction, sender_name, body, sent_at, is_deleted")
      .eq("id", messageId)
      .maybeSingle();

    if (msgErr) return NextResponse.json({ error: msgErr.message }, { status: 500 });
    if (!msg) return NextResponse.json({ error: "Pesan tidak ditemukan." }, { status: 404 });
    if (allowedSalesIds && !allowedSalesIds.has(msg.sales_id)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    if (msg.is_deleted) {
      return NextResponse.json({ status: true, alreadyDeleted: true });
    }

    const [{ data: contact }, { data: device }] = await Promise.all([
      admin
        .from("whatsapp_contacts")
        .select("id, contact_name, phone_number")
        .eq("id", msg.contact_id)
        .maybeSingle(),
      admin
        .from("whatsapp_devices")
        .select("label, display_phone, sales:sales_id(name)")
        .eq("sales_id", msg.sales_id)
        .eq("is_active", true)
        .limit(1)
        .maybeSingle(),
    ]);

    const { error: updErr } = await admin
      .from("whatsapp_messages")
      .update({
        is_deleted: true,
        deleted_at: nowIso,
        deleted_by_id: profile.id,
        deleted_by_name: deletedByName,
        deleted_by_role: deletedByRole,
        deleted_source: "WEB_APP",
        delete_reason: reason,
      })
      .eq("id", msg.id);

    if (updErr) return NextResponse.json({ error: updErr.message }, { status: 500 });

    const salesRel = device?.sales as unknown as { name?: string } | { name?: string }[] | null;
    const salesObj = Array.isArray(salesRel) ? salesRel[0] : salesRel;
    const deviceName = device?.label || salesObj?.name || "WA Sales";

    const { error: logErr } = await admin.from("wa_chat_delete_logs").insert({
      delete_scope: "MESSAGE",
      message_id: msg.id,
      contact_id: msg.contact_id,
      device_name: deviceName,
      device_phone: device?.display_phone || null,
      contact_name: contact?.contact_name || null,
      contact_phone: contact?.phone_number || null,
      original_sender: msg.sender_name || (msg.direction === "OUTBOUND" ? "Sales" : contact?.contact_name || "Pelanggan"),
      original_message: msg.body,
      original_sent_at: msg.sent_at,
      deleted_by_id: profile.id,
      deleted_by_name: deletedByName,
      deleted_by_role: deletedByRole,
      deleted_source: "WEB_APP",
      delete_reason: reason,
      deleted_at: nowIso,
    });

    if (logErr) {
      console.error("[WA Soft-Delete] Gagal insert wa_chat_delete_logs:", logErr);
    }

    return NextResponse.json({ status: true, scope: "MESSAGE", messageId: msg.id });
  }

  // scope === "CONTACT" (Soft-Delete Percakapan / Kontak)
  const contactId = String(body.contactId || "").trim();
  if (!contactId) {
    return NextResponse.json({ error: "contactId wajib diisi." }, { status: 400 });
  }

  const { data: contact, error: cErr } = await admin
    .from("whatsapp_contacts")
    .select("id, sales_id, contact_name, phone_number, last_message, last_message_at, is_deleted")
    .eq("id", contactId)
    .maybeSingle();

  if (cErr) return NextResponse.json({ error: cErr.message }, { status: 500 });
  if (!contact) return NextResponse.json({ error: "Percakapan tidak ditemukan." }, { status: 404 });
  if (allowedSalesIds && !allowedSalesIds.has(contact.sales_id)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { data: device } = await admin
    .from("whatsapp_devices")
    .select("label, display_phone, sales:sales_id(name)")
    .eq("sales_id", contact.sales_id)
    .eq("is_active", true)
    .limit(1)
    .maybeSingle();

  const { error: updContactErr } = await admin
    .from("whatsapp_contacts")
    .update({
      is_deleted: true,
      deleted_at: nowIso,
      deleted_by_id: profile.id,
      deleted_by_name: deletedByName,
      deleted_by_role: deletedByRole,
      deleted_source: "WEB_APP",
      delete_reason: reason,
    })
    .eq("id", contact.id);

  if (updContactErr) {
    return NextResponse.json({ error: updContactErr.message }, { status: 500 });
  }

  const salesRel = device?.sales as unknown as { name?: string } | { name?: string }[] | null;
  const salesObj = Array.isArray(salesRel) ? salesRel[0] : salesRel;
  const deviceName = device?.label || salesObj?.name || "WA Sales";

  const { error: logErr } = await admin.from("wa_chat_delete_logs").insert({
    delete_scope: "CONTACT",
    message_id: null,
    contact_id: contact.id,
    device_name: deviceName,
    device_phone: device?.display_phone || null,
    contact_name: contact.contact_name,
    contact_phone: contact.phone_number,
    original_sender: contact.contact_name,
    original_message: contact.last_message || "[Seluruh Percakapan Kontak]",
    original_sent_at: contact.last_message_at,
    deleted_by_id: profile.id,
    deleted_by_name: deletedByName,
    deleted_by_role: deletedByRole,
    deleted_source: "WEB_APP",
    delete_reason: reason,
    deleted_at: nowIso,
  });

  if (logErr) {
    console.error("[WA Soft-Delete] Gagal insert wa_chat_delete_logs (contact):", logErr);
  }

  return NextResponse.json({ status: true, scope: "CONTACT", contactId: contact.id });
}
