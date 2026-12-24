import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { getSessionProfile, hasRole, logAudit } from "@/lib/auth-server";

export const dynamic = "force-dynamic";

const targetUpdateSchema = z
  .object({
    scope_key: z
      .string()
      .trim()
      .optional()
      .default("DEFAULT")
      .refine(
        (v) => v === "DEFAULT" || (v.startsWith("TECH:") && v.length > 5),
        "scope_key harus DEFAULT atau TECH:<technician_id>."
      ),
    target_pm_monthly: z.coerce.number().int().min(1).max(1000),
    target_service_monthly: z.coerce.number().int().min(1).max(1000),
    max_repeat_cr_monthly: z.coerce.number().int().min(1).max(100).default(3),
    repeat_cr_window_days: z.coerce.number().int().min(1).max(60).default(7),
    weight_pm: z.coerce.number().int().min(0).max(100),
    weight_service: z.coerce.number().int().min(0).max(100),
    weight_service_call: z.coerce.number().int().min(0).max(100),
    weight_attendance: z.coerce.number().int().min(0).max(100),
    weight_repeat_cr: z.coerce.number().int().min(0).max(100).default(15),
  })
  .refine(
    (d) =>
      d.weight_pm +
        d.weight_service +
        d.weight_service_call +
        d.weight_attendance +
        d.weight_repeat_cr ===
      100,
    {
      message:
        "Total bobot PM, Service, Service Call, Kehadiran, dan CR Berulang harus tepat 100%.",
    }
  );

function getAdminSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );
}

export async function PUT(request: NextRequest) {
  try {
    const profile = await getSessionProfile();
    if (!profile) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!hasRole(profile, ["ADMIN", "MANAGER_TEKNISI"])) {
      return NextResponse.json(
        { error: "Hanya Admin dan Manager Teknisi yang dapat mengubah target & bobot KPI." },
        { status: 403 }
      );
    }

    const body = await request.json().catch(() => null);
    const parsed = targetUpdateSchema.safeParse(body);
    if (!parsed.success) {
      const firstErr = parsed.error.issues[0]?.message || "Data target & bobot tidak valid.";
      return NextResponse.json({ error: firstErr }, { status: 400 });
    }

    const admin = getAdminSupabase();
    const updatedBy = profile.full_name || profile.email || "Manager Teknisi";
    const nowIso = new Date().toISOString();
    const scopeKey = parsed.data.scope_key;

    const { data, error } = await admin
      .from("tech_kpi_targets")
      .upsert(
        {
          scope_key: scopeKey,
          target_pm_monthly: parsed.data.target_pm_monthly,
          target_service_monthly: parsed.data.target_service_monthly,
          max_repeat_cr_monthly: parsed.data.max_repeat_cr_monthly,
          repeat_cr_window_days: parsed.data.repeat_cr_window_days,
          weight_pm: parsed.data.weight_pm,
          weight_service: parsed.data.weight_service,
          weight_service_call: parsed.data.weight_service_call,
          weight_attendance: parsed.data.weight_attendance,
          weight_repeat_cr: parsed.data.weight_repeat_cr,
          updated_by: updatedBy,
          updated_at: nowIso,
        },
        { onConflict: "scope_key" }
      )
      .select(
        "scope_key, target_pm_monthly, target_service_monthly, max_repeat_cr_monthly, repeat_cr_window_days, weight_pm, weight_service, weight_service_call, weight_attendance, weight_repeat_cr, updated_by, updated_at"
      )
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    await logAudit({
      actor: profile,
      action: "UPDATE_TECH_KPI_TARGETS",
      entity_type: "tech_kpi_targets",
      entity_id: scopeKey,
      new_data: parsed.data,
    }).catch(() => {});

    return NextResponse.json({ targets: data });
  } catch (err) {
    console.error("[PUT /api/teknisi/kpi/targets]", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal menyimpan target KPI." },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const profile = await getSessionProfile();
    if (!profile) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!hasRole(profile, ["ADMIN", "MANAGER_TEKNISI"])) {
      return NextResponse.json(
        { error: "Hanya Admin dan Manager Teknisi yang dapat mereset target KPI." },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(request.url);
    const scopeKey = (searchParams.get("scope_key") || "").trim();

    if (!scopeKey || scopeKey === "DEFAULT" || !scopeKey.startsWith("TECH:") || scopeKey.length <= 5) {
      return NextResponse.json(
        { error: "Hanya target khusus teknisi (TECH:<id>) yang dapat direset ke Default." },
        { status: 400 }
      );
    }

    const admin = getAdminSupabase();
    const { error } = await admin
      .from("tech_kpi_targets")
      .delete()
      .eq("scope_key", scopeKey);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    await logAudit({
      actor: profile,
      action: "RESET_TECH_KPI_TARGET",
      entity_type: "tech_kpi_targets",
      entity_id: scopeKey,
    }).catch(() => {});

    return NextResponse.json({ deleted: true, scope_key: scopeKey });
  } catch (err) {
    console.error("[DELETE /api/teknisi/kpi/targets]", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal mereset target KPI." },
      { status: 500 }
    );
  }
}
