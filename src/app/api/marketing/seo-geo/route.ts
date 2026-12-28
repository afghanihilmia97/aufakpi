import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { getSessionProfile, hasRole } from "@/lib/auth-server";
import {
  buildDefaultSeedKeywords,
  hasAnyAiRecommendation,
  type SeoGeoHistoryItem,
  type SeoGeoResponse,
  type SeoGeoSummary,
  type SeoGeoTarget,
} from "@/lib/seo-geo";
import type { UserRole } from "@/types/database";

export const dynamic = "force-dynamic";

const READ_ROLES: UserRole[] = [
  "ADMIN",
  "MARKETING",
  "MANAGER_MARKETING",
  "SALES",
  "MANAGER_SALES",
];

const WRITE_ROLES: UserRole[] = ["ADMIN", "MARKETING", "MANAGER_MARKETING"];

const aiStatusEnum = z.enum([
  "TOP_1",
  "TOP_3",
  "DISEBUT",
  "BELUM_MUNCUL",
  "BELUM_DICEK",
]);

const categoryEnum = z.enum(["SEWA", "JUAL", "HARGA", "LAINNYA"]);

const optStr = (max = 500) =>
  z.preprocess(
    (v) => (v === "" ? null : v),
    z.string().trim().max(max).nullable().optional()
  );

const optPos = z.preprocess((v) => {
  if (v === undefined) return undefined;
  if (v === "" || v === null) return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.min(200, Math.round(n));
}, z.number().int().min(1).max(200).nullable().optional());

const createTargetSchema = z.object({
  keyword: z.string().trim().min(2, "Keyword minimal 2 karakter").max(200),
  category: categoryEnum.default("SEWA"),
  region_name: z.string().trim().min(2, "Daerah / Cabang wajib diisi").max(120),
  branch_code: optStr(20),
  target_url: optStr(600),
  ai_prompt: optStr(600),
  google_position: optPos,
  ai_google_overview: aiStatusEnum.optional().default("BELUM_DICEK"),
  ai_gemini: aiStatusEnum.optional().default("BELUM_DICEK"),
  ai_chatgpt: aiStatusEnum.optional().default("BELUM_DICEK"),
  ai_perplexity: aiStatusEnum.optional().default("BELUM_DICEK"),
  ai_citation_link: z.boolean().optional().default(false),
  seo_screenshot_url: optStr(1000),
  geo_screenshot_url: optStr(1000),
  competitors: optStr(600),
  notes: optStr(1000),
});

const updateTargetSchema = z.object({
  id: z.string().uuid("ID target tidak valid"),
  keyword: z.string().trim().min(2).max(200).optional(),
  category: categoryEnum.optional(),
  region_name: z.string().trim().min(2).max(120).optional(),
  branch_code: optStr(20),
  target_url: optStr(600),
  ai_prompt: optStr(600),
  google_position: optPos,
  ai_google_overview: aiStatusEnum.optional(),
  ai_gemini: aiStatusEnum.optional(),
  ai_chatgpt: aiStatusEnum.optional(),
  ai_perplexity: aiStatusEnum.optional(),
  ai_citation_link: z.boolean().optional(),
  seo_screenshot_url: optStr(1000),
  geo_screenshot_url: optStr(1000),
  competitors: optStr(600),
  notes: optStr(1000),
});

const TARGET_SELECT_COLS =
  "id, keyword, category, region_name, branch_code, target_url, google_position, prev_google_position, google_clicks, google_impressions, ai_prompt, ai_google_overview, ai_gemini, ai_chatgpt, ai_perplexity, ai_citation_link, seo_screenshot_url, geo_screenshot_url, competitors, notes, last_checked_at, updated_by_name, created_at, updated_at";

const HISTORY_SELECT_COLS =
  "id, target_id, keyword, region_name, category, google_position, ai_google_overview, ai_gemini, ai_chatgpt, ai_perplexity, ai_citation_link, seo_screenshot_url, geo_screenshot_url, checked_by_name, checked_at";

function getAdminSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

