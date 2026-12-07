import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getSessionProfile, hasRole } from "@/lib/auth-server";
import { matchesYearMonth } from "@/lib/month-filter";
import type { UserRole } from "@/types/database";

const ALLOWED_ROLES: UserRole[] = ["ADMIN", "HRD"];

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
  const branch = (sp.get("branch") || "ALL").trim();
  const year = (sp.get("year") || "").trim();
  const month = (sp.get("month") || "").trim();

  const admin = getAdminSupabase();
  const [empRes, otRes, incRes, branchRes] = await Promise.all([
    admin.from("hrd_employees").select("id, nip, full_name, division, position, branch_name, base_salary, status").eq("status", "AKTIF").order("full_name", { ascending: true }).limit(3000),
    admin.from("tech_overtime_logs").select("technician_name, branch_name, overtime_date, duration_hours, total_amount, status, created_at").limit(5000),
    admin.from("tech_service_incentives").select("technician_name, branch_name, incentive_date, period_ym, rate_amount, status, created_at").limit(5000),
    admin.from("tech_branches").select("id, code, name").eq("is_active", true).order("name", { ascending: true }),
  ]);

  if (empRes.error) return NextResponse.json({ error: empRes.error.message }, { status: 500 });

  const matchBranch = (b?: string | null) =>
    branch === "ALL" || String(b || "").trim().toLowerCase() === branch.toLowerCase();

  const overtimes = (otRes.data || []).filter(
    (o) =>
      matchBranch(o.branch_name) &&
      String(o.status || "").toLowerCase() !== "rejected" &&
      matchesYearMonth(o.overtime_date || o.created_at, year, month)
  );

  const incentives = (incRes.data || []).filter(
    (i) =>
      matchBranch(i.branch_name) &&
      String(i.status || "").toLowerCase() !== "rejected" &&
      matchesYearMonth(i.incentive_date || i.period_ym || i.created_at, year, month)
  );

  // Agregasi lembur & insentif per nama karyawan (case-insensitive)
  const otMap = new Map<string, { hours: number; amount: number }>();
  for (const o of overtimes) {
    const k = String(o.technician_name || "").trim().toLowerCase();
    if (!k) continue;
    const prev = otMap.get(k) || { hours: 0, amount: 0 };
    prev.hours += Number(o.duration_hours || 0);
    prev.amount += Number(o.total_amount || 0);
    otMap.set(k, prev);
  }

  const incMap = new Map<string, { count: number; amount: number }>();
  for (const i of incentives) {
    const k = String(i.technician_name || "").trim().toLowerCase();
    if (!k) continue;
    const prev = incMap.get(k) || { count: 0, amount: 0 };
    prev.count += 1;
    prev.amount += Number(i.rate_amount || 0);
    incMap.set(k, prev);
  }

  const employees = (empRes.data || []).filter((e) => matchBranch(e.branch_name));
  const rows = employees.map((e) => {
    const k = String(e.full_name || "").trim().toLowerCase();
    const ot = otMap.get(k) || { hours: 0, amount: 0 };
    const inc = incMap.get(k) || { count: 0, amount: 0 };
    const baseSalary = Number(e.base_salary || 0);
    const takeHomePay = baseSalary + ot.amount + inc.amount;
    return {
      id: e.id,
      nip: e.nip || "-",
      full_name: e.full_name,
      division: e.division,
      position: e.position || "-",
      branch_name: e.branch_name,
      base_salary: baseSalary,
      overtime_hours: Math.round(ot.hours * 10) / 10,
      overtime_amount: ot.amount,
      incentive_count: inc.count,
      incentive_amount: inc.amount,
      take_home_pay: takeHomePay,
    };
  });

  const summary = {
    totalEmployees: rows.length,
    totalBaseSalary: rows.reduce((s, r) => s + r.base_salary, 0),
    totalOvertimeAmount: rows.reduce((s, r) => s + r.overtime_amount, 0),
    totalOvertimeHours: Math.round(rows.reduce((s, r) => s + r.overtime_hours, 0) * 10) / 10,
    totalIncentiveAmount: rows.reduce((s, r) => s + r.incentive_amount, 0),
    totalTakeHomePay: rows.reduce((s, r) => s + r.take_home_pay, 0),
  };

  return NextResponse.json({
    data: rows,
    summary,
    branches: branchRes.data || [],
  });
}
