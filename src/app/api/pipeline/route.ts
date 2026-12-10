import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { createServerSupabase } from "@/lib/supabase/server";
import { getSessionProfile, logAudit } from "@/lib/auth-server";
import { getMarketingAllowedSalesIds, isAllowedForMarketing } from "@/lib/marketing-access";
import { pushPipelineToSheet } from "@/lib/gsheet-sync";

function getAdminSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );
}

function getJakartaTodayIso(): string {
  const wib = new Date(Date.now() + 7 * 60 * 60 * 1000);
  return wib.toISOString().slice(0, 10);
}

async function syncPipelineRowToClosing(
  row: Record<string, unknown>,
  actorId: string,
  forceTodayDate: boolean
): Promise<{ data?: Record<string, unknown>; error?: string }> {
  if (row.nurturing !== "Closing") return {};
  const admin = getAdminSupabase();
  const todayIso = getJakartaTodayIso();
  const yyyy = todayIso.slice(0, 4);
  const mm = todayIso.slice(5, 7);

  const category =
    (typeof row.closing_category === "string" && row.closing_category) ||
    (row.minat === "Sewa" ? "SEWA_BW" : "JUAL_BARU");
  const jenisTransaksi =
    row.minat === "Sewa" || String(category).startsWith("SEWA") ? "SEWA" : "JUAL";
  const unitCount = Math.max(1, Number(row.closing_unit) || 1);

  const { data: existing, error: findErr } = await admin
    .from("sales_transactions")
    .select("*")
    .eq("pipeline_id", String(row.id))
    .maybeSingle();

  if (findErr) return { error: findErr.message };

  const generateSoNumber = async () => {
    const { count } = await admin
      .from("sales_transactions")
      .select("id", { count: "exact", head: true })
      .gte("transaction_date", `${yyyy}-${mm}-01`)
      .lte("transaction_date", `${yyyy}-${mm}-31`);
    const seq = String((count || 0) + 1).padStart(4, "0");
    return `SO/AJI/${yyyy}/${mm}/${seq}`;
  };

  if (existing) {
    const soNumber = existing.so_number || (await generateSoNumber());
    const { data: updated, error: updErr } = await admin
      .from("sales_transactions")
      .update({
        sales_id: row.sales_id,
        transaction_date: forceTodayDate ? todayIso : existing.transaction_date || todayIso,
        category,
        jenis_transaksi: existing.jenis_transaksi || jenisTransaksi,
        unit_count: unitCount,
        customer_name: String(row.nama || "").trim() || null,
        instansi: String(row.instansi || "").trim() || null,
        so_number: soNumber,
        status_pengiriman: existing.status_pengiriman || "BELUM_DIKIRIM",
        status_kontrak_sewa: existing.status_kontrak_sewa || "BELUM_TERIMA",
        status_pembayaran: existing.status_pembayaran || "BELUM_LUNAS",
        so_approval_status: existing.so_approval_status || "PENDING_MANAGER",
        proof_url: row.proof_url || existing.proof_url || null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", existing.id)
      .select("*")
      .single();
    if (updErr) return { error: updErr.message };
    return { data: updated };
  }

  const soNumber = await generateSoNumber();
  const { data: inserted, error: insErr } = await admin
    .from("sales_transactions")
    .insert({
      pipeline_id: row.id,
      sales_id: row.sales_id,
      transaction_date: todayIso,
      category,
      jenis_transaksi: jenisTransaksi,
      unit_count: unitCount,
      nilai_transaksi: 0,
      customer_name: String(row.nama || "").trim() || null,
      instansi: String(row.instansi || "").trim() || null,
      status_pengiriman: "BELUM_DIKIRIM",
      status_kontrak_sewa: "BELUM_TERIMA",
      status_pembayaran: "BELUM_LUNAS",
      so_number: soNumber,
      so_approval_status: "PENDING_MANAGER",
      notes: "Otomatis dari Pipeline",
      proof_url: row.proof_url || null,
      created_by: actorId,
    })
    .select("*")
    .single();

  if (insErr) return { error: insErr.message };
  return { data: inserted };
}

const pipelineSchema = z.object({
  sales_id: z.string().uuid().optional(),
  tanggal_masuk: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  waktu: z.string().min(4),
  nama: z.string().min(1).max(160),
  instansi: z.string().min(1).max(160),
  no_wha: z.string().min(6).max(40),
  sumber_lead: z.string().min(1).max(120),
  minat: z.enum(["Beli", "Sewa"]),
  prospektif: z.enum(["Prospek", "Non Prospek"]),
  kualifikasi: z.enum(["COLD", "WARM", "HOT"]),
  nurturing: z.enum(["Edukasi", "Kirim Penawaran", "Penawaran Final", "Follow Up", "Closing"]),
  pain_poin: z.string().max(1000).default(""),
  closing_category: z.enum(["JUAL_BARU", "JUAL_REKONDISI", "EX_KANTOR", "SEWA_BW", "SEWA_COLOUR", "JUAL_HIGHSPEED"]).optional().nullable(),
  closing_unit: z.coerce.number().int().min(0).optional().default(0),
  proof_url: z.string().url().optional().nullable().or(z.literal("")),
  database_type: z.enum(["INBOUND", "OUTBOUND"]).optional().default("INBOUND"),
  acquisition_type: z.enum(["ADS", "ORGANIC"]).optional().default("ORGANIC"),
  lead_source: z.string().max(120).optional().nullable(),
  account_name: z.string().max(120).optional().nullable(),
  readiness_score: z.coerce.number().int().min(0).max(100).optional().default(0),
  target_closing_month: z.string().max(20).optional().nullable(),
  blocking_reason: z.string().max(1000).optional().nullable(),
  next_followup_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable().or(z.literal("")),
});

export async function GET(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(request.url);
  const salesIdParam = searchParams.get("salesId");
  const includeCounts = searchParams.get("includeCounts") === "1";
  const supabase = await createServerSupabase();

  const viewer = {
    role: profile.role,
    sales_id: profile.sales_id,
    full_name: profile.full_name,
  };

  let allowedSalesIds: string[] | null = null;
  let mktIsAcoidManager = false;
  let mktLeadSources: string[] = [];
  const isMarketingViewer = profile.role === "MARKETING";

  if (isMarketingViewer) {
    const [salesIds, mktRes] = await Promise.all([
      getMarketingAllowedSalesIds(supabase, profile.marketing_id),
      profile.marketing_id
        ? supabase
            .from("marketing")
            .select("is_acoid_manager, lead_sources")
            .eq("id", profile.marketing_id)
            .maybeSingle()
        : Promise.resolve({ data: null }),
    ]);
    allowedSalesIds = salesIds;
    mktIsAcoidManager = Boolean(mktRes.data?.is_acoid_manager);
    mktLeadSources = Array.isArray(mktRes.data?.lead_sources) ? mktRes.data.lead_sources : [];
    if (allowedSalesIds.length === 0) {
      return NextResponse.json({ data: [], viewer, salesCounts: includeCounts ? {} : undefined });
    }
  }

  // Hitung ringkasan per sales hanya saat initial load / mutasi (?includeCounts=1), bukan tiap klik pindah tab
  const salesCounts: Record<string, number> | undefined = includeCounts && profile.role !== "SALES" ? {} : undefined;
  if (salesCounts) {
    let cFrom = 0;
    while (cFrom < 20000) {
      let countQuery = supabase
        .from("sales_pipeline")
        .select(isMarketingViewer ? "sales_id, sumber_lead" : "sales_id")
        .range(cFrom, cFrom + 999);
      if (allowedSalesIds) {
        countQuery = countQuery.in("sales_id", allowedSalesIds);
      }
      const { data: countRows, error: countErr } = await countQuery;
      if (countErr || !countRows || countRows.length === 0) break;
      for (const r of countRows as unknown as { sales_id?: string | null; sumber_lead?: string | null }[]) {
        if (!r.sales_id) continue;
        if (isMarketingViewer && !isAllowedForMarketing(r.sumber_lead, mktIsAcoidManager, mktLeadSources)) {
          continue;
        }
        salesCounts[r.sales_id] = (salesCounts[r.sales_id] || 0) + 1;
      }
      if (countRows.length < 1000) break;
      cFrom += 1000;
    }
  }

  // Tentukan target 1 Sales aktif
  let targetSalesId: string | null = null;
  if (profile.role === "SALES") {
    if (!profile.sales_id) return NextResponse.json({ data: [], viewer, salesCounts });
    targetSalesId = profile.sales_id;
  } else if (allowedSalesIds) {
    if (salesIdParam && salesIdParam !== "ALL" && allowedSalesIds.includes(salesIdParam)) {
      targetSalesId = salesIdParam;
    }
  } else if (salesIdParam && salesIdParam !== "ALL") {
    targetSalesId = salesIdParam;
  }

  // Ambil data pipeline secara paginated agar tidak terpotong batas 1.000 baris Supabase
  const allRows: Record<string, unknown>[] = [];
  let from = 0;
  const PAGE = 1000;
  while (from < 5000) {
    let query = supabase
      .from("sales_pipeline")
      .select("*, sales:sales_id(id, name, sales_code, regional_id)")
      .order("tanggal_masuk", { ascending: false })
      .order("waktu", { ascending: false })
      .range(from, from + PAGE - 1);

    if (targetSalesId) {
      query = query.eq("sales_id", targetSalesId);
    } else if (allowedSalesIds) {
      query = query.in("sales_id", allowedSalesIds);
    }

    const { data, error } = await query;
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    if (!data || data.length === 0) break;
    allRows.push(...data);
    if (data.length < PAGE) break;
    from += PAGE;
  }

  const finalRows = isMarketingViewer
    ? allRows.filter((row) =>
        isAllowedForMarketing(row.sumber_lead as string | null | undefined, mktIsAcoidManager, mktLeadSources)
      )
    : allRows;

  return NextResponse.json({ data: finalRows, viewer, salesCounts });
}

export async function POST(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (profile.role !== "ADMIN" && profile.role !== "SALES") return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const parsed = pipelineSchema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: "Validasi gagal", details: parsed.error.flatten() }, { status: 400 });

  const targetSalesId = profile.role === "SALES" ? profile.sales_id : parsed.data.sales_id;
  if (!targetSalesId) return NextResponse.json({ error: "Pilih 1 Sales terlebih dahulu sebelum menyimpan pipeline." }, { status: 400 });

  const supabase = await createServerSupabase();
  const rowId = crypto.randomUUID();
  const { data, error } = await supabase
    .from("sales_pipeline")
    .insert({
      id: rowId,
      sync_key: rowId,
      ...parsed.data,
      lead_source: parsed.data.lead_source || parsed.data.sumber_lead,
      account_name: parsed.data.account_name || null,
      target_closing_month: parsed.data.target_closing_month || null,
      blocking_reason: parsed.data.blocking_reason || null,
      next_followup_date: parsed.data.next_followup_date || null,
      last_activity_at: new Date().toISOString(),
      proof_url: parsed.data.proof_url || null,
      closing_category: parsed.data.nurturing === "Closing" ? parsed.data.closing_category : null,
      closing_unit: parsed.data.nurturing === "Closing" ? parsed.data.closing_unit : 0,
      sales_id: targetSalesId,
      created_by: profile.id,
    })
    .select()
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  let closingData: Record<string, unknown> | undefined;
  if (data.nurturing === "Closing") {
    const syncRes = await syncPipelineRowToClosing(data, profile.id, true);
    if (syncRes.error) {
      // Rollback agar tidak terjadi status Closing palsu tanpa data di Data Closing
      await supabase.from("sales_pipeline").delete().eq("id", data.id);
      return NextResponse.json(
        { error: `Gagal memasukkan ke Data Closing: ${syncRes.error}` },
        { status: 500 }
      );
    }
    closingData = syncRes.data;
  }

  await pushPipelineToSheet({
    salesId: targetSalesId,
    action: "UPSERT",
    syncKey: data.sync_key || data.id,
    row: data,
  });

  await logAudit({ actor: profile, action: "CREATE", entity_type: "sales_pipeline", entity_id: data.id, new_data: data });
  return NextResponse.json({ data, closing: closingData }, { status: 201 });
}

