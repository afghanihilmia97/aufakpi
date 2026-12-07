import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { getSessionProfile, hasRole, logAudit } from "@/lib/auth-server";
import { getMarketingAllowedSalesIds } from "@/lib/marketing-access";
import type { UserRole } from "@/types/database";

const READ_ROLES: UserRole[] = ["ADMIN", "MANAGER_MARKETING", "MARKETING", "SALES"];
const WRITE_ROLES: UserRole[] = ["ADMIN", "MANAGER_MARKETING", "MARKETING"];

const optStr = (max = 1000) =>
  z.preprocess((v) => (v === "" ? null : v), z.string().trim().max(max).nullable().optional());
const optUuid = z.preprocess((v) => (v === "" ? null : v), z.string().uuid().nullable().optional());

const createAdSchema = z.object({
  ad_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal wajib format YYYY-MM-DD"),
  campaign_name: z.string().trim().min(1, "Nama kampanye wajib diisi").max(200).default("Kampanye Utama"),
  sales_id: optUuid,
  daily_budget: z.coerce.number().min(0).default(0),
  remaining_budget: z.coerce.number().min(0).default(0),
  ad_locations: optStr(500),
  impressions: z.coerce.number().int().min(0).default(0),
  clicks: z.coerce.number().int().min(0).default(0),
  cost: z.coerce.number().min(0).default(0),
  cpc: z.coerce.number().min(0).optional(),
  status: z.enum(["AKTIF", "TERBATAS", "PAUSED"]).default("AKTIF"),
  notes: optStr(1000),
});

const patchAdSchema = createAdSchema.partial().extend({
  id: z.string().uuid("ID data iklan tidak valid"),
});

function getAdminSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );
}

function resolveCpc(cost: number, clicks: number, explicitCpc?: number): number {
  if (typeof explicitCpc === "number" && explicitCpc > 0) return Math.round(explicitCpc);
  if (clicks > 0 && cost > 0) return Math.round(cost / clicks);
  return 0;
}

async function getSalesHandlingMarketingUserIds(
  admin: ReturnType<typeof getAdminSupabase>,
  salesId: string | null | undefined
): Promise<string[]> {
  if (!salesId) return [];
  const [msRes, salesRes] = await Promise.all([
    admin.from("marketing_sales").select("marketing_id").eq("sales_id", salesId),
    admin.from("sales").select("marketing_id").eq("id", salesId).maybeSingle(),
  ]);
  const mIds = new Set<string>();
  for (const r of msRes.data || []) {
    if (r.marketing_id) mIds.add(r.marketing_id);
  }
  if (salesRes.data?.marketing_id) mIds.add(salesRes.data.marketing_id);
  if (mIds.size === 0) return [];

  const { data: mRows } = await admin
    .from("marketing")
    .select("user_id")
    .in("id", Array.from(mIds))
    .not("user_id", "is", null);

  return Array.from(new Set((mRows || []).map((m) => m.user_id).filter(Boolean) as string[]));
}

