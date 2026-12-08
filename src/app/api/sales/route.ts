import { NextResponse } from "next/server";
import { z } from "zod";
import { createServerSupabase } from "@/lib/supabase/server";
import { getSessionProfile, hasRole, logAudit } from "@/lib/auth-server";

const salesSchema = z.object({
  sales_code: z.string().trim().min(2).max(20).optional(),
  name: z.string().trim().min(2, "Nama Sales wajib diisi").max(120),
  username: z.string().trim().min(2).max(64),
  regional_id: z.coerce.number().int().min(1).max(2),
  marketing_id: z.string().uuid().optional().nullable(),
  default_monthly_target: z.coerce.number().min(1).default(150),
  is_active: z.boolean().optional().default(true),
  sheet_webhook_url: z
    .string()
    .trim()
    .url("Link Webhook Google Sheet harus berupa URL valid (https://...)")
    .optional()
    .nullable()
    .or(z.literal(""))
    .transform((v) => (v ? v : null)),
});

export async function GET() {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, ["ADMIN", "MANAGER_SALES", "MANAGER_MARKETING", "MARKETING", "SALES"])) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.from("sales").select("*, regional:regional_id(name), marketing:marketing_id(name)").order("sales_code");
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ data });
}

export async function POST(request: Request) {
  const profile = await getSessionProfile();
  if (!hasRole(profile, ["ADMIN", "MANAGER_SALES"])) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const parsed = salesSchema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: "Validasi gagal", details: parsed.error.flatten() }, { status: 400 });

  const supabase = await createServerSupabase();
  const sales_code = parsed.data.sales_code || `SLS-${Date.now().toString().slice(-4)}`;
  const { data, error } = await supabase.from("sales").insert({ ...parsed.data, sales_code }).select().single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await logAudit({ actor: profile!, action: "CREATE", entity_type: "sales", entity_id: data.id, new_data: data });
  return NextResponse.json({ data }, { status: 201 });
}

export async function PATCH(request: Request) {
  const profile = await getSessionProfile();
  if (!hasRole(profile, ["ADMIN", "MANAGER_SALES"])) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const { id, ...rest } = await request.json();
  const parsed = salesSchema.partial().safeParse(rest);
  if (!id || !parsed.success) return NextResponse.json({ error: "Data tidak valid." }, { status: 400 });

  const supabase = await createServerSupabase();
  const { data, error } = await supabase.from("sales").update(parsed.data).eq("id", id).select().single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await logAudit({ actor: profile!, action: "UPDATE", entity_type: "sales", entity_id: id, new_data: data });
  return NextResponse.json({ data });
}

export async function DELETE(request: Request) {
  const profile = await getSessionProfile();
  if (!hasRole(profile, ["ADMIN", "MANAGER_SALES"])) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  if (!id) return NextResponse.json({ error: "ID wajib diisi." }, { status: 400 });

  const supabase = await createServerSupabase();
  const { error } = await supabase.from("sales").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await logAudit({ actor: profile!, action: "DELETE", entity_type: "sales", entity_id: id });
  return NextResponse.json({ deleted: true });
}
