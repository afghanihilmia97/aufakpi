import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import crypto from "crypto";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

function safeSecretEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function getWebhookSecret(): string {
  return (
    process.env.WHATSAPP_WEBHOOK_SECRET ||
    process.env.WA_WEBHOOK_SECRET ||
    process.env.WHATSAPP_WEBHOOK_TOKEN ||
    ""
  ).trim();
}

function getAdminSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );
}

/** Normalisasi nomor ke digit 62xxx (tanpa +, spasi, atau simbol) untuk pencocokan akurat */
function normalizeDigits62(raw: string): string {
  const cleaned = String(raw || "")
    .replace(/@(s\.whatsapp\.net|c\.us|lid)$/i, "")
    .replace(/\D/g, "");
  if (!cleaned) return "";
  if (cleaned.startsWith("0")) return `62${cleaned.slice(1)}`;
  if (cleaned.startsWith("8")) return `62${cleaned}`;
  return cleaned;
}

/** Format standar penyimpanan nomor kontak: +62xxx */
function normalizePhone(raw: string): string {
  const digits = normalizeDigits62(raw);
  return digits ? `+${digits}` : "";
}

function parseBool(val: unknown): boolean {
  if (typeof val === "boolean") return val;
  if (typeof val === "number") return val !== 0;
  const s = String(val || "").trim().toLowerCase();
  return s === "true" || s === "1" || s === "yes";
}

interface NormalizedIncoming {
  sessionKey: string;
  devicePhone: string;
  customerPhone: string;
  contactName: string;
  direction: "INBOUND" | "OUTBOUND";
  body: string;
  waMessageId: string | null;
  sentAt: string;
}

function parseNonOfficialPayload(body: Record<string, unknown>): NormalizedIncoming | null {
  // 1. WAHA (WhatsApp HTTP API - Docker / VPS)
  if (
    typeof body.event === "string" &&
    (body.event === "message" || body.event === "message.any") &&
    body.payload &&
    typeof body.payload === "object"
  ) {
    const p = body.payload as Record<string, unknown>;
    const fromRaw = String(p.from || "");
    const toRaw = String(p.to || "");
    if (fromRaw.includes("@g.us") || toRaw.includes("@g.us") || fromRaw.includes("status@broadcast")) {
      return null;
    }
    const fromMe = parseBool(p.fromMe);
    const customerRaw = fromMe ? toRaw : fromRaw;
    const customerPhone = normalizePhone(customerRaw);
    if (!customerPhone) return null;
    const rawData = (p._data || {}) as Record<string, unknown>;
    const contactName = String(rawData.notifyName || p.notifyName || customerPhone).trim() || customerPhone;
    const text = String(p.body || (p.hasMedia ? "[Media]" : "")).trim();
    if (!text) return null;
    const ts = p.timestamp ? new Date(Number(p.timestamp) * 1000).toISOString() : new Date().toISOString();
    return {
      sessionKey: String(body.session || "default"),
      devicePhone: normalizePhone(String((body.me as { id?: string } | undefined)?.id || "")),
      customerPhone,
      contactName,
      direction: fromMe ? "OUTBOUND" : "INBOUND",
      body: text,
      waMessageId: p.id ? String(p.id) : null,
      sentAt: ts,
    };
  }

  // 2. Evolution API (Baileys - Docker / VPS)
  if (
    typeof body.event === "string" &&
    body.event.toLowerCase().includes("messages.upsert") &&
    body.data &&
    typeof body.data === "object"
  ) {
    const d = body.data as Record<string, unknown>;
    const key = (d.key || {}) as Record<string, unknown>;
    const remoteJid = String(key.remoteJid || "");
    if (!remoteJid || remoteJid.includes("@g.us") || remoteJid.includes("status@broadcast")) return null;
    const fromMe = parseBool(key.fromMe);
    const customerPhone = normalizePhone(remoteJid);
    if (!customerPhone) return null;
    const msg = (d.message || {}) as Record<string, unknown>;
    const ext = (msg.extendedTextMessage || {}) as Record<string, unknown>;
    const img = (msg.imageMessage || {}) as Record<string, unknown>;
    const text = String(msg.conversation || ext.text || img.caption || "[Media]").trim();
    const ts = d.messageTimestamp
      ? new Date(Number(d.messageTimestamp) * 1000).toISOString()
      : new Date().toISOString();
    return {
      sessionKey: String(body.instance || "default"),
      devicePhone: normalizePhone(String(body.sender || "")),
      customerPhone,
      contactName: String(d.pushName || customerPhone).trim() || customerPhone,
      direction: fromMe ? "OUTBOUND" : "INBOUND",
      body: text,
      waMessageId: key.id ? String(key.id) : null,
      sentAt: ts,
    };
  }

  // 3. Fonnte / Wablas / Custom Baileys (JSON maupun x-www-form-urlencoded)
  const senderRaw = String(body.pengirim || body.sender || body.phone || body.from || "").trim();
  const isGroup = parseBool(body.isGroup) || parseBool(body.isgroup) || senderRaw.includes("@g.us");
  if (senderRaw && !isGroup && !senderRaw.includes("status@broadcast")) {
    const customerPhone = normalizePhone(senderRaw);
    const mediaLabel =
      body.url || body.filename || body.file
        ? `[Media${body.filename ? `: ${String(body.filename)}` : ""}]`
        : "";
    const text = String(body.pesan || body.message || body.text || body.body || mediaLabel).trim();
    if (!customerPhone || !text) return null;

    const dirRaw = String(body.direction || "").trim().toUpperCase();
    const fromMe = parseBool(body.fromMe) || dirRaw === "OUTBOUND";
    const contactName =
      String(body.name || body.pushname || body.contact_name || body.nama || "").trim() ||
      customerPhone;

    const rawTs = Number(body.timestamp || body.time || 0);
    const sentAt =
      Number.isFinite(rawTs) && rawTs > 0
        ? new Date(rawTs > 1e12 ? rawTs : rawTs * 1000).toISOString()
        : new Date().toISOString();

    return {
      sessionKey: String(body.session || body.instance || body.device || body.device_id || "").trim(),
      devicePhone: normalizePhone(String(body.device || body.device_phone || "")),
      customerPhone,
      contactName,
      direction: fromMe ? "OUTBOUND" : "INBOUND",
      body: text,
      waMessageId: body.id ? String(body.id).trim() : null,
      sentAt,
    };
  }

  return null;
}

