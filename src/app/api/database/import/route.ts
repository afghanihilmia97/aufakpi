import { NextResponse } from "next/server";
import { z } from "zod";
import { createServerSupabase } from "@/lib/supabase/server";
import { getSessionProfile, logAudit } from "@/lib/auth-server";

const todayIso = () => new Date().toISOString().slice(0, 10);

const safeStr = (maxLen: number, fallback = "") =>
  z.preprocess(
    (v) => {
      const s = v === null || v === undefined ? "" : String(v).trim();
      return (s || fallback).slice(0, maxLen);
    },
    z.string().max(maxLen)
  );

const optionalStr = (maxLen: number) =>
  z.preprocess(
    (v) => {
      const s = v === null || v === undefined ? "" : String(v).trim();
      return s ? s.slice(0, maxLen) : null;
    },
    z.string().max(maxLen).nullable()
  );

const rowSchema = z.object({
  input_date: z.preprocess((v) => {
    const s = String(v ?? "").trim();
    return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : todayIso();
  }, z.string().regex(/^\d{4}-\d{2}-\d{2}$/)),
  contact_name: z.preprocess(
    (v) => String(v ?? "").trim().slice(0, 150),
    z.string().min(1, "Nama kontak wajib diisi").max(150)
  ),
  company_name: safeStr(200, "Pribadi"),
  phone: safeStr(40, "-"),
  address: optionalStr(250),
  source_category: safeStr(80, "Kunjungan / Canvassing"),
  notes: optionalStr(1000),
});

const batchSchema = z.object({
  sales_id: z.string().uuid().optional(),
  rows: z.array(rowSchema).min(1, "Minimal 1 baris data valid").max(5000),
});

export async function POST(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (profile.role !== "ADMIN" && profile.role !== "SALES") {
    return NextResponse.json(
      { error: "Hanya Sales atau Admin yang dapat mengimpor data ke Database." },
      { status: 403 }
    );
  }

  const parsed = batchSchema.safeParse(await request.json());
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    return NextResponse.json(
      {
        error: `Format baris import tidak valid (${firstIssue?.path?.join(".") || "data"}: ${firstIssue?.message || "cek format"})`,
        details: parsed.error.flatten(),
      },
      { status: 400 }
    );
  }

  // Isolasi ketat: role SALES selalu diarahkan ke sales_id miliknya sendiri
  const targetSalesId = profile.role === "SALES" ? profile.sales_id : parsed.data.sales_id;
  if (!targetSalesId) {
    return NextResponse.json({ error: "Identitas Sales wajib tersedia." }, { status: 400 });
  }

  const supabase = await createServerSupabase();
  const payload = parsed.data.rows.map((r) => ({
    ...r,
    sales_id: targetSalesId,
    created_by: profile.id,
  }));

  let totalInserted = 0;
  const CHUNK_SIZE = 200;
  for (let i = 0; i < payload.length; i += CHUNK_SIZE) {
    const chunk = payload.slice(i, i + CHUNK_SIZE);
    const { data, error } = await supabase.from("sales_databases").insert(chunk).select("id");
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    totalInserted += data?.length ?? chunk.length;
  }

  await logAudit({
    actor: profile,
    action: "CREATE",
    entity_type: "sales_databases_import",
    new_data: { imported_count: totalInserted, sales_id: targetSalesId },
  });

  return NextResponse.json({ imported: totalInserted }, { status: 201 });
}
