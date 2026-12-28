import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { createServerSupabase } from "@/lib/supabase/server";
import { getSessionProfile } from "@/lib/auth-server";
import { getMarketingAllowedSalesIds } from "@/lib/marketing-access";

export const dynamic = "force-dynamic";

const AUDIT_ROLES = ["ADMIN", "MANAGER_SALES", "MANAGER_MARKETING", "MARKETING"];
const RESTORE_ROLES = ["ADMIN", "MANAGER_SALES", "MANAGER_MARKETING"];

function getAdminSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );
}

export async function GET(request: NextRequest) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!AUDIT_ROLES.includes(profile.role)) {
    return NextResponse.json(
      { error: "Forbidden: Anda tidak memiliki akses ke Riwayat Chat Dihapus." },
      { status: 403 }
    );
  }

  const { searchParams } = new URL(request.url);
  const deviceFilter = (searchParams.get("device") || "ALL").trim();
  const fromDate = (searchParams.get("from") || "").trim();
  const toDate = (searchParams.get("to") || "").trim();
  const q = (searchParams.get("q") || "").trim().toLowerCase();

  const admin = getAdminSupabase();

  let allowedContactIds: Set<string> | null = null;
  if (profile.role === "MARKETING") {
    const sessionSupabase = await createServerSupabase();
    const salesIds = await getMarketingAllowedSalesIds(sessionSupabase, profile.marketing_id);
    if (salesIds.length === 0) {
      return NextResponse.json({ logs: [], total: 0, devices: [] });
    }
    const { data: allowedContacts } = await admin
      .from("whatsapp_contacts")
      .select("id")
      .in("sales_id", salesIds);
    allowedContactIds = new Set((allowedContacts || []).map((c) => String(c.id)));
  }

  let query = admin
    .from("wa_chat_delete_logs")
    .select(
      "id, delete_scope, message_id, contact_id, device_name, device_phone, contact_name, contact_phone, original_sender, original_message, original_sent_at, deleted_by_id, deleted_by_name, deleted_by_role, deleted_source, delete_reason, deleted_at"
    )
    .order("deleted_at", { ascending: false })
    .limit(500);

  if (fromDate) {
    query = query.gte("deleted_at", `${fromDate}T00:00:00+07:00`);
  }
  if (toDate) {
    query = query.lte("deleted_at", `${toDate}T23:59:59+07:00`);
  }

  const { data: rows, error } = await query;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  let filtered = rows || [];

  if (allowedContactIds) {
    filtered = filtered.filter((r) => !r.contact_id || allowedContactIds!.has(String(r.contact_id)));
  }

  const deviceOptions = Array.from(
    new Set(
      filtered
        .map((r) => {
          const label = [r.device_name, r.device_phone].filter(Boolean).join(" - ");
          return label || null;
        })
        .filter((v): v is string => Boolean(v))
    )
  ).sort();

  if (deviceFilter && deviceFilter !== "ALL") {
    filtered = filtered.filter((r) => {
      const label = [r.device_name, r.device_phone].filter(Boolean).join(" - ");
      return label === deviceFilter || r.device_phone === deviceFilter || r.device_name === deviceFilter;
    });
  }

  if (q) {
    filtered = filtered.filter((r) =>
      [
        r.contact_name,
        r.contact_phone,
        r.original_message,
        r.original_sender,
        r.deleted_by_name,
        r.deleted_by_role,
        r.device_name,
        r.device_phone,
        r.delete_reason,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(q)
    );
  }

  // Cek status is_deleted terkini agar tombol Pulihkan (Restore) hanya muncul untuk item yang masih terhapus
  const msgIds = filtered.map((r) => r.message_id).filter((id): id is string => Boolean(id));
  const contactIds = filtered
    .filter((r) => r.delete_scope === "CONTACT" && r.contact_id)
    .map((r) => String(r.contact_id));

  const [msgStates, contactStates] = await Promise.all([
    msgIds.length > 0
      ? admin.from("whatsapp_messages").select("id, is_deleted").in("id", msgIds)
      : Promise.resolve({ data: [] as { id: string; is_deleted: boolean }[] }),
    contactIds.length > 0
      ? admin.from("whatsapp_contacts").select("id, is_deleted").in("id", contactIds)
      : Promise.resolve({ data: [] as { id: string; is_deleted: boolean }[] }),
  ]);

  const msgDeletedMap = new Map((msgStates.data || []).map((m) => [String(m.id), Boolean(m.is_deleted)]));
  const contactDeletedMap = new Map(
    (contactStates.data || []).map((c) => [String(c.id), Boolean(c.is_deleted)])
  );

  const enriched = filtered.map((r) => {
    const isStillDeleted =
      r.delete_scope === "CONTACT"
        ? r.contact_id
          ? contactDeletedMap.get(String(r.contact_id)) ?? false
          : false
        : r.message_id
          ? msgDeletedMap.get(String(r.message_id)) ?? false
          : false;
    return {
      ...r,
      is_still_deleted: isStillDeleted,
    };
  });

  return NextResponse.json(
    {
      logs: enriched,
      total: enriched.length,
      devices: deviceOptions,
      canRestore: RESTORE_ROLES.includes(profile.role),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

// Pulihkan (Restore) pesan atau percakapan yang terhapus (khusus ADMIN, MANAGER_SALES, MANAGER_MARKETING)
export async function POST(request: NextRequest) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!RESTORE_ROLES.includes(profile.role)) {
    return NextResponse.json(
      { error: "Forbidden: Hanya Admin, Manager Sales, dan Manager Marketing yang dapat memulihkan chat." },
      { status: 403 }
    );
  }

  const body = (await request.json().catch(() => ({}))) as {
    scope?: "MESSAGE" | "CONTACT";
    messageId?: string | null;
    contactId?: string | null;
  };

  const scope = body.scope === "CONTACT" ? "CONTACT" : "MESSAGE";
  const admin = getAdminSupabase();

  const clearFields = {
    is_deleted: false,
    deleted_at: null,
    deleted_by_id: null,
    deleted_by_name: null,
    deleted_by_role: null,
    deleted_source: null,
    delete_reason: null,
  };

  if (scope === "MESSAGE") {
    const messageId = String(body.messageId || "").trim();
    if (!messageId) {
      return NextResponse.json({ error: "messageId wajib diisi." }, { status: 400 });
    }
    const { error } = await admin
      .from("whatsapp_messages")
      .update(clearFields)
      .eq("id", messageId);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ status: true, restored: true, scope: "MESSAGE", messageId });
  }

  const contactId = String(body.contactId || "").trim();
  if (!contactId) {
    return NextResponse.json({ error: "contactId wajib diisi." }, { status: 400 });
  }
  const { error } = await admin
    .from("whatsapp_contacts")
    .update(clearFields)
    .eq("id", contactId);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ status: true, restored: true, scope: "CONTACT", contactId });
}
