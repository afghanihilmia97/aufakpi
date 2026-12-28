import { getMarketingAllowedSalesIds } from "@/lib/marketing-access";
import type { SupabaseClient } from "@supabase/supabase-js";

export interface WaSessionProfile {
  role: string;
  marketing_id?: string | null;
}

export const WA_DEVICE_SAFE_COLUMNS =
  "id, sales_id, phone_number_id, display_phone, label, provider, is_active, created_at, connection_status, fonnte_package, fonnte_quota, fonnte_expired, fonnte_messages, webhook_synced_at, last_status_checked_at, sales:sales_id(id, name, regional_id)";

export const WA_MARKETING_ROLES = ["ADMIN", "MANAGER_MARKETING", "MARKETING"];

export function hasFonnteAccountToken(): boolean {
  return Boolean(process.env.FONNTE_ACCOUNT_TOKEN?.trim());
}

export function getFonnteAccountToken(): string | null {
  const token = process.env.FONNTE_ACCOUNT_TOKEN?.trim();
  return token || null;
}

/**
 * Normalize Indonesian phone number to 628xxx format (digits only).
 */
export function normalizeIndonesianPhone(raw: string): string {
  const digits = String(raw || "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("0")) return `62${digits.slice(1)}`;
  if (digits.startsWith("8")) return `62${digits}`;
  return digits;
}

export function getWaWebhookSecret(): string {
  return (
    process.env.WHATSAPP_WEBHOOK_SECRET ||
    process.env.WA_WEBHOOK_SECRET ||
    process.env.WHATSAPP_WEBHOOK_TOKEN ||
    ""
  ).trim();
}

export function getWaWebhookUrl(includeSecret = true): string {
  const baseUrl = (process.env.NEXT_PUBLIC_APP_URL || "https://aufa-monitoring-kpi.vercel.app")
    .trim()
    .replace(/\/+$/, "");
  const path = "/api/whatsapp/webhook";
  const secret = getWaWebhookSecret();
  if (includeSecret && secret) {
    return `${baseUrl}${path}?token=${encodeURIComponent(secret)}`;
  }
  return `${baseUrl}${path}`;
}

export function mapFonnteError(reason?: string | null, fallback = "Gagal terhubung ke layanan Fonnte."): string {
  const r = String(reason || "").trim();
  const lower = r.toLowerCase();
  if (!r) return fallback;
  if (lower.includes("unknown user")) {
    return "Token Akun Fonnte (FONNTE_ACCOUNT_TOKEN) tidak valid atau tidak ditemukan di server.";
  }
  if (lower.includes("too much free device")) {
    return "Batas perangkat gratis di akun Fonnte sudah penuh. Upgrade paket Fonnte atau hapus perangkat lama yang tidak terpakai.";
  }
  if (lower.includes("device already exist") || lower.includes("already exist")) {
    return "Nomor WhatsApp ini sudah terdaftar di akun Fonnte. Gunakan opsi 'Sudah punya Device Token Fonnte?' untuk menautkannya.";
  }
  if (lower.includes("device already connect") || lower.includes("already connect")) {
    return "Perangkat WhatsApp sudah dalam kondisi terhubung.";
  }
  if (lower.includes("invalid token") || lower.includes("token invalid")) {
    return "Device Token Fonnte tidak valid atau sudah dicabut.";
  }
  if (lower.includes("invalid device") || lower.includes("device not found")) {
    return "Perangkat tidak ditemukan di Fonnte.";
  }
  if (lower.includes("disconnected")) {
    return "Perangkat sedang terputus dari WhatsApp.";
  }
  return `Fonnte: ${r}`;
}

export async function getAllowedSalesIdsForWa(
  supabase: SupabaseClient,
  profile: WaSessionProfile
): Promise<string[] | null> {
  if (profile.role === "MARKETING") {
    return getMarketingAllowedSalesIds(supabase, profile.marketing_id);
  }
  return null;
}

export async function canAccessSalesForWa(
  supabase: SupabaseClient,
  profile: WaSessionProfile,
  salesId: string
): Promise<boolean> {
  if (profile.role === "ADMIN" || profile.role === "MANAGER_MARKETING") return true;
  if (profile.role === "MARKETING") {
    const allowed = await getMarketingAllowedSalesIds(supabase, profile.marketing_id);
    return allowed.includes(salesId);
  }
  return false;
}

async function callFonnte(
  endpoint: string,
  authHeader: string,
  payload?: Record<string, string | boolean | number | undefined>
): Promise<{ ok: boolean; status: number; data: Record<string, unknown> }> {
  const params = new URLSearchParams();
  if (payload) {
    for (const [k, v] of Object.entries(payload)) {
      if (v !== undefined && v !== null) {
        params.append(k, String(v));
      }
    }
  }

  const res = await fetch(`https://api.fonnte.com/${endpoint}`, {
    method: "POST",
    headers: {
      Authorization: authHeader,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: params.toString(),
    cache: "no-store",
  });

  const text = await res.text();
  let data: Record<string, unknown> = {};
  try {
    data = JSON.parse(text) as Record<string, unknown>;
  } catch {
    data = { status: false, reason: text || `HTTP ${res.status}` };
  }

  return { ok: res.ok, status: res.status, data };
}

export async function fonnteAddDevice(params: { name: string; device: string; autoread?: boolean }) {
  const accountToken = getFonnteAccountToken();
  if (!accountToken) {
    return {
      ok: false,
      status: 503,
      data: {
        status: false,
        reason: "FONNTE_ACCOUNT_TOKEN belum dikonfigurasi di Environment Variables server.",
      },
    };
  }
  return callFonnte("add-device", accountToken, {
    name: params.name,
    device: params.device,
    autoread: params.autoread ?? false,
  });
}

export async function fonnteUpdateDevice(params: {
  deviceToken: string;
  name: string;
  device: string;
  webhook: string;
  countryCode?: string;
}) {
  return callFonnte("update-device", params.deviceToken, {
    name: params.name,
    device: params.device,
    webhook: params.webhook,
    countryCode: params.countryCode || "62",
    autoread: true,
    personal: true,
    quick: true,
  });
}

export async function fonnteRequestQr(params: {
  deviceToken: string;
  type: "qr" | "code";
  whatsapp?: string;
}) {
  if (params.type === "code") {
    return callFonnte("qr", params.deviceToken, {
      type: "code",
      whatsapp: params.whatsapp,
    });
  }
  return callFonnte("qr", params.deviceToken, {
    type: "qr",
  });
}

export async function fonnteGetDeviceStatus(deviceToken: string) {
  return callFonnte("device", deviceToken);
}

export async function fonnteDisconnectDevice(deviceToken: string) {
  return callFonnte("disconnect", deviceToken);
}

export function sanitizeDeviceRow(row: Record<string, unknown> | null) {
  if (!row) return null;
  const copy = { ...row };
  const hasToken = Boolean(copy.device_token);
  delete copy.device_token;
  return {
    ...copy,
    has_token: hasToken,
  };
}
