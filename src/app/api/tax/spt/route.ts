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

function csvEscape(v: unknown): string {
  const s = String(v ?? "");
  if (s.includes(",") || s.includes('"') || s.includes("\n")) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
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
  const exportMode = sp.get("export") || "";
  const period = sp.get("period") || "";
  const taxType = sp.get("tax_type") || "ALL";
  const admin = getAdminSupabase();

  // Export CSV Siap Coretax: Faktur Pajak Keluaran
  if (exportMode === "coretax_keluaran") {
    const [invRes, contractsRes] = await Promise.all([
      admin
        .from("ar_invoices")
        .select("invoice_number, contract_id, client_name, branch_name, billing_period, issue_date, subtotal, ppn_amount, faktur_pajak_no")
        .gt("ppn_amount", 0)
        .order("issue_date", { ascending: true })
        .limit(1000),
      admin.from("ar_contracts").select("id, client_name, npwp").limit(1000),
    ]);
    if (invRes.error) return NextResponse.json({ error: invRes.error.message }, { status: 500 });

    const contracts = contractsRes.data || [];
    const contractById = new Map(contracts.map((c) => [c.id, c]));
    const contractByClient = new Map(contracts.map((c) => [String(c.client_name || "").toLowerCase(), c]));

    const rows = (invRes.data || []).filter((r) => {
      const ym = extractPeriod(r.billing_period, r.issue_date);
      return !period || ym === period;
    });

    const header = [
      "Masa Pajak",
      "Tahun Pajak",
      "Tanggal Faktur",
      "Nomor Faktur Pajak",
      "Nomor Invoice",
      "NPWP Pembeli",
      "Nama Pembeli",
      "Cabang",
      "DPP",
      "PPN",
      "PPnBM",
    ];

    const lines = [
      header.join(","),
      ...rows.map((r) => {
        const ym = extractPeriod(r.billing_period, r.issue_date);
        const [yr, mo] = ym.split("-");
        const c =
          (r.contract_id ? contractById.get(r.contract_id) : undefined) ||
          contractByClient.get(String(r.client_name || "").toLowerCase());
        return [
          mo || "",
          yr || "",
          r.issue_date || "",
          r.faktur_pajak_no || "",
          r.invoice_number || "",
          c?.npwp || "",
          r.client_name || "",
          r.branch_name || "",
          Number(r.subtotal || 0),
          Number(r.ppn_amount || 0),
          0,
        ]
          .map(csvEscape)
          .join(",");
      }),
    ];

    return new NextResponse(lines.join("\n"), {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="coretax-ppn-keluaran-${period || "all"}.csv"`,
      },
    });
  }

  // Export CSV Siap Coretax: Faktur Pajak Masukan
  if (exportMode === "coretax_masukan") {
    const { data, error } = await admin
      .from("fin_payables")
      .select("bill_number, vendor_name, branch_name, bill_date, subtotal, ppn_amount, faktur_pajak_masukan, tax_credit_status")
      .gt("ppn_amount", 0)
      .order("bill_date", { ascending: true })
      .limit(1000);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    const rows = (data || []).filter((r) => {
      const ym = r.bill_date ? String(r.bill_date).slice(0, 7) : "";
      return !period || ym === period;
    });

    const header = [
      "Masa Pajak",
      "Tahun Pajak",
      "Tanggal Faktur",
      "Nomor Faktur Pajak Masukan",
      "Nomor Tagihan",
      "Nama Penjual / Supplier",
      "Cabang",
      "DPP",
      "PPN",
      "Status Pengkreditan",
    ];

    const lines = [
      header.join(","),
      ...rows.map((r) => {
        const ym = r.bill_date ? String(r.bill_date).slice(0, 7) : "";
        const [yr, mo] = ym.split("-");
        return [
          mo || "",
          yr || "",
          r.bill_date || "",
          r.faktur_pajak_masukan || "",
          r.bill_number || "",
          r.vendor_name || "",
          r.branch_name || "",
          Number(r.subtotal || 0),
          Number(r.ppn_amount || 0),
          r.tax_credit_status || "BELUM_DIKREDITKAN",
        ]
          .map(csvEscape)
          .join(",");
      }),
    ];

    return new NextResponse(lines.join("\n"), {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="coretax-ppn-masukan-${period || "all"}.csv"`,
      },
    });
  }

  // List SPT Filings
  let query = admin
    .from("tax_spt_filings")
    .select("*")
    .order("tax_period", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(500);

  if (period) query = query.eq("tax_period", period);
  if (taxType !== "ALL") query = query.eq("tax_type", taxType);

  const { data, error } = await query;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const rows = data || [];
  const totalSetor = rows.reduce((s, r) => s + Number(r.tax_amount || 0), 0);
  const sudahLapor = rows.filter((r) => r.status === "SUDAH_LAPOR").length;
  const belumLapor = rows.filter((r) => r.status !== "SUDAH_LAPOR").length;

  return NextResponse.json({
    data: rows,
    summary: { totalSetor, sudahLapor, belumLapor, totalRows: rows.length },
  });
}

export async function POST(req: NextRequest) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, ALLOWED_ROLES)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await req.json();
  const taxPeriod = String(body.tax_period || "").trim();
  const taxType = String(body.tax_type || "").trim();
  if (!taxPeriod || !taxType) {
    return NextResponse.json({ error: "Masa pajak dan jenis pajak wajib diisi" }, { status: 400 });
  }

  const admin = getAdminSupabase();
  const { data, error } = await admin
    .from("tax_spt_filings")
    .insert({
      tax_period: taxPeriod,
      tax_type: taxType,
      tax_amount: Math.max(0, Number(body.tax_amount || 0)),
      ntpn_code: String(body.ntpn_code || "").trim() || null,
      filing_date: body.filing_date || null,
      status: body.status || "TERJADWAL",
      bpe_file_url: String(body.bpe_file_url || "").trim() || null,
      notes: String(body.notes || "").trim() || null,
      created_by: profile.id,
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

  const updates: Record<string, unknown> = {};
  if (body.tax_period !== undefined) updates.tax_period = String(body.tax_period).trim();
  if (body.tax_type !== undefined) updates.tax_type = String(body.tax_type).trim();
  if (body.tax_amount !== undefined) updates.tax_amount = Math.max(0, Number(body.tax_amount || 0));
  if (body.ntpn_code !== undefined) updates.ntpn_code = String(body.ntpn_code || "").trim() || null;
  if (body.filing_date !== undefined) updates.filing_date = body.filing_date || null;
  if (body.status !== undefined) updates.status = String(body.status).trim();
  if (body.bpe_file_url !== undefined) updates.bpe_file_url = String(body.bpe_file_url || "").trim() || null;
  if (body.notes !== undefined) updates.notes = String(body.notes || "").trim() || null;

  const admin = getAdminSupabase();
  const { data, error } = await admin
    .from("tax_spt_filings")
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
  const { error } = await admin.from("tax_spt_filings").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ success: true });
}
