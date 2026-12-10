import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { getSessionProfile, logAudit } from "@/lib/auth-server";

function getAdminSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );
}

const optionalHttpUrl = z
  .string()
  .trim()
  .optional()
  .nullable()
  .transform((v) => (v && /^https?:\/\//i.test(v) ? v : null));

const optionalCoord = (min: number, max: number) =>
  z.preprocess(
    (v) => (v === undefined ? undefined : v === "" || v === null ? null : typeof v === "string" ? Number(v) : v),
    z.number().min(min).max(max).nullable().optional()
  );

const optionalEmptyToNull = <T extends z.ZodTypeAny>(schema: T) =>
  z.preprocess((v) => (v === "" ? null : v), schema.nullable().optional());

const VISIT_OUTCOMES = [
  "Minta Penawaran",
  "Butuh Demo Mesin",
  "Negosiasi",
  "Closing / Deal",
  "Belum Minat",
] as const;

const visitSchema = z.object({
  sales_id: z.string().uuid().optional(),
  visit_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal kunjungan wajib format YYYY-MM-DD"),
  visit_time: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/, "Jam kunjungan wajib format HH:MM").default("09:00"),
  visit_type: z.enum(["VISIT", "CANVASING"]).default("VISIT"),
  customer_name: z.string().trim().min(2, "Nama PIC / Customer minimal 2 karakter").max(160),
  instansi: z.string().trim().min(1).max(160).default("Pribadi"),
  phone: z.string().trim().max(40).optional().nullable(),
  location: z.string().trim().min(2, "Alamat / Lokasi kunjungan wajib diisi").max(500),
  tujuan_visit: optionalEmptyToNull(z.string().trim().max(300)),
  status: z.enum(["TERJADWAL", "SELESAI", "BATAL"]).default("TERJADWAL"),
  notes: z.string().trim().max(1500).optional().nullable(),
  proof_url: optionalHttpUrl,
  checkin_lat: optionalCoord(-90, 90),
  checkin_lng: optionalCoord(-180, 180),
  checkin_at: optionalEmptyToNull(z.string().trim().min(1).max(64)),
  outcome: optionalEmptyToNull(z.enum(VISIT_OUTCOMES)),
  follow_up_date: optionalEmptyToNull(
    z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal follow-up wajib format YYYY-MM-DD")
  ),
  pipeline_id: optionalEmptyToNull(z.string().uuid("Pipeline ID tidak valid")),
});

export async function GET(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!["ADMIN", "MANAGER_SALES", "SALES"].includes(profile.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const salesIdParam = searchParams.get("salesId");
  const statusParam = searchParams.get("status");

  const admin = getAdminSupabase();
  let query = admin
    .from("sales_visits")
    .select("*, sales:sales_id(id, name, sales_code, regional_id)")
    .order("visit_date", { ascending: false })
    .order("visit_time", { ascending: false });

  if (profile.role === "SALES") {
    if (!profile.sales_id) {
      return NextResponse.json({
        data: [],
        viewer: { role: profile.role, sales_id: null, full_name: profile.full_name },
      });
    }
    query = query.eq("sales_id", profile.sales_id);
  } else if (salesIdParam && salesIdParam !== "ALL") {
    query = query.eq("sales_id", salesIdParam);
  }

  if (statusParam && ["TERJADWAL", "SELESAI", "BATAL"].includes(statusParam)) {
    query = query.eq("status", statusParam);
  }

  const { data, error } = await query.limit(1000);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({
    data: data || [],
    viewer: { role: profile.role, sales_id: profile.sales_id, full_name: profile.full_name },
  });
}

export async function POST(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!["SALES", "MANAGER_SALES", "ADMIN"].includes(profile.role)) {
    return NextResponse.json(
      { error: "Hanya Sales, Manager Sales, atau Admin yang dapat membuat jadwal visit." },
      { status: 403 }
    );
  }

  const parsed = visitSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Data kunjungan tidak valid.", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const targetSalesId = profile.role === "SALES" ? profile.sales_id : parsed.data.sales_id;
  if (!targetSalesId) {
    return NextResponse.json({ error: "Identitas Sales yang ditugaskan wajib dipilih." }, { status: 400 });
  }

  const isManagerAssignment = profile.role === "MANAGER_SALES" || profile.role === "ADMIN";
  const payload = {
    sales_id: targetSalesId,
    visit_date: parsed.data.visit_date,
    visit_time: parsed.data.visit_time,
    visit_type: parsed.data.visit_type,
    customer_name: parsed.data.customer_name,
    instansi: parsed.data.instansi,
    phone: parsed.data.phone || null,
    location: parsed.data.location,
    tujuan_visit: parsed.data.tujuan_visit || null,
    status: parsed.data.status,
    notes: parsed.data.notes || null,
    proof_url: parsed.data.proof_url || null,
    checkin_lat: parsed.data.checkin_lat ?? null,
    checkin_lng: parsed.data.checkin_lng ?? null,
    checkin_at: parsed.data.checkin_at || null,
    outcome: parsed.data.outcome || null,
    follow_up_date: parsed.data.follow_up_date || null,
    pipeline_id: parsed.data.pipeline_id || null,
    assigned_by_name: profile.full_name,
    assigned_by_role: profile.role,
    created_by: profile.id,
  };

  const admin = getAdminSupabase();
  const { data, error } = await admin
    .from("sales_visits")
    .insert(payload)
    .select("*, sales:sales_id(id, name, sales_code, regional_id)")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  // Kirim Notifikasi Lonceng jika ditugaskan oleh Manager Sales / Admin
  if (isManagerAssignment) {
    try {
      const { data: salesRow } = await admin
        .from("sales")
        .select("user_id, name")
        .eq("id", targetSalesId)
        .maybeSingle();

      const targetUserIds = new Set<string>();
      if (salesRow?.user_id) targetUserIds.add(salesRow.user_id);

      // Fallback cari user aktif berdasarkan sales_id jika kolom user_id di tabel sales kosong
      const { data: userMatch } = await admin
        .from("users")
        .select("id")
        .eq("is_active", true)
        .eq("role", "SALES")
        .ilike("full_name", salesRow?.name || "");
      for (const u of userMatch || []) {
        targetUserIds.add(u.id);
      }

      const notifRows = Array.from(targetUserIds).map((uid) => ({
        user_id: uid,
        type: "VISIT_ASSIGNMENT",
        title: `Tugas Visit Baru dari ${profile.role === "MANAGER_SALES" ? "Manager Sales" : "Admin"}`,
        message: `${profile.full_name} menugaskan visit ke ${payload.customer_name} (${payload.instansi}) pada ${payload.visit_date} pukul ${payload.visit_time.slice(0, 5)} WIB.${payload.tujuan_visit ? ` Tujuan: ${payload.tujuan_visit}` : ""}`,
        reference_id: data.id,
        link_url: "/visit-canvasing",
        is_read: false,
        created_by: profile.id,
      }));

      if (notifRows.length > 0) {
        await admin.from("user_notifications").insert(notifRows);
      }
    } catch {
      // Jangan gagalkan penyimpanan jadwal bila notifikasi gagal
    }
  }

  await logAudit({
    actor: profile,
    action: "CREATE",
    entity_type: "sales_visits",
    entity_id: data.id,
    new_data: payload,
  });

  return NextResponse.json({ data }, { status: 201 });
}
