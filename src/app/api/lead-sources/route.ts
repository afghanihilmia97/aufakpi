import { NextResponse } from "next/server";
import { z } from "zod";
import { createServerSupabase } from "@/lib/supabase/server";
import { getSessionProfile, hasRole, logAudit } from "@/lib/auth-server";

const sourceSchema = z.object({
  name: z.string().trim().min(2, "Nama Sumber Lead minimal 2 karakter").max(120),
});

export async function GET() {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.from("lead_sources").select("*").order("name");
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ data });
}

export async function POST(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, ["ADMIN", "SALES", "MANAGER_SALES", "MANAGER_MARKETING", "MARKETING"])) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await request.json();
  const parsed = sourceSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Validasi gagal", details: parsed.error.flatten() }, { status: 400 });

  const supabase = await createServerSupabase();
  const { data, error } = await supabase
    .from("lead_sources")
    .upsert({ name: parsed.data.name, created_by: profile.id }, { onConflict: "name" })
    .select()
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await logAudit({ actor: profile, action: "CREATE", entity_type: "lead_sources", entity_id: data.id, new_data: { name: parsed.data.name } });
  return NextResponse.json({ data }, { status: 201 });
}

export async function PATCH(request: Request) {
  const profile = await getSessionProfile();
  if (!hasRole(profile, ["ADMIN", "MANAGER_SALES", "MANAGER_MARKETING"])) {
    return NextResponse.json({ error: "Hanya Admin atau Manager yang dapat mengubah master Sumber Lead." }, { status: 403 });
  }

  const { id, old_name, name } = await request.json();
  const parsed = sourceSchema.safeParse({ name });
  if (!id || !parsed.success) return NextResponse.json({ error: "ID dan nama baru wajib valid." }, { status: 400 });

  const supabase = await createServerSupabase();
  const { data, error } = await supabase
    .from("lead_sources")
    .update({ name: parsed.data.name })
    .eq("id", id)
    .select()
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  if (old_name) {
    await supabase.from("sales_pipeline").update({ sumber_lead: parsed.data.name }).eq("sumber_lead", old_name);
  }
  await logAudit({ actor: profile!, action: "UPDATE", entity_type: "lead_sources", entity_id: id, old_data: { old_name }, new_data: { name: parsed.data.name } });
  return NextResponse.json({ data });
}

export async function DELETE(request: Request) {
  const profile = await getSessionProfile();
  if (!hasRole(profile, ["ADMIN", "MANAGER_SALES", "MANAGER_MARKETING"])) {
    return NextResponse.json({ error: "Hanya Admin atau Manager yang dapat menghapus master Sumber Lead." }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  if (!id) return NextResponse.json({ error: "ID wajib diisi." }, { status: 400 });

  const supabase = await createServerSupabase();
  const { error } = await supabase.from("lead_sources").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await logAudit({ actor: profile!, action: "DELETE", entity_type: "lead_sources", entity_id: id });
  return NextResponse.json({ deleted: true });
}
