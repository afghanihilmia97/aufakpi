import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { createServerSupabase } from "@/lib/supabase/server";
import { getSessionProfile, hasRole } from "@/lib/auth-server";
import { getTechBranchScope, isBranchNameAllowed } from "@/lib/tech-branch-scope";
import { extractYearAndMonth, matchesAnyYearMonth, matchesYearMonth } from "@/lib/month-filter";

function getServiceSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return null;
  return createClient(url, serviceKey, { auth: { persistSession: false } });
}

export async function GET(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, ["ADMIN", "MANAGER_TEKNISI", "KEPALA_TEKNISI", "TEKNISI"])) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const branchParam = searchParams.get("branch") || "ALL";
  const yearParam = searchParams.get("year") || "";
  const monthParam = searchParams.get("month") || "";

  const scope = await getTechBranchScope(profile);
  const supabase = await createServerSupabase();
  const branchDb = getServiceSupabase() || supabase;

  const fetchAllMachines = async () => {
    const rows: { id: string; category: string; branch_name: string; start_date?: string | null; created_at?: string | null }[] = [];
    for (let from = 0; from < 10000; from += 1000) {
      const { data, error } = await supabase
        .from("tech_rental_machines")
        .select("id, category, branch_name, start_date, created_at")
        .range(from, from + 999);
      if (error || !data || data.length === 0) break;
      rows.push(...data);
      if (data.length < 1000) break;
    }
    return rows;
  };

  const [
    branchesRes,
    allMachines,
    techniciansRes,
    serviceCallsRes,
    overtimeRes,
    claimsRes,
    pmRes,
    serviceReportsRes,
    partReplacementsRes,
    distributionsRes,
    withdrawalsRes,
  ] = await Promise.all([
    branchDb.from("tech_branches").select("id, code, name, pic, is_active").order("name", { ascending: true }),
    fetchAllMachines(),
    supabase.from("tech_technicians").select("id, name, is_active, branch_id, branch:branch_id(id, name)").limit(1000),
    supabase.from("tech_service_calls").select("id, tanggal, client_name, issue, machine_type, technician_name, branch_name, status, created_at").order("tanggal", { ascending: false }).order("created_at", { ascending: false }).limit(1000),
    supabase.from("tech_overtime_logs").select("id, branch_name, duration_hours, total_amount, status, created_by, technician_name, overtime_date, created_at").limit(2000),
    supabase.from("tech_operational_claims").select("id, branch_name, amount, status, created_by, technician_name, claim_date, created_at").limit(2000),
    supabase.from("tech_pm_reports").select("id, tanggal, branch_name, created_at").limit(2000),
    supabase.from("tech_service_reports").select("id, branch_name, report_date, created_at").limit(2000),
    supabase.from("tech_part_replacements").select("id, branch_name, qty, created_at").limit(5000),
    branchDb.from("tech_invoice_distributions").select("id, branch_name, status, assigned_date, billing_period, created_at").limit(5000),
    supabase.from("tech_machine_withdrawals").select("id, branch_name, withdrawal_date, created_at").limit(5000),
  ]);

  const rawBranches = branchesRes.data || [];
  const branches = scope.unrestricted
    ? rawBranches
    : rawBranches.filter((b) => scope.allowedBranchIds.includes(b.id) || isBranchNameAllowed(scope, b.name));
  const allTechs = techniciansRes.data || [];
  const allCalls = serviceCallsRes.data || [];
  const allOvertimes = overtimeRes.data || [];
  const allClaims = claimsRes.data || [];
  const allPm = pmRes.data || [];
  const allServiceReports = serviceReportsRes.data || [];
  const allPartReplacements = partReplacementsRes.data || [];
  const allDistributions = distributionsRes.data || [];
  const allWithdrawals = withdrawalsRes.data || [];

  const isFiltered = branchParam !== "ALL";
  const matchBranch = (b?: string | null) => {
    if (!scope.unrestricted && !isBranchNameAllowed(scope, b)) return false;
    return !isFiltered || (b || "").toLowerCase() === branchParam.toLowerCase();
  };

  const availableYearsSet = new Set<string>();
  for (const m of allMachines) {
    const y1 = extractYearAndMonth(m.start_date).year;
    const y2 = extractYearAndMonth(m.created_at).year;
    if (y1) availableYearsSet.add(y1);
    else if (y2) availableYearsSet.add(y2);
  }
  for (const w of allWithdrawals) {
    const y1 = extractYearAndMonth(w.withdrawal_date).year;
    const y2 = extractYearAndMonth(w.created_at).year;
    if (y1) availableYearsSet.add(y1);
    else if (y2) availableYearsSet.add(y2);
  }
  const availableYears = Array.from(availableYearsSet).sort((a, b) => Number(b) - Number(a));

  const scopedMachines = allMachines.filter((m) => {
    if (!scope.unrestricted && !isBranchNameAllowed(scope, m.branch_name)) return false;
    return matchesAnyYearMonth(m as unknown as Record<string, unknown>, ["start_date", "created_at"], yearParam, monthParam);
  });
  const filteredMachines = scopedMachines.filter((m) => matchBranch(m.branch_name));
  const filteredTechs = allTechs.filter((t) => {
    const rel = t.branch as unknown as { id?: string; name?: string } | { id?: string; name?: string }[] | null;
    const bObj = Array.isArray(rel) ? rel[0] : rel;
    const bName = bObj?.name;
    if (!scope.unrestricted) {
      const idOk = t.branch_id ? scope.allowedBranchIds.includes(t.branch_id) : false;
      const nameOk = isBranchNameAllowed(scope, bName);
      if (!idOk && !nameOk) return false;
    }
    if (!isFiltered) return true;
    return (bName || "").toLowerCase() === branchParam.toLowerCase();
  });
  const isOwnedBySelf = (rec: { created_by?: string | null; technician_name?: string | null }) => {
    if (profile.role !== "TEKNISI") return true;
    const cb = typeof rec.created_by === "string" ? rec.created_by.trim() : "";
    if (cb) return cb === profile.id;
    const recName = (rec.technician_name || "").trim().toLowerCase();
    const myName = (profile.full_name || "").trim().toLowerCase();
    return Boolean(recName && myName && recName === myName);
  };
  const filteredCalls = allCalls.filter(
    (c) => matchBranch(c.branch_name) && matchesYearMonth(c.tanggal || c.created_at, yearParam, monthParam)
  );
  const filteredOvertimes = allOvertimes.filter(
    (o) => matchBranch(o.branch_name) && isOwnedBySelf(o) && matchesYearMonth(o.overtime_date || o.created_at, yearParam, monthParam)
  );
  const filteredClaims = allClaims.filter(
    (c) => matchBranch(c.branch_name) && isOwnedBySelf(c) && matchesYearMonth(c.claim_date || c.created_at, yearParam, monthParam)
  );
  const filteredPm = allPm.filter(
    (p) => matchBranch(p.branch_name) && matchesYearMonth(p.tanggal || p.created_at, yearParam, monthParam)
  );
  const filteredReports = allServiceReports.filter(
    (r) => matchBranch(r.branch_name) && matchesYearMonth(r.report_date || r.created_at, yearParam, monthParam)
  );
  const filteredParts = allPartReplacements.filter(
    (p) => matchBranch(p.branch_name) && matchesYearMonth(p.created_at, yearParam, monthParam)
  );
  const filteredDistributions = allDistributions.filter((d) => {
    if (!matchBranch(d.branch_name)) return false;
    if (!yearParam && !monthParam) return true;
    return (
      matchesYearMonth(d.assigned_date, yearParam, monthParam) ||
      matchesYearMonth(d.billing_period, yearParam, monthParam) ||
      matchesAnyYearMonth(
        d as unknown as Record<string, unknown>,
        ["assigned_date", "billing_period", "created_at"],
        yearParam,
        monthParam
      )
    );
  });

  const totalDistribusi = filteredDistributions.length;
  const diterimaCount = filteredDistributions.filter((d) => d.status === "DITERIMA_KLIEN").length;
  const pendingCount = filteredDistributions.filter(
    (d) => d.status === "MENUNGGU_ANTAR" || d.status === "DIANTAR"
  ).length;

  const totalServiceAndPm = filteredReports.length + filteredPm.length;
  const totalPartReplacementsQty = filteredParts.reduce((acc, p) => acc + Number(p.qty || 0), 0);

  let bwMachines = 0;
  let colorMachines = 0;
  for (const m of filteredMachines) {
    if (m.category === "Sewa Color") colorMachines++;
    else bwMachines++;
  }

  const activeTechnicians = filteredTechs.filter((t) => t.is_active).length;
  const openServiceCalls = filteredCalls.filter(
    (c) => !["Selesai", "Done", "Closed"].includes(String(c.status || ""))
  ).length;

  let totalOvertimeAmount = 0;
  let totalOvertimeHours = 0;
  let pendingOvertime = 0;
  for (const o of filteredOvertimes) {
    totalOvertimeAmount += Number(o.total_amount || 0);
    totalOvertimeHours += Number(o.duration_hours || 0);
    if (o.status === "Pending") pendingOvertime++;
  }

  let totalClaimsAmount = 0;
  let pendingClaims = 0;
  for (const c of filteredClaims) {
    totalClaimsAmount += Number(c.amount || 0);
    if (c.status === "Pending") pendingClaims++;
  }

  // Distribusi Mesin per Cabang (always covers all branches, highlighted or filtered)
  const branchMap = new Map<string, { branch: string; code: string; total: number; bw: number; color: number }>();
  for (const b of branches) {
    branchMap.set(b.name.toLowerCase(), {
      branch: b.name,
      code: b.code,
      total: 0,
      bw: 0,
      color: 0,
    });
  }
  for (const m of scopedMachines) {
    const key = (m.branch_name || "Lainnya").toLowerCase();
    const existing = branchMap.get(key) || {
      branch: m.branch_name || "Lainnya",
      code: (m.branch_name || "OTH").slice(0, 3).toUpperCase(),
      total: 0,
      bw: 0,
      color: 0,
    };
    existing.total++;
    if (m.category === "Sewa Color") existing.color++;
    else existing.bw++;
    branchMap.set(key, existing);
  }

  const branchDistribution = Array.from(branchMap.values()).filter((row) =>
    isFiltered ? row.branch.toLowerCase() === branchParam.toLowerCase() : true
  );

  // Konsolidasi Tarik Mesin & Penambahan Sewa (Per Bulan Jan-Des & Per Cabang)
  const MONTH_LABELS = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
  const consolYear = yearParam || String(new Date().getFullYear());

  const buildConsol = <T extends { branch_name?: string | null }>(
    items: T[],
    getDate: (item: T) => { year: string; month: string }
  ) => {
    const monthly = MONTH_LABELS.map((label) => ({ label, count: 0 }));
    const perBranchMap = new Map<string, { branch: string; code: string; count: number }>();
    for (const b of branches) {
      perBranchMap.set(b.name.toLowerCase(), { branch: b.name, code: b.code, count: 0 });
    }

    let total = 0;
    for (const item of items) {
      if (!matchBranch(item.branch_name)) continue;
      const { year: iy, month: im } = getDate(item);
      if (iy !== consolYear) continue;
      total++;
      const mIdx = Number(im) - 1;
      if (mIdx >= 0 && mIdx < 12) {
        monthly[mIdx].count++;
      }
      const key = (item.branch_name || "Lainnya").toLowerCase();
      const existing = perBranchMap.get(key) || {
        branch: item.branch_name || "Lainnya",
        code: (item.branch_name || "OTH").slice(0, 3).toUpperCase(),
        count: 0,
      };
      existing.count++;
      perBranchMap.set(key, existing);
    }

    const byBranch = Array.from(perBranchMap.values()).filter((row) =>
      isFiltered ? row.branch.toLowerCase() === branchParam.toLowerCase() : true
    );

    return { year: consolYear, total, monthly, byBranch };
  };

  const withdrawalsConsol = buildConsol(allWithdrawals, (w) => {
    const d1 = extractYearAndMonth(w.withdrawal_date);
    return d1.year ? d1 : extractYearAndMonth(w.created_at);
  });

  const additionsConsol = buildConsol(allMachines, (m) => {
    const d1 = extractYearAndMonth(m.start_date);
    return d1.year ? d1 : extractYearAndMonth(m.created_at);
  });

  return NextResponse.json({
    viewer: {
      role: profile.role,
      allowed_branches: scope.unrestricted ? null : scope.allowedBranchNames,
    },
    availableYears,
    branches,
    kpi: {
      totalMachines: filteredMachines.length,
      bwMachines,
      colorMachines,
      activeTechnicians,
      totalTechnicians: filteredTechs.length,
      openServiceCalls,
      totalServiceCalls: filteredCalls.length,
      totalOvertimeAmount,
      totalOvertimeHours,
      pendingOvertime,
      totalClaimsAmount,
      pendingClaims,
      totalPmReports: filteredPm.length,
      totalServiceReports: filteredReports.length,
      totalServiceAndPm,
      totalPartReplacementsQty,
      totalPartReplacementsCount: filteredParts.length,
      totalDistribusi,
      diterimaCount,
      pendingCount,
    },
    branchDistribution,
    categoryDistribution: [
      { name: "Sewa BW", value: bwMachines },
      { name: "Sewa Color", value: colorMachines },
    ],
    recentServiceCalls: filteredCalls.slice(0, 8),
    withdrawalsConsol,
    additionsConsol,
  });
}
