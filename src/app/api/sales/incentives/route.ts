import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getSessionProfile, logAudit } from "@/lib/auth-server";

function getAdminSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );
}

async function notifyRoles(
  admin: ReturnType<typeof getAdminSupabase>,
  roles: string[],
  actorId: string,
  title: string,
  message: string,
  linkUrl: string,
  referenceId?: string
) {
  try {
    const { data: users } = await admin
      .from("users")
      .select("id")
      .in("role", roles)
      .eq("is_active", true);
    if (!users || users.length === 0) return;
    await admin.from("user_notifications").insert(
      users
        .filter((u) => u.id !== actorId)
        .map((u) => ({
          user_id: u.id,
          type: "SALES_INCENTIVE",
          title,
          message,
          reference_id: referenceId || null,
          link_url: linkUrl,
          is_read: false,
          created_by: actorId,
        }))
    );
  } catch {
    // Non-blocking notification
  }
}

export async function GET() {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!["ADMIN", "MANAGER_SALES", "SALES", "REGIONAL_1", "REGIONAL_2", "HRD"].includes(profile.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const admin = getAdminSupabase();
  let reqQuery = admin
    .from("sales_incentive_requests")
    .select("*, sales:sales_id(id, name, sales_code, regional_id, user_id)")
    .order("created_at", { ascending: false })
    .limit(1000);

  if (profile.role === "SALES") {
    if (!profile.sales_id) {
      return NextResponse.json({ requests: [], batches: [], viewer: { role: profile.role, full_name: profile.full_name } });
    }
    reqQuery = reqQuery.eq("sales_id", profile.sales_id);
  }

  const [reqRes, batchRes] = await Promise.all([
    reqQuery,
    admin
      .from("sales_incentive_batches")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(200),
  ]);

  if (reqRes.error && /does not exist|relation/i.test(reqRes.error.message || "")) {
    return NextResponse.json({
      requests: [],
      batches: [],
      migrationRequired: true,
      viewer: { role: profile.role, full_name: profile.full_name },
    });
  }

  let requests = reqRes.data || [];
  let batches = batchRes.data || [];

  if (profile.role === "REGIONAL_1" || profile.role === "REGIONAL_2") {
    const regId = profile.role === "REGIONAL_1" ? 1 : 2;
    requests = requests.filter((r) => {
      const s = r.sales as unknown as { regional_id?: number } | null;
      return !s?.regional_id || s.regional_id === regId;
    });
    batches = batches.filter((b) => !b.regional_id || b.regional_id === regId);
  }

  return NextResponse.json({
    requests,
    batches,
    viewer: { role: profile.role, full_name: profile.full_name, sales_id: profile.sales_id },
  });
}

export async function POST(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!["ADMIN", "SALES"].includes(profile.role)) {
    return NextResponse.json({ error: "Hanya Sales atau Admin yang dapat mengajukan insentif." }, { status: 403 });
  }

  const body = await request.json();
  const txId = typeof body?.transaction_id === "string" ? body.transaction_id : "";
  const incentiveAmount = Math.max(0, Number(body?.incentive_amount) || 0);
  const notes = typeof body?.notes === "string" ? body.notes.trim() : "";

  if (!txId) return NextResponse.json({ error: "Transaksi closing wajib dipilih." }, { status: 400 });

  const admin = getAdminSupabase();
  const { data: tx } = await admin
    .from("sales_transactions")
    .select("*, sales:sales_id(id, name, regional_id)")
    .eq("id", txId)
    .maybeSingle();

  if (!tx) return NextResponse.json({ error: "Data closing tidak ditemukan." }, { status: 404 });
  if (profile.role === "SALES" && tx.sales_id !== profile.sales_id) {
    return NextResponse.json({ error: "Tidak dapat mengajukan insentif untuk closing milik Sales lain." }, { status: 403 });
  }

  // Eligibility Gate Ketat di Server
  const jenis = tx.jenis_transaksi || (String(tx.category || "").startsWith("SEWA") ? "SEWA" : "JUAL");
  if (tx.status_pengiriman !== "TERKIRIM") {
    return NextResponse.json(
      { error: "Syarat belum terpenuhi: Status Pengiriman unit harus TERKIRIM terlebih dahulu." },
      { status: 400 }
    );
  }
  if (jenis === "SEWA" && tx.status_kontrak_sewa !== "SUDAH_TERIMA") {
    return NextResponse.json(
      { error: "Syarat belum terpenuhi: Untuk transaksi SEWA, Status Kontrak Sewa harus SUDAH_TERIMA." },
      { status: 400 }
    );
  }
  if (jenis === "JUAL" && tx.status_pembayaran !== "LUNAS") {
    return NextResponse.json(
      { error: "Syarat belum terpenuhi: Untuk transaksi JUAL, Status Pembayaran harus LUNAS." },
      { status: 400 }
    );
  }

  const { data: existing } = await admin
    .from("sales_incentive_requests")
    .select("id, status")
    .eq("transaction_id", txId)
    .maybeSingle();

  const salesObj = tx.sales as unknown as { name?: string } | null;

  let savedRow;
  if (existing) {
    if (existing.status !== "REVISION_SALES") {
      return NextResponse.json(
        { error: `Pengajuan insentif untuk transaksi ini sudah ada dengan status ${existing.status}.` },
        { status: 409 }
      );
    }
    const { data: updated, error } = await admin
      .from("sales_incentive_requests")
      .update({
        incentive_amount: incentiveAmount,
        notes: notes || null,
        status: "PENDING_MANAGER",
        revision_notes: null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", existing.id)
      .select("*")
      .single();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    savedRow = updated;
  } else {
    const soNo =
      tx.so_number ||
      `SO/AJI/${String(tx.transaction_date || "").slice(0, 4)}/${String(tx.transaction_date || "").slice(5, 7)}/${String(tx.id).slice(0, 4).toUpperCase()}`;
    const { data: inserted, error } = await admin
      .from("sales_incentive_requests")
      .insert({
        transaction_id: tx.id,
        sales_id: tx.sales_id,
        so_number: soNo,
        customer_name: tx.customer_name || null,
        instansi: tx.instansi || null,
        jenis_transaksi: jenis,
        machine_type: tx.machine_type || null,
        unit_count: tx.unit_count || 1,
        nilai_transaksi: Number(tx.nilai_transaksi || 0),
        incentive_amount: incentiveAmount,
        notes: notes || null,
        status: "PENDING_MANAGER",
        submitted_by: profile.id,
      })
      .select("*")
      .single();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    savedRow = inserted;
  }

  await notifyRoles(
    admin,
    ["MANAGER_SALES"],
    profile.id,
    `Pengajuan Insentif Sales: ${salesObj?.name || profile.full_name}`,
    `SO ${savedRow.so_number || "-"} (${savedRow.instansi || savedRow.customer_name || "Klien"}) menunggu verifikasi Sales Manager.`,
    "/insentif-sales",
    savedRow.id
  );

  await logAudit({
    actor: profile,
    action: existing ? "RESUBMIT" : "CREATE",
    entity_type: "sales_incentive_requests",
    entity_id: savedRow.id,
    new_data: savedRow,
  });

  return NextResponse.json({ data: savedRow }, { status: 201 });
}

export async function PATCH(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!["ADMIN", "MANAGER_SALES"].includes(profile.role)) {
    return NextResponse.json({ error: "Hanya Manager Sales atau Admin yang dapat memverifikasi / membuat batch insentif." }, { status: 403 });
  }

  const body = await request.json();
  const action = String(body?.action || "");
  const admin = getAdminSupabase();

  if (action === "APPROVE_MANAGER" || action === "REVISION_SALES") {
    const id = typeof body?.id === "string" ? body.id : "";
    const revisionNotes = typeof body?.revision_notes === "string" ? body.revision_notes.trim() : "";
    if (!id) return NextResponse.json({ error: "ID pengajuan wajib diisi." }, { status: 400 });
    if (action === "REVISION_SALES" && revisionNotes.length < 3) {
      return NextResponse.json({ error: "Catatan revisi wajib diisi saat mengembalikan ke Sales." }, { status: 400 });
    }

    const { data: reqRow } = await admin
      .from("sales_incentive_requests")
      .select("*, sales:sales_id(id, name, user_id)")
      .eq("id", id)
      .maybeSingle();
    if (!reqRow) return NextResponse.json({ error: "Pengajuan insentif tidak ditemukan." }, { status: 404 });

    const nextStatus = action === "APPROVE_MANAGER" ? "APPROVED_MANAGER" : "REVISION_SALES";
    const { data: updated, error } = await admin
      .from("sales_incentive_requests")
      .update({
        status: nextStatus,
        revision_notes: action === "REVISION_SALES" ? revisionNotes : null,
        verified_by: profile.id,
        verified_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", id)
      .select("*")
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    if (action === "REVISION_SALES") {
      const salesObj = reqRow.sales as unknown as { user_id?: string | null } | null;
      if (salesObj?.user_id) {
        try {
          await admin.from("user_notifications").insert({
            user_id: salesObj.user_id,
            type: "SALES_INCENTIVE_REVISION",
            title: `Revisi Pengajuan Insentif (${reqRow.so_number || "-"})`,
            message: `Perlu perbaikan dari Manager Sales: ${revisionNotes}`,
            reference_id: id,
            link_url: "/insentif-sales",
            is_read: false,
            created_by: profile.id,
          });
        } catch {
          // Ignore notif error
        }
      }
    }

    await logAudit({
      actor: profile,
      action: nextStatus,
      entity_type: "sales_incentive_requests",
      entity_id: id,
      new_data: { status: nextStatus, revision_notes: revisionNotes || null },
    });

    return NextResponse.json({ data: updated });
  }

  if (action === "CREATE_BATCH") {
    const requestIds: string[] = Array.isArray(body?.request_ids) ? body.request_ids : [];
    if (requestIds.length === 0) {
      return NextResponse.json({ error: "Pilih minimal 1 pengajuan berstatus APPROVED_MANAGER." }, { status: 400 });
    }

    const { data: items, error: fetchErr } = await admin
      .from("sales_incentive_requests")
      .select("*, sales:sales_id(id, name, regional_id)")
      .in("id", requestIds)
      .eq("status", "APPROVED_MANAGER")
      .is("batch_id", null);

    if (fetchErr) return NextResponse.json({ error: fetchErr.message }, { status: 500 });
    if (!items || items.length === 0) {
      return NextResponse.json({ error: "Tidak ada pengajuan valid berstatus APPROVED_MANAGER yang dipilih." }, { status: 400 });
    }

    const now = new Date();
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, "0");
    const periodMonth = `${yyyy}-${mm}`;
    const { count } = await admin
      .from("sales_incentive_batches")
      .select("id", { count: "exact", head: true })
      .eq("period_month", periodMonth);
    const seq = String((count || 0) + 1).padStart(3, "0");
    const batchNumber = `BATCH-INS/${yyyy}/${mm}/${seq}`;

    const totalAmount = items.reduce((acc, it) => acc + Number(it.incentive_amount || 0), 0);
    const regIds = new Set(
      items.map((it) => (it.sales as unknown as { regional_id?: number } | null)?.regional_id).filter(Boolean)
    );
    const regionalId = regIds.size === 1 ? Array.from(regIds)[0] : null;

    const { data: batch, error: batchErr } = await admin
      .from("sales_incentive_batches")
      .insert({
        batch_number: batchNumber,
        period_month: periodMonth,
        regional_id: regionalId,
        total_items: items.length,
        total_amount: totalAmount,
        status: "PENDING_REGIONAL",
        created_by: profile.id,
        created_by_name: profile.full_name,
      })
      .select("*")
      .single();

    if (batchErr) return NextResponse.json({ error: batchErr.message }, { status: 500 });

    await admin
      .from("sales_incentive_requests")
      .update({ batch_id: batch.id, status: "BATCHED", updated_at: new Date().toISOString() })
      .in("id", items.map((i) => i.id));

    await admin.from("sales_approval_logs").insert({
      entity_type: "INCENTIVE_BATCH",
      entity_id: batch.id,
      stage: "MANAGER",
      action: "APPROVE",
      notes: `Batch dibuat oleh Sales Manager (${items.length} item, Rp ${totalAmount.toLocaleString("id-ID")})`,
      actor_id: profile.id,
      actor_name: profile.full_name,
      actor_role: profile.role,
    });

    const targetRoles = regionalId === 1 ? ["REGIONAL_1"] : regionalId === 2 ? ["REGIONAL_2"] : ["REGIONAL_1", "REGIONAL_2"];
    await notifyRoles(
      admin,
      targetRoles,
      profile.id,
      `Batch Insentif Menunggu Approval Regional: ${batchNumber}`,
      `${items.length} pengajuan insentif senilai Rp ${totalAmount.toLocaleString("id-ID")} menunggu persetujuan Tahap 2.`,
      "/approval-center",
      batch.id
    );

    await logAudit({
      actor: profile,
      action: "CREATE_BATCH",
      entity_type: "sales_incentive_batches",
      entity_id: batch.id,
      new_data: { batch_number: batchNumber, item_count: items.length, total_amount: totalAmount },
    });

    return NextResponse.json({ data: batch });
  }

  return NextResponse.json({ error: "Aksi tidak dikenal." }, { status: 400 });
}
