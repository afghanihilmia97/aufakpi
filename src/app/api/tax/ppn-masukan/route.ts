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

export async function GET(req: NextRequest) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, ALLOWED_ROLES)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const sp = req.nextUrl.searchParams;
  const period = sp.get("period") || "";
  const branch = sp.get("branch") || "ALL";
  const creditStatus = sp.get("credit_status") || "ALL";
  const q = (sp.get("q") || "").trim().toLowerCase();

  const admin = getAdminSupabase();
  const { data, error } = await admin
    .from("fin_payables")
    .select("id, bill_number, vendor_name, category, branch_name, bill_date, due_date, subtotal, ppn_amount, total_amount, faktur_pajak_masukan, tax_credit_status, faktur_pajak_file_url, status")
    .gt("ppn_amount", 0)
    .order("bill_date", { ascending: false })
    .limit(1000);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  let rows = (data || []).map((p) => ({
    ...p,
    tax_period: p.bill_date ? String(p.bill_date).slice(0, 7) : "",
    tax_credit_status: p.tax_credit_status || "BELUM_DIKREDITKAN",
  }));

  if (period) rows = rows.filter((r) => r.tax_period === period);
  if (branch !== "ALL") rows = rows.filter((r) => String(r.branch_name || "").toLowerCase() === branch.toLowerCase());
  if (creditStatus !== "ALL") rows = rows.filter((r) => r.tax_credit_status === creditStatus);
  if (q) {
    rows = rows.filter(
      (r) =>
        String(r.vendor_name || "").toLowerCase().includes(q) ||
        String(r.bill_number || "").toLowerCase().includes(q) ||
        String(r.faktur_pajak_masukan || "").toLowerCase().includes(q)
    );
  }

  const totalDpp = rows.reduce((s, r) => s + Number(r.subtotal || 0), 0);
  const totalPpn = rows.reduce((s, r) => s + Number(r.ppn_amount || 0), 0);
  const dikreditkanPpn = rows
    .filter((r) => r.tax_credit_status === "DIKREDITKAN")
    .reduce((s, r) => s + Number(r.ppn_amount || 0), 0);

  return NextResponse.json({
    data: rows,
    summary: { totalDpp, totalPpn, dikreditkanPpn, totalRows: rows.length },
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
  if (!id) return NextResponse.json({ error: "ID tagihan AP wajib diisi" }, { status: 400 });

  const updates: Record<string, unknown> = {};
  if (body.faktur_pajak_masukan !== undefined) {
    updates.faktur_pajak_masukan = String(body.faktur_pajak_masukan || "").trim() || null;
  }
  if (body.tax_credit_status !== undefined) {
    const allowed = ["BELUM_DIKREDITKAN", "DIKREDITKAN", "TIDAK_DAPAT_DIKREDITKAN"];
    if (!allowed.includes(body.tax_credit_status)) {
      return NextResponse.json({ error: "Status pengkreditan tidak valid" }, { status: 400 });
    }
    updates.tax_credit_status = body.tax_credit_status;
  }
  if (body.faktur_pajak_file_url !== undefined) {
    updates.faktur_pajak_file_url = String(body.faktur_pajak_file_url || "").trim() || null;
  }

  const admin = getAdminSupabase();
  const { data, error } = await admin
    .from("fin_payables")
    .update(updates)
    .eq("id", id)
    .select("id, bill_number, faktur_pajak_masukan, tax_credit_status, faktur_pajak_file_url")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ data });
}
