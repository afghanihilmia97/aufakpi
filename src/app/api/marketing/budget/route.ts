import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getSessionProfile, logAudit } from "@/lib/auth-server";

export const dynamic = "force-dynamic";

const READ_ROLES = new Set([
  "ADMIN",
  "MANAGER_MARKETING",
  "MANAGER_FINANCE",
  "STAFF_FINANCE",
  "SEKRETARIS_OWNER",
]);

const PROPOSER_ROLES = new Set(["ADMIN", "MANAGER_MARKETING"]);
const APPROVER_ROLES = new Set(["ADMIN", "MANAGER_FINANCE", "SEKRETARIS_OWNER"]);

const BUDGET_CATEGORIES = [
  "Google Ads",
  "Meta/IG/TikTok Ads",
  "SEO Domain & Hosting",
  "Tools & Software",
  "Produksi Konten & Desain",
  "Promosi/Event",
  "Lainnya",
] as const;

const APPROVAL_STATUSES = new Set([
  "Disetujui",
  "Revisi",
  "Ditolak",
  "Dicairkan",
  "Selesai",
]);

function getAdminDb() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error("Konfigurasi Supabase Service Role belum lengkap.");
  }
  return createClient(url, key, { auth: { persistSession: false } });
}

function toNum(v: unknown, fallback = 0): number {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string") {
    const cleaned = v.replace(/[^0-9.-]/g, "");
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : fallback;
  }
  return fallback;
}

interface IncomingItem {
  id?: string;
  category?: string;
  item_name?: string;
  specification?: string | null;
  vendor_name?: string | null;
  qty?: number | string;
  unit?: string;
  unit_price?: number | string;
  actual_spent?: number | string;
  proof_url?: string | null;
}

function sanitizeItems(rawItems: unknown) {
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    return { error: "Minimal harus ada 1 rincian item budget.", items: [] };
  }
  const normalized: Array<{
    category: string;
    item_name: string;
    specification: string | null;
    vendor_name: string | null;
    qty: number;
    unit: string;
    unit_price: number;
    subtotal_requested: number;
    actual_spent: number;
    proof_url: string | null;
    sort_order: number;
  }> = [];

  for (let i = 0; i < rawItems.length; i++) {
    const r = (rawItems[i] || {}) as IncomingItem;
    const itemName = String(r.item_name ?? "").trim();
    if (!itemName) {
      return { error: `Nama item pada baris ke-${i + 1} wajib diisi.`, items: [] };
    }
    const category = String(r.category ?? "Lainnya").trim() || "Lainnya";
    const qty = Math.max(0, toNum(r.qty, 1));
    const unitPrice = Math.max(0, toNum(r.unit_price, 0));
    const subtotal = Math.round(qty * unitPrice);
    const actualSpent = Math.max(0, Math.round(toNum(r.actual_spent, 0)));
    normalized.push({
      category,
      item_name: itemName.slice(0, 240),
      specification: r.specification ? String(r.specification).trim().slice(0, 500) : null,
      vendor_name: r.vendor_name ? String(r.vendor_name).trim().slice(0, 160) : null,
      qty: qty || 1,
      unit: String(r.unit ?? "Paket").trim().slice(0, 40) || "Paket",
      unit_price: Math.round(unitPrice),
      subtotal_requested: subtotal,
      actual_spent: actualSpent,
      proof_url: r.proof_url ? String(r.proof_url).trim().slice(0, 1000) : null,
      sort_order: i,
    });
  }

  return { error: null, items: normalized };
}

async function generateProposalNumber(
  db: ReturnType<typeof getAdminDb>,
  year: number,
  month: number
): Promise<string> {
  const ym = `${year}${String(month).padStart(2, "0")}`;
  const prefix = `BDG-MKT-${ym}-`;
  const { data } = await db
    .from("marketing_budget_proposals")
    .select("proposal_number")
    .like("proposal_number", `${prefix}%`)
    .order("proposal_number", { ascending: false })
    .limit(20);

  let maxSeq = 0;
  for (const row of data || []) {
    const numStr = String(row.proposal_number || "");
    const suffix = numStr.slice(prefix.length);
    const parsed = parseInt(suffix, 10);
    if (Number.isFinite(parsed) && parsed > maxSeq) {
      maxSeq = parsed;
    }
  }
  return `${prefix}${String(maxSeq + 1).padStart(3, "0")}`;
}