async function readWebhookBody(request: Request): Promise<Record<string, unknown>> {
  const contentType = (request.headers.get("content-type") || "").toLowerCase();
  const rawText = await request.text();
  if (!rawText.trim()) return {};

  if (contentType.includes("application/json")) {
    try {
      return JSON.parse(rawText) as Record<string, unknown>;
    } catch {
      // Fallback ke urlencoded
    }
  }

  if (contentType.includes("application/x-www-form-urlencoded")) {
    const params = new URLSearchParams(rawText);
    const obj: Record<string, unknown> = {};
    params.forEach((v, k) => {
      obj[k] = v;
    });
    return obj;
  }

  // Fallback otomatis jika content-type tidak eksplisit
  try {
    return JSON.parse(rawText) as Record<string, unknown>;
  } catch {
    const params = new URLSearchParams(rawText);
    const obj: Record<string, unknown> = {};
    params.forEach((v, k) => {
      obj[k] = v;
    });
    return obj;
  }
}

function extractRevokeMessageId(body: Record<string, unknown>): string | null {
  const evt = String(body.event || "").trim().toLowerCase();
  const type = String(body.type || body.action || "").trim().toLowerCase();
  const dataObj = (body.data && typeof body.data === "object" ? body.data : null) as Record<string, unknown> | null;
  const payloadObj = (body.payload && typeof body.payload === "object" ? body.payload : null) as Record<string, unknown> | null;
  const msgObj = (dataObj?.message && typeof dataObj.message === "object" ? dataObj.message : null) as Record<string, unknown> | null;
  const protoObj = (msgObj?.protocolMessage && typeof msgObj.protocolMessage === "object" ? msgObj.protocolMessage : null) as Record<string, unknown> | null;

  const isRevokeEvent =
    evt === "message.revoked" ||
    evt === "messages.delete" ||
    type === "revoke" ||
    type === "delete" ||
    (protoObj && Number(protoObj.type) === 0);

  if (!isRevokeEvent) return null;

  const protoKey = (protoObj?.key && typeof protoObj.key === "object" ? protoObj.key : null) as Record<string, unknown> | null;
  const dataKey = (dataObj?.key && typeof dataObj.key === "object" ? dataObj.key : null) as Record<string, unknown> | null;

  const candidate =
    protoKey?.id ||
    payloadObj?.revokedMessageId ||
    payloadObj?.id ||
    dataKey?.id ||
    body.revoked_id ||
    body.message_id ||
    body.id ||
    "";

  const trimmed = String(candidate || "").trim();
  return trimmed || null;
}

// Health check & Verifikasi Webhook Fonnte (GET wajib return 200 OK)
export async function GET() {
  return NextResponse.json({ ok: true, status: true }, { status: 200 });
}

