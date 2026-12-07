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
  return "";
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
  const status = sp.get("status") || "ALL"; // ALL | BELUM_FAKTUR | SUDAH_FAKTUR
  const q = (sp.get("q") || "").trim().toLowerCase();

  const admin = getAdminSupabase();
  const [invRes, contractsRes] = await Promise.all([
    admin
      .from("ar_invoices")
      .select("id, invoice_number, contract_id, client_name, branch_name, billing_period, issue_date, subtotal, ppn_amount, total_amount, faktur_pajak_no, faktur_pajak_file_url, status")
      .gt("ppn_amount", 0)
      .order("issue_date", { ascending: false })
      .limit(1000),
    admin.from("ar_contracts").select("id, client_name, npwp, pic_finance_name, pic_finance_phone").limit(1000),
  ]);

  if (invRes.error) return NextResponse.json({ error: invRes.error.message }, { status: 500 });

  const contracts = contractsRes.data || [];
  const contractById = new Map(contracts.map((c) => [c.id, c]));
  const contractByClient = new Map(contracts.map((c) => [String(c.client_name || "").toLowerCase(), c]));

  let rows = (invRes.data || []).map((inv) => {
    const c =
      (inv.contract_id ? contractById.get(inv.contract_id) : undefined) ||
      contractByClient.get(String(inv.client_name || "").toLowerCase());
    return {
      ...inv,
      tax_period: extractPeriod(inv.billing_period, inv.issue_date),
      npwp: c?.npwp || "",
      pic_finance_name: c?.pic_finance_name || "",
      pic_finance_phone: c?.pic_finance_phone || "",
    };
  });

  if (period) rows = rows.filter((r) => r.tax_period === period);
  if (branch !== "ALL") rows = rows.filter((r) => String(r.branch_name || "").toLowerCase() === branch.toLowerCase());
  if (status === "BELUM_FAKTUR") rows = rows.filter((r) => !r.faktur_pajak_no);
  if (status === "SUDAH_FAKTUR") rows = rows.filter((r) => Boolean(r.faktur_pajak_no));
  if (q) {
    rows = rows.filter(
      (r) =>
        String(r.client_name || "").toLowerCase().includes(q) ||
        String(r.invoice_number || "").toLowerCase().includes(q) ||
        String(r.faktur_pajak_no || "").toLowerCase().includes(q) ||
        String(r.npwp || "").toLowerCase().includes(q)
    );
  }

  const totalDpp = rows.reduce((s, r) => s + Number(r.subtotal || 0), 0);
  const totalPpn = rows.reduce((s, r) => s + Number(r.ppn_amount || 0), 0);
  const belumFakturCount = rows.filter((r) => !r.faktur_pajak_no).length;

  return NextResponse.json({
    data: rows,
    summary: { totalDpp, totalPpn, totalRows: rows.length, belumFakturCount },
  });
}

export async function PATCH(req: NextRequest) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, ALLOWED_ROLES)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await req.json();
  const id = String(body.id || "").trim();
  if (!id) return NextResponse.json({ error: "ID invoice wajib diisi" }, { status: 400 });

  const updates: Record<string, unknown> = {};
  if (body.faktur_pajak_no !== undefined) {
    updates.faktur_pajak_no = String(body.faktur_pajak_no || "").trim() || null;
  }
  if (body.faktur_pajak_file_url !== undefined) {
    updates.faktur_pajak_file_url = String(body.faktur_pajak_file_url || "").trim() || null;
  }

  const admin = getAdminSupabase();
  const { data, error } = await admin
    .from("ar_invoices")
    .update(updates)
    .eq("id", id)
    .select("id, invoice_number, faktur_pajak_no, faktur_pajak_file_url")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ data });
}
