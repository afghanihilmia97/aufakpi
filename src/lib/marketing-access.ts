import type { SupabaseClient } from "@supabase/supabase-js";

const EXCLUDED_MARKETING_LEAD_REGEX = /fb|facebook|meta|tiktok|instagram|\big\b|medsos/i;
const ACOID_ALLOWED_LEAD_REGEX = /acoid|adva|gmb|google|tidak\s+diketahui|belum\s+diketahui|visit/i;

/**
 * Tentukan apakah sebuah baris pipeline dengan `sumberLead` tertentu
 * diizinkan masuk ke tampilan & perhitungan KPI seorang Marketing.
 */
export function isAllowedForMarketing(
  sumberLead: string | null | undefined,
  isAcoidManager: boolean,
  leadSources?: string[] | null
): boolean {
  const s = String(sumberLead || "").trim().toLowerCase();

  // Selalu tolak pola media sosial / iklan non-website
  if (EXCLUDED_MARKETING_LEAD_REGEX.test(s)) return false;

  if (isAcoidManager) {
    return ACOID_ALLOWED_LEAD_REGEX.test(s);
  }

  const configured = Array.isArray(leadSources)
    ? leadSources.map((src) => String(src || "").trim().toLowerCase()).filter(Boolean)
    : [];

  if (configured.length > 0) {
    return configured.includes(s);
  }

  // Marketing reguler (leadSources kosong): izinkan semua yang lolos pengecualian medsos
  return true;
}

/**
 * Ambil daftar sales_id yang dipegang oleh seorang Marketing
 * dari tabel many-to-many `public.marketing_sales`, digabung fallback `sales.marketing_id`.
 */
export async function getMarketingAllowedSalesIds(
  supabase: SupabaseClient,
  marketingId: string | null | undefined
): Promise<string[]> {
  if (!marketingId) return [];

  const [msRes, legacyRes] = await Promise.all([
    supabase.from("marketing_sales").select("sales_id").eq("marketing_id", marketingId),
    supabase.from("sales").select("id").eq("marketing_id", marketingId),
  ]);

  const idSet = new Set<string>();
  for (const row of msRes.data || []) {
    if (row.sales_id) idSet.add(row.sales_id);
  }
  for (const row of legacyRes.data || []) {
    if (row.id) idSet.add(row.id);
  }
  return Array.from(idSet);
}
