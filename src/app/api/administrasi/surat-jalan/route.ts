import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { getSessionProfile, hasRole, logAudit } from "@/lib/auth-server";
import type { UserRole } from "@/types/database";

const ALLOWED_ROLES: UserRole[] = ["ADMIN", "ADMINISTRASI"];

const optStr = (max = 1500) =>
  z.preprocess((v) => (v === "" ? null : v), z.string().trim().max(max).nullable().optional());
const optUuid = z.preprocess((v) => (v === "" ? null : v), z.string().uuid().nullable().optional());

const createOrderSchema = z.object({
  doc_number: optStr(80),
  closing_id: optUuid,
  client_name: z.string().trim().min(2, "Nama klien wajib diisi").max(200),
  branch_name: z.string().trim().min(2, "Cabang wajib dipilih").max(120),
  machine_type: optStr(160),
  sn: optStr(100),
  qty: z.coerce.number().int().min(1).default(1),
  doc_type: z.enum(["SURAT_JALAN", "BAST_INSTALASI", "BAST_TARIK"]).default("SURAT_JALAN"),
  issue_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal wajib YYYY-MM-DD").optional(),
  status: z.enum(["PROSES", "TERKIRIM", "BAST_KEMBALI"]).default("PROSES"),
  bast_file_url: optStr(1000),
  notes: optStr(1500),
});

const patchOrderSchema = createOrderSchema.partial().extend({
  id: z.string().uuid("ID dokumen tidak valid"),
});

function getAdminSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );
}

async function generateNextDocNumber(admin: ReturnType<typeof getAdminSupabase>, issueDate: string) {
  const ym = issueDate.slice(0, 7).replace("-", "");
  const prefix = `SJ/AJI/${ym}/`;
  const { data } = await admin
    .from("adm_delivery_orders")
    .select("doc_number")
    .ilike("doc_number", `${prefix}%`)
    .order("doc_number", { ascending: false })
    .limit(50);
  let maxSeq = 0;
  for (const r of data || []) {
    const n = parseInt(String(r.doc_number || "").replace(prefix, ""), 10);
    if (!Number.isNaN(n) && n > maxSeq) maxSeq = n;
  }
  return `${prefix}${String(maxSeq + 1).padStart(3, "0")}`;
}

export async function GET() {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, ALLOWED_ROLES)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const todayIso = new Date().toISOString().slice(0, 10);
  const admin = getAdminSupabase();

  const [branchesRes, ordersRes, closingsRes, rentalsRes, nextDocNumber] = await Promise.all([
    admin.from("tech_branches").select("id, code, name").eq("is_active", true).order("name", { ascending: true }),
    admin.from("adm_delivery_orders").select("*").order("issue_date", { ascending: false }).order("created_at", { ascending: false }).limit(2000),
    admin.from("sales_transactions").select("id, transaction_date, category, unit_count, customer_name, instansi, machine_type").order("transaction_date", { ascending: false }).limit(100),
    admin.from("tech_rental_machines").select("id, sn, machine_type, client_pt, branch_name").order("client_pt", { ascending: true }).limit(2000),
    generateNextDocNumber(admin, todayIso),
  ]);

  if (ordersRes.error) return NextResponse.json({ error: ordersRes.error.message }, { status: 500 });

  return NextResponse.json({
    branches: branchesRes.data || [],
    orders: ordersRes.data || [],
    closings: closingsRes.data || [],
    rentalMachines: rentalsRes.data || [],
    nextDocNumber,
  });
}

export async function POST(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, ALLOWED_ROLES)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Format JSON tidak valid." }, { status: 400 });
  }

  const parsed = createOrderSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Validasi gagal." }, { status: 400 });
  }

  const todayIso = new Date().toISOString().slice(0, 10);
  const issueDate = parsed.data.issue_date || todayIso;
  const admin = getAdminSupabase();
  const docNumber = parsed.data.doc_number || (await generateNextDocNumber(admin, issueDate));

  const payload = {
    doc_number: docNumber,
    closing_id: parsed.data.closing_id || null,
    client_name: parsed.data.client_name,
    branch_name: parsed.data.branch_name,
    machine_type: parsed.data.machine_type || null,
    sn: parsed.data.sn || null,
    qty: parsed.data.qty,
    doc_type: parsed.data.doc_type,
    issue_date: issueDate,
    status: parsed.data.status,
    bast_file_url: parsed.data.bast_file_url || null,
    notes: parsed.data.notes || null,
    created_by: profile.id,
  };

  const { data, error } = await admin.from("adm_delivery_orders").insert(payload).select("*").single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await logAudit({ actor: profile, action: "CREATE", entity_type: "adm_delivery_orders", entity_id: data.id, new_data: payload });
  return NextResponse.json({ data }, { status: 201 });
}

export async function PATCH(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, ALLOWED_ROLES)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Format JSON tidak valid." }, { status: 400 });
  }

  const parsed = patchOrderSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Validasi update gagal." }, { status: 400 });
  }

  const { id, ...updates } = parsed.data;
  const admin = getAdminSupabase();
  const { data, error } = await admin.from("adm_delivery_orders").update(updates).eq("id", id).select("*").single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await logAudit({ actor: profile, action: "UPDATE", entity_type: "adm_delivery_orders", entity_id: id, new_data: updates });
  return NextResponse.json({ data });
}

export async function DELETE(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, ALLOWED_ROLES)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  if (!id) return NextResponse.json({ error: "ID wajib diisi." }, { status: 400 });

  const admin = getAdminSupabase();
  const { error } = await admin.from("adm_delivery_orders").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await logAudit({ actor: profile, action: "DELETE", entity_type: "adm_delivery_orders", entity_id: id });
  return NextResponse.json({ deleted: true });
}
