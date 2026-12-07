import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getSessionProfile, hasRole } from "@/lib/auth-server";
import type { UserRole } from "@/types/database";

const ALLOWED_ROLES: UserRole[] = ["ADMIN", "MANAGER_FINANCE", "TAX"];

function getAdminSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );
}

function extractPeriod(billingPeriod?: string | null, dateStr?: string | null): string {
  if (billingPeriod && /^\d{4}-\d{2}/.test(billingPeriod)) return billingPeriod.slice(0, 7);
  if (dateStr && /^\d{4}-\d{2}/.test(dateStr)) return dateStr.slice(0, 7);
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

export async function GET(req: NextRequest) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, ALLOWED_ROLES)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const sp = req.nextUrl.searchParams;
  const period = sp.get("period") || "";
  const branch = sp.get("branch") || "ALL";
  const status = sp.get("status") || "ALL";
  const q = (sp.get("q") || "").trim().toLowerCase();

  const admin = getAdminSupabase();
  const [bupotRes, invRes, contractsRes] = await Promise.all([
    admin.from("tax_bupot_pph23").select("*").order("created_at", { ascending: false }).limit(1000),
    admin
      .from("ar_invoices")
      .select("id, invoice_number, contract_id, client_name, branch_name, billing_period, issue_date, subtotal, pph23_amount")
      .gt("pph23_amount", 0)
      .order("issue_date", { ascending: false })
      .limit(500),
    admin.from("ar_contracts").select("id, client_name, pic_finance_name, pic_finance_phone").limit(1000),
  ]);

  if (bupotRes.error) return NextResponse.json({ error: bupotRes.error.message }, { status: 500 });

  const bupots = bupotRes.data || [];
  const invoices = invRes.data || [];
  const contracts = contractsRes.data || [];

  const invById = new Map(invoices.map((i) => [i.id, i]));
  const contractById = new Map(contracts.map((c) => [c.id, c]));
  const contractByClient = new Map(contracts.map((c) => [String(c.client_name || "").toLowerCase(), c]));

  const trackedIds = new Set(bupots.map((b) => b.invoice_id).filter(Boolean));
  const pendingSyncCount = invoices.filter((i) => !trackedIds.has(i.id)).length;

  let rows = bupots.map((b) => {
    const inv = b.invoice_id ? invById.get(b.invoice_id) : undefined;
    const c =
      (inv?.contract_id ? contractById.get(inv.contract_id) : undefined) ||
      contractByClient.get(String(b.client_name || "").toLowerCase());
    return {
      ...b,
      pic_finance_name: c?.pic_finance_name || "",
      pic_finance_phone: c?.pic_finance_phone || "",
    };
  });

  if (period) rows = rows.filter((r) => r.tax_period === period);
  if (branch !== "ALL") rows = rows.filter((r) => String(r.branch_name || "").toLowerCase() === branch.toLowerCase());
  if (status !== "ALL") rows = rows.filter((r) => r.status === status);
  if (q) {
    rows = rows.filter(
      (r) =>
        String(r.client_name || "").toLowerCase().includes(q) ||
        String(r.invoice_number || "").toLowerCase().includes(q) ||
        String(r.bupot_number || "").toLowerCase().includes(q)
    );
  }

  const totalPph23 = rows.reduce((s, r) => s + Number(r.pph23_amount || 0), 0);
  const belumMasukCount = rows.filter((r) => r.status !== "DITERIMA").length;
  const belumMasukAmount = rows
    .filter((r) => r.status !== "DITERIMA")
    .reduce((s, r) => s + Number(r.pph23_amount || 0), 0);

  return NextResponse.json({
    data: rows,
    pendingSyncCount,
    summary: { totalPph23, belumMasukCount, belumMasukAmount, totalRows: rows.length },
  });
}

