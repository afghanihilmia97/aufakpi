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

  const txRows = data || [];
  const txIds = txRows.map((r) => r.id);
  const incByTx = new Map<string, { id: string; status: string; incentive_amount: number; revision_notes?: string | null }>();
  if (txIds.length > 0) {
    const { data: incRows, error: incErr } = await supabase
      .from("sales_incentive_requests")
      .select("id, transaction_id, status, incentive_amount, revision_notes")
      .in("transaction_id", txIds);
    if (!incErr && incRows) {
      for (const ir of incRows) {
        incByTx.set(ir.transaction_id, {
          id: ir.id,
          status: ir.status,
          incentive_amount: Number(ir.incentive_amount || 0),
          revision_notes: ir.revision_notes,
        });
      }
    }
  }

  const enriched = txRows.map((r) => ({
    ...r,
    jumlah_poin: r.jumlah_poin !== null && r.jumlah_poin !== undefined ? Number(r.jumlah_poin) : null,
    jenis_transaksi: r.jenis_transaksi || (String(r.category || "").startsWith("SEWA") ? "SEWA" : "JUAL"),
    nilai_transaksi: Number(r.nilai_transaksi || 0),
    status_pengiriman: r.status_pengiriman || "BELUM_DIKIRIM",
    status_kontrak_sewa: r.status_kontrak_sewa || "BELUM_TERIMA",
    status_pembayaran: r.status_pembayaran || "BELUM_LUNAS",
    so_number: r.so_number || `SO/AJI/${String(r.transaction_date || "").slice(0, 4)}/${String(r.transaction_date || "").slice(5, 7)}/${String(r.id).slice(0, 4).toUpperCase()}`,
    so_approval_status: r.so_approval_status || "PENDING_MANAGER",
    incentive_request: incByTx.get(r.id) || null,
  }));

  // Daftar Sales untuk filter (hanya role non-SALES; Sales tetap hanya melihat datanya sendiri)
  let salesOptions: { id: string; name: string; sales_code: string }[] = [];
  if (profile.role !== "SALES") {
    const { data: sList } = await supabase.from("sales").select("id, name, sales_code").eq("is_active", true).order("name");
    salesOptions = sList || [];
  }

  return NextResponse.json({ data: enriched, viewer_role: profile.role, sales_options: salesOptions });
}

export async function POST(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (profile.role !== "MANAGER_SALES" && profile.role !== "ADMIN") {
    return NextResponse.json(
      { error: "Data closing mesin hanya dapat diinput oleh Manager Sales atau Admin." },
      { status: 403 }
    );
  }

  const body = await request.json();
  const targetSalesId = body.sales_id;
  if (!targetSalesId) return NextResponse.json({ error: "Identitas Sales wajib dipilih." }, { status: 400 });
  if (!body.transaction_date) return NextResponse.json({ error: "Tanggal closing wajib diisi." }, { status: 400 });
  if (!ALLOWED_CATS.includes(body.category)) return NextResponse.json({ error: "Kategori closing tidak valid." }, { status: 400 });

  const rawUnit = Number(body.unit_count);
  if (!Number.isFinite(rawUnit) || !Number.isInteger(rawUnit) || rawUnit < 1) {
    return NextResponse.json(
      { error: "Jumlah Unit harus berupa bilangan bulat (integer) minimal 1." },
      { status: 400 }
    );
  }
  const unitCount = Math.trunc(rawUnit);

  const rawPoin = body.jumlah_poin !== undefined && body.jumlah_poin !== "" && body.jumlah_poin !== null
    ? Number(String(body.jumlah_poin).replace(",", "."))
    : null;
  if (rawPoin !== null && (!Number.isFinite(rawPoin) || rawPoin < 0)) {
    return NextResponse.json({ error: "Jumlah Poin harus berupa angka >= 0." }, { status: 400 });
  }
  const jumlahPoin = rawPoin !== null ? Number(rawPoin.toFixed(2)) : null;

  const jenisTransaksi =
    body.jenis_transaksi === "SEWA" || body.jenis_transaksi === "JUAL"
      ? body.jenis_transaksi
      : String(body.category).startsWith("SEWA")
        ? "SEWA"
        : "JUAL";

  const supabase = await createServerSupabase();
  const ymParts = String(body.transaction_date).split("-");
  const soY = ymParts[0] || String(new Date().getFullYear());
  const soM = ymParts[1] || String(new Date().getMonth() + 1).padStart(2, "0");
  const { count } = await supabase
    .from("sales_transactions")
    .select("id", { count: "exact", head: true })
    .gte("transaction_date", `${soY}-${soM}-01`)
    .lte("transaction_date", `${soY}-${soM}-31`);
  const seq = String((count || 0) + 1).padStart(4, "0");
  const soNumber = String(body.so_number || "").trim() || `SO/AJI/${soY}/${soM}/${seq}`;

  const payload = {
    sales_id: targetSalesId,
    transaction_date: body.transaction_date,
    category: body.category,
    jenis_transaksi: jenisTransaksi,
    unit_count: unitCount,
    jumlah_poin: jumlahPoin,
    nilai_transaksi: Math.max(0, Number(body.nilai_transaksi) || 0),
    status_pengiriman: body.status_pengiriman === "TERKIRIM" ? "TERKIRIM" : "BELUM_DIKIRIM",
    status_kontrak_sewa: body.status_kontrak_sewa === "SUDAH_TERIMA" ? "SUDAH_TERIMA" : "BELUM_TERIMA",
    status_pembayaran: body.status_pembayaran === "LUNAS" ? "LUNAS" : "BELUM_LUNAS",
    so_number: soNumber,
    so_approval_status: "PENDING_MANAGER",
    customer_name: String(body.customer_name || "").trim() || null,
    instansi: String(body.instansi || "").trim() || null,
    machine_type: String(body.machine_type || "").trim() || null,
    pipeline_id: body.pipeline_id || null,
    notes: String(body.notes || "").trim() || null,
    proof_url: typeof body.proof_url === "string" && /^https?:\/\//i.test(body.proof_url.trim()) ? body.proof_url.trim() : null,
    created_by: profile.id,
  };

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
