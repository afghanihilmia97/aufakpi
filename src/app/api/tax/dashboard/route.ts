import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getSessionProfile, hasRole } from "@/lib/auth-server";
import type { UserRole } from "@/types/database";

const ALLOWED_ROLES: UserRole[] = ["ADMIN", "MANAGER_FINANCE", "TAX"];

const DEFAULT_BRANCHES = [
  "Jakarta",
  "Bekasi",
  "Tangerang",
  "Bogor",
  "Bandung",
  "Semarang",
  "Surabaya",
  "Yogyakarta",
  "Malang",
  "Medan",
  "Palembang",
  "Makassar",
];

function getAdminSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );
}

function getCurrentPeriod(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

function getLast6Periods(endPeriod: string): string[] {
  const [yStr, mStr] = endPeriod.split("-");
  const y = Number(yStr) || new Date().getFullYear();
  const m = Number(mStr) || new Date().getMonth() + 1;
  const result: string[] = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(y, m - 1 - i, 1);
    result.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`);
  }
  return result;
}

function formatMonthLabel(ym: string): string {
  const [y, m] = ym.split("-");
  const months = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
  const idx = Math.max(0, Math.min(11, Number(m) - 1));
  return `${months[idx]} ${String(y).slice(2)}`;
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
  const period = sp.get("period") || getCurrentPeriod();
  const branch = sp.get("branch") || "ALL";
  const last6 = getLast6Periods(period);

  const admin = getAdminSupabase();
  const [invRes, payRes, bupotRes, sptRes, contractsRes, branchRes] = await Promise.all([
    admin
      .from("ar_invoices")
      .select("id, invoice_number, contract_id, client_name, branch_name, billing_period, issue_date, subtotal, ppn_amount, pph23_amount, faktur_pajak_no, faktur_pajak_file_url, status")
      .order("issue_date", { ascending: false })
      .limit(1000),
    admin
      .from("fin_payables")
      .select("id, bill_number, vendor_name, branch_name, bill_date, subtotal, ppn_amount, faktur_pajak_masukan, tax_credit_status, status")
      .order("bill_date", { ascending: false })
      .limit(1000),
    admin
      .from("tax_bupot_pph23")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(1000),
    admin
      .from("tax_spt_filings")
      .select("*")
      .eq("tax_period", period),
    admin
      .from("ar_contracts")
      .select("id, client_name, pic_finance_name, pic_finance_phone, npwp")
      .limit(1000),
    admin
      .from("tech_branches")
      .select("name")
      .order("name", { ascending: true }),
  ]);

  if (invRes.error) return NextResponse.json({ error: invRes.error.message }, { status: 500 });
  if (payRes.error) return NextResponse.json({ error: payRes.error.message }, { status: 500 });
  if (bupotRes.error) return NextResponse.json({ error: bupotRes.error.message }, { status: 500 });

  const invoices = invRes.data || [];
  const payables = payRes.data || [];
  const bupots = bupotRes.data || [];
  const spts = sptRes.data || [];
  const contracts = contractsRes.data || [];

  const contractById = new Map(contracts.map((c) => [c.id, c]));
  const contractByClient = new Map(
    contracts.map((c) => [String(c.client_name || "").toLowerCase(), c])
  );

  const matchBranch = (b?: string | null) =>
    branch === "ALL" || String(b || "").toLowerCase() === branch.toLowerCase();

  const periodInvoices = invoices.filter(
    (inv) => matchBranch(inv.branch_name) && extractPeriod(inv.billing_period, inv.issue_date) === period
  );
  const periodPayables = payables.filter(
    (p) => matchBranch(p.branch_name) && extractPeriod(null, p.bill_date) === period
  );
  const periodBupots = bupots.filter(
    (b) => matchBranch(b.branch_name) && b.tax_period === period
  );

  const ppnKeluaran = periodInvoices.reduce((s, r) => s + Number(r.ppn_amount || 0), 0);
  const ppnMasukan = periodPayables.reduce((s, r) => s + Number(r.ppn_amount || 0), 0);
  const estimasiNetPpn = ppnKeluaran - ppnMasukan;

  // Bupot PPh 23 belum masuk (gabungan tabel tax_bupot_pph23 BELUM_MASUK + invoice ar_invoices ber-PPh23 yang belum masuk ke tabel bupot)
  const trackedInvoiceIds = new Set(bupots.map((b) => b.invoice_id).filter(Boolean));
  const pendingBupots = periodBupots.filter((b) => b.status !== "DITERIMA");
  const untrackedPphInvoices = periodInvoices.filter(
    (inv) => Number(inv.pph23_amount || 0) > 0 && !trackedInvoiceIds.has(inv.id)
  );

  const bupotBelumMasukCount = pendingBupots.length + untrackedPphInvoices.length;
  const bupotBelumMasukAmount =
    pendingBupots.reduce((s, b) => s + Number(b.pph23_amount || 0), 0) +
    untrackedPphInvoices.reduce((s, i) => s + Number(i.pph23_amount || 0), 0);

  // 6-Month PPN Keluaran vs PPN Masukan Chart
  const chart6Months = last6.map((ym) => {
    const outSum = invoices
      .filter((inv) => matchBranch(inv.branch_name) && extractPeriod(inv.billing_period, inv.issue_date) === ym)
      .reduce((s, r) => s + Number(r.ppn_amount || 0), 0);
    const inSum = payables
      .filter((p) => matchBranch(p.branch_name) && extractPeriod(null, p.bill_date) === ym)
      .reduce((s, r) => s + Number(r.ppn_amount || 0), 0);
    return {
      period: ym,
      label: formatMonthLabel(ym),
      ppnKeluaran: outSum,
      ppnMasukan: inSum,
    };
  });

  // Kalender Tenggat Pajak untuk masa pajak terpilih (bulan berikutnya)
  const [pYear, pMonth] = period.split("-").map(Number);
  const nextMonthDate = new Date(pYear, pMonth, 1); // month is 1-based, so pMonth is next month 0-based
  const nmYear = nextMonthDate.getFullYear();
  const nmMonth = nextMonthDate.getMonth() + 1;
  const lastDayOfNextMonth = new Date(nmYear, nmMonth, 0).getDate();
  const nmLabel = formatMonthLabel(`${nmYear}-${String(nmMonth).padStart(2, "0")}`);

  const pph21Spt = spts.find((s) => s.tax_type === "PPH21");
  const pph23Spt = spts.find((s) => s.tax_type === "PPH23");
  const ppnSpt = spts.find((s) => s.tax_type === "PPN");

  const calendarDeadlines = [
    {
      id: "setor-pph",
      dayLabel: `10 ${nmLabel}`,
      title: "Batas Setor PPh 21 & PPh 23",
      subtitle: `Masa Pajak ${formatMonthLabel(period)}`,
      status:
        pph21Spt?.status === "SUDAH_LAPOR" || pph21Spt?.status === "SUDAH_SETOR"
          ? "SELESAI"
          : "TERJADWAL",
    },
    {
      id: "lapor-pph",
      dayLabel: `20 ${nmLabel}`,
      title: "Batas Lapor SPT Masa PPh 21/23",
      subtitle: `Masa Pajak ${formatMonthLabel(period)}`,
      status:
        pph21Spt?.status === "SUDAH_LAPOR" || pph23Spt?.status === "SUDAH_LAPOR"
          ? "SELESAI"
          : "TERJADWAL",
    },
    {
      id: "setor-lapor-ppn",
      dayLabel: `${lastDayOfNextMonth} ${nmLabel}`,
      title: "Batas Setor & Lapor SPT Masa PPN",
      subtitle: `Masa Pajak ${formatMonthLabel(period)}`,
      status: ppnSpt?.status === "SUDAH_LAPOR" ? "SELESAI" : ppnSpt?.status === "SUDAH_SETOR" ? "SUDAH_SETOR" : "TERJADWAL",
    },
  ];

  // Monitoring Faktur Pajak & Bukti Potong PPh 23 (tampilkan yang ada PPN atau PPh 23)
  const bupotByInvId = new Map(bupots.filter((b) => b.invoice_id).map((b) => [b.invoice_id, b]));
  const monitoringRows = periodInvoices
    .filter((inv) => Number(inv.ppn_amount || 0) > 0 || Number(inv.pph23_amount || 0) > 0)
    .slice(0, 30)
    .map((inv) => {
      const c =
        (inv.contract_id ? contractById.get(inv.contract_id) : undefined) ||
        contractByClient.get(String(inv.client_name || "").toLowerCase());
      const bp = bupotByInvId.get(inv.id);
      return {
        id: inv.id,
        invoice_number: inv.invoice_number,
        client_name: inv.client_name,
        branch_name: inv.branch_name,
        tax_period: extractPeriod(inv.billing_period, inv.issue_date),
        dpp_amount: Number(inv.subtotal || 0),
        ppn_amount: Number(inv.ppn_amount || 0),
        faktur_pajak_no: inv.faktur_pajak_no || "",
        pph23_amount: Number(inv.pph23_amount || 0),
        bupot_status: bp ? bp.status : Number(inv.pph23_amount || 0) > 0 ? "BELUM_MASUK" : "TIDAK_ADA",
        bupot_number: bp?.bupot_number || "",
        pic_finance_name: c?.pic_finance_name || "",
        pic_finance_phone: c?.pic_finance_phone || "",
      };
    });

  const dbBranches = (branchRes.data || []).map((b) => b.name).filter(Boolean);
  const branches = dbBranches.length > 0 ? dbBranches : DEFAULT_BRANCHES;

  return NextResponse.json({
    period,
    branch,
    branches,
    kpi: {
      ppnKeluaran,
      ppnMasukan,
      estimasiNetPpn,
      bupotBelumMasukCount,
      bupotBelumMasukAmount,
    },
    chart6Months,
    calendarDeadlines,
    monitoringRows,
  });
}
