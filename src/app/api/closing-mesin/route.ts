import { NextResponse } from "next/server";
import { createServerSupabase } from "@/lib/supabase/server";
import { getSessionProfile, logAudit } from "@/lib/auth-server";

const ALLOWED_CATS = ["JUAL_BARU", "JUAL_REKONDISI", "EX_KANTOR", "SEWA_BW", "SEWA_COLOUR", "JUAL_HIGHSPEED"];

export async function GET(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!["ADMIN", "MANAGER_SALES", "SALES"].includes(profile.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const year = Number(searchParams.get("year") || new Date().getFullYear());
  const monthRaw = searchParams.get("month");
  const month = monthRaw === null ? new Date().getMonth() + 1 : Number(monthRaw);
  const salesIdParam = searchParams.get("salesId");
  const category = searchParams.get("category");

  // month = 0 -> seluruh bulan dalam tahun tersebut
  let start: string;
  let end: string;
  if (month >= 1 && month <= 12) {
    start = `${year}-${String(month).padStart(2, "0")}-01`;
    const endDateObj = new Date(year, month, 0);
    end = `${year}-${String(month).padStart(2, "0")}-${String(endDateObj.getDate()).padStart(2, "0")}`;
  } else {
    start = `${year}-01-01`;
    end = `${year}-12-31`;
  }

  const supabase = await createServerSupabase();
  let query = supabase
    .from("sales_transactions")
    .select("*, sales:sales_id(id, name, sales_code, regional_id)")
    .gte("transaction_date", start)
    .lte("transaction_date", end)
    .order("transaction_date", { ascending: false })
    .order("created_at", { ascending: false });

  if (profile.role === "SALES") {
    if (!profile.sales_id) return NextResponse.json({ data: [] });
    query = query.eq("sales_id", profile.sales_id);
  } else if (salesIdParam && salesIdParam !== "ALL") {
    query = query.eq("sales_id", salesIdParam);
  }

  if (category && category !== "ALL") {
    query = query.eq("category", category);
  }

  const { data, error } = await query;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  // Daftar Sales untuk filter (hanya role non-SALES; Sales tetap hanya melihat datanya sendiri)
  let salesOptions: { id: string; name: string; sales_code: string }[] = [];
  if (profile.role !== "SALES") {
    const { data: sList } = await supabase.from("sales").select("id, name, sales_code").eq("is_active", true).order("name");
    salesOptions = sList || [];
  }

  return NextResponse.json({ data: data || [], viewer_role: profile.role, sales_options: salesOptions });
}

export async function POST(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (profile.role !== "SALES" && profile.role !== "ADMIN") {
    return NextResponse.json({ error: "Hanya Sales dan Admin yang dapat menginput data closing mesin." }, { status: 403 });
  }

  const body = await request.json();
  const targetSalesId = profile.role === "SALES" ? profile.sales_id : body.sales_id;
  if (!targetSalesId) return NextResponse.json({ error: "Identitas Sales wajib diisi." }, { status: 400 });
  if (!body.transaction_date) return NextResponse.json({ error: "Tanggal closing wajib diisi." }, { status: 400 });
  if (!ALLOWED_CATS.includes(body.category)) return NextResponse.json({ error: "Kategori closing tidak valid." }, { status: 400 });

  const unitCount = Math.max(1, Number(body.unit_count) || 1);
  const payload = {
    sales_id: targetSalesId,
    transaction_date: body.transaction_date,
    category: body.category,
    unit_count: unitCount,
    customer_name: String(body.customer_name || "").trim() || null,
    instansi: String(body.instansi || "").trim() || null,
    machine_type: String(body.machine_type || "").trim() || null,
    pipeline_id: body.pipeline_id || null,
    notes: String(body.notes || "").trim() || null,
    proof_url: typeof body.proof_url === "string" && /^https?:\/\//i.test(body.proof_url.trim()) ? body.proof_url.trim() : null,
    created_by: profile.id,
  };

  const supabase = await createServerSupabase();
  const { data, error } = await supabase
    .from("sales_transactions")
    .insert(payload)
    .select("*, sales:sales_id(id, name, sales_code, regional_id)")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await logAudit({
    actor: profile,
    action: "CREATE",
    entity_type: "sales_transactions",
    entity_id: data.id,
    new_data: payload,
  });

  return NextResponse.json({ data }, { status: 201 });
}
