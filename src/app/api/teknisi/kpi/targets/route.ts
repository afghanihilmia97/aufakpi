import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { getSessionProfile, hasRole, logAudit } from "@/lib/auth-server";

export const dynamic = "force-dynamic";

const targetUpdateSchema = z
  .object({
    target_pm_monthly: z.coerce.number().int().min(1).max(1000),
    target_service_monthly: z.coerce.number().int().min(1).max(1000),
    weight_pm: z.coerce.number().int().min(0).max(100),
    weight_service: z.coerce.number().int().min(0).max(100),
    weight_service_call: z.coerce.number().int().min(0).max(100),
    weight_attendance: z.coerce.number().int().min(0).max(100),
  })
  .refine(
    (d) =>
      d.weight_pm +
        d.weight_service +
        d.weight_service_call +
        d.weight_attendance ===
      100,
    {
      message: "Total bobot PM, Service, Service Call, dan Kehadiran harus tepat 100%.",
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

    const { data, error } = await admin
      .from("tech_kpi_targets")
      .upsert(
        {
          scope_key: "DEFAULT",
          ...parsed.data,
          updated_by: updatedBy,
          updated_at: nowIso,
        },
        { onConflict: "scope_key" }
      )
      .select(
        "scope_key, target_pm_monthly, target_service_monthly, weight_pm, weight_service, weight_service_call, weight_attendance, updated_by, updated_at"
      )
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    await logAudit({
      actor: profile,
      action: "UPDATE_TECH_KPI_TARGETS",
      entity_type: "tech_kpi_targets",
      entity_id: "DEFAULT",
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
