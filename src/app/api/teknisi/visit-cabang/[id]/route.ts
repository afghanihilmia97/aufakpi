import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { getSessionProfile, hasRole, logAudit } from "@/lib/auth-server";
import type { UserRole } from "@/types/database";

const WRITE_ROLES: UserRole[] = ["ADMIN", "MANAGER_TEKNISI"];

const optStr = (max = 2000) =>
  z.preprocess((v) => (v === "" ? null : v), z.string().trim().max(max).nullable().optional());
const optDate = z.preprocess(
  (v) => (v === "" ? null : v),
  z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal wajib YYYY-MM-DD").nullable().optional()
);

const patchVisitSchema = z.object({
  visit_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  visit_end_date: optDate,
  branch_name: z.string().trim().min(2).max(120).optional(),
  visitor_name: z.string().trim().min(2).max(160).optional(),
  agenda: z.string().trim().min(3).max(2000).optional(),
  status: z.enum(["TERJADWAL", "BERLANGSUNG", "SELESAI", "DIBATALKAN"]).optional(),
  result_notes: optStr(3000),
  photo_url: optStr(1000),
});

function getAdminSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, WRITE_ROLES)) {
    return NextResponse.json(
      { error: "Hanya Admin atau Manager Teknisi yang dapat mengubah jadwal visit cabang." },
      { status: 403 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Format JSON tidak valid." }, { status: 400 });
  }

  const parsed = patchVisitSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Validasi update gagal." },
      { status: 400 }
    );
  }

  const admin = getAdminSupabase();
  const { data: existing } = await admin
    .from("tech_branch_visits")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (!existing) return NextResponse.json({ error: "Jadwal visit tidak ditemukan." }, { status: 404 });

  const effStart = parsed.data.visit_date || existing.visit_date;
  const effEnd = parsed.data.visit_end_date !== undefined ? parsed.data.visit_end_date : existing.visit_end_date;
  if (effEnd && effEnd < effStart) {
    return NextResponse.json(
      { error: "Tanggal selesai tidak boleh lebih awal dari tanggal kunjungan." },
      { status: 400 }
    );
  }

  const updates = {
    ...parsed.data,
    updated_at: new Date().toISOString(),
  };

  const { data, error } = await admin
    .from("tech_branch_visits")
    .update(updates)
    .eq("id", id)
    .select("*")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await logAudit({
    actor: profile,
    action: "UPDATE",
    entity_type: "tech_branch_visits",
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
  if (!hasRole(profile, WRITE_ROLES)) {
    return NextResponse.json(
      { error: "Hanya Admin atau Manager Teknisi yang dapat menghapus jadwal visit cabang." },
      { status: 403 }
    );
  }

  const admin = getAdminSupabase();
  const { data: existing } = await admin
    .from("tech_branch_visits")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (!existing) return NextResponse.json({ error: "Jadwal visit tidak ditemukan." }, { status: 404 });

  const { error } = await admin.from("tech_branch_visits").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await logAudit({
    actor: profile,
    action: "DELETE",
    entity_type: "tech_branch_visits",
    entity_id: id,
    old_data: existing,
  });

  return NextResponse.json({ deleted: true });
}
