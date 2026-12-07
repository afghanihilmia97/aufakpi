import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { getSessionProfile, hasRole, logAudit } from "@/lib/auth-server";
import type { UserRole } from "@/types/database";

const ALLOWED_ROLES: UserRole[] = ["ADMIN", "MANAGER_MARKETING", "MARKETING"];

const optStr = (max = 1000) =>
  z.preprocess((v) => (v === "" ? null : v), z.string().trim().max(max).nullable().optional());

const createArticleSchema = z.object({
  publish_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal wajib format YYYY-MM-DD"),
  website_name: z.string().trim().min(1, "Nama website wajib diisi").max(120).default("Web Acoid"),
  title: z.string().trim().min(3, "Judul artikel minimal 3 karakter").max(300),
  article_url: optStr(1000),
  target_keyword: optStr(200),
  status: z.enum(["PUBLISHED", "DRAFT"]).default("PUBLISHED"),
  notes: optStr(1500),
});

const patchArticleSchema = createArticleSchema.partial().extend({
  id: z.string().uuid("ID artikel tidak valid"),
});

function getAdminSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );
}

export async function GET(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, ALLOWED_ROLES)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const period = (searchParams.get("period") || "").trim();
  const website = (searchParams.get("website") || "ALL").trim();

  const admin = getAdminSupabase();
  let query = admin
    .from("marketing_web_articles")
    .select("*")
    .order("publish_date", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(5000);

  if (profile.role === "MARKETING") {
    query = query.eq("created_by", profile.id);
  }
  if (/^\d{4}-\d{2}$/.test(period)) {
    const [y, m] = period.split("-").map(Number);
    const startDate = `${period}-01`;
    const nextMonth = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10);
    query = query.gte("publish_date", startDate).lt("publish_date", nextMonth);
  }
  if (website && website !== "ALL") {
    query = query.eq("website_name", website);
  }

  const { data, error } = await query;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({
    viewer: {
      id: profile.id,
      role: profile.role,
      full_name: profile.full_name,
    },
    data: data || [],
  });
}

export async function POST(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, ALLOWED_ROLES)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Format JSON tidak valid." }, { status: 400 });
  }

  const parsed = createArticleSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Validasi artikel gagal." },
      { status: 400 }
    );
  }

  const admin = getAdminSupabase();
  const payload = {
    ...parsed.data,
    created_by: profile.id,
    created_by_name: profile.full_name,
  };

  const { data, error } = await admin.from("marketing_web_articles").insert(payload).select("*").single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await logAudit({
    actor: profile,
    action: "CREATE",
    entity_type: "marketing_web_articles",
    entity_id: data.id,
    new_data: payload,
  });

  return NextResponse.json({ data }, { status: 201 });
}

export async function PATCH(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, ALLOWED_ROLES)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Format JSON tidak valid." }, { status: 400 });
  }

  const parsed = patchArticleSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Validasi update artikel gagal." },
      { status: 400 }
    );
  }

  const { id, ...updates } = parsed.data;
  const admin = getAdminSupabase();
  const { data: existing } = await admin.from("marketing_web_articles").select("*").eq("id", id).maybeSingle();
  if (!existing) return NextResponse.json({ error: "Artikel tidak ditemukan." }, { status: 404 });

  if (profile.role === "MARKETING" && existing.created_by !== profile.id) {
    return NextResponse.json({ error: "Anda hanya dapat mengubah artikel yang Anda buat sendiri." }, { status: 403 });
  }

  const { data, error } = await admin.from("marketing_web_articles").update(updates).eq("id", id).select("*").single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await logAudit({
    actor: profile,
    action: "UPDATE",
    entity_type: "marketing_web_articles",
    entity_id: id,
    old_data: existing,
    new_data: updates,
  });

  return NextResponse.json({ data });
}

export async function DELETE(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, ALLOWED_ROLES)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  if (!id) return NextResponse.json({ error: "ID wajib diisi." }, { status: 400 });

  const admin = getAdminSupabase();
  const { data: existing } = await admin.from("marketing_web_articles").select("*").eq("id", id).maybeSingle();
  if (!existing) return NextResponse.json({ error: "Artikel tidak ditemukan." }, { status: 404 });

  if (profile.role === "MARKETING" && existing.created_by !== profile.id) {
    return NextResponse.json({ error: "Anda hanya dapat menghapus artikel yang Anda buat sendiri." }, { status: 403 });
  }

  const { error } = await admin.from("marketing_web_articles").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await logAudit({
    actor: profile,
    action: "DELETE",
    entity_type: "marketing_web_articles",
    entity_id: id,
    old_data: existing,
  });

  return NextResponse.json({ deleted: true });
}
