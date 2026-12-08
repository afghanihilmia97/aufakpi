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
  visit_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  visit_time: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/).optional(),
  visit_type: z.enum(["VISIT", "CANVASING"]).optional(),
  customer_name: z.string().trim().min(2).max(160).optional(),
  instansi: z.string().trim().min(1).max(160).optional(),
  phone: z.string().trim().max(40).optional().nullable(),
  location: z.string().trim().min(2).max(500).optional(),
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
  if (profile.role !== "SALES" && profile.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const supabase = await createServerSupabase();
  const { data: existing } = await supabase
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

  const updates = {
    ...parsed.data,
    updated_at: new Date().toISOString(),
  };

  const { data, error } = await supabase
    .from("sales_visits")
    .update(updates)
    .eq("id", id)
    .select("*, sales:sales_id(id, name, sales_code, regional_id)")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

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
  if (profile.role !== "SALES" && profile.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const supabase = await createServerSupabase();
  const { data: existing } = await supabase
    .from("sales_visits")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (!existing) return NextResponse.json({ error: "Jadwal kunjungan tidak ditemukan." }, { status: 404 });
  if (profile.role === "SALES" && existing.sales_id !== profile.sales_id) {
    return NextResponse.json({ error: "Tidak dapat menghapus jadwal kunjungan milik Sales lain." }, { status: 403 });
  }

  const { error } = await supabase.from("sales_visits").delete().eq("id", id);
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
