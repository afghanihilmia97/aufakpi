import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getSessionProfile, hasRole, logAudit } from "@/lib/auth-server";
import {
  DEFAULT_RANKING_CRITERIA,
  normalizeRankingCriteria,
} from "@/lib/sales-ranking-utils";

export const dynamic = "force-dynamic";

function getAdminDb() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Konfigurasi Supabase Service Role belum lengkap.");
  return createClient(url, key, { auth: { persistSession: false } });
}

export async function GET() {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const db = getAdminDb();
    const { data, error } = await db
      .from("sales_ranking_config")
      .select("id, criteria_order, updated_by, updated_at")
      .eq("id", "default")
      .maybeSingle();

    if (error) {
      return NextResponse.json({
        criteria: DEFAULT_RANKING_CRITERIA,
        canEdit: hasRole(profile, ["ADMIN", "MANAGER_SALES"]),
      });
    }

    return NextResponse.json({
      criteria: normalizeRankingCriteria(data?.criteria_order),
      updated_by: data?.updated_by || null,
      updated_at: data?.updated_at || null,
      canEdit: hasRole(profile, ["ADMIN", "MANAGER_SALES"]),
    });
  } catch {
    return NextResponse.json({
      criteria: DEFAULT_RANKING_CRITERIA,
      canEdit: hasRole(profile, ["ADMIN", "MANAGER_SALES"]),
    });
  }
}

export async function PUT(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, ["ADMIN", "MANAGER_SALES"])) {
    return NextResponse.json(
      { error: "Hanya Manager Sales atau Admin yang dapat mengubah konfigurasi ranking." },
      { status: 403 }
    );
  }

  let body: { criteria?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Format JSON tidak valid." }, { status: 400 });
  }

  const normalized = normalizeRankingCriteria(body.criteria);

  try {
    const db = getAdminDb();
    const nowIso = new Date().toISOString();
    const { data, error } = await db
      .from("sales_ranking_config")
      .upsert(
        {
          id: "default",
          criteria_order: normalized,
          updated_by: profile.full_name || profile.email,
          updated_at: nowIso,
        },
        { onConflict: "id" }
      )
      .select("id, criteria_order, updated_by, updated_at")
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    await logAudit({
      actor: profile,
      action: "UPDATE",
      entity_type: "sales_ranking_config",
      entity_id: "default",
      new_data: { criteria_order: normalized },
    });

    return NextResponse.json({
      criteria: normalizeRankingCriteria(data.criteria_order),
      updated_by: data.updated_by,
      updated_at: data.updated_at,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal menyimpan konfigurasi ranking." },
      { status: 500 }
    );
  }
}
