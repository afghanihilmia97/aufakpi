import { NextResponse } from "next/server";
import { createServerSupabase } from "@/lib/supabase/server";
import { getSessionProfile, logAudit } from "@/lib/auth-server";

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (profile.role !== "SALES" && profile.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const supabase = await createServerSupabase();
  const { data: existing } = await supabase
    .from("sales_transactions")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (!existing) return NextResponse.json({ error: "Data closing tidak ditemukan." }, { status: 404 });
  if (profile.role === "SALES" && existing.sales_id !== profile.sales_id) {
    return NextResponse.json({ error: "Tidak dapat mengubah data closing milik Sales lain." }, { status: 403 });
  }

  const body = await request.json();
  const updates = {
    sales_id: profile.role === "ADMIN" && body.sales_id ? body.sales_id : existing.sales_id,
    transaction_date: body.transaction_date || existing.transaction_date,
    category: body.category || existing.category,
    unit_count: Math.max(1, Number(body.unit_count) || existing.unit_count),
    customer_name: body.customer_name !== undefined ? String(body.customer_name).trim() || null : existing.customer_name,
    instansi: body.instansi !== undefined ? String(body.instansi).trim() || null : existing.instansi,
    machine_type: body.machine_type !== undefined ? String(body.machine_type).trim() || null : existing.machine_type,
    notes: body.notes !== undefined ? String(body.notes).trim() || null : existing.notes,
    proof_url: body.proof_url !== undefined ? (typeof body.proof_url === "string" && /^https?:\/\//i.test(body.proof_url.trim()) ? body.proof_url.trim() : null) : existing.proof_url,
    updated_at: new Date().toISOString(),
  };

  const { data, error } = await supabase
    .from("sales_transactions")
    .update(updates)
    .eq("id", id)
    .select("*, sales:sales_id(id, name, sales_code, regional_id)")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  // Jika closing ini berasal dari Pipeline, samakan kategori & unit di Pipeline agar edit Pipeline berikutnya tidak menimpa koreksi ini
  if (existing.pipeline_id) {
    await supabase
      .from("sales_pipeline")
      .update({ closing_category: updates.category, closing_unit: updates.unit_count })
      .eq("id", existing.pipeline_id);
  }

  await logAudit({
    actor: profile,
    action: "UPDATE",
    entity_type: "sales_transactions",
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
    .from("sales_transactions")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (!existing) return NextResponse.json({ error: "Data closing tidak ditemukan." }, { status: 404 });
  if (profile.role === "SALES" && existing.sales_id !== profile.sales_id) {
    return NextResponse.json({ error: "Tidak dapat menghapus data closing milik Sales lain." }, { status: 403 });
  }

  const { error } = await supabase.from("sales_transactions").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await logAudit({
    actor: profile,
    action: "DELETE",
    entity_type: "sales_transactions",
    entity_id: id,
    old_data: existing,
  });

  return NextResponse.json({ success: true });
}
