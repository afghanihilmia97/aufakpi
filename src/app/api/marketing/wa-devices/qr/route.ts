import { NextResponse } from "next/server";
import { createServerSupabase } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
import { getSessionProfile } from "@/lib/auth-server";
import {
  WA_MARKETING_ROLES,
  canAccessSalesForWa,
  fonnteRequestQr,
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
  const type = body.type === "code" ? "code" : "qr";
  const rawWhatsapp = String(body.whatsapp || "").trim();

  if (!deviceId) {
    return NextResponse.json({ error: "device_id wajib diisi." }, { status: 400 });
  }

  const supabase = await createServerSupabase();
  const { data: device, error: fetchErr } = await supabase
    .from("whatsapp_devices")
    .select("id, sales_id, phone_number_id, display_phone, device_token")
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

  const whatsappNum =
    type === "code"
      ? normalizeIndonesianPhone(rawWhatsapp || device.phone_number_id || device.display_phone)
      : undefined;

  if (type === "code" && (!whatsappNum || whatsappNum.length < 8)) {
    return NextResponse.json(
      { error: "Nomor WhatsApp format 628xxx wajib diisi untuk Kode Pairing." },
      { status: 400 }
    );
  }

  const qrRes = await fonnteRequestQr({
    deviceToken: device.device_token,
    type,
    whatsapp: whatsappNum,
  });

  const reason = typeof qrRes.data.reason === "string" ? qrRes.data.reason : "";
  if (reason.toLowerCase().includes("already connect")) {
    await supabase
      .from("whatsapp_devices")
      .update({
        connection_status: "connected",
        last_status_checked_at: new Date().toISOString(),
      })
      .eq("id", device.id);

    return NextResponse.json({ status: true, alreadyConnected: true });
  }

  const isSuccess = qrRes.data.status === true || qrRes.data.status === "true";

  if (isSuccess && type === "code" && qrRes.data.code) {
    return NextResponse.json({
      status: true,
      pairingCode: String(qrRes.data.code),
    });
  }

  if (isSuccess && qrRes.data.url) {
    return NextResponse.json({
      status: true,
      qrBase64: String(qrRes.data.url),
    });
  }

  return NextResponse.json(
    {
      status: false,
      error: mapFonnteError(
        reason,
        type === "code"
          ? "Gagal meminta Kode Pairing dari Fonnte."
          : "Gagal memuat QR Code dari Fonnte."
      ),
    },
    { status: 400 }
  );
}
