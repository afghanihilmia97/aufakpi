import { NextResponse } from "next/server";
import { createServerSupabase } from "@/lib/supabase/server";
import { getSessionProfile } from "@/lib/auth-server";

const ALLOWED_PROVIDERS = ["WAHA", "EVOLUTION_API", "FONNTE", "WABLAS", "BAILEYS_CUSTOM"];

export async function POST(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!["ADMIN", "MANAGER_MARKETING"].includes(profile.role)) {
    return NextResponse.json({ error: "Hanya Admin & Manager Marketing yang dapat menghubungkan nomor WA." }, { status: 403 });
  }

  const body = await request.json();
  const sessionKey = String(body.session_name || body.phone_number_id || "").trim();
  const displayPhone = String(body.display_phone || "").trim();
  const provider = ALLOWED_PROVIDERS.includes(String(body.provider || "").toUpperCase())
    ? String(body.provider).toUpperCase()
    : "WAHA";

  if (!body.sales_id || !sessionKey || !displayPhone) {
    return NextResponse.json({ error: "Sales, Session/Device ID, dan No. WA Sales wajib diisi." }, { status: 400 });
  }

  const supabase = await createServerSupabase();
  const { data, error } = await supabase
    .from("whatsapp_devices")
    .insert({
      sales_id: body.sales_id,
      phone_number_id: sessionKey,
      display_phone: displayPhone,
      label: body.label || `WA Non-Official (${provider})`,
      provider,
      is_active: true,
    })
    .select("id, sales_id, phone_number_id, display_phone, label, provider, is_active, created_at, connection_status, fonnte_package, fonnte_quota, fonnte_expired, fonnte_messages, webhook_synced_at, last_status_checked_at, sales:sales_id(id, name, regional_id)")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ data }, { status: 201 });
}

export async function DELETE(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!["ADMIN", "MANAGER_MARKETING"].includes(profile.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  if (!id) return NextResponse.json({ error: "ID wajib diisi" }, { status: 400 });

  const supabase = await createServerSupabase();
  const { error } = await supabase.from("whatsapp_devices").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ deleted: true });
}
