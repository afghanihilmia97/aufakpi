import { NextResponse } from "next/server";
import { createServerSupabase } from "@/lib/supabase/server";
import { getSessionProfile, logAudit } from "@/lib/auth-server";
import { activityInputSchema } from "@/lib/validation";

export async function GET(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(request.url);
  const startDate = searchParams.get("startDate");
  const endDate = searchParams.get("endDate");
  const salesIdParam = searchParams.get("salesId");

  const supabase = await createServerSupabase();
  let query = supabase
    .from("daily_activities")
    .select("*, sales:sales_id(id, name, sales_code, regional_id), transactions:sales_transactions(*)")
    .order("activity_date", { ascending: false });

  if (profile.role === "SALES") {
    if (!profile.sales_id) return NextResponse.json({ data: [] });
    query = query.eq("sales_id", profile.sales_id);
  } else if (salesIdParam) {
    query = query.eq("sales_id", salesIdParam);
  }

  if (startDate) query = query.gte("activity_date", startDate);
  if (endDate) query = query.lte("activity_date", endDate);

  const { data, error } = await query;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ data });
}

export async function POST(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (profile.role !== "ADMIN" && profile.role !== "SALES") {
    return NextResponse.json({ error: "Hanya Sales atau Admin yang dapat menginput aktivitas." }, { status: 403 });
  }

  const body = await request.json();
  const parsed = activityInputSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Validasi gagal", details: parsed.error.flatten() }, { status: 400 });
  }

  const targetSalesId = profile.role === "SALES" ? profile.sales_id : parsed.data.sales_id;
  if (!targetSalesId) {
    return NextResponse.json({ error: "Identitas Sales wajib diisi." }, { status: 400 });
  }

  const supabase = await createServerSupabase();

  // Validasi anti-duplikat per Sales per Tanggal
  const { data: existing } = await supabase
    .from("daily_activities")
    .select("id")
    .eq("sales_id", targetSalesId)
    .eq("activity_date", parsed.data.activity_date)
    .maybeSingle();

  if (existing) {
    return NextResponse.json(
      { error: `Aktivitas untuk tanggal ${parsed.data.activity_date} sudah ada. Gunakan mode Edit untuk memperbarui.` },
      { status: 409 }
    );
  }

  const { data: activity, error: actErr } = await supabase
    .from("daily_activities")
    .insert({
      sales_id: targetSalesId,
      activity_date: parsed.data.activity_date,
      call_prospek: parsed.data.call_prospek,
      call_non_prospek: parsed.data.call_non_prospek,
      notes: parsed.data.notes,
      created_by: profile.id,
    })
    .select()
    .single();

  if (actErr || !activity) {
    return NextResponse.json({ error: actErr?.message || "Gagal menyimpan aktivitas." }, { status: 500 });
  }

  if (parsed.data.transactions.length > 0) {
    const txPayload = parsed.data.transactions.map((t) => ({
      activity_id: activity.id,
      sales_id: targetSalesId,
      transaction_date: parsed.data.activity_date,
      category: t.category,
      unit_count: t.unit_count,
      notes: t.notes,
      proof_url: t.proof_url ?? null,
      created_by: profile.id,
    }));
    const { error: txErr } = await supabase.from("sales_transactions").insert(txPayload);
    if (txErr) {
      return NextResponse.json({ error: txErr.message }, { status: 500 });
    }
  }

  await logAudit({
    actor: profile,
    action: "CREATE",
    entity_type: "daily_activities",
    entity_id: activity.id,
    new_data: parsed.data,
  });

  return NextResponse.json({ data: activity }, { status: 201 });
}
