import { NextResponse } from "next/server";
import { createServerSupabase } from "@/lib/supabase/server";
import { getSessionProfile, hasRole, logAudit } from "@/lib/auth-server";
import { targetUpdateSchema } from "@/lib/validation";

export async function POST(request: Request) {
  const profile = await getSessionProfile();
  if (!hasRole(profile, ["ADMIN"])) {
    return NextResponse.json({ error: "Hanya Admin yang dapat mengatur target bulanan." }, { status: 403 });
  }

  const body = await request.json();
  const parsed = targetUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Validasi gagal", details: parsed.error.flatten() }, { status: 400 });
  }

  const supabase = await createServerSupabase();
  const { data, error } = await supabase
    .from("monthly_targets")
    .upsert({ ...parsed.data, updated_by: profile!.id }, { onConflict: "sales_id,year,month" })
    .select()
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await logAudit({
    actor: profile!,
    action: "UPDATE",
    entity_type: "monthly_targets",
    entity_id: data.id,
    new_data: parsed.data,
  });

  return NextResponse.json({ data });
}
