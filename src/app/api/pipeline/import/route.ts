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

const rowSchema = z.object({
  tanggal_masuk: z.preprocess((v) => {
    const s = String(v ?? "").trim();
    return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : todayIso();
  }, z.string().regex(/^\d{4}-\d{2}-\d{2}$/)),
  waktu: z.preprocess((v) => {
    const s = String(v ?? "").trim().replace(/[.;]/g, ":");
    const m = s.match(/(\d{1,2}):(\d{1,2})/);
    if (m) return `${m[1].padStart(2, "0")}:${m[2].padStart(2, "0")}`;
    return "09:00";
  }, z.string().min(4).max(10)),
  nama: z.preprocess((v) => String(v ?? "").trim().slice(0, 160), z.string().min(1).max(160)),
  instansi: safeStr(160, "Pribadi"),
  no_wha: safeStr(40, "-"),
  sumber_lead: safeStr(120, "-"),
  minat: z.preprocess((v) => (String(v ?? "").toLowerCase().includes("sewa") ? "Sewa" : "Beli"), z.enum(["Beli", "Sewa"])),
  prospektif: z.preprocess((v) => (String(v ?? "").toLowerCase().includes("non") ? "Non Prospek" : "Prospek"), z.enum(["Prospek", "Non Prospek"])),
  kualifikasi: z.preprocess((v) => {
    const u = String(v ?? "").toUpperCase();
    return u.includes("HOT") ? "HOT" : u.includes("WARM") ? "WARM" : "COLD";
  }, z.enum(["COLD", "WARM", "HOT"])),
  nurturing: z.preprocess((v) => {
    const l = String(v ?? "").toLowerCase();
    if (l.includes("final")) return "Penawaran Final";
    if (l.includes("kirim") && l.includes("penawaran")) return "Kirim Penawaran";
    if (l.includes("closing") || l.includes("deal")) return "Closing";
    if (l.includes("follow") || l.includes("promo")) return "Follow Up";
    return "Edukasi";
  }, z.enum(["Edukasi", "Kirim Penawaran", "Penawaran Final", "Follow Up", "Closing"])),
  pain_poin: safeStr(2000, ""),
});

const batchSchema = z.object({
  sales_id: z.string().uuid().optional(),
  rows: z.array(rowSchema).min(1).max(5000),
});

export async function POST(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (profile.role !== "ADMIN" && profile.role !== "SALES") {
    return NextResponse.json({ error: "Hanya Sales atau Admin yang dapat mengimpor pipeline." }, { status: 403 });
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

  const targetSalesId = profile.role === "SALES" ? profile.sales_id : parsed.data.sales_id;
  if (!targetSalesId) return NextResponse.json({ error: "sales_id wajib tersedia." }, { status: 400 });

  const supabase = createServerSupabase();

  // Auto-upsert Sumber Lead baru yang muncul di file Excel
  const uniqueSources = Array.from(new Set(parsed.data.rows.map((r) => r.sumber_lead).filter((s) => Boolean(s) && s !== "-")));
  if (uniqueSources.length > 0) {
    await supabase
      .from("lead_sources")
      .upsert(uniqueSources.map((name) => ({ name, created_by: profile.id })), { onConflict: "name" });
  }

  const payload = parsed.data.rows.map((r) => ({
    ...r,
    sales_id: targetSalesId,
    created_by: profile.id,
  }));

  // Chunk insert per 200 rows agar aman untuk file besar (500-2000+ baris)
  let totalInserted = 0;
  const CHUNK_SIZE = 200;
  for (let i = 0; i < payload.length; i += CHUNK_SIZE) {
    const chunk = payload.slice(i, i + CHUNK_SIZE);
    const { data, error } = await supabase.from("sales_pipeline").insert(chunk).select("id");
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    totalInserted += data?.length ?? chunk.length;
  }

  await logAudit({
    actor: profile,
    action: "CREATE",
    entity_type: "sales_pipeline_import",
    new_data: { imported_count: totalInserted },
  });

  return NextResponse.json({ imported: totalInserted }, { status: 201 });
}
