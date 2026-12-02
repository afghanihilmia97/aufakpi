import type { SupabaseClient } from "@supabase/supabase-js";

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
