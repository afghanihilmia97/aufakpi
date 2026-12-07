import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionProfile, hasRole } from "@/lib/auth-server";
import {
  FIN_ALL_ROLES,
  getFinAdminSupabase,
  getTodayIsoFin,
  logFinAudit,
  recalculateAccountBalance,
} from "@/lib/finance-helpers";

const optStr = (max = 1000) =>
  z.preprocess((v) => (v === "" ? null : v), z.string().trim().max(max).nullable().optional());
const optUuid = z.preprocess((v) => (v === "" ? null : v), z.string().uuid().nullable().optional());

const disburseClaimSchema = z.object({
  action: z.literal("DISBURSE_CLAIM"),
  claim_id: z.string().uuid("ID claim tidak valid"),
  account_id: optUuid,
  tx_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  proof_url: optStr(1000),
  notes: optStr(1000),
});

const disbursePayrollSchema = z.object({
  action: z.literal("DISBURSE_PAYROLL"),
  period: z.string().regex(/^\d{4}-\d{2}$/),
  payroll_type: z.enum(["LEMBUR", "INSENTIF_SERVICE"]),
  branch_name: z.string().trim().min(2).max(120).default("Pusat"),
  account_id: optUuid,
  tx_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  amount: z.coerce.number().min(1, "Nominal pencairan harus > 0"),
  proof_url: optStr(1000),
  description: z.string().trim().min(2).max(400),
});

function getCurrentYm(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export async function GET(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, FIN_ALL_ROLES)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const rawPeriod = (searchParams.get("period") || getCurrentYm()).trim();
  const period = /^\d{4}-\d{2}$/.test(rawPeriod) ? rawPeriod : getCurrentYm();
  const branchParam = (searchParams.get("branch") || "ALL").trim();

  const [y, m] = period.split("-").map(Number);
  const startDate = `${period}-01`;
  const nextMonth = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10);

  const admin = getFinAdminSupabase();

  const [branchesRes, accountsRes, claimsRes, overtimeRes, incentivesRes, paidTxsRes] = await Promise.all([
    admin.from("tech_branches").select("id, code, name").eq("is_active", true).order("name", { ascending: true }),
    admin.from("fin_accounts").select("id, name, account_type, branch_name, current_balance").eq("is_active", true).order("name", { ascending: true }),
    admin
      .from("tech_operational_claims")
      .select("*")
      .order("claim_date", { ascending: false })
      .limit(1000),
    admin
      .from("tech_overtime_logs")
      .select("id, technician_name, branch_name, overtime_date, duration_hours, total_amount, status")
      .gte("overtime_date", startDate)
      .lt("overtime_date", nextMonth)
      .limit(2000),
    admin
      .from("tech_service_incentives")
      .select("id, technician_name, branch_name, incentive_date, rate_amount, status")
      .eq("period_ym", period)
      .limit(2000),
    admin
      .from("fin_transactions")
      .select("id, tx_date, category, branch_name, description, amount, proof_url")
      .eq("category", "PAYROLL_INSENTIF")
      .gte("tx_date", startDate)
      .lt("tx_date", nextMonth)
      .order("tx_date", { ascending: false })
      .limit(200),
  ]);

  const isFiltered = branchParam !== "ALL";
  const matchBranch = (b?: string | null) =>
    !isFiltered || (b || "").trim().toLowerCase() === branchParam.toLowerCase();

  const claims = (claimsRes.data || []).filter((c) => matchBranch(c.branch_name));
  const overtimes = (overtimeRes.data || []).filter((o) => matchBranch(o.branch_name));
  const incentives = (incentivesRes.data || []).filter((i) => matchBranch(i.branch_name));

  // Rekap per cabang untuk Lembur & Insentive Service
  const payrollByBranch = new Map<
    string,
    { branch_name: string; overtimeApproved: number; overtimePending: number; overtimeHours: number; incentiveApproved: number; incentivePending: number }
  >();

  for (const o of overtimes) {
    const bn = o.branch_name || "Pusat";
    const row = payrollByBranch.get(bn) || {
      branch_name: bn,
      overtimeApproved: 0,
      overtimePending: 0,
      overtimeHours: 0,
      incentiveApproved: 0,
      incentivePending: 0,
    };
    const amt = Number(o.total_amount || 0);
    row.overtimeHours += Number(o.duration_hours || 0);
    if (o.status === "Approved") row.overtimeApproved += amt;
    else if (o.status === "Pending") row.overtimePending += amt;
    payrollByBranch.set(bn, row);
  }

  for (const inc of incentives) {
    const bn = inc.branch_name || "Pusat";
    const row = payrollByBranch.get(bn) || {
      branch_name: bn,
      overtimeApproved: 0,
      overtimePending: 0,
      overtimeHours: 0,
      incentiveApproved: 0,
      incentivePending: 0,
    };
    const amt = Number(inc.rate_amount || 0);
    if (inc.status === "Approved") row.incentiveApproved += amt;
    else if (inc.status === "Pending") row.incentivePending += amt;
    payrollByBranch.set(bn, row);
  }

  return NextResponse.json({
    period,
    branches: branchesRes.data || [],
    accounts: accountsRes.data || [],
    claims,
    payrollSummary: Array.from(payrollByBranch.values()).sort((a, b) => a.branch_name.localeCompare(b.branch_name)),
    payrollHistory: paidTxsRes.data || [],
  });
}

