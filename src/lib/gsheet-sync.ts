import { createClient } from "@supabase/supabase-js";
import { createServerSupabase } from "@/lib/supabase/server";

async function getDb() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (url && serviceKey) {
    return createClient(url, serviceKey, { auth: { persistSession: false } });
  }
  return await createServerSupabase();
}

export async function pushPipelineToSheet(params: {
  salesId: string;
  action: "UPSERT" | "DELETE";
  syncKey: string;
  row?: Record<string, unknown> | null;
}): Promise<void> {
  try {
    const secret = process.env.GSHEET_SYNC_SECRET;
    if (!secret || !params.salesId || !params.syncKey) return;

    const db = await getDb();
    const { data: sales } = await db
      .from("sales")
      .select("sheet_webhook_url")
      .eq("id", params.salesId)
      .maybeSingle();

    const webhookUrl = String(sales?.sheet_webhook_url || "").trim();
    if (!webhookUrl || !/^https?:\/\//i.test(webhookUrl)) return;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);

    try {
      await fetch(webhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          secret,
          action: params.action,
          sync_key: params.syncKey,
          row: params.row ?? null,
        }),
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }
  } catch {
    // Jangan gagalkan respon ERP jika webhook Google Sheets lambat atau gagal
  }
}
