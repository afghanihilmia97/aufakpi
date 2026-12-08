import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import crypto from "crypto";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

function safeSecretEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function getAdminSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false } }
  );
}

function normalizePhone(raw: string): string {
  const cleaned = String(raw || "")
    .replace(/@(s\.whatsapp\.net|c\.us|lid)$/i, "")
    .replace(/\D/g, "");
  if (!cleaned) return "";
  if (cleaned.startsWith("0")) return `+62${cleaned.slice(1)}`;
  if (cleaned.startsWith("62")) return `+${cleaned}`;
  return `+${cleaned}`;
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
  if (typeof body.event === "string" && (body.event === "message" || body.event === "message.any") && body.payload && typeof body.payload === "object") {
    const p = body.payload as Record<string, unknown>;
    const fromRaw = String(p.from || "");
    const toRaw = String(p.to || "");
    if (fromRaw.includes("@g.us") || toRaw.includes("@g.us") || fromRaw.includes("status@broadcast")) return null;
    const fromMe = Boolean(p.fromMe);
    const customerRaw = fromMe ? toRaw : fromRaw;
    const customerPhone = normalizePhone(customerRaw);
    if (!customerPhone) return null;
    const rawData = (p._data || {}) as Record<string, unknown>;
    const contactName = String(rawData.notifyName || p.notifyName || customerPhone);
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
  if (typeof body.event === "string" && body.event.toLowerCase().includes("messages.upsert") && body.data && typeof body.data === "object") {
    const d = body.data as Record<string, unknown>;
    const key = (d.key || {}) as Record<string, unknown>;
    const remoteJid = String(key.remoteJid || "");
    if (!remoteJid || remoteJid.includes("@g.us") || remoteJid.includes("status@broadcast")) return null;
    const fromMe = Boolean(key.fromMe);
    const customerPhone = normalizePhone(remoteJid);
    if (!customerPhone) return null;
    const msg = (d.message || {}) as Record<string, unknown>;
    const ext = (msg.extendedTextMessage || {}) as Record<string, unknown>;
    const img = (msg.imageMessage || {}) as Record<string, unknown>;
    const text = String(msg.conversation || ext.text || img.caption || "[Media]").trim();
    const ts = d.messageTimestamp ? new Date(Number(d.messageTimestamp) * 1000).toISOString() : new Date().toISOString();
    return {
      sessionKey: String(body.instance || "default"),
      devicePhone: normalizePhone(String(body.sender || "")),
      customerPhone,
      contactName: String(d.pushName || customerPhone),
      direction: fromMe ? "OUTBOUND" : "INBOUND",
      body: text,
      waMessageId: key.id ? String(key.id) : null,
      sentAt: ts,
    };
  }

  // 3. Fonnte / Wablas / Custom Baileys JSON
  const senderRaw = String(body.pengirim || body.sender || body.phone || body.from || "");
  if (senderRaw && !senderRaw.includes("@g.us") && !Boolean(body.isGroup)) {
    const customerPhone = normalizePhone(senderRaw);
    const text = String(body.pesan || body.message || body.text || body.body || "").trim();
    if (!customerPhone || !text) return null;
    const dirRaw = String(body.direction || "").toUpperCase();
    const fromMe = Boolean(body.fromMe) || dirRaw === "OUTBOUND";
    return {
      sessionKey: String(body.session || body.instance || body.device || body.device_id || ""),
      devicePhone: normalizePhone(String(body.device || body.device_phone || "")),
      customerPhone,
      contactName: String(body.name || body.pushname || body.contact_name || customerPhone),
      direction: fromMe ? "OUTBOUND" : "INBOUND",
      body: text,
      waMessageId: body.id ? String(body.id) : null,
      sentAt: body.timestamp
        ? new Date(Number(body.timestamp) > 1e12 ? Number(body.timestamp) : Number(body.timestamp) * 1000).toISOString()
        : new Date().toISOString(),
    };
  }

  return null;
}

// Health check (GET)
export async function GET() {
  return NextResponse.json({ ok: true });
}

// Webhook receiver untuk WA Non-Official (POST)
export async function POST(request: Request) {
  try {
    const rl = await checkRateLimit({ key: `wa-wh:${getClientIp(request)}`, limit: 120, windowSeconds: 60 });
    if (!rl.allowed) {
      return NextResponse.json({ error: "Rate limit exceeded" }, { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } });
    }
    const secret = process.env.WHATSAPP_WEBHOOK_SECRET;
    if (!secret) {
      return NextResponse.json({ error: "WHATSAPP_WEBHOOK_SECRET belum dikonfigurasi di server." }, { status: 503 });
    }
    const url = new URL(request.url);
    const tokenParam = request.headers.get("x-webhook-secret") || url.searchParams.get("token") || "";
    if (!tokenParam || !safeSecretEqual(tokenParam, secret)) {
      return NextResponse.json({ error: "Invalid webhook token" }, { status: 403 });
    }

    const rawBody = (await request.json()) as Record<string, unknown>;
    const parsed = parseNonOfficialPayload(rawBody);
    if (!parsed) {
      return NextResponse.json({ ignored: true, reason: "Bukan pesan chat personal yang didukung." }, { status: 200 });
    }

    const supabase = getAdminSupabase();

    // Cari device berdasarkan Session/Instance ID atau nomor WA Sales
    const { data: devices } = await supabase
      .from("whatsapp_devices")
      .select("id, sales_id, phone_number_id, display_phone, sales:sales_id(name)")
      .eq("is_active", true);

    const matchedDevice = (devices || []).find((d) => {
      if (parsed.sessionKey && d.phone_number_id.toLowerCase() === parsed.sessionKey.toLowerCase()) return true;
      if (parsed.devicePhone && normalizePhone(d.display_phone) === parsed.devicePhone) return true;
      return false;
    });

    if (!matchedDevice) {
      return NextResponse.json({ ignored: true, reason: `Device/Session "${parsed.sessionKey || parsed.devicePhone}" belum terdaftar.` }, { status: 200 });
    }

    const salesName = (matchedDevice.sales as { name?: string } | null)?.name || "Sales";

    // Upsert kontak WA
    const { data: existingContact } = await supabase
      .from("whatsapp_contacts")
      .select("id")
      .eq("sales_id", matchedDevice.sales_id)
      .eq("phone_number", parsed.customerPhone)
      .maybeSingle();

    let contactId = existingContact?.id;
    if (!contactId) {
      const { data: created } = await supabase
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
      contactId = created?.id;
    } else {
      await supabase
        .from("whatsapp_contacts")
        .update({
          ...(parsed.contactName !== parsed.customerPhone ? { contact_name: parsed.contactName } : {}),
          needs_reply: parsed.direction === "INBOUND",
          last_message: parsed.body,
          last_message_at: parsed.sentAt,
        })
        .eq("id", contactId);
    }

    if (contactId) {
      await supabase.from("whatsapp_messages").upsert(
        {
          contact_id: contactId,
          sales_id: matchedDevice.sales_id,
          wa_message_id: parsed.waMessageId,
          direction: parsed.direction,
          sender_name: parsed.direction === "OUTBOUND" ? `Sales ${salesName}` : parsed.contactName,
          body: parsed.body,
          sent_at: parsed.sentAt,
        },
        { onConflict: "wa_message_id", ignoreDuplicates: true }
      );
    }

    return NextResponse.json({ received: true, sales_id: matchedDevice.sales_id }, { status: 200 });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
