import { NextResponse } from "next/server";
import { z } from "zod";
import { createServerSupabase } from "@/lib/supabase/server";
import { getSessionProfile, logAudit } from "@/lib/auth-server";

const updateSchema = z.object({
  input_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  contact_name: z.string().trim().min(2).max(150).optional(),
  company_name: z.string().trim().min(2).max(200).optional(),
  phone: z.string().trim().min(6).max(40).optional(),
  address: z.string().trim().max(250).optional().nullable(),
  source_category: z.string().trim().min(2).max(80).optional(),
  notes: z.string().trim().max(1000).optional().nullable(),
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
    .from("sales_databases")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (!existing) return NextResponse.json({ error: "Data tidak ditemukan." }, { status: 404 });
  if (profile.role === "SALES" && existing.sales_id !== profile.sales_id) {
    return NextResponse.json({ error: "Tidak dapat mengubah data milik Sales lain." }, { status: 403 });
  }

  const parsed = updateSchema.safeParse(await request.json());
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
    .from("sales_databases")
    .update(updates)
    .eq("id", id)
    .select("*, sales:sales_id(id, name, sales_code, regional_id)")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await logAudit({
    actor: profile,
    action: "UPDATE",
    entity_type: "sales_databases",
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
    .from("sales_databases")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (!existing) return NextResponse.json({ error: "Data tidak ditemukan." }, { status: 404 });
  if (profile.role === "SALES" && existing.sales_id !== profile.sales_id) {
    return NextResponse.json({ error: "Tidak dapat menghapus data milik Sales lain." }, { status: 403 });
  }

  const { error } = await supabase.from("sales_databases").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await logAudit({
    actor: profile,
    action: "DELETE",
    entity_type: "sales_databases",
    entity_id: id,
    old_data: existing,
  });

  return NextResponse.json({ deleted: true });
}
