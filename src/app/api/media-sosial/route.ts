import { NextResponse } from "next/server";
import { z } from "zod";
import { createServerSupabase } from "@/lib/supabase/server";
import { getSessionProfile, logAudit } from "@/lib/auth-server";

const optionalHttpUrl = z
  .string()
  .trim()
  .optional()
  .nullable()
  .transform((v) => (v && /^https?:\/\//i.test(v) ? v : null));

const socialMediaSchema = z.object({
  sales_id: z.string().uuid().optional(),
  upload_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal upload wajib format YYYY-MM-DD"),
  platform: z.enum(["INSTAGRAM", "FACEBOOK", "TIKTOK"]),
  content_type: z.enum(["REELS", "FEED", "STORY", "VIDEO", "CAROUSEL", "LIVE"]).default("REELS"),
  title: z.string().trim().min(2, "Judul/topik konten minimal 2 karakter").max(200),
  post_url: optionalHttpUrl,
  proof_url: optionalHttpUrl,
  notes: z.string().trim().max(1000).optional().nullable(),
});

export async function GET(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!["ADMIN", "MANAGER_SALES", "MANAGER_MARKETING", "MARKETING", "SALES"].includes(profile.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const salesIdParam = searchParams.get("salesId");
  const platform = searchParams.get("platform");

  const supabase = createServerSupabase();
  let query = supabase
    .from("sales_social_media")
    .select("*, sales:sales_id(id, name, sales_code, regional_id)")
    .order("upload_date", { ascending: false })
    .order("created_at", { ascending: false });

  if (profile.role === "SALES") {
    if (!profile.sales_id) {
      return NextResponse.json({ data: [], viewer: { role: profile.role, sales_id: null, full_name: profile.full_name } });
    }
    query = query.eq("sales_id", profile.sales_id);
  } else if (profile.role === "MARKETING") {
    if (!profile.marketing_id) {
      return NextResponse.json({ data: [], viewer: { role: profile.role, sales_id: null, full_name: profile.full_name } });
    }
    const { data: mySales } = await supabase.from("sales").select("id").eq("marketing_id", profile.marketing_id);
    const allowedIds = (mySales || []).map((s) => s.id);
    if (allowedIds.length === 0) {
      return NextResponse.json({ data: [], viewer: { role: profile.role, sales_id: null, full_name: profile.full_name } });
    }
    if (salesIdParam && salesIdParam !== "ALL" && allowedIds.includes(salesIdParam)) {
      query = query.eq("sales_id", salesIdParam);
    } else {
      query = query.in("sales_id", allowedIds);
    }
  } else if (salesIdParam && salesIdParam !== "ALL") {
    query = query.eq("sales_id", salesIdParam);
  }

  if (platform && ["INSTAGRAM", "FACEBOOK", "TIKTOK"].includes(platform)) {
    query = query.eq("platform", platform);
  }

  const { data, error } = await query.limit(1000);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({
    data: data || [],
    viewer: { role: profile.role, sales_id: profile.sales_id, full_name: profile.full_name },
  });
}

export async function POST(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (profile.role !== "SALES" && profile.role !== "ADMIN") {
    return NextResponse.json({ error: "Hanya Sales atau Admin yang dapat menambah task Media Sosial." }, { status: 403 });
  }

  const parsed = socialMediaSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Data tidak valid.", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const targetSalesId = profile.role === "SALES" ? profile.sales_id : parsed.data.sales_id;
  if (!targetSalesId) {
    return NextResponse.json({ error: "Identitas Sales wajib dipilih." }, { status: 400 });
  }

  const payload = {
    sales_id: targetSalesId,
    upload_date: parsed.data.upload_date,
    platform: parsed.data.platform,
    content_type: parsed.data.content_type,
    title: parsed.data.title,
    post_url: parsed.data.post_url || null,
    proof_url: parsed.data.proof_url || null,
    notes: parsed.data.notes || null,
    created_by: profile.id,
  };

  const supabase = createServerSupabase();
  const { data, error } = await supabase
    .from("sales_social_media")
    .insert(payload)
    .select("*, sales:sales_id(id, name, sales_code, regional_id)")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await logAudit({
    actor: profile,
    action: "CREATE",
    entity_type: "sales_social_media",
    entity_id: data.id,
    new_data: payload,
  });

  return NextResponse.json({ data }, { status: 201 });
}