const pipelineUpdateSchema = pipelineSchema.omit({ sales_id: true }).partial();

export async function PATCH(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (profile.role !== "ADMIN" && profile.role !== "SALES") return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const body = await request.json();
  const id = typeof body?.id === "string" ? body.id : "";
  if (!id) return NextResponse.json({ error: "ID wajib diisi" }, { status: 400 });

  const parsed = pipelineUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Validasi update gagal", details: parsed.error.flatten() }, { status: 400 });
  }

  const safeFields = {
    ...parsed.data,
    ...(parsed.data.proof_url === "" ? { proof_url: null } : {}),
    ...(parsed.data.next_followup_date === "" ? { next_followup_date: null } : {}),
    ...(parsed.data.account_name === "" ? { account_name: null } : {}),
    ...(parsed.data.blocking_reason === "" ? { blocking_reason: null } : {}),
    ...(parsed.data.target_closing_month === "" ? { target_closing_month: null } : {}),
  };

  const supabase = await createServerSupabase();
  let existingQuery = supabase.from("sales_pipeline").select("*").eq("id", id);
  if (profile.role === "SALES" && profile.sales_id) existingQuery = existingQuery.eq("sales_id", profile.sales_id);
  const { data: existingLead } = await existingQuery.maybeSingle();
  if (!existingLead) return NextResponse.json({ error: "Data pipeline tidak ditemukan." }, { status: 404 });

  let query = supabase.from("sales_pipeline").update(safeFields).eq("id", id);
  if (profile.role === "SALES" && profile.sales_id) query = query.eq("sales_id", profile.sales_id);
  const { data, error } = await query.select().single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  let closingData: Record<string, unknown> | undefined;
  if (data.nurturing === "Closing") {
    const transitionedToClosing = existingLead.nurturing !== "Closing";
    const syncRes = await syncPipelineRowToClosing(data, profile.id, transitionedToClosing);
    if (syncRes.error) {
      // Rollback status pipeline jika INSERT/UPSERT ke Data Closing gagal
      await supabase
        .from("sales_pipeline")
        .update({
          nurturing: existingLead.nurturing,
          closing_category: existingLead.closing_category,
          closing_unit: existingLead.closing_unit,
        })
        .eq("id", id);
      return NextResponse.json(
        { error: `Gagal memindahkan ke Data Closing: ${syncRes.error}` },
        { status: 500 }
      );
    }
    closingData = syncRes.data;
  }

  const syncKey = data.sync_key || data.id;
  await pushPipelineToSheet({
    salesId: data.sales_id,
    action: "UPSERT",
    syncKey,
    row: data,
  });

  await logAudit({ actor: profile, action: "UPDATE", entity_type: "sales_pipeline", entity_id: id, new_data: safeFields });
  return NextResponse.json({ data, closing: closingData });
}

