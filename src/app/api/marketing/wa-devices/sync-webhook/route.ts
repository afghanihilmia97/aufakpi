import { NextResponse } from "next/server";
import { createServerSupabase } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
import { getSessionProfile } from "@/lib/auth-server";
import {
  WA_MARKETING_ROLES,
  canAccessSalesForWa,
  fonnteUpdateDevice,
  getWaWebhookSecret,
  getWaWebhookUrl,
  mapFonnteError,
  normalizeIndonesianPhone,
} from "@/lib/fonnte-server";

export async function POST(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!WA_MARKETING_ROLES.includes(profile.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const deviceId = String(body.device_id || "").trim();
  if (!deviceId) {
    return NextResponse.json({ error: "device_id wajib diisi." }, { status: 400 });
  }

  const supabase = await createServerSupabase();
  const { data: device, error: fetchErr } = await supabase
    .from("whatsapp_devices")
    .select("id, sales_id, label, phone_number_id, display_phone, device_token")
    .eq("id", deviceId)
    .maybeSingle();

  if (fetchErr) return NextResponse.json({ error: fetchErr.message }, { status: 500 });
  if (!device) return NextResponse.json({ error: "Perangkat tidak ditemukan." }, { status: 404 });

  const allowed = await canAccessSalesForWa(supabase, profile, device.sales_id);
  if (!allowed) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  if (!device.device_token) {
    return NextResponse.json(
      { error: "Perangkat ini belum memiliki Device Token Fonnte." },
      { status: 400 }
    );
  }

  const normalizedPhone = normalizeIndonesianPhone(device.phone_number_id || device.display_phone);
  const webhookUrl = getWaWebhookUrl(true);

  const updateRes = await fonnteUpdateDevice({
    deviceToken: device.device_token,
    name: device.label || `WA ${normalizedPhone}`,
    device: normalizedPhone,
    webhook: webhookUrl,
    countryCode: "62",
  });

  const isSuccess = updateRes.data.status === true || updateRes.data.status === "true";
  if (!isSuccess) {
    const reason = typeof updateRes.data.reason === "string" ? updateRes.data.reason : undefined;
    return NextResponse.json(
      {
        error: mapFonnteError(reason, "Gagal menyinkronkan webhook ke Fonnte."),
        fonnteResponse: updateRes.data,
      },
      { status: 400 }
    );
  }

  const syncedAt = new Date().toISOString();
  await supabase
    .from("whatsapp_devices")
    .update({ webhook_synced_at: syncedAt })
    .eq("id", device.id);

  const fonnteDetail =
    typeof updateRes.data.detail === "string"
      ? updateRes.data.detail
      : typeof updateRes.data.reason === "string"
        ? updateRes.data.reason
        : "status: true";

  return NextResponse.json({
    status: true,
    syncedAt,
    webhookUrlPreview: getWaWebhookUrl(false),
    hasWebhookToken: Boolean(getWaWebhookSecret()),
    fonnteResponse: updateRes.data,
    fonnteDetail,
  });
}
