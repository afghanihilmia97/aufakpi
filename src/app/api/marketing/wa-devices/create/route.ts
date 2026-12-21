import { NextResponse } from "next/server";
import { createServerSupabase } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
import { getSessionProfile } from "@/lib/auth-server";
import {
  WA_MARKETING_ROLES,
  canAccessSalesForWa,
  fonnteAddDevice,
  fonnteUpdateDevice,
  getWaWebhookUrl,
  hasFonnteAccountToken,
  mapFonnteError,
  normalizeIndonesianPhone,
  sanitizeDeviceRow,
} from "@/lib/fonnte-server";

export async function POST(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!WA_MARKETING_ROLES.includes(profile.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  let salesId = String(body.sales_id || "").trim();
  const salesName = String(body.sales_name || "").trim();
  const deviceName = String(body.device_name || "").trim();
  const rawPhone = String(body.phone || "").trim();
  const existingToken = String(body.existing_token || "").trim();

  if (deviceName.length < 2 || deviceName.length > 30) {
    return NextResponse.json(
      { error: "Nama device harus terdiri dari 2 hingga 30 karakter." },
      { status: 400 }
    );
  }

  const normalizedPhone = normalizeIndonesianPhone(rawPhone);
  if (normalizedPhone.length < 8 || normalizedPhone.length > 15) {
    return NextResponse.json(
      { error: "Nomor WhatsApp tidak valid. Masukkan 8 hingga 15 digit (contoh: 081234567890 atau 6281234567890)." },
      { status: 400 }
    );
  }

  const supabase = await createServerSupabase();

  if (!salesId && salesName) {
    const { data: matchedSales } = await supabase
      .from("sales")
      .select("id")
      .ilike("name", salesName)
      .limit(1)
      .maybeSingle();
    if (matchedSales?.id) salesId = matchedSales.id;
  }

  if (!salesId) {
    return NextResponse.json({ error: "Sales wajib dipilih." }, { status: 400 });
  }

  const allowed = await canAccessSalesForWa(supabase, profile, salesId);
  if (!allowed) {
    return NextResponse.json(
      { error: "Anda tidak memiliki izin untuk menghubungkan perangkat pada sales ini." },
      { status: 403 }
    );
  }

  let deviceToken = existingToken;

  if (!deviceToken) {
    if (!hasFonnteAccountToken()) {
      return NextResponse.json(
        {
          error:
            "FONNTE_ACCOUNT_TOKEN belum dikonfigurasi di server. Tambahkan di Environment Variables Vercel atau gunakan opsi 'Sudah punya Device Token Fonnte?'.",
          missingAccountToken: true,
        },
        { status: 503 }
      );
    }

    const addRes = await fonnteAddDevice({
      name: deviceName,
      device: normalizedPhone,
      autoread: false,
    });

    const isSuccess = addRes.data.status === true || addRes.data.status === "true";
    const tokenFromFonnte = typeof addRes.data.token === "string" ? addRes.data.token.trim() : "";

    if (!isSuccess || !tokenFromFonnte) {
      const reason = typeof addRes.data.reason === "string" ? addRes.data.reason : undefined;
      return NextResponse.json(
        { error: mapFonnteError(reason, "Gagal membuat perangkat baru di Fonnte.") },
        { status: 400 }
      );
    }

    deviceToken = tokenFromFonnte;
  }

  // Otomatis pasang webhook URL produksi ke Fonnte
  const webhookUrl = getWaWebhookUrl(true);
  let webhookSynced = false;
  let webhookWarning: string | null = null;

  try {
    const updateRes = await fonnteUpdateDevice({
      deviceToken,
      name: deviceName,
      device: normalizedPhone,
      webhook: webhookUrl,
      countryCode: "62",
    });
    if (updateRes.data.status === true || updateRes.data.status === "true") {
      webhookSynced = true;
    } else {
      const reason = typeof updateRes.data.reason === "string" ? updateRes.data.reason : "";
      webhookWarning = mapFonnteError(reason, "Perangkat dibuat, namun sinkronisasi webhook perlu diulang.");
    }
  } catch {
    webhookWarning = "Perangkat dibuat, namun gagal menghubungi endpoint update-device Fonnte.";
  }

  const nowIso = new Date().toISOString();
  const displayPhone = `+${normalizedPhone}`;

  const { data: inserted, error: insertErr } = await supabase
    .from("whatsapp_devices")
    .insert({
      sales_id: salesId,
      phone_number_id: normalizedPhone,
      display_phone: displayPhone,
      label: deviceName,
      provider: "FONNTE",
      is_active: true,
      device_token: deviceToken,
      connection_status: "disconnected",
      webhook_synced_at: webhookSynced ? nowIso : null,
    })
    .select(
      "id, sales_id, phone_number_id, display_phone, label, provider, is_active, created_at, device_token, connection_status, fonnte_package, fonnte_quota, fonnte_expired, fonnte_messages, webhook_synced_at, last_status_checked_at, sales:sales_id(id, name, regional_id)"
    )
    .single();

  if (insertErr) {
    return NextResponse.json({ error: insertErr.message }, { status: 500 });
  }

  return NextResponse.json(
    {
      device: sanitizeDeviceRow(inserted as unknown as Record<string, unknown>),
      webhookSynced,
      webhookWarning,
    },
    { status: 201 }
  );
}
