import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@supabase/supabase-js";
import { createServerSupabase } from "@/lib/supabase/server";
import { getSessionProfile, hasRole, logAudit } from "@/lib/auth-server";

const calcSchema = z.object({
  year: z.coerce.number().int().min(2020).max(2100),
  month: z.coerce.number().int().min(1).max(12),
  marketing_id: z.string().uuid().optional().nullable(),
  marketing_name: z.string().trim().min(2).max(120),
  regional_id: z.coerce.number().int().min(1).max(2),
  sales_names_note: z.string().max(400).optional().default(""),
  sales_count: z.coerce.number().int().min(1),
  call_prospek: z.coerce.number().int().min(0),
  assigned_sales_ids: z.array(z.string().uuid()).optional(),
});

async function getAdminDb() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (url && key) return createClient(url, key, { auth: { persistSession: false } });
  return await createServerSupabase();
}

export async function GET(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, ["ADMIN", "MANAGER_MARKETING", "MARKETING"])) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const { searchParams } = new URL(request.url);
  const now = new Date();
  const year = Number(searchParams.get("year") || now.getFullYear());
  const month = Number(searchParams.get("month") || now.getMonth() + 1);

  const supabase = await createServerSupabase();
  const { data, error } = await supabase
    .from("marketing_calculations")
    .select("*")
    .eq("year", year)
    .eq("month", month)
    .order("avg_call_per_sales", { ascending: false });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ data });
}

export async function POST(request: Request) {
  const profile = await getSessionProfile();
  if (!hasRole(profile, ["ADMIN", "MANAGER_MARKETING"])) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const body = await request.json();
  const parsed = calcSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Validasi gagal", details: parsed.error.flatten() }, { status: 400 });

  const supabase = await createServerSupabase();
  const { data, error } = await supabase
    .from("marketing_calculations")
    .insert({ ...parsed.data, updated_by: profile!.id })
    .select()
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await logAudit({ actor: profile!, action: "CREATE", entity_type: "marketing_calculations", entity_id: data.id, new_data: data });
  return NextResponse.json({ data }, { status: 201 });
}

export async function PATCH(request: Request) {
  const profile = await getSessionProfile();
  if (!hasRole(profile, ["ADMIN", "MANAGER_MARKETING"])) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const { id, ...rest } = await request.json();
  const parsed = calcSchema.partial().safeParse(rest);
  if (!id || !parsed.success) return NextResponse.json({ error: "Data tidak valid." }, { status: 400 });

  const supabase = await createServerSupabase();
  const { data, error } = await supabase
    .from("marketing_calculations")
    .update({ ...parsed.data, updated_by: profile!.id })
    .eq("id", id)
    .select()
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  // Sinkronkan penugasan sales di marketing_sales khusus untuk marketing_id ini saja (tanpa menimpa marketing lain)
  if (Array.isArray(parsed.data.assigned_sales_ids) && data.marketing_id) {
    const db = await getAdminDb();
    const uniqueIds = Array.from(new Set(parsed.data.assigned_sales_ids));
    await db.from("marketing_sales").delete().eq("marketing_id", data.marketing_id);
    if (uniqueIds.length > 0) {
      await db.from("marketing_sales").insert(
        uniqueIds.map((sales_id) => ({ marketing_id: data.marketing_id, sales_id }))
      );
    }
  }
  await logAudit({ actor: profile!, action: "UPDATE", entity_type: "marketing_calculations", entity_id: id, new_data: data });
  return NextResponse.json({ data });
}

export async function DELETE(request: Request) {
  const profile = await getSessionProfile();
  if (!hasRole(profile, ["ADMIN", "MANAGER_MARKETING"])) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  if (!id) return NextResponse.json({ error: "ID wajib diisi." }, { status: 400 });

  const supabase = await createServerSupabase();
  const { error } = await supabase.from("marketing_calculations").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await logAudit({ actor: profile!, action: "DELETE", entity_type: "marketing_calculations", entity_id: id });
  return NextResponse.json({ deleted: true });
}
