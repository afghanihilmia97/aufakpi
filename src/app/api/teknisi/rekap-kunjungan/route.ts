import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionProfile, hasRole, logAudit } from "@/lib/auth-server";
import { getTechBranchScope, isBranchNameAllowed } from "@/lib/tech-branch-scope";
import { getAdminSupabase, loadVisitRecapDataset } from "@/lib/tech-visit-recap";
import type { UserRole } from "@/types/database";

const ALLOWED_ROLES: UserRole[] = ["ADMIN", "MANAGER_TEKNISI", "KEPALA_TEKNISI"];

const upsertCellSchema = z.object({
  rental_machine_id: z.string().uuid("ID mesin tidak valid"),
  cabang: z.string().trim().min(1, "Cabang wajib diisi").max(120),
  konsumen: z.string().trim().max(300).nullable().optional(),
  period_year: z.number().int().min(2020).max(2100),
  period_month: z.number().int().min(1).max(12),
  visit_day: z.number().int().min(1).max(31),
  visit_code: z.enum(["PM", "CR", "PB", "FU", "LL", ""]),
  has_auto_source: z.boolean().optional().default(false),
  notes: z.string().trim().max(500).nullable().optional(),
});

const updateSettingsSchema = z.object({
  cabang: z.string().trim().min(1, "Cabang wajib diisi").max(120),
  period_year: z.number().int().min(2020).max(2100),
  period_month: z.number().int().min(1).max(12),
  working_days: z.number().int().min(1, "Hari kerja minimal 1").max(31, "Hari kerja maksimal 31"),
});

export async function GET(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, ALLOWED_ROLES)) {
    return NextResponse.json(
      { error: "Menu Rekap Kunjungan hanya dapat diakses oleh Admin, Manager Teknisi, dan Kepala Teknisi." },
      { status: 403 }
    );
  }

  const { searchParams } = new URL(request.url);
  const now = new Date();
  const requestedBranch = (searchParams.get("branch") || "").trim();
  const yearParam = Number(searchParams.get("year") || now.getFullYear());
  const monthParam = Number(searchParams.get("month") || now.getMonth() + 1);

  const year = Number.isFinite(yearParam) && yearParam >= 2020 && yearParam <= 2100 ? yearParam : now.getFullYear();
  const month = Number.isFinite(monthParam) && monthParam >= 1 && monthParam <= 12 ? monthParam : now.getMonth() + 1;

  const scope = await getTechBranchScope(profile);
  const result = await loadVisitRecapDataset({
    scope,
    requestedBranch: requestedBranch || undefined,
    year,
    month,
  });

  if (result.forbidden) {
    return NextResponse.json(
      { error: "Anda tidak memiliki izin melihat rekap kunjungan cabang tersebut." },
      { status: 403 }
    );
  }

  return NextResponse.json({
    viewer: {
      id: profile.id,
      role: profile.role,
      full_name: profile.full_name,
      unrestricted: scope.unrestricted,
    },
    ...result.dataset,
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

  const parsed = upsertCellSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Validasi sel kunjungan gagal." },
      { status: 400 }
    );
  }

  const d = parsed.data;
  const scope = await getTechBranchScope(profile);
  if (!scope.unrestricted && !isBranchNameAllowed(scope, d.cabang)) {
    return NextResponse.json(
      { error: "Anda tidak memiliki izin mengubah data di luar cabang wilayah Anda." },
      { status: 403 }
    );
  }

  const admin = getAdminSupabase();

  // Jika user mengosongkan sel yang tidak memiliki sumber otomatis PM/Service, hapus baris manualnya
  if (d.visit_code === "" && !d.has_auto_source) {
    const { error } = await admin
      .from("tech_visit_recap_entries")
      .delete()
      .eq("rental_machine_id", d.rental_machine_id)
      .eq("period_year", d.period_year)
      .eq("period_month", d.period_month)
      .eq("visit_day", d.visit_day);

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    await logAudit({
      actor: profile,
      action: "DELETE",
      entity_type: "tech_visit_recap_entries",
      new_data: d,
    });

    return NextResponse.json({ ok: true, deleted: true });
  }

  const payload = {
    rental_machine_id: d.rental_machine_id,
    cabang: d.cabang,
    konsumen: d.konsumen || null,
    period_year: d.period_year,
    period_month: d.period_month,
    visit_day: d.visit_day,
    visit_code: d.visit_code,
    notes: d.notes || null,
    updated_by: profile.full_name || profile.id,
    updated_at: new Date().toISOString(),
  };

  const { data, error } = await admin
    .from("tech_visit_recap_entries")
    .upsert(payload, { onConflict: "rental_machine_id,period_year,period_month,visit_day" })
    .select("*")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await logAudit({
    actor: profile,
    action: "UPDATE",
    entity_type: "tech_visit_recap_entries",
    entity_id: data.id,
    new_data: payload,
  });

  return NextResponse.json({ ok: true, data });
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

  const parsed = updateSettingsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Validasi hari kerja gagal." },
      { status: 400 }
    );
  }

  const d = parsed.data;
  const scope = await getTechBranchScope(profile);
  if (!scope.unrestricted && !isBranchNameAllowed(scope, d.cabang)) {
    return NextResponse.json(
      { error: "Anda tidak memiliki izin mengubah pengaturan di luar cabang wilayah Anda." },
      { status: 403 }
    );
  }

  const admin = getAdminSupabase();
  const payload = {
    cabang: d.cabang,
    period_year: d.period_year,
    period_month: d.period_month,
    working_days: d.working_days,
    updated_by: profile.full_name || profile.id,
    updated_at: new Date().toISOString(),
  };

  const { data, error } = await admin
    .from("tech_visit_recap_settings")
    .upsert(payload, { onConflict: "cabang,period_year,period_month" })
    .select("*")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await logAudit({
    actor: profile,
    action: "UPDATE",
    entity_type: "tech_visit_recap_settings",
    entity_id: data.id,
    new_data: payload,
  });

  return NextResponse.json({ ok: true, data });
}