// Webhook receiver untuk Fonnte / WA Non-Official (POST)
export async function POST(request: Request) {
  try {
    const rl = await checkRateLimit({
      key: `wa-wh:${getClientIp(request)}`,
      limit: 180,
      windowSeconds: 60,
    });
    if (!rl.allowed) {
      return NextResponse.json(
        { error: "Rate limit exceeded" },
        { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
      );
    }

    const secret = getWebhookSecret();
    if (!secret) {
      console.error("[WA Webhook] WHATSAPP_WEBHOOK_SECRET belum dikonfigurasi di server.");
      return NextResponse.json(
        { error: "WHATSAPP_WEBHOOK_SECRET belum dikonfigurasi di server." },
        { status: 503 }
      );
    }

    const url = new URL(request.url);
    const tokenParam = (
      request.headers.get("x-webhook-secret") ||
      url.searchParams.get("token") ||
      ""
    ).trim();

    if (!tokenParam || !safeSecretEqual(tokenParam, secret)) {
      console.error("[WA Webhook] Token tidak valid atau kosong.");
      return NextResponse.json({ error: "Invalid webhook token" }, { status: 403 });
    }

    const rawBody = await readWebhookBody(request);

    // Handler Future-Ready untuk event hapus/revoke pesan dari WhatsApp HP
    const revokedWaMsgId = extractRevokeMessageId(rawBody);
    if (revokedWaMsgId) {
      const supabase = getAdminSupabase();
      const { data: targetMsg } = await supabase
        .from("whatsapp_messages")
        .select("id, contact_id, sales_id, sender_name, body, sent_at, is_deleted")
        .eq("wa_message_id", revokedWaMsgId)
        .maybeSingle();

      if (targetMsg && !targetMsg.is_deleted) {
        const nowIso = new Date().toISOString();
        const [{ data: contact }, { data: device }] = await Promise.all([
          supabase
            .from("whatsapp_contacts")
            .select("contact_name, phone_number")
            .eq("id", targetMsg.contact_id)
            .maybeSingle(),
          supabase
            .from("whatsapp_devices")
            .select("label, display_phone, sales:sales_id(name)")
            .eq("sales_id", targetMsg.sales_id)
            .eq("is_active", true)
            .limit(1)
            .maybeSingle(),
        ]);

        const { error: revUpdErr } = await supabase
          .from("whatsapp_messages")
          .update({
            is_deleted: true,
            deleted_at: nowIso,
            deleted_by_id: null,
            deleted_by_name: targetMsg.sender_name || "WhatsApp HP",
            deleted_by_role: "WHATSAPP_HP",
            deleted_source: "WHATSAPP_HP",
            delete_reason: "Pesan ditarik (revoke) dari WhatsApp HP",
          })
          .eq("id", targetMsg.id);

        if (revUpdErr) {
          console.error("[WA Webhook] Gagal soft-delete pesan revoke:", revUpdErr);
        } else {
          const salesRel = device?.sales as unknown as { name?: string } | { name?: string }[] | null;
          const salesObj = Array.isArray(salesRel) ? salesRel[0] : salesRel;
          await supabase.from("wa_chat_delete_logs").insert({
            delete_scope: "MESSAGE",
            message_id: targetMsg.id,
            contact_id: targetMsg.contact_id,
            device_name: device?.label || salesObj?.name || "WA Sales",
            device_phone: device?.display_phone || null,
            contact_name: contact?.contact_name || null,
            contact_phone: contact?.phone_number || null,
            original_sender: targetMsg.sender_name || contact?.contact_name || "Pengguna WA",
            original_message: targetMsg.body,
            original_sent_at: targetMsg.sent_at,
            deleted_by_id: null,
            deleted_by_name: targetMsg.sender_name || "WhatsApp HP",
            deleted_by_role: "WHATSAPP_HP",
            deleted_source: "WHATSAPP_HP",
            delete_reason: "Pesan ditarik (revoke) dari WhatsApp HP",
            deleted_at: nowIso,
          });
        }
      }

      return NextResponse.json({ status: true, revoked: true }, { status: 200 });
    }

    const parsed = parseNonOfficialPayload(rawBody);
    if (!parsed) {
      return NextResponse.json(
        { status: true, ignored: true, reason: "Bukan pesan chat personal yang didukung." },
        { status: 200 }
      );
    }

    const supabase = getAdminSupabase();

    // Cari device berdasarkan Session/Instance ID atau nomor WA Sales (normalisasi 0 -> 62 tanpa simbol)
    const { data: devices, error: devErr } = await supabase
      .from("whatsapp_devices")
      .select("id, sales_id, phone_number_id, display_phone, sales:sales_id(name)")
      .eq("is_active", true);

    if (devErr) {
      console.error("[WA Webhook] Gagal query whatsapp_devices:", devErr);
      return NextResponse.json({ error: devErr.message }, { status: 500 });
    }

    const activeDevices = devices || [];
    const incomingDigits = normalizeDigits62(parsed.devicePhone || parsed.sessionKey);
    const incomingSessionLower = parsed.sessionKey.trim().toLowerCase();

    let matchedDevice = activeDevices.find((d) => {
      if (incomingSessionLower && String(d.phone_number_id || "").trim().toLowerCase() === incomingSessionLower) {
        return true;
      }
      if (incomingDigits) {
        const dbPhoneIdDigits = normalizeDigits62(String(d.phone_number_id || ""));
        const dbDisplayDigits = normalizeDigits62(String(d.display_phone || ""));
        if (dbPhoneIdDigits === incomingDigits || dbDisplayDigits === incomingDigits) {
          return true;
        }
      }
      return false;
    });

    // Fallback aman: jika hanya ada 1 perangkat aktif di sistem, gunakan perangkat tersebut agar pesan tidak terbuang
    if (!matchedDevice && activeDevices.length === 1) {
      matchedDevice = activeDevices[0];
    }

    if (!matchedDevice) {
      console.error("[WA Webhook] Device tidak ditemukan:", {
        sessionKey: parsed.sessionKey,
        devicePhone: parsed.devicePhone,
        activeCount: activeDevices.length,
      });
      return NextResponse.json(
        {
          status: true,
          ignored: true,
          reason: `Device/Session "${parsed.sessionKey || parsed.devicePhone}" belum terdaftar.`,
        },
        { status: 200 }
      );
    }

    const salesRel = matchedDevice.sales as unknown as { name?: string } | { name?: string }[] | null;
    const salesObj = Array.isArray(salesRel) ? salesRel[0] : salesRel;
    const salesName = salesObj?.name || "Sales";

    // Upsert kontak WA
    const { data: existingContact, error: findContactErr } = await supabase
      .from("whatsapp_contacts")
      .select("id")
      .eq("sales_id", matchedDevice.sales_id)
      .eq("phone_number", parsed.customerPhone)
      .maybeSingle();

    if (findContactErr) {
      console.error("[WA Webhook] Gagal cek whatsapp_contacts:", findContactErr);
    }

    let contactId = existingContact?.id;
    if (!contactId) {
      const { data: created, error: createContactErr } = await supabase
        .from("whatsapp_contacts")
        .insert({
          sales_id: matchedDevice.sales_id,
          phone_number: parsed.customerPhone,
          contact_name: parsed.contactName,
          lead_status: "Cold",
          needs_reply: parsed.direction === "INBOUND",
          last_message: parsed.body,
          last_message_at: parsed.sentAt,
        })
        .select("id")
        .single();

      if (createContactErr) {
        console.error("[WA Webhook] Gagal insert whatsapp_contacts:", createContactErr);
        return NextResponse.json({ error: createContactErr.message }, { status: 500 });
      }
      contactId = created?.id;
    } else {
      const { error: updateContactErr } = await supabase
        .from("whatsapp_contacts")
        .update({
          ...(parsed.contactName !== parsed.customerPhone ? { contact_name: parsed.contactName } : {}),
          needs_reply: parsed.direction === "INBOUND",
          last_message: parsed.body,
          last_message_at: parsed.sentAt,
        })
        .eq("id", contactId);

      if (updateContactErr) {
        console.error("[WA Webhook] Gagal update whatsapp_contacts:", updateContactErr);
      }
    }

    if (contactId) {
      const msgPayload = {
        contact_id: contactId,
        sales_id: matchedDevice.sales_id,
        wa_message_id: parsed.waMessageId,
        direction: parsed.direction,
        sender_name: parsed.direction === "OUTBOUND" ? `Sales ${salesName}` : parsed.contactName,
        body: parsed.body,
        sent_at: parsed.sentAt,
      };

      const { error: msgErr } = parsed.waMessageId
        ? await supabase
            .from("whatsapp_messages")
            .upsert(msgPayload, { onConflict: "wa_message_id", ignoreDuplicates: true })
        : await supabase.from("whatsapp_messages").insert(msgPayload);

      if (msgErr) {
        console.error("[WA Webhook] Gagal insert whatsapp_messages:", msgErr);
        return NextResponse.json({ error: msgErr.message }, { status: 500 });
      }
    }

    return NextResponse.json(
      { status: true, received: true, sales_id: matchedDevice.sales_id },
      { status: 200 }
    );
  } catch (err) {
    console.error("[WA Webhook] Unhandled error:", err);
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