export async function GET(request: NextRequest) {
  try {
    const profile = await getSessionProfile();
    if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (!hasRole(profile, READ_ROLES)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const admin = getAdminSupabase();
    const { searchParams } = new URL(request.url);
    const targetId = (searchParams.get("target_id") || "").trim();

    // Riwayat 1 keyword target
    if (targetId) {
      const { data, error } = await admin
        .from("seo_geo_history")
        .select(HISTORY_SELECT_COLS)
        .eq("target_id", targetId)
        .order("checked_at", { ascending: false })
        .limit(50);

      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      return NextResponse.json(
        { history: (data || []) as SeoGeoHistoryItem[] },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    const [targetsRes, historyRes] = await Promise.all([
      admin
        .from("seo_geo_targets")
        .select(TARGET_SELECT_COLS)
        .order("region_name", { ascending: true })
        .order("category", { ascending: true })
        .order("keyword", { ascending: true })
        .limit(1000),
      admin
        .from("seo_geo_history")
        .select(HISTORY_SELECT_COLS)
        .order("checked_at", { ascending: false })
        .limit(20),
    ]);

    if (targetsRes.error) {
      return NextResponse.json({ error: targetsRes.error.message }, { status: 500 });
    }

    const targets = (targetsRes.data || []) as SeoGeoTarget[];
    const totalTargets = targets.length;
    const regionsSet = new Set(targets.map((t) => t.region_name.trim().toLowerCase()).filter(Boolean));
    const googlePage1Count = targets.filter(
      (t) => t.google_position !== null && t.google_position >= 1 && t.google_position <= 10
    ).length;
    const aiVisibleCount = targets.filter((t) => hasAnyAiRecommendation(t)).length;
    const aiCitationCount = targets.filter((t) => Boolean(t.ai_citation_link)).length;

    const categories: { key: "SEWA" | "JUAL" | "HARGA"; label: string }[] = [
      { key: "SEWA", label: "Sewa" },
      { key: "JUAL", label: "Jual" },
      { key: "HARGA", label: "Harga" },
    ];

    const categoryStats = categories.map((c) => {
      const subset = targets.filter((t) => t.category === c.key);
      return {
        category: c.key,
        label: c.label,
        total: subset.length,
        page1: subset.filter(
          (t) => t.google_position !== null && t.google_position >= 1 && t.google_position <= 10
        ).length,
        aiVisible: subset.filter((t) => hasAnyAiRecommendation(t)).length,
      };
    });

    const summary: SeoGeoSummary = {
      totalTargets,
      totalRegions: regionsSet.size,
      googlePage1Count,
      googlePage1Pct: totalTargets > 0 ? round1((googlePage1Count / totalTargets) * 100) : 0,
      aiVisibleCount,
      aiVisiblePct: totalTargets > 0 ? round1((aiVisibleCount / totalTargets) * 100) : 0,
      aiCitationCount,
      categoryStats,
    };

    const canEdit = hasRole(profile, WRITE_ROLES);
    const payload: SeoGeoResponse = {
      targets,
      summary,
      recentHistory: (historyRes.data || []) as SeoGeoHistoryItem[],
      canEdit,
      viewerRole: profile.role,
      isSalesView: profile.role === "SALES" || profile.role === "MANAGER_SALES",
    };

    return NextResponse.json(payload, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    console.error("[GET /api/marketing/seo-geo]", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal memuat data SEO & GEO." },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const profile = await getSessionProfile();
    if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (!hasRole(profile, WRITE_ROLES)) {
      return NextResponse.json(
        { error: "Forbidden: Hanya Admin, Marketing, dan Manager Marketing yang dapat mengubah target SEO & GEO." },
        { status: 403 }
      );
    }

    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const admin = getAdminSupabase();
    const actorName = profile.full_name || profile.email || "Marketing";

    // Action: 1-klik seed 33 keyword awal untuk 11 cabang aktif
    if (body.action === "seed_11_cabang") {
      const seedRows = buildDefaultSeedKeywords();
      const { data: existingRows, error: exErr } = await admin
        .from("seo_geo_targets")
        .select("keyword");
      if (exErr) return NextResponse.json({ error: exErr.message }, { status: 500 });

      const existingSet = new Set(
        (existingRows || []).map((r) => String(r.keyword || "").trim().toLowerCase())
      );

      const toInsert = seedRows
        .filter((r) => !existingSet.has(r.keyword.trim().toLowerCase()))
        .map((r) => ({
          ...r,
          ai_google_overview: "BELUM_DICEK",
          ai_gemini: "BELUM_DICEK",
          ai_chatgpt: "BELUM_DICEK",
          ai_perplexity: "BELUM_DICEK",
          ai_citation_link: false,
          updated_by_name: actorName,
        }));

      if (toInsert.length > 0) {
        const { error: insErr } = await admin.from("seo_geo_targets").insert(toInsert);
        if (insErr) return NextResponse.json({ error: insErr.message }, { status: 500 });
      }

      return NextResponse.json(
        {
          status: true,
          insertedCount: toInsert.length,
          skippedCount: seedRows.length - toInsert.length,
          totalGenerated: seedRows.length,
        },
        { status: 201 }
      );
    }

    const parsed = createTargetSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Data target keyword tidak valid." },
        { status: 400 }
      );
    }

    // Cek duplikat keyword (case-insensitive)
    const { data: dupRows } = await admin
      .from("seo_geo_targets")
      .select("id, keyword")
      .ilike("keyword", parsed.data.keyword)
      .limit(5);

    const exactDup = (dupRows || []).find(
      (r) => String(r.keyword || "").trim().toLowerCase() === parsed.data.keyword.toLowerCase()
    );
    if (exactDup) {
      return NextResponse.json(
        { error: `Keyword "${parsed.data.keyword}" sudah terdaftar.` },
        { status: 409 }
      );
    }

    const nowIso = new Date().toISOString();
    const hasInitialCheck =
      parsed.data.google_position != null ||
      parsed.data.ai_google_overview !== "BELUM_DICEK" ||
      parsed.data.ai_gemini !== "BELUM_DICEK" ||
      parsed.data.ai_chatgpt !== "BELUM_DICEK" ||
      parsed.data.ai_perplexity !== "BELUM_DICEK";

    const { data: created, error: createErr } = await admin
      .from("seo_geo_targets")
      .insert({
        ...parsed.data,
        last_checked_at: hasInitialCheck ? nowIso : null,
        updated_by_name: actorName,
        updated_at: nowIso,
      })
      .select(TARGET_SELECT_COLS)
      .single();

    if (createErr) return NextResponse.json({ error: createErr.message }, { status: 500 });

    if (hasInitialCheck && created) {
      await admin.from("seo_geo_history").insert({
        target_id: created.id,
        keyword: created.keyword,
        region_name: created.region_name,
        category: created.category,
        google_position: created.google_position,
        ai_google_overview: created.ai_google_overview,
        ai_gemini: created.ai_gemini,
        ai_chatgpt: created.ai_chatgpt,
        ai_perplexity: created.ai_perplexity,
        ai_citation_link: created.ai_citation_link,
        seo_screenshot_url: created.seo_screenshot_url,
        geo_screenshot_url: created.geo_screenshot_url,
        checked_by_name: actorName,
        checked_at: nowIso,
      });
    }

    return NextResponse.json({ data: created }, { status: 201 });
  } catch (err) {
    console.error("[POST /api/marketing/seo-geo]", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal menyimpan target SEO & GEO." },
      { status: 500 }
    );
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const profile = await getSessionProfile();
    if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (!hasRole(profile, WRITE_ROLES)) {
      return NextResponse.json(
        { error: "Forbidden: Anda tidak memiliki izin memperbarui target SEO & GEO." },
        { status: 403 }
      );
    }

    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const parsed = updateTargetSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Data update tidak valid." },
        { status: 400 }
      );
    }

    const admin = getAdminSupabase();
    const { id, ...fields } = parsed.data;

    const { data: existing, error: exErr } = await admin
      .from("seo_geo_targets")
      .select(TARGET_SELECT_COLS)
      .eq("id", id)
      .maybeSingle();

    if (exErr) return NextResponse.json({ error: exErr.message }, { status: 500 });
    if (!existing) {
      return NextResponse.json({ error: "Target keyword tidak ditemukan." }, { status: 404 });
    }

    const nowIso = new Date().toISOString();
    const actorName = profile.full_name || profile.email || "Marketing";

    let nextPrevPos = existing.prev_google_position;
    if (
      fields.google_position !== undefined &&
      fields.google_position !== existing.google_position &&
      existing.google_position !== null
    ) {
      nextPrevPos = existing.google_position;
    }

    const updatePayload: Record<string, unknown> = {
      ...fields,
      prev_google_position: nextPrevPos,
      last_checked_at: nowIso,
      updated_by_name: actorName,
      updated_at: nowIso,
    };

    const { data: updated, error: updErr } = await admin
      .from("seo_geo_targets")
      .update(updatePayload)
      .eq("id", id)
      .select(TARGET_SELECT_COLS)
      .single();

    if (updErr) return NextResponse.json({ error: updErr.message }, { status: 500 });

    // Catat 1 baris snapshot ke public.seo_geo_history
    const { error: histErr } = await admin.from("seo_geo_history").insert({
      target_id: updated.id,
      keyword: updated.keyword,
      region_name: updated.region_name,
      category: updated.category,
      google_position: updated.google_position,
      ai_google_overview: updated.ai_google_overview,
      ai_gemini: updated.ai_gemini,
      ai_chatgpt: updated.ai_chatgpt,
      ai_perplexity: updated.ai_perplexity,
      ai_citation_link: updated.ai_citation_link,
      seo_screenshot_url: updated.seo_screenshot_url,
      geo_screenshot_url: updated.geo_screenshot_url,
      checked_by_name: actorName,
      checked_at: nowIso,
    });

    if (histErr) {
      console.error("[PATCH /api/marketing/seo-geo] Gagal simpan history:", histErr);
    }

    return NextResponse.json({ data: updated });
  } catch (err) {
    console.error("[PATCH /api/marketing/seo-geo]", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal memperbarui target SEO & GEO." },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const profile = await getSessionProfile();
    if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (!hasRole(profile, WRITE_ROLES)) {
      return NextResponse.json(
        { error: "Forbidden: Anda tidak memiliki izin menghapus target SEO & GEO." },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(request.url);
    const id = (searchParams.get("id") || "").trim();
    if (!id) return NextResponse.json({ error: "Parameter id wajib diisi." }, { status: 400 });

    const admin = getAdminSupabase();
    const { error } = await admin.from("seo_geo_targets").delete().eq("id", id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    return NextResponse.json({ deleted: true, id });
  } catch (err) {
    console.error("[DELETE /api/marketing/seo-geo]", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal menghapus target SEO & GEO." },
      { status: 500 }
    );
  }
}
