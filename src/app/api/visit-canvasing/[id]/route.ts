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

const optionalHttpUrl = z
  .string()
  .trim()
  .optional()
  .nullable()
  .transform((v) => (v && /^https?:\/\//i.test(v) ? v : null));

const optionalCoord = (min: number, max: number) =>
  z.preprocess(
    (v) => (v === undefined ? undefined : v === "" || v === null ? null : typeof v === "string" ? Number(v) : v),
    z.number().min(min).max(max).nullable().optional()
  );

const optionalEmptyToNull = <T extends z.ZodTypeAny>(schema: T) =>
  z.preprocess((v) => (v === "" ? null : v), schema.nullable().optional());

const VISIT_OUTCOMES = [
  "Minta Penawaran",
  "Butuh Demo Mesin",
  "Negosiasi",
  "Closing / Deal",
  "Belum Minat",
] as const;

const updateVisitSchema = z.object({
  sales_id: z.string().uuid().optional(),
  visit_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  visit_time: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/).optional(),
  visit_type: z.enum(["VISIT", "CANVASING"]).optional(),
  customer_name: z.string().trim().min(2).max(160).optional(),
  instansi: z.string().trim().min(1).max(160).optional(),
  phone: z.string().trim().max(40).optional().nullable(),
  location: z.string().trim().min(2).max(500).optional(),
  tujuan_visit: optionalEmptyToNull(z.string().trim().max(300)),
  status: z.enum(["TERJADWAL", "SELESAI", "BATAL"]).optional(),
  notes: z.string().trim().max(1500).optional().nullable(),
  proof_url: optionalHttpUrl,
  checkin_lat: optionalCoord(-90, 90),
  checkin_lng: optionalCoord(-180, 180),
  checkin_at: optionalEmptyToNull(z.string().trim().min(1).max(64)),
  outcome: optionalEmptyToNull(z.enum(VISIT_OUTCOMES)),
  follow_up_date: optionalEmptyToNull(
    z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal follow-up wajib format YYYY-MM-DD")
  ),
  pipeline_id: optionalEmptyToNull(z.string().uuid("Pipeline ID tidak valid")),
});

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!["SALES", "MANAGER_SALES", "ADMIN"].includes(profile.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const admin = getAdminSupabase();
  const { data: existing } = await admin
    .from("sales_visits")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (!existing) return NextResponse.json({ error: "Jadwal kunjungan tidak ditemukan." }, { status: 404 });
  if (profile.role === "SALES" && existing.sales_id !== profile.sales_id) {
    return NextResponse.json({ error: "Tidak dapat mengubah jadwal kunjungan milik Sales lain." }, { status: 403 });
  }

  const parsed = updateVisitSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Validasi gagal.", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const nowIso = new Date().toISOString();
  const updates = {
    ...parsed.data,
    updated_at: nowIso,
  };

  const { data, error } = await admin
    .from("sales_visits")
    .update(updates)
    .eq("id", id)
    .select("*, sales:sales_id(id, name, sales_code, regional_id)")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  // Sinkronkan otomatis ke Riwayat Activity Pipeline saat visit diselesaikan & terhubung ke leads
  const linkedPipelineId = data.pipeline_id || existing.pipeline_id;
  const justCompleted = parsed.data.status === "SELESAI" && existing.status !== "SELESAI";
  if (justCompleted && linkedPipelineId) {
    try {
      const activityNote = [
        data.tujuan_visit ? `Tujuan: ${data.tujuan_visit}` : null,
        data.outcome ? `Hasil: ${data.outcome}` : null,
        data.notes ? `Catatan: ${data.notes}` : null,
        data.checkin_lat && data.checkin_lng
          ? `GPS: ${Number(data.checkin_lat).toFixed(5)}, ${Number(data.checkin_lng).toFixed(5)}`
          : null,
      ]
        .filter(Boolean)
        .join(" • ") || "Visit selesai dilaksanakan.";

      await admin.from("sales_lead_activities").insert({
        pipeline_id: linkedPipelineId,
        activity_type: "Visit",
        notes: activityNote,
        next_followup_date: data.follow_up_date || null,
        created_by: profile.id,
        created_by_name: profile.full_name,
      });

      const pipeUpdate: Record<string, unknown> = { last_activity_at: nowIso };
      if (data.follow_up_date) pipeUpdate.next_followup_date = data.follow_up_date;
      await admin.from("sales_pipelines").update(pipeUpdate).eq("id", linkedPipelineId);
    } catch {
      // Jangan gagalkan update visit jika sync activity bermasalah
    }
  }

  await logAudit({
    actor: profile,
    action: "UPDATE",
    entity_type: "sales_visits",
    entity_id: id,
    old_data: existing,
    new_data: updates,
  });

  return NextResponse.json({ data });
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!["SALES", "MANAGER_SALES", "ADMIN"].includes(profile.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const admin = getAdminSupabase();
  const { data: existing } = await admin
    .from("sales_visits")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (!existing) return NextResponse.json({ error: "Jadwal kunjungan tidak ditemukan." }, { status: 404 });
  if (profile.role === "SALES" && existing.sales_id !== profile.sales_id) {
    return NextResponse.json({ error: "Tidak dapat menghapus jadwal kunjungan milik Sales lain." }, { status: 403 });
  }

  const { error } = await admin.from("sales_visits").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await logAudit({
    actor: profile,
    action: "DELETE",
    entity_type: "sales_visits",
    entity_id: id,
    old_data: existing,
  });

  return NextResponse.json({ deleted: true });
}
