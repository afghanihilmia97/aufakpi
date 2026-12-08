import { NextResponse } from "next/server";
import { createServerSupabase } from "@/lib/supabase/server";
import { getSessionProfile, hasRole, logAudit } from "@/lib/auth-server";
import { pointSettingUpdateSchema } from "@/lib/validation";

export async function GET() {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.from("point_settings").select("*").order("category");
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ data });
}

export async function PUT(request: Request) {
  const profile = await getSessionProfile();
  if (!hasRole(profile, ["ADMIN", "MANAGER_SALES"])) {
    return NextResponse.json({ error: "Hanya Admin yang dapat mengubah pengaturan point." }, { status: 403 });
  }

  const body = await request.json();
  const parsed = pointSettingUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Validasi gagal", details: parsed.error.flatten() }, { status: 400 });
  }

  const supabase = await createServerSupabase();
  for (const item of parsed.data.settings) {
    await supabase
      .from("point_settings")
      .update({
        point_value: item.point_value,
        weight_percent: item.weight_percent,
        updated_by: profile!.id,
      })
      .eq("setting_key", item.setting_key);
  }

  await logAudit({
    actor: profile!,
    action: "SETTINGS_CHANGE",
    entity_type: "point_settings",
    new_data: parsed.data.settings,
  });

  return NextResponse.json({ message: "Pengaturan point berhasil diperbarui." });
}
