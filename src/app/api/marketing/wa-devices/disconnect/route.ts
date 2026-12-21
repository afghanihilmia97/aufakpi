import { NextResponse } from "next/server";
import { createServerSupabase } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
import { getSessionProfile } from "@/lib/auth-server";
import {
  WA_MARKETING_ROLES,
  canAccessSalesForWa,
  fonnteDisconnectDevice,
  mapFonnteError,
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

  const res = await fonnteDisconnectDevice(device.device_token);
  const isSuccess = res.data.status === true || res.data.status === "true";
  const reason = typeof res.data.reason === "string" ? res.data.reason : "";

  if (!isSuccess && !reason.toLowerCase().includes("disconnect")) {
    return NextResponse.json(
      { error: mapFonnteError(reason, "Gagal memutuskan koneksi perangkat di Fonnte.") },
      { status: 400 }
    );
  }

  await supabase
    .from("whatsapp_devices")
    .update({
      connection_status: "disconnected",
      last_status_checked_at: new Date().toISOString(),
    })
    .eq("id", device.id);

  return NextResponse.json({ status: true, disconnected: true });
}