export async function DELETE(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (profile.role !== "ADMIN" && profile.role !== "SALES") return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const { searchParams } = new URL(request.url);
  const clearAll = searchParams.get("clearAll") === "true";
  const idsParam = searchParams.get("ids");
  const supabase = await createServerSupabase();

  if (idsParam) {
    const ids = idsParam
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (ids.length === 0) {
      return NextResponse.json({ error: "Daftar ID yang akan dihapus kosong." }, { status: 400 });
    }
    let delQuery = supabase.from("sales_pipeline").delete().in("id", ids);
    if (profile.role === "SALES" && profile.sales_id) {
      delQuery = delQuery.eq("sales_id", profile.sales_id);
    }
    const { error } = await delQuery;
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    await logAudit({
      actor: profile,
      action: "DELETE_BULK",
      entity_type: "sales_pipeline",
      new_data: { count: ids.length, ids: ids.slice(0, 50) },
    });
    return NextResponse.json({ deletedCount: ids.length });
  }

  if (clearAll) {
    const targetSalesId = profile.role === "SALES" ? profile.sales_id : searchParams.get("salesId");
    if (!targetSalesId) {
      return NextResponse.json({ error: "Pilih 1 Sales terlebih dahulu sebelum menghapus semua data." }, { status: 400 });
    }
    const { error } = await supabase.from("sales_pipeline").delete().eq("sales_id", targetSalesId);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    await logAudit({ actor: profile, action: "DELETE_ALL", entity_type: "sales_pipeline", entity_id: targetSalesId });
    return NextResponse.json({ deletedAll: true, sales_id: targetSalesId });
  }

  const id = searchParams.get("id");
  if (!id) return NextResponse.json({ error: "ID wajib diisi" }, { status: 400 });

  let fetchQuery = supabase.from("sales_pipeline").select("id, sales_id, sync_key").eq("id", id);
  if (profile.role === "SALES" && profile.sales_id) fetchQuery = fetchQuery.eq("sales_id", profile.sales_id);
  const { data: existingRow } = await fetchQuery.maybeSingle();

  let query = supabase.from("sales_pipeline").delete().eq("id", id);
  if (profile.role === "SALES" && profile.sales_id) query = query.eq("sales_id", profile.sales_id);
  const { error } = await query;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  if (existingRow?.sales_id) {
    await pushPipelineToSheet({
      salesId: existingRow.sales_id,
      action: "DELETE",
      syncKey: existingRow.sync_key || existingRow.id,
    });
  }

  await logAudit({ actor: profile, action: "DELETE", entity_type: "sales_pipeline", entity_id: id });
  return NextResponse.json({ deleted: true });
}