export async function POST(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, FIN_ALL_ROLES)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Format JSON tidak valid." }, { status: 400 });
  }

  const admin = getFinAdminSupabase();
  const todayIso = getTodayIsoFin();

  if (body.action === "DISBURSE_CLAIM") {
    const parsed = disburseClaimSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message || "Validasi pencairan gagal." }, { status: 400 });
    }

    const { data: claim } = await admin
      .from("tech_operational_claims")
      .select("*")
      .eq("id", parsed.data.claim_id)
      .maybeSingle();

    if (!claim) return NextResponse.json({ error: "Data claim operasional tidak ditemukan." }, { status: 404 });
    if (claim.status === "Paid") {
      return NextResponse.json({ error: "Claim operasional ini sudah dicairkan sebelumnya." }, { status: 409 });
    }

    const { error: upErr } = await admin
      .from("tech_operational_claims")
      .update({ status: "Paid" })
      .eq("id", claim.id);
    if (upErr) return NextResponse.json({ error: upErr.message }, { status: 500 });

    const amount = Math.round(Number(claim.amount || 0));
    const txDate = parsed.data.tx_date || todayIso;

    const { data: tx, error: txErr } = await admin
      .from("fin_transactions")
      .insert({
        tx_date: txDate,
        account_id: parsed.data.account_id || null,
        tx_type: "OUT",
        category: "CLAIM_OPS",
        branch_name: claim.branch_name || "Pusat",
        description: `Pencairan Claim ${claim.claim_type} - ${claim.technician_name}${parsed.data.notes ? ` (${parsed.data.notes})` : ""}`,
        amount,
        proof_url: parsed.data.proof_url || claim.file_url || null,
        reference_type: "tech_operational_claims",
        reference_id: claim.id,
        created_by: profile.id,
        created_by_name: profile.full_name,
      })
      .select("*")
      .single();

    if (txErr) return NextResponse.json({ error: txErr.message }, { status: 500 });

    await recalculateAccountBalance(admin, parsed.data.account_id);
    await logFinAudit({
      admin,
      actor: profile,
      module: "PENCAIRAN",
      action: "DISBURSE_CLAIM",
      recordId: claim.id,
      summary: `Mencairkan Claim Operasional ${claim.technician_name} (${claim.branch_name}) Rp ${amount.toLocaleString("id-ID")}`,
    });

    return NextResponse.json({ ok: true, tx });
  }

  if (body.action === "DISBURSE_PAYROLL") {
    const parsed = disbursePayrollSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message || "Validasi payroll gagal." }, { status: 400 });
    }

    const amount = Math.round(parsed.data.amount);
    const txDate = parsed.data.tx_date || todayIso;

    const { data: tx, error: txErr } = await admin
      .from("fin_transactions")
      .insert({
        tx_date: txDate,
        account_id: parsed.data.account_id || null,
        tx_type: "OUT",
        category: "PAYROLL_INSENTIF",
        branch_name: parsed.data.branch_name,
        description: `[${parsed.data.payroll_type} ${parsed.data.period}] ${parsed.data.description}`,
        amount,
        proof_url: parsed.data.proof_url || null,
        reference_type: parsed.data.payroll_type,
        created_by: profile.id,
        created_by_name: profile.full_name,
      })
      .select("*")
      .single();

    if (txErr) return NextResponse.json({ error: txErr.message }, { status: 500 });

    await recalculateAccountBalance(admin, parsed.data.account_id);
    await logFinAudit({
      admin,
      actor: profile,
      module: "PENCAIRAN",
      action: "DISBURSE_PAYROLL",
      recordId: tx.id,
      summary: `Mencatat pencairan ${parsed.data.payroll_type} (${parsed.data.branch_name}, ${parsed.data.period}) Rp ${amount.toLocaleString("id-ID")}`,
    });

    return NextResponse.json({ ok: true, tx }, { status: 201 });
  }

  return NextResponse.json({ error: "Aksi tidak dikenali." }, { status: 400 });
}