export async function GET(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, READ_ROLES)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const period = (searchParams.get("period") || "").trim();
  const salesIdFilter = (searchParams.get("salesId") || "ALL").trim();

  const admin = getAdminSupabase();

  let adsQuery = admin
    .from("marketing_google_ads")
    .select("*")
    .order("ad_date", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(5000);

  if (/^\d{4}-\d{2}$/.test(period)) {
    const [y, m] = period.split("-").map(Number);
    const startDate = `${period}-01`;
    const nextMonth = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10);
    adsQuery = adsQuery.gte("ad_date", startDate).lt("ad_date", nextMonth);
  }

  const [adsRes, salesRes, usersRes, allowedSalesIds, salesMarketingUserIds] = await Promise.all([
    adsQuery,
    admin.from("sales").select("id, name, sales_code, is_active").eq("is_active", true).order("name", { ascending: true }),
    admin.from("users").select("id, full_name").limit(1000),
    profile.role === "MARKETING" ? getMarketingAllowedSalesIds(admin, profile.marketing_id) : Promise.resolve([]),
    profile.role === "SALES" ? getSalesHandlingMarketingUserIds(admin, profile.sales_id) : Promise.resolve([]),
  ]);

  if (adsRes.error) return NextResponse.json({ error: adsRes.error.message }, { status: 500 });

  const allSales = salesRes.data || [];
  const salesById = new Map(allSales.map((s) => [s.id, s]));
  const userNameById = new Map((usersRes.data || []).map((u) => [u.id, u.full_name]));

  const salesOptions =
    profile.role === "MARKETING"
      ? allSales.filter((s) => allowedSalesIds.includes(s.id))
      : profile.role === "SALES"
        ? []
        : allSales;

  let rows = adsRes.data || [];

  // Role-based scoping
  if (profile.role === "MARKETING") {
    const allowedSet = new Set(allowedSalesIds);
    rows = rows.filter(
      (r) =>
        r.marketing_user_id === profile.id ||
        (r.sales_id && allowedSet.has(r.sales_id))
    );
  } else if (profile.role === "SALES") {
    const mySalesId = profile.sales_id;
    const myMktUsers = new Set(salesMarketingUserIds);
    rows = rows.filter(
      (r) =>
        (mySalesId && r.sales_id === mySalesId) ||
        (!r.sales_id && r.marketing_user_id && myMktUsers.has(r.marketing_user_id))
    );
  }

  if (salesIdFilter !== "ALL" && profile.role !== "SALES") {
    if (salesIdFilter === "SHARED") {
      rows = rows.filter((r) => !r.sales_id);
    } else {
      rows = rows.filter((r) => r.sales_id === salesIdFilter);
    }
  }

  const enrichedRows = rows.map((r) => ({
    ...r,
    sales_name: r.sales_id ? salesById.get(r.sales_id)?.name || "Sales" : "Semua Sales Dipegang",
    marketing_name: r.marketing_user_id ? userNameById.get(r.marketing_user_id) || "Marketing" : "Marketing",
  }));

  // Summary KPIs
  const latest = enrichedRows[0] || null;
  const totalImpressions = enrichedRows.reduce((acc, r) => acc + Number(r.impressions || 0), 0);
  const totalClicks = enrichedRows.reduce((acc, r) => acc + Number(r.clicks || 0), 0);
  const totalCost = enrichedRows.reduce((acc, r) => acc + Number(r.cost || 0), 0);
  const avgCpc =
    totalClicks > 0
      ? Math.round(totalCost / totalClicks)
      : enrichedRows.length > 0
        ? Math.round(enrichedRows.reduce((acc, r) => acc + Number(r.cpc || 0), 0) / enrichedRows.length)
        : 0;

  // Daily trend for Recharts (chronological ascending)
  const byDate = new Map<string, { date: string; impressions: number; clicks: number; cost: number; cpcSum: number; count: number }>();
  for (const r of enrichedRows) {
    const d = String(r.ad_date || "").slice(0, 10);
    if (!d) continue;
    const cur = byDate.get(d) || { date: d, impressions: 0, clicks: 0, cost: 0, cpcSum: 0, count: 0 };
    cur.impressions += Number(r.impressions || 0);
    cur.clicks += Number(r.clicks || 0);
    cur.cost += Number(r.cost || 0);
    cur.cpcSum += Number(r.cpc || 0);
    cur.count += 1;
    byDate.set(d, cur);
  }

  const dailyTrend = Array.from(byDate.values())
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((d) => ({
      date: d.date,
      label: d.date.slice(5),
      impressions: d.impressions,
      clicks: d.clicks,
      cost: d.cost,
      cpc: d.clicks > 0 ? Math.round(d.cost / d.clicks) : d.count > 0 ? Math.round(d.cpcSum / d.count) : 0,
    }));

  return NextResponse.json({
    viewer: {
      id: profile.id,
      role: profile.role,
      full_name: profile.full_name,
      isReadOnly: profile.role === "SALES",
    },
    salesOptions,
    rows: enrichedRows,
    summary: {
      latestDailyBudget: Number(latest?.daily_budget || 0),
      latestRemainingBudget: Number(latest?.remaining_budget || 0),
      latestLocations: latest?.ad_locations || "",
      latestStatus: latest?.status || "AKTIF",
      totalImpressions,
      totalClicks,
      totalCost,
      avgCpc,
    },
    dailyTrend,
  });
}

