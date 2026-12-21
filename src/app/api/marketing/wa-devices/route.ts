import { NextResponse } from "next/server";
import { createServerSupabase } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
import { getSessionProfile } from "@/lib/auth-server";
import {
  WA_MARKETING_ROLES,
  canAccessSalesForWa,
  getAllowedSalesIdsForWa,
  getWaWebhookUrl,
  hasFonnteAccountToken,
  sanitizeDeviceRow,
} from "@/lib/fonnte-server";

export async function GET() {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!WA_MARKETING_ROLES.includes(profile.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const supabase = await createServerSupabase();
  const allowedSalesIds = await getAllowedSalesIdsForWa(supabase, profile);
  if (allowedSalesIds && allowedSalesIds.length === 0) {
    return NextResponse.json(
      {
        devices: [],
        hasAccountToken: hasFonnteAccountToken(),
        webhookUrlPreview: getWaWebhookUrl(false),
      },
      { headers: { "Cache-Control": "no-store, no-cache, must-revalidate" } }
    );
  }

  let query = supabase
    .from("whatsapp_devices")
    .select(
      "id, sales_id, phone_number_id, display_phone, label, provider, is_active, created_at, device_token, connection_status, fonnte_package, fonnte_quota, fonnte_expired, fonnte_messages, webhook_synced_at, last_status_checked_at, sales:sales_id(id, name, regional_id)"
    )
    .order("created_at", { ascending: false });

  if (allowedSalesIds) {
    query = query.in("sales_id", allowedSalesIds);
  }

  const { data, error } = await query;
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const safeDevices = (data || []).map((row) =>
    sanitizeDeviceRow(row as unknown as Record<string, unknown>)
  );

  return NextResponse.json(
    {
      devices: safeDevices,
      hasAccountToken: hasFonnteAccountToken(),
      webhookUrlPreview: getWaWebhookUrl(false),
    },
    { headers: { "Cache-Control": "no-store, no-cache, must-revalidate" } }
  );
}

export async function DELETE(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!WA_MARKETING_ROLES.includes(profile.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  if (!id) return NextResponse.json({ error: "ID perangkat wajib diisi." }, { status: 400 });

  const supabase = await createServerSupabase();
  const { data: existing, error: fetchErr } = await supabase
    .from("whatsapp_devices")
    .select("id, sales_id")
    .eq("id", id)
    .maybeSingle();

  if (fetchErr) return NextResponse.json({ error: fetchErr.message }, { status: 500 });
  if (!existing) return NextResponse.json({ error: "Perangkat tidak ditemukan." }, { status: 404 });

  const allowed = await canAccessSalesForWa(supabase, profile, existing.sales_id);
  if (!allowed) {
    return NextResponse.json({ error: "Anda tidak memiliki akses untuk menghapus perangkat ini." }, { status: 403 });
  }

  const { error: delErr } = await supabase.from("whatsapp_devices").delete().eq("id", id);
  if (delErr) return NextResponse.json({ error: delErr.message }, { status: 500 });

  return NextResponse.json({ deleted: true });
}
