import { NextResponse } from "next/server";
import { z } from "zod";
import { createServerSupabase } from "@/lib/supabase/server";
import { getSessionProfile, hasRole, logAudit } from "@/lib/auth-server";

const formulaSchema = z.object({
  mode: z.enum(["BOBOT_KOMPOSIT", "POIN_LANGSUNG"]),
  w_point: z.coerce.number().min(0).max(100),
  w_unit: z.coerce.number().min(0).max(100),
  w_call: z.coerce.number().min(0).max(100),
  w_pencapaian: z.coerce.number().min(0).max(100),
  w_hot_lead: z.coerce.number().min(0).max(100),
  m_point: z.coerce.number().min(0),
  m_unit: z.coerce.number().min(0),
  m_call: z.coerce.number().min(0),
  m_pencapaian: z.coerce.number().min(0),
  m_hot_lead: z.coerce.number().min(0),
});

export async function GET() {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.from("marketing_ranking_settings").select("*").eq("id", 1).single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ data });
}

export async function PUT(request: Request) {
  const profile = await getSessionProfile();
  if (!hasRole(profile, ["ADMIN", "MANAGER_MARKETING"])) {
    return NextResponse.json({ error: "Hanya Admin atau Manager Marketing yang dapat mengubah rumus ranking Marketing." }, { status: 403 });
  }
  const body = await request.json();
  const parsed = formulaSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Validasi gagal", details: parsed.error.flatten() }, { status: 400 });

  const supabase = await createServerSupabase();
  const { data, error } = await supabase
    .from("marketing_ranking_settings")
    .update({ ...parsed.data, updated_by: profile!.id, updated_at: new Date().toISOString() })
    .eq("id", 1)
    .select()
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await logAudit({ actor: profile!, action: "SETTINGS_CHANGE", entity_type: "marketing_ranking_settings", new_data: parsed.data });
  return NextResponse.json({ data });
}
