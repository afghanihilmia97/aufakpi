import { NextResponse } from "next/server";
import { z } from "zod";
import { createServerSupabase } from "@/lib/supabase/server";
import { getSessionProfile, logAudit } from "@/lib/auth-server";

const ALLOWED_VIEW_ROLES = ["ADMIN", "MANAGER_SALES", "MANAGER_MARKETING", "SALES"];

const salesDatabaseSchema = z.object({
  sales_id: z.string().uuid().optional(),
  input_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal input wajib format YYYY-MM-DD"),
  contact_name: z.string().trim().min(2, "Nama kontak / PIC minimal 2 karakter").max(150),
  company_name: z.string().trim().min(2, "Instansi / Perusahaan minimal 2 karakter").max(200),
  phone: z.string().trim().min(6, "No. WA / Telepon minimal 6 karakter").max(40),
  address: z.string().trim().max(250).optional().nullable(),
  source_category: z.string().trim().min(2, "Sumber / Kategori wajib diisi").max(80),
  notes: z.string().trim().max(1000).optional().nullable(),
});

export async function GET(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!ALLOWED_VIEW_ROLES.includes(profile.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const salesIdParam = searchParams.get("salesId");
  const sourceParam = searchParams.get("source");

  const supabase = createServerSupabase();
  let query = supabase
    .from("sales_databases")
    .select("*, sales:sales_id(id, name, sales_code, regional_id)")
    .order("input_date", { ascending: false })
    .order("created_at", { ascending: false });

  // Isolasi ketat: role SALES hanya bisa melihat data miliknya sendiri
  if (profile.role === "SALES") {
    if (!profile.sales_id) {
      return NextResponse.json({
        data: [],
        viewer: { role: profile.role, sales_id: null, full_name: profile.full_name },
        sales_options: [],
      });
    }
    query = query.eq("sales_id", profile.sales_id);
  } else if (salesIdParam && salesIdParam !== "ALL") {
    query = query.eq("sales_id", salesIdParam);
  }

  if (sourceParam && sourceParam !== "ALL") {
    query = query.eq("source_category", sourceParam);
  }

  const { data, error } = await query.limit(1000);
  if (error) {
    return NextResponse.json(
      {
        error: error.message,
        viewer: { role: profile.role, sales_id: profile.sales_id || null, full_name: profile.full_name },
      },
      { status: 500 }
    );
  }

  // Daftar Sales untuk filter hanya diberikan ke Manager Sales, Manager Marketing, dan Admin
  let salesOptions: { id: string; name: string; sales_code: string; regional_id: number }[] = [];
  if (profile.role !== "SALES") {
    const { data: sList } = await supabase
      .from("sales")
      .select("id, name, sales_code, regional_id")
      .eq("is_active", true)
      .order("name");
    salesOptions = sList || [];
  }

  return NextResponse.json({
    data: data || [],
    viewer: { role: profile.role, sales_id: profile.sales_id || null, full_name: profile.full_name },
    sales_options: salesOptions,
  });
}

export async function POST(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (profile.role !== "SALES" && profile.role !== "ADMIN") {
    return NextResponse.json(
      { error: "Hanya Sales atau Admin yang dapat menginput data ke Database." },
      { status: 403 }
    );
  }

  const parsed = salesDatabaseSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Data tidak valid.", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const targetSalesId = profile.role === "SALES" ? profile.sales_id : parsed.data.sales_id;
  if (!targetSalesId) {
    return NextResponse.json({ error: "Identitas Sales wajib dipilih." }, { status: 400 });
  }

  const payload = {
    sales_id: targetSalesId,
    input_date: parsed.data.input_date,
    contact_name: parsed.data.contact_name,
    company_name: parsed.data.company_name,
    phone: parsed.data.phone,
    address: parsed.data.address || null,
    source_category: parsed.data.source_category,
    notes: parsed.data.notes || null,
    created_by: profile.id,
  };

  const supabase = createServerSupabase();
  const { data, error } = await supabase
    .from("sales_databases")
    .insert(payload)
    .select("*, sales:sales_id(id, name, sales_code, regional_id)")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await logAudit({
    actor: profile,
    action: "CREATE",
    entity_type: "sales_databases",
    entity_id: data.id,
    new_data: payload,
  });

  return NextResponse.json({ data }, { status: 201 });
}
