import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { getSessionProfile, logAudit } from "@/lib/auth-server";

function getAdminSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );
}

const checklistSchema = z.object({
  kebutuhan_jelas: z.boolean().default(false),
  budget_cocok: z.boolean().default(false),
  sudah_penawaran: z.boolean().default(false),
  responsif_visit: z.boolean().default(false),
  target_bulan_ini: z.boolean().default(false),
});

const createActivitySchema = z.object({
  pipeline_id: z.string().uuid("ID Pipeline tidak valid"),
  activity_type: z.enum(["Call", "WhatsApp", "Visit", "Penawaran", "Demo"]).default("Call"),
  notes: z.string().trim().min(2, "Catatan hasil aktivitas wajib diisi").max(2000),
  blocking_reason: z.preprocess((v) => (v === "" ? null : v), z.string().trim().max(1000).nullable().optional()),
  next_followup_date: z.preprocess(
    (v) => (v === "" ? null : v),
    z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal FU wajib YYYY-MM-DD").nullable().optional()
  ),
  target_closing_month: z.preprocess((v) => (v === "" ? null : v), z.string().trim().max(20).nullable().optional()),
  readiness_checklist: checklistSchema.optional(),
});

export async function GET(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!["ADMIN", "MANAGER_SALES", "MANAGER_MARKETING", "MARKETING", "SALES"].includes(profile.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const pipelineId = (searchParams.get("pipelineId") || "").trim();
  if (!pipelineId) return NextResponse.json({ error: "pipelineId wajib diisi" }, { status: 400 });

  const admin = getAdminSupabase();
  const { data: lead } = await admin
    .from("sales_pipeline")
    .select("id, sales_id")
    .eq("id", pipelineId)
    .maybeSingle();

  if (!lead) return NextResponse.json({ error: "Lead tidak ditemukan" }, { status: 404 });
  if (profile.role === "SALES" && lead.sales_id !== profile.sales_id) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { data, error } = await admin
    .from("sales_lead_activities")
    .select("*")
    .eq("pipeline_id", pipelineId)
    .order("activity_date", { ascending: false })
    .limit(200);

  if (error) {
    if (/does not exist|relation/i.test(error.message || "")) {
      return NextResponse.json({ data: [], migrationRequired: true });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ data: data || [] });
}

export async function POST(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!["ADMIN", "MANAGER_SALES", "SALES"].includes(profile.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const parsed = createActivitySchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Validasi aktivitas gagal." },
      { status: 400 }
    );
  }

  const admin = getAdminSupabase();
  const { data: lead } = await admin
    .from("sales_pipeline")
    .select("id, sales_id, nama, instansi")
    .eq("id", parsed.data.pipeline_id)
    .maybeSingle();

  if (!lead) return NextResponse.json({ error: "Lead tidak ditemukan." }, { status: 404 });
  if (profile.role === "SALES" && lead.sales_id !== profile.sales_id) {
    return NextResponse.json({ error: "Anda tidak dapat menambah aktivitas pada lead Sales lain." }, { status: 403 });
  }

  const cl = parsed.data.readiness_checklist || {
    kebutuhan_jelas: false,
    budget_cocok: false,
    sudah_penawaran: false,
    responsif_visit: false,
    target_bulan_ini: false,
  };
  const checkedCount = [
    cl.kebutuhan_jelas,
    cl.budget_cocok,
    cl.sudah_penawaran,
    cl.responsif_visit,
    cl.target_bulan_ini,
  ].filter(Boolean).length;
  const readinessScore = checkedCount * 20;
  const nowIso = new Date().toISOString();

  const { data: inserted, error: insErr } = await admin
    .from("sales_lead_activities")
    .insert({
      pipeline_id: lead.id,
      sales_id: lead.sales_id,
      activity_date: nowIso,
      activity_type: parsed.data.activity_type,
      notes: parsed.data.notes,
      blocking_reason: parsed.data.blocking_reason || null,
      next_followup_date: parsed.data.next_followup_date || null,
      readiness_checklist: cl,
      readiness_score: readinessScore,
      created_by: profile.id,
    })
    .select("*")
    .single();

  if (insErr) return NextResponse.json({ error: insErr.message }, { status: 500 });

  const kualifikasi = readinessScore >= 70 ? "HOT" : readinessScore >= 40 ? "WARM" : "COLD";
  const leadUpdate: Record<string, unknown> = {
    last_activity_at: nowIso,
    readiness_score: readinessScore,
    kualifikasi,
    blocking_reason: parsed.data.blocking_reason || null,
    next_followup_date: parsed.data.next_followup_date || null,
  };
  if (parsed.data.target_closing_month) {
    leadUpdate.target_closing_month = parsed.data.target_closing_month;
  }

  await admin.from("sales_pipeline").update(leadUpdate).eq("id", lead.id);

  await logAudit({
    actor: profile,
    action: "CREATE",
    entity_type: "sales_lead_activities",
    entity_id: inserted.id,
    new_data: { pipeline_id: lead.id, activity_type: parsed.data.activity_type, readiness_score: readinessScore },
  });

  return NextResponse.json({ data: inserted, leadUpdate }, { status: 201 });
}
