import { NextResponse } from "next/server";
import { createServerSupabase } from "@/lib/supabase/server";
import { getSessionProfile, logAudit } from "@/lib/auth-server";

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (profile.role !== "ADMIN" && profile.role !== "MANAGER_SALES") {
    return NextResponse.json(
      { error: "Hanya Manager Sales atau Admin yang dapat mengubah data closing." },
      { status: 403 }
    );
  }

  const supabase = await createServerSupabase();
  const { data: existing } = await supabase
    .from("sales_transactions")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (!existing) return NextResponse.json({ error: "Data closing tidak ditemukan." }, { status: 404 });

  const body = await request.json();
  let nextUnitCount = existing.unit_count;
  if (body.unit_count !== undefined) {
    const rawUnit = Number(body.unit_count);
    if (!Number.isFinite(rawUnit) || !Number.isInteger(rawUnit) || rawUnit < 1) {
      return NextResponse.json(
        { error: "Jumlah Unit harus berupa bilangan bulat (integer) minimal 1." },
        { status: 400 }
      );
    }
    nextUnitCount = Math.trunc(rawUnit);
  }

  let nextJumlahPoin = existing.jumlah_poin ?? null;
  if (body.jumlah_poin !== undefined) {
    if (body.jumlah_poin === "" || body.jumlah_poin === null) {
      nextJumlahPoin = null;
    } else {
      const rawPoin = Number(String(body.jumlah_poin).replace(",", "."));
      if (!Number.isFinite(rawPoin) || rawPoin < 0) {
        return NextResponse.json({ error: "Jumlah Poin harus berupa angka >= 0." }, { status: 400 });
      }
      nextJumlahPoin = Number(rawPoin.toFixed(2));
    }
  }

  const nextCat = body.category || existing.category;
  const nextJenis =
    body.jenis_transaksi === "SEWA" || body.jenis_transaksi === "JUAL"
      ? body.jenis_transaksi
      : existing.jenis_transaksi || (String(nextCat).startsWith("SEWA") ? "SEWA" : "JUAL");
  const ym = String(body.transaction_date || existing.transaction_date || "").split("-");
  const fallbackSo = `SO/AJI/${ym[0] || new Date().getFullYear()}/${ym[1] || "01"}/${String(existing.id).slice(0, 4).toUpperCase()}`;

  const updates = {
    sales_id: (profile.role === "ADMIN" || profile.role === "MANAGER_SALES") && body.sales_id ? body.sales_id : existing.sales_id,
    transaction_date: body.transaction_date || existing.transaction_date,
    category: nextCat,
    jenis_transaksi: nextJenis,
    unit_count: nextUnitCount,
    jumlah_poin: nextJumlahPoin,
    nilai_transaksi: body.nilai_transaksi !== undefined ? Math.max(0, Number(body.nilai_transaksi) || 0) : existing.nilai_transaksi ?? 0,
    status_pengiriman: body.status_pengiriman !== undefined ? body.status_pengiriman : existing.status_pengiriman || "BELUM_DIKIRIM",
    status_kontrak_sewa: body.status_kontrak_sewa !== undefined ? body.status_kontrak_sewa : existing.status_kontrak_sewa || "BELUM_TERIMA",
    status_pembayaran: body.status_pembayaran !== undefined ? body.status_pembayaran : existing.status_pembayaran || "BELUM_LUNAS",
    so_number: existing.so_number || fallbackSo,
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
  if (profile.role !== "ADMIN" && profile.role !== "MANAGER_SALES") {
    return NextResponse.json(
      { error: "Hanya Manager Sales atau Admin yang dapat menghapus data closing." },
      { status: 403 }
    );
  }

  const supabase = await createServerSupabase();
  const { data: existing } = await supabase
    .from("sales_transactions")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (!existing) return NextResponse.json({ error: "Data closing tidak ditemukan." }, { status: 404 });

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