export async function POST(req: NextRequest) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, ALLOWED_ROLES)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await req.json();
  const admin = getAdminSupabase();

  // Auto-sync dari ar_invoices yang memiliki pph23_amount > 0
  if (body.action === "sync_from_ar") {
    const [invRes, existingRes] = await Promise.all([
      admin
        .from("ar_invoices")
        .select("id, invoice_number, client_name, branch_name, billing_period, issue_date, subtotal, pph23_amount")
        .gt("pph23_amount", 0)
        .limit(500),
      admin.from("tax_bupot_pph23").select("invoice_id").not("invoice_id", "is", null),
    ]);

    if (invRes.error) return NextResponse.json({ error: invRes.error.message }, { status: 500 });

    const existingIds = new Set((existingRes.data || []).map((e) => e.invoice_id));
    const toInsert = (invRes.data || [])
      .filter((i) => !existingIds.has(i.id))
      .map((i) => ({
        invoice_id: i.id,
        client_name: i.client_name,
        branch_name: i.branch_name || "Pusat",
        invoice_number: i.invoice_number,
        tax_period: extractPeriod(i.billing_period, i.issue_date),
        dpp_amount: Number(i.subtotal || 0),
        pph23_amount: Number(i.pph23_amount || 0),
        status: "BELUM_MASUK",
      }));

    if (toInsert.length === 0) {
      return NextResponse.json({ inserted: 0, message: "Semua invoice ber-PPh 23 sudah tersinkronisasi." });
    }

    const { error: insErr } = await admin.from("tax_bupot_pph23").insert(toInsert);
    if (insErr) return NextResponse.json({ error: insErr.message }, { status: 500 });

    return NextResponse.json({ inserted: toInsert.length, message: `${toInsert.length} invoice PPh 23 berhasil ditarik dari AR.` });
  }

  // Tambah manual
  const clientName = String(body.client_name || "").trim();
  const taxPeriod = String(body.tax_period || "").trim();
  if (!clientName || !taxPeriod) {
    return NextResponse.json({ error: "Nama klien dan masa pajak wajib diisi" }, { status: 400 });
  }

  const { data, error } = await admin
    .from("tax_bupot_pph23")
    .insert({
      invoice_id: body.invoice_id || null,
      client_name: clientName,
      branch_name: String(body.branch_name || "Pusat").trim(),
      invoice_number: String(body.invoice_number || "").trim() || null,
      tax_period: taxPeriod,
      dpp_amount: Math.max(0, Number(body.dpp_amount || 0)),
      pph23_amount: Math.max(0, Number(body.pph23_amount || 0)),
      bupot_number: String(body.bupot_number || "").trim() || null,
      status: body.status === "DITERIMA" ? "DITERIMA" : "BELUM_MASUK",
      file_url: String(body.file_url || "").trim() || null,
      notes: String(body.notes || "").trim() || null,
    })
    .select("*")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ data }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, ALLOWED_ROLES)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await req.json();
  const id = String(body.id || "").trim();
  if (!id) return NextResponse.json({ error: "ID wajib diisi" }, { status: 400 });

  const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (body.status !== undefined) {
    updates.status = body.status === "DITERIMA" ? "DITERIMA" : "BELUM_MASUK";
  }
  if (body.bupot_number !== undefined) updates.bupot_number = String(body.bupot_number || "").trim() || null;
  if (body.file_url !== undefined) updates.file_url = String(body.file_url || "").trim() || null;
  if (body.dpp_amount !== undefined) updates.dpp_amount = Math.max(0, Number(body.dpp_amount || 0));
  if (body.pph23_amount !== undefined) updates.pph23_amount = Math.max(0, Number(body.pph23_amount || 0));
  if (body.notes !== undefined) updates.notes = String(body.notes || "").trim() || null;

  const admin = getAdminSupabase();
  const { data, error } = await admin
    .from("tax_bupot_pph23")
    .update(updates)
    .eq("id", id)
    .select("*")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ data });
}

export async function DELETE(req: NextRequest) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, ALLOWED_ROLES)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const id = req.nextUrl.searchParams.get("id");
  if (!id) return NextResponse.json({ error: "ID wajib diisi" }, { status: 400 });

  const admin = getAdminSupabase();
  const { error } = await admin.from("tax_bupot_pph23").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ success: true });
}
