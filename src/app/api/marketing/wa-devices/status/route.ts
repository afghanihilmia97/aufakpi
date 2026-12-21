import { NextResponse } from "next/server";
import { createServerSupabase } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
import { getSessionProfile } from "@/lib/auth-server";
import {
  WA_MARKETING_ROLES,
  canAccessSalesForWa,
  fonnteGetDeviceStatus,
  mapFonnteError,
  sanitizeDeviceRow,
} from "@/lib/fonnte-server";

export async function GET(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!WA_MARKETING_ROLES.includes(profile.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const deviceId = String(searchParams.get("device_id") || "").trim();
  if (!deviceId) {
    return NextResponse.json({ error: "Parameter device_id wajib diisi." }, { status: 400 });
  }

  const supabase = await createServerSupabase();
  const { data: device, error: fetchErr } = await supabase
    .from("whatsapp_devices")
    .select("id, sales_id, device_token")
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

  const statusRes = await fonnteGetDeviceStatus(device.device_token);
  const data = statusRes.data;
  const isSuccess = data.status === true || data.status === "true";

  if (!isSuccess) {
    const reason = typeof data.reason === "string" ? data.reason : undefined;
    return NextResponse.json(
      { error: mapFonnteError(reason, "Gagal mengecek status perangkat dari Fonnte.") },
      { status: 400 }
    );
  }

  const rawDeviceStatus = String(data.device_status || "disconnect").toLowerCase();
  const normalizedConn = rawDeviceStatus === "connect" ? "connected" : "disconnected";
  const pkg = data.package !== undefined && data.package !== null ? String(data.package) : null;
  const quota = data.quota !== undefined && data.quota !== null ? String(data.quota) : null;
  const expired = data.expired !== undefined && data.expired !== null ? String(data.expired) : null;
  const messagesNum =
    data.messages !== undefined && data.messages !== null && !Number.isNaN(Number(data.messages))
      ? Number(data.messages)
      : null;

  const { data: updated } = await supabase
    .from("whatsapp_devices")
    .update({
      connection_status: normalizedConn,
      fonnte_package: pkg,
      fonnte_quota: quota,
      fonnte_expired: expired,
      fonnte_messages: messagesNum,
      last_status_checked_at: new Date().toISOString(),
    })
    .eq("id", device.id)
    .select(
      "id, sales_id, phone_number_id, display_phone, label, provider, is_active, created_at, device_token, connection_status, fonnte_package, fonnte_quota, fonnte_expired, fonnte_messages, webhook_synced_at, last_status_checked_at, sales:sales_id(id, name, regional_id)"
    )
    .maybeSingle();

  return NextResponse.json(
    {
      status: true,
      device_status: rawDeviceStatus === "connect" ? "connect" : "disconnect",
      package: pkg,
      quota,
      expired,
      messages: messagesNum,
      device: sanitizeDeviceRow((updated || null) as unknown as Record<string, unknown> | null),
    },
    { headers: { "Cache-Control": "no-store, no-cache, must-revalidate" } }
  );
}