export async function GET(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!READ_ROLES.has(profile.role)) {
    return NextResponse.json(
      { error: "Anda tidak memiliki izin mengakses Laporan Budget Marketing." },
      { status: 403 }
    );
  }

  try {
    const db = getAdminDb();
    const { searchParams } = new URL(request.url);
    const yearParam = searchParams.get("year") || "";
    const monthParam = searchParams.get("month") || "";
    const statusParam = searchParams.get("status") || "";
    const qParam = (searchParams.get("q") || "").trim().toLowerCase();

    let query = db
      .from("marketing_budget_proposals")
      .select(
        "id, proposal_number, title, period_month, period_year, branch_scope, objective, total_requested, total_approved, total_realized, status, submitted_by_id, submitted_by_name, submitted_at, approved_by_name, approved_at, approval_notes, attachment_url, created_at, updated_at"
      )
      .order("period_year", { ascending: false })
      .order("period_month", { ascending: false })
      .order("created_at", { ascending: false });

    if (yearParam && yearParam !== "ALL") {
      const yr = parseInt(yearParam, 10);
      if (Number.isFinite(yr)) query = query.eq("period_year", yr);
    }
    if (monthParam && monthParam !== "ALL") {
      const mo = parseInt(monthParam, 10);
      if (Number.isFinite(mo)) query = query.eq("period_month", mo);
    }

    const { data: rawProposals, error: propErr } = await query;
    if (propErr) {
      return NextResponse.json({ error: propErr.message }, { status: 500 });
    }

    const proposalsList = (rawProposals || []).filter((p) => {
      if (!qParam) return true;
      const hay = `${p.proposal_number || ""} ${p.title || ""} ${p.branch_scope || ""} ${p.objective || ""} ${p.submitted_by_name || ""}`.toLowerCase();
      return hay.includes(qParam);
    });

    const proposalIds = proposalsList.map((p) => p.id);
    const itemsByProposal = new Map<string, Record<string, unknown>[]>();

    if (proposalIds.length > 0) {
      const { data: itemRows, error: itemErr } = await db
        .from("marketing_budget_items")
        .select(
          "id, proposal_id, category, item_name, specification, qty, unit, unit_price, subtotal_requested, actual_spent, vendor_name, proof_url, sort_order, created_at"
        )
        .in("proposal_id", proposalIds)
        .order("sort_order", { ascending: true })
        .order("created_at", { ascending: true });

      if (itemErr) {
        return NextResponse.json({ error: itemErr.message }, { status: 500 });
      }

      for (const item of itemRows || []) {
        const pid = String(item.proposal_id);
        const arr = itemsByProposal.get(pid) || [];
        arr.push({
          ...item,
          qty: toNum(item.qty, 1),
          unit_price: toNum(item.unit_price, 0),
          subtotal_requested: toNum(item.subtotal_requested, 0),
          actual_spent: toNum(item.actual_spent, 0),
        });
        itemsByProposal.set(pid, arr);
      }
    }

    const enrichedAll = proposalsList.map((p) => ({
      ...p,
      total_requested: toNum(p.total_requested, 0),
      total_approved: toNum(p.total_approved, 0),
      total_realized: toNum(p.total_realized, 0),
      items: itemsByProposal.get(String(p.id)) || [],
    }));

    // KPI summary dihitung dari seluruh data periode & pencarian (sebelum filter status kartu)
    let totalRequested = 0;
    let totalApproved = 0;
    let totalRealized = 0;
    let pendingCount = 0;

    for (const p of enrichedAll) {
      totalRequested += p.total_requested;
      if (p.status === "Disetujui" || p.status === "Dicairkan" || p.status === "Selesai") {
        totalApproved += p.total_approved > 0 ? p.total_approved : p.total_requested;
      }
      totalRealized += p.total_realized;
      if (p.status === "Diajukan" || p.status === "Revisi") {
        pendingCount += 1;
      }
    }

    const baseForRemaining = totalApproved > 0 ? totalApproved : totalRequested;
    const remainingBudget = baseForRemaining - totalRealized;
    const absorptionRate =
      baseForRemaining > 0 ? Math.round((totalRealized / baseForRemaining) * 1000) / 10 : 0;

    const filteredProposals = enrichedAll.filter((p) => {
      if (!statusParam || statusParam === "ALL") return true;
      if (statusParam === "PENDING_APPROVAL") {
        return p.status === "Diajukan" || p.status === "Revisi";
      }
      if (statusParam === "APPROVED_OR_DISBURSED") {
        return p.status === "Disetujui" || p.status === "Dicairkan" || p.status === "Selesai";
      }
      if (statusParam === "REALIZED") {
        return p.total_realized > 0;
      }
      return p.status === statusParam;
    });

    // Agregasi per kategori untuk grafik bar chart
    const catMap = new Map<string, { category: string; requested: number; realized: number }>();
    for (const cat of BUDGET_CATEGORIES) {
      catMap.set(cat, { category: cat, requested: 0, realized: 0 });
    }
    for (const p of filteredProposals) {
      for (const item of p.items) {
        const cat = String(item.category || "Lainnya");
        const bucket = catMap.get(cat) || { category: cat, requested: 0, realized: 0 };
        bucket.requested += toNum(item.subtotal_requested, 0);
        bucket.realized += toNum(item.actual_spent, 0);
        catMap.set(cat, bucket);
      }
    }

    return NextResponse.json({
      proposals: filteredProposals,
      summary: {
        totalRequested,
        totalApproved,
        totalRealized,
        remainingBudget,
        absorptionRate,
        pendingCount,
        totalCount: enrichedAll.length,
      },
      categoryBreakdown: Array.from(catMap.values()),
      viewer: {
        id: profile.id,
        full_name: profile.full_name,
        role: profile.role,
        canPropose: PROPOSER_ROLES.has(profile.role),
        canApprove: APPROVER_ROLES.has(profile.role),
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal memuat laporan budget." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!PROPOSER_ROLES.has(profile.role)) {
    return NextResponse.json(
      { error: "Hanya Manager Marketing atau Admin yang dapat membuat pengajuan budget." },
      { status: 403 }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Format JSON tidak valid." }, { status: 400 });
  }

  const title = String(body.title ?? "").trim();
  const periodMonth = Math.round(toNum(body.period_month, new Date().getMonth() + 1));
  const periodYear = Math.round(toNum(body.period_year, new Date().getFullYear()));
  const branchScope = String(body.branch_scope ?? "Nasional (11 Cabang)").trim() || "Nasional (11 Cabang)";
  const objective = body.objective ? String(body.objective).trim().slice(0, 1500) : null;
  const shouldSubmit = body.submit === true || body.status === "Diajukan";

  if (!title) {
    return NextResponse.json({ error: "Judul pengajuan budget wajib diisi." }, { status: 400 });
  }
  if (periodMonth < 1 || periodMonth > 12 || periodYear < 2020 || periodYear > 2100) {
    return NextResponse.json({ error: "Periode bulan / tahun tidak valid." }, { status: 400 });
  }

  const { error: itemErr, items } = sanitizeItems(body.items);
  if (itemErr) {
    return NextResponse.json({ error: itemErr }, { status: 400 });
  }

  const totalRequested = items.reduce((acc, it) => acc + it.subtotal_requested, 0);

  try {
    const db = getAdminDb();
    const proposalNumber = await generateProposalNumber(db, periodYear, periodMonth);
    const nowIso = new Date().toISOString();

    const { data: created, error: insErr } = await db
      .from("marketing_budget_proposals")
      .insert({
        proposal_number: proposalNumber,
        title: title.slice(0, 240),
        period_month: periodMonth,
        period_year: periodYear,
        branch_scope: branchScope.slice(0, 120),
        objective,
        total_requested: totalRequested,
        total_approved: 0,
        total_realized: 0,
        status: shouldSubmit ? "Diajukan" : "Draft",
        submitted_by_id: profile.id,
        submitted_by_name: profile.full_name,
        submitted_at: shouldSubmit ? nowIso : null,
        updated_at: nowIso,
      })
      .select("*")
      .single();

    if (insErr || !created) {
      return NextResponse.json({ error: insErr?.message || "Gagal menyimpan pengajuan." }, { status: 500 });
    }

    const itemPayloads = items.map((it) => ({
      proposal_id: created.id,
      ...it,
    }));

    const { data: createdItems, error: itemsInsErr } = await db
      .from("marketing_budget_items")
      .insert(itemPayloads)
      .select("*");

    if (itemsInsErr) {
      await db.from("marketing_budget_proposals").delete().eq("id", created.id);
      return NextResponse.json({ error: itemsInsErr.message }, { status: 500 });
    }

    await logAudit({
      actor: profile,
      action: "CREATE",
      entity_type: "marketing_budget_proposals",
      entity_id: String(created.id),
      new_data: { proposal_number: proposalNumber, title, total_requested: totalRequested, status: created.status },
    });

    return NextResponse.json({
      data: {
        ...created,
        items: createdItems || [],
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal menyimpan pengajuan budget." },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!READ_ROLES.has(profile.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Format JSON tidak valid." }, { status: 400 });
  }

  const id = String(body.id ?? "").trim();
  const action = String(body.action ?? "edit").trim();
  if (!id) {
    return NextResponse.json({ error: "ID pengajuan wajib diisi." }, { status: 400 });
  }

  try {
    const db = getAdminDb();
    const { data: existing, error: fetchErr } = await db
      .from("marketing_budget_proposals")
      .select("*")
      .eq("id", id)
      .maybeSingle();

    if (fetchErr) return NextResponse.json({ error: fetchErr.message }, { status: 500 });
    if (!existing) return NextResponse.json({ error: "Pengajuan budget tidak ditemukan." }, { status: 404 });

    const nowIso = new Date().toISOString();

    // Mode 1: Aksi Approval (Disetujui / Revisi / Ditolak / Dicairkan / Selesai)
    if (action === "approve") {
      if (!APPROVER_ROLES.has(profile.role)) {
        return NextResponse.json(
          { error: "Hanya Admin, Manager Finance, atau Sekretaris Owner yang dapat memproses persetujuan." },
          { status: 403 }
        );
      }

      const nextStatus = String(body.status ?? "").trim();
      if (!APPROVAL_STATUSES.has(nextStatus)) {
        return NextResponse.json({ error: "Status persetujuan tidak valid." }, { status: 400 });
      }

      const approvalNotes = body.approval_notes ? String(body.approval_notes).trim().slice(0, 1500) : null;
      if ((nextStatus === "Revisi" || nextStatus === "Ditolak") && !approvalNotes) {
        return NextResponse.json(
          { error: `Catatan wajib diisi saat memilih status ${nextStatus}.` },
          { status: 400 }
        );
      }

      const existingRequested = toNum(existing.total_requested, 0);
      const existingApproved = toNum(existing.total_approved, 0);
      let nextApproved = existingApproved;

      if (body.total_approved !== undefined && body.total_approved !== "" && body.total_approved !== null) {
        nextApproved = Math.max(0, Math.round(toNum(body.total_approved, existingRequested)));
      } else if (nextStatus === "Disetujui" || nextStatus === "Dicairkan" || nextStatus === "Selesai") {
        nextApproved = existingApproved > 0 ? existingApproved : existingRequested;
      } else if (nextStatus === "Ditolak") {
        nextApproved = 0;
      }

      const { data: updated, error: updErr } = await db
        .from("marketing_budget_proposals")
        .update({
          status: nextStatus,
          total_approved: nextApproved,
          approved_by_name: profile.full_name,
          approved_at: nowIso,
          approval_notes: approvalNotes,
          updated_at: nowIso,
        })
        .eq("id", id)
        .select("*")
        .single();

      if (updErr) return NextResponse.json({ error: updErr.message }, { status: 500 });

      await logAudit({
        actor: profile,
        action: "APPROVE",
        entity_type: "marketing_budget_proposals",
        entity_id: id,
        old_data: { status: existing.status, total_approved: existing.total_approved },
        new_data: { status: nextStatus, total_approved: nextApproved, approval_notes: approvalNotes },
      });

      return NextResponse.json({ data: updated });
    }

    // Mode 2: Update Realisasi per item & bukti nota
    if (action === "realize") {
      if (!PROPOSER_ROLES.has(profile.role)) {
        return NextResponse.json(
          { error: "Hanya Manager Marketing atau Admin yang dapat memperbarui realisasi belanja." },
          { status: 403 }
        );
      }
      const allowedRealizeStatuses = new Set(["Disetujui", "Dicairkan", "Selesai"]);
      if (profile.role !== "ADMIN" && !allowedRealizeStatuses.has(String(existing.status))) {
        return NextResponse.json(
          { error: "Realisasi hanya dapat diinput saat status Disetujui atau Dicairkan." },
          { status: 400 }
        );
      }

      const rawItems = Array.isArray(body.items) ? (body.items as IncomingItem[]) : [];
      if (rawItems.length === 0) {
        return NextResponse.json({ error: "Daftar item realisasi kosong." }, { status: 400 });
      }

      for (const it of rawItems) {
        const itemId = String(it.id ?? "").trim();
        if (!itemId) continue;
        const actualSpent = Math.max(0, Math.round(toNum(it.actual_spent, 0)));
        const proofUrl = it.proof_url ? String(it.proof_url).trim().slice(0, 1000) : null;
        await db
          .from("marketing_budget_items")
          .update({
            actual_spent: actualSpent,
            proof_url: proofUrl,
          })
          .eq("id", itemId)
          .eq("proposal_id", id);
      }

      const { data: allItems, error: sumErr } = await db
        .from("marketing_budget_items")
        .select("actual_spent")
        .eq("proposal_id", id);
      if (sumErr) return NextResponse.json({ error: sumErr.message }, { status: 500 });

      const totalRealized = (allItems || []).reduce((acc, r) => acc + toNum(r.actual_spent, 0), 0);

      const { data: updated, error: updErr } = await db
        .from("marketing_budget_proposals")
        .update({
          total_realized: totalRealized,
          updated_at: nowIso,
        })
        .eq("id", id)
        .select("*")
        .single();

      if (updErr) return NextResponse.json({ error: updErr.message }, { status: 500 });

      await logAudit({
        actor: profile,
        action: "UPDATE",
        entity_type: "marketing_budget_proposals",
        entity_id: id,
        old_data: { total_realized: existing.total_realized },
        new_data: { total_realized: totalRealized },
      });

      return NextResponse.json({ data: updated });
    }

    // Mode 3: Edit header & rincian item (saat Draft / Revisi) + submit menjadi Diajukan
    if (!PROPOSER_ROLES.has(profile.role)) {
      return NextResponse.json(
        { error: "Hanya Manager Marketing atau Admin yang dapat mengubah pengajuan budget." },
        { status: 403 }
      );
    }

    const currentStatus = String(existing.status || "Draft");
    if (profile.role !== "ADMIN" && currentStatus !== "Draft" && currentStatus !== "Revisi") {
      return NextResponse.json(
        { error: "Pengajuan hanya dapat diedit saat status Draft atau Revisi." },
        { status: 400 }
      );
    }

    const title = String(body.title ?? existing.title).trim();
    const periodMonth = Math.round(toNum(body.period_month, existing.period_month));
    const periodYear = Math.round(toNum(body.period_year, existing.period_year));
    const branchScope = String(body.branch_scope ?? existing.branch_scope).trim() || "Nasional (11 Cabang)";
    const objective =
      body.objective !== undefined
        ? body.objective
          ? String(body.objective).trim().slice(0, 1500)
          : null
        : existing.objective;
    const shouldSubmit = body.submit === true || body.status === "Diajukan";

    if (!title) {
      return NextResponse.json({ error: "Judul pengajuan budget wajib diisi." }, { status: 400 });
    }

    let totalRequested = toNum(existing.total_requested, 0);
    let totalRealized = toNum(existing.total_realized, 0);

    if (Array.isArray(body.items)) {
      const { error: itemErr, items } = sanitizeItems(body.items);
      if (itemErr) return NextResponse.json({ error: itemErr }, { status: 400 });

      totalRequested = items.reduce((acc, it) => acc + it.subtotal_requested, 0);
      totalRealized = items.reduce((acc, it) => acc + it.actual_spent, 0);

      await db.from("marketing_budget_items").delete().eq("proposal_id", id);
      const { error: insErr } = await db
        .from("marketing_budget_items")
        .insert(items.map((it) => ({ proposal_id: id, ...it })));
      if (insErr) return NextResponse.json({ error: insErr.message }, { status: 500 });
    }

    const nextStatus = shouldSubmit ? "Diajukan" : currentStatus === "Revisi" ? "Revisi" : "Draft";

    const { data: updated, error: updErr } = await db
      .from("marketing_budget_proposals")
      .update({
        title: title.slice(0, 240),
        period_month: periodMonth,
        period_year: periodYear,
        branch_scope: branchScope.slice(0, 120),
        objective,
        total_requested: totalRequested,
        total_realized: totalRealized,
        status: nextStatus,
        ...(shouldSubmit
          ? {
              submitted_by_id: profile.id,
              submitted_by_name: profile.full_name,
              submitted_at: nowIso,
            }
          : {}),
        updated_at: nowIso,
      })
      .eq("id", id)
      .select("*")
      .single();

    if (updErr) return NextResponse.json({ error: updErr.message }, { status: 500 });

    await logAudit({
      actor: profile,
      action: "UPDATE",
      entity_type: "marketing_budget_proposals",
      entity_id: id,
      old_data: { status: existing.status, total_requested: existing.total_requested },
      new_data: { status: nextStatus, total_requested: totalRequested },
    });

    return NextResponse.json({ data: updated });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal memperbarui pengajuan budget." },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!PROPOSER_ROLES.has(profile.role)) {
    return NextResponse.json(
      { error: "Anda tidak memiliki izin menghapus pengajuan budget." },
      { status: 403 }
    );
  }

  const { searchParams } = new URL(request.url);
  const id = (searchParams.get("id") || "").trim();
  if (!id) {
    return NextResponse.json({ error: "ID pengajuan wajib diisi." }, { status: 400 });
  }

  try {
    const db = getAdminDb();
    const { data: existing, error: fetchErr } = await db
      .from("marketing_budget_proposals")
      .select("id, proposal_number, title, status")
      .eq("id", id)
      .maybeSingle();

    if (fetchErr) return NextResponse.json({ error: fetchErr.message }, { status: 500 });
    if (!existing) return NextResponse.json({ error: "Pengajuan tidak ditemukan." }, { status: 404 });

    if (profile.role !== "ADMIN" && existing.status !== "Draft") {
      return NextResponse.json(
        { error: "Pengajuan hanya dapat dihapus saat masih berstatus Draft." },
        { status: 400 }
      );
    }

    await db.from("marketing_budget_items").delete().eq("proposal_id", id);
    const { error: delErr } = await db.from("marketing_budget_proposals").delete().eq("id", id);
    if (delErr) return NextResponse.json({ error: delErr.message }, { status: 500 });

    await logAudit({
      actor: profile,
      action: "DELETE",
      entity_type: "marketing_budget_proposals",
      entity_id: id,
      old_data: existing,
    });

    return NextResponse.json({ deleted: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal menghapus pengajuan budget." },
      { status: 500 }
    );
  }
}
