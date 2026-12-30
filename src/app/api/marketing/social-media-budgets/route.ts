import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getSessionProfile, hasRole, logAudit } from "@/lib/auth-server";

export const dynamic = "force-dynamic";

const READ_ROLES = [
  "ADMIN",
  "MANAGER_MARKETING",
  "MARKETING",
  "MANAGER_SALES",
  "SALES",
  "REGIONAL_1",
  "REGIONAL_2",
] as const;

const WRITE_ROLES = ["ADMIN", "MANAGER_MARKETING", "MARKETING", "MANAGER_SALES"] as const;

function getAdminDb() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Konfigurasi Supabase Service Role belum lengkap.");
  return createClient(url, key, { auth: { persistSession: false } });
}

export async function GET(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, [...READ_ROLES])) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const now = new Date();
  const year = Number(searchParams.get("year") || now.getFullYear());
  const month = Number(searchParams.get("month") || now.getMonth() + 1);

  try {
    const db = getAdminDb();
    let q = db
      .from("social_media_ad_budgets")
      .select(
        "id, sales_name, sales_id, period_year, period_month, is_topup, topup_amount, topup_date, remaining_budget, active_ads, platforms, ad_status, notes, updated_by, created_at, updated_at"
      )
      .eq("period_year", year)
      .eq("period_month", month)
      .order("sales_name", { ascending: true });

    if (profile.role === "SALES" && profile.sales_id) {
      q = q.eq("sales_id", profile.sales_id);
    }

    const [budgetRes, salesRes] = await Promise.all([
      q,
      db
        .from("sales")
        .select("id, name, sales_code, regional_id")
        .eq("is_active", true)
        .order("name", { ascending: true }),
    ]);

    if (budgetRes.error) {
      return NextResponse.json({ error: budgetRes.error.message }, { status: 500 });
    }

    return NextResponse.json({
      data: budgetRes.data || [],
      sales_list: salesRes.data || [],
      canEdit: hasRole(profile, [...WRITE_ROLES]),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal memuat data budget iklan sosmed." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, [...WRITE_ROLES])) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Format JSON tidak valid." }, { status: 400 });
  }

  const salesName = String(body.sales_name || "").trim();
  const periodYear = Math.round(Number(body.period_year || new Date().getFullYear()));
  const periodMonth = Math.round(Number(body.period_month || new Date().getMonth() + 1));
  if (!salesName) {
    return NextResponse.json({ error: "Nama Sales wajib dipilih." }, { status: 400 });
  }

  const platforms = Array.isArray(body.platforms)
    ? body.platforms.map((p) => String(p).trim()).filter(Boolean)
    : [];

  const payload = {
    sales_name: salesName,
    sales_id: body.sales_id ? String(body.sales_id) : null,
    period_year: periodYear,
    period_month: periodMonth,
    is_topup: Boolean(body.is_topup),
    topup_amount: Math.max(0, Math.round(Number(body.topup_amount || 0) || 0)),
    topup_date: body.topup_date ? String(body.topup_date).slice(0, 10) : null,
    remaining_budget: Math.max(0, Math.round(Number(body.remaining_budget || 0) || 0)),
    active_ads: String(body.active_ads || "").trim(),
    platforms,
    ad_status: ["AKTIF", "PAUSED", "BELUM_JALAN"].includes(String(body.ad_status || "").toUpperCase())
      ? String(body.ad_status).toUpperCase()
      : "BELUM_JALAN",
    notes: body.notes ? String(body.notes).trim() : null,
    updated_by: profile.full_name || profile.email,
    updated_at: new Date().toISOString(),
  };

  try {
    const db = getAdminDb();
    const { data, error } = await db
      .from("social_media_ad_budgets")
      .insert(payload)
      .select("*")
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    await logAudit({
      actor: profile,
      action: "CREATE",
      entity_type: "social_media_ad_budgets",
      entity_id: String(data.id),
      new_data: payload,
    });

    return NextResponse.json({ data }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal menyimpan data budget sosmed." },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, [...WRITE_ROLES])) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Format JSON tidak valid." }, { status: 400 });
  }

  const id = String(body.id || "").trim();
  if (!id) return NextResponse.json({ error: "ID wajib diisi." }, { status: 400 });

  const platforms = Array.isArray(body.platforms)
    ? body.platforms.map((p) => String(p).trim()).filter(Boolean)
    : undefined;

  const updates: Record<string, unknown> = {
    updated_by: profile.full_name || profile.email,
    updated_at: new Date().toISOString(),
  };
  if (body.sales_name !== undefined) updates.sales_name = String(body.sales_name).trim();
  if (body.sales_id !== undefined) updates.sales_id = body.sales_id ? String(body.sales_id) : null;
  if (body.is_topup !== undefined) updates.is_topup = Boolean(body.is_topup);
  if (body.topup_amount !== undefined) updates.topup_amount = Math.max(0, Math.round(Number(body.topup_amount || 0) || 0));
  if (body.topup_date !== undefined) updates.topup_date = body.topup_date ? String(body.topup_date).slice(0, 10) : null;
  if (body.remaining_budget !== undefined) updates.remaining_budget = Math.max(0, Math.round(Number(body.remaining_budget || 0) || 0));
  if (body.active_ads !== undefined) updates.active_ads = String(body.active_ads || "").trim();
  if (platforms !== undefined) updates.platforms = platforms;
  if (body.ad_status !== undefined) {
    const st = String(body.ad_status).toUpperCase();
    if (["AKTIF", "PAUSED", "BELUM_JALAN"].includes(st)) updates.ad_status = st;
  }
  if (body.notes !== undefined) updates.notes = body.notes ? String(body.notes).trim() : null;

  try {
    const db = getAdminDb();
    const { data, error } = await db
      .from("social_media_ad_budgets")
      .update(updates)
      .eq("id", id)
      .select("*")
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    await logAudit({
      actor: profile,
      action: "UPDATE",
      entity_type: "social_media_ad_budgets",
      entity_id: id,
      new_data: updates,
    });

    return NextResponse.json({ data });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal memperbarui data budget sosmed." },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, ["ADMIN", "MANAGER_MARKETING", "MANAGER_SALES"])) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const id = (searchParams.get("id") || "").trim();
  if (!id) return NextResponse.json({ error: "ID wajib diisi." }, { status: 400 });

  try {
    const db = getAdminDb();
    const { error } = await db.from("social_media_ad_budgets").delete().eq("id", id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ deleted: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal menghapus data." },
      { status: 500 }
    );
  }
}