export async function POST(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, WRITE_ROLES)) {
    return NextResponse.json({ error: "Anda hanya memiliki akses baca (read-only) pada menu ini." }, { status: 403 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Format JSON tidak valid." }, { status: 400 });
  }

  const admin = getAdminSupabase();
  const allowedSalesIds =
    profile.role === "MARKETING" ? await getMarketingAllowedSalesIds(admin, profile.marketing_id) : [];

  // Mode Bulk Import CSV/Excel Google Ads
  if (body.action === "BULK_IMPORT" && Array.isArray(body.rows)) {
    const rawRows = body.rows as Record<string, unknown>[];
    if (rawRows.length === 0) {
      return NextResponse.json({ error: "Daftar baris import kosong." }, { status: 400 });
    }
    const validPayloads: Record<string, unknown>[] = [];
    const errors: { row: number; error: string }[] = [];

    for (let i = 0; i < rawRows.length; i++) {
      const parsed = createAdSchema.safeParse(rawRows[i]);
      if (!parsed.success) {
        errors.push({ row: i + 1, error: parsed.error.issues[0]?.message || "Validasi gagal" });
        continue;
      }
      if (profile.role === "MARKETING" && parsed.data.sales_id && !allowedSalesIds.includes(parsed.data.sales_id)) {
        errors.push({ row: i + 1, error: "Sales tidak berada dalam daftar pegangan Anda" });
        continue;
      }
      const cpc = resolveCpc(parsed.data.cost, parsed.data.clicks, parsed.data.cpc);
      validPayloads.push({
        ad_date: parsed.data.ad_date,
        campaign_name: parsed.data.campaign_name,
        sales_id: parsed.data.sales_id || null,
        marketing_user_id: profile.id,
        daily_budget: Math.round(parsed.data.daily_budget),
        remaining_budget: Math.round(parsed.data.remaining_budget),
        ad_locations: parsed.data.ad_locations || null,
        impressions: parsed.data.impressions,
        clicks: parsed.data.clicks,
        cost: Math.round(parsed.data.cost),
        cpc,
        status: parsed.data.status,
        notes: parsed.data.notes || null,
      });
    }

    if (validPayloads.length === 0) {
      return NextResponse.json({ error: "Tidak ada baris valid untuk diimpor.", errors: errors.slice(0, 20) }, { status: 400 });
    }

    const { error: insErr } = await admin.from("marketing_google_ads").insert(validPayloads);
    if (insErr) return NextResponse.json({ error: insErr.message }, { status: 500 });

    await logAudit({
      actor: profile,
      action: "IMPORT",
      entity_type: "marketing_google_ads",
      new_data: { inserted: validPayloads.length, failed: errors.length },
    });

    return NextResponse.json({ inserted: validPayloads.length, failed: errors.length, errors: errors.slice(0, 20) }, { status: 201 });
  }

  // Mode Single Input Manual
  const parsed = createAdSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Validasi data iklan gagal." },
      { status: 400 }
    );
  }

  if (profile.role === "MARKETING" && parsed.data.sales_id && !allowedSalesIds.includes(parsed.data.sales_id)) {
    return NextResponse.json({ error: "Sales yang dipilih tidak termasuk dalam daftar pegangan Anda." }, { status: 403 });
  }

  const cpc = resolveCpc(parsed.data.cost, parsed.data.clicks, parsed.data.cpc);
  const payload = {
    ad_date: parsed.data.ad_date,
    campaign_name: parsed.data.campaign_name,
    sales_id: parsed.data.sales_id || null,
    marketing_user_id: profile.id,
    daily_budget: Math.round(parsed.data.daily_budget),
    remaining_budget: Math.round(parsed.data.remaining_budget),
    ad_locations: parsed.data.ad_locations || null,
    impressions: parsed.data.impressions,
    clicks: parsed.data.clicks,
    cost: Math.round(parsed.data.cost),
    cpc,
    status: parsed.data.status,
    notes: parsed.data.notes || null,
  };

  const { data, error } = await admin.from("marketing_google_ads").insert(payload).select("*").single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await logAudit({
    actor: profile,
    action: "CREATE",
    entity_type: "marketing_google_ads",
    entity_id: data.id,
    new_data: payload,
  });

  return NextResponse.json({ data }, { status: 201 });
}

export async function PATCH(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, WRITE_ROLES)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Format JSON tidak valid." }, { status: 400 });
  }

  const parsed = patchAdSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Validasi update gagal." },
      { status: 400 }
    );
  }

  const { id, ...rest } = parsed.data;
  const admin = getAdminSupabase();
  const { data: existing } = await admin.from("marketing_google_ads").select("*").eq("id", id).maybeSingle();
  if (!existing) return NextResponse.json({ error: "Data iklan tidak ditemukan." }, { status: 404 });

  if (profile.role === "MARKETING" && existing.marketing_user_id !== profile.id) {
    return NextResponse.json({ error: "Anda hanya dapat mengubah data iklan yang Anda input sendiri." }, { status: 403 });
  }

  const effCost = rest.cost !== undefined ? Math.round(rest.cost) : Number(existing.cost || 0);
  const effClicks = rest.clicks !== undefined ? rest.clicks : Number(existing.clicks || 0);
  const updates: Record<string, unknown> = {
    ...rest,
    ...(rest.daily_budget !== undefined ? { daily_budget: Math.round(rest.daily_budget) } : {}),
    ...(rest.remaining_budget !== undefined ? { remaining_budget: Math.round(rest.remaining_budget) } : {}),
    ...(rest.cost !== undefined ? { cost: effCost } : {}),
    cpc: resolveCpc(effCost, effClicks, rest.cpc),
  };

  const { data, error } = await admin.from("marketing_google_ads").update(updates).eq("id", id).select("*").single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await logAudit({
    actor: profile,
    action: "UPDATE",
    entity_type: "marketing_google_ads",
    entity_id: id,
    old_data: existing,
    new_data: updates,
  });

  return NextResponse.json({ data });
}

export async function DELETE(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, WRITE_ROLES)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  if (!id) return NextResponse.json({ error: "ID wajib diisi." }, { status: 400 });

  const admin = getAdminSupabase();
  const { data: existing } = await admin.from("marketing_google_ads").select("*").eq("id", id).maybeSingle();
  if (!existing) return NextResponse.json({ error: "Data iklan tidak ditemukan." }, { status: 404 });

  if (profile.role === "MARKETING" && existing.marketing_user_id !== profile.id) {
    return NextResponse.json({ error: "Anda hanya dapat menghapus data iklan yang Anda input sendiri." }, { status: 403 });
  }

  const { error } = await admin.from("marketing_google_ads").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await logAudit({
    actor: profile,
    action: "DELETE",
    entity_type: "marketing_google_ads",
    entity_id: id,
    old_data: existing,
  });

  return NextResponse.json({ deleted: true });
}
