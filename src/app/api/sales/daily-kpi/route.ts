import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getSessionProfile, hasRole } from "@/lib/auth-server";
import {
  computeDailyKpiSummary,
  getCurrentWibHour,
  getTodayWibDate,
  isValidSalesDailyKpiCode,
  SALES_DAILY_KPIS,
  type DailyKpiProgressItem,
} from "@/lib/sales-daily-kpi";
import type { UserRole } from "@/types/database";

export const dynamic = "force-dynamic";

const ALLOWED_ROLES: UserRole[] = [
  "SALES",
  "MANAGER_SALES",
  "ADMIN",
  "REGIONAL_1",
  "REGIONAL_2",
];

const MANAGER_ROLES: UserRole[] = [
  "MANAGER_SALES",
  "ADMIN",
  "REGIONAL_1",
  "REGIONAL_2",
];

function getAdminSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );
}

function normName(v: string | null | undefined): string {
  return String(v || "").trim().toLowerCase();
}

export interface DailyKpiLogRow {
  id: string;
  sales_id: string | null;
  sales_name: string;
  regional: string | null;
  activity_date: string;
  kpi_code: string;
  quantity: number;
  account_name: string | null;
  pic_contact: string | null;
  stage_percent: number | null;
  notes: string | null;
  created_at: string;
}

export async function GET(request: NextRequest) {
  try {
    const profile = await getSessionProfile();
    if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (!hasRole(profile, ALLOWED_ROLES)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const todayWib = getTodayWibDate();
    const rawDate = String(searchParams.get("date") || "").trim();
    const activityDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : todayWib;
    const filterSalesName = String(searchParams.get("sales_name") || "").trim();

    const admin = getAdminSupabase();
    const currentWibHour = getCurrentWibHour();
    const isToday = activityDate === todayWib;
    const isAfter14Wib = isToday && currentWibHour >= 14;

    // 1. Mode Personal untuk role SALES
    if (profile.role === "SALES") {
      let resolvedSalesId: string | null = profile.sales_id || null;
      let resolvedSalesName = profile.full_name || profile.email || "Sales";
      let resolvedRegional: string | null = null;

      if (resolvedSalesId) {
        const { data: sRow } = await admin
          .from("sales")
          .select("id, name, regional_id")
          .eq("id", resolvedSalesId)
          .maybeSingle();
        if (sRow) {
          resolvedSalesName = sRow.name || resolvedSalesName;
          resolvedRegional = sRow.regional_id ? `Regional ${sRow.regional_id}` : null;
        }
      } else {
        const { data: sRow } = await admin
          .from("sales")
          .select("id, name, regional_id")
          .ilike("name", resolvedSalesName)
          .maybeSingle();
        if (sRow) {
          resolvedSalesId = sRow.id;
          resolvedSalesName = sRow.name || resolvedSalesName;
          resolvedRegional = sRow.regional_id ? `Regional ${sRow.regional_id}` : null;
        }
      }

      // Ambil seluruh log hari tersebut lalu filter ketat milik sales login (sales_id atau sales_name)
      const { data: dayLogsRaw, error: logErr } = await admin
        .from("sales_daily_kpi_logs")
        .select(
          "id, sales_id, sales_name, regional, activity_date, kpi_code, quantity, account_name, pic_contact, stage_percent, notes, created_at"
        )
        .eq("activity_date", activityDate)
        .order("created_at", { ascending: false });

      if (logErr) {
        return NextResponse.json({ error: logErr.message }, { status: 500 });
      }

      const myNameNorm = normName(resolvedSalesName);
      const profileNameNorm = normName(profile.full_name);

      const myLogs = ((dayLogsRaw || []) as DailyKpiLogRow[]).filter((r) => {
        if (resolvedSalesId && r.sales_id && r.sales_id === resolvedSalesId) return true;
        const rn = normName(r.sales_name);
        return rn === myNameNorm || (profileNameNorm && rn === profileNameNorm);
      });

      const summary = computeDailyKpiSummary(myLogs);

      // Ringkasan performa bulanan pribadi Sales (bulan dari activityDate)
      const [yr, mo] = activityDate.split("-").map(Number);
      const monthStart = `${yr}-${String(mo).padStart(2, "0")}-01`;
      const lastDay = new Date(Date.UTC(yr, mo, 0)).getUTCDate();
      const monthEnd = `${yr}-${String(mo).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;

      let totalCallProspek = 0;
      let totalClosingUnits = 0;
      let totalClosingPoints = 0;

      if (resolvedSalesId) {
        const [pipeRes, txRes] = await Promise.all([
          admin
            .from("sales_pipelines")
            .select("id, prospek")
            .eq("sales_id", resolvedSalesId)
            .gte("tanggal", monthStart)
            .lte("tanggal", monthEnd),
          admin
            .from("sales_transactions")
            .select("id, unit_count, jumlah_poin")
            .eq("sales_id", resolvedSalesId)
            .gte("transaction_date", monthStart)
            .lte("transaction_date", monthEnd),
        ]);

        if (!pipeRes.error && pipeRes.data) {
          totalCallProspek = pipeRes.data.filter(
            (p) => String(p.prospek || "").toUpperCase() === "PROSPEK"
          ).length;
        }
        if (!txRes.error && txRes.data) {
          for (const tx of txRes.data) {
            const u = Number(tx.unit_count) || 0;
            const pt = tx.jumlah_poin != null ? Number(tx.jumlah_poin) || 0 : u;
            totalClosingUnits += u;
            totalClosingPoints += pt;
          }
        }
      }

      return NextResponse.json(
        {
          mode: "PERSONAL",
          date: activityDate,
          todayWib,
          isToday,
          currentWibHour,
          isAfter14Wib,
          isUrgent: isAfter14Wib && summary.hasBelowHalf && summary.missingKpis.length > 0,
          sales: {
            id: resolvedSalesId,
            name: resolvedSalesName,
            regional: resolvedRegional,
          },
          summary,
          logs: myLogs,
          monthlySummary: {
            year: yr,
            month: mo,
            totalCallProspek,
            totalClosingUnits,
            totalClosingPoints: Number(totalClosingPoints.toFixed(2)),
          },
        },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    // 2. Mode Tim untuk MANAGER_SALES / ADMIN / REGIONAL_1 / REGIONAL_2
    let salesQuery = admin
      .from("sales")
      .select("id, name, sales_code, regional_id, is_active")
      .eq("is_active", true)
      .order("regional_id", { ascending: true })
      .order("name", { ascending: true });

    if (profile.role === "REGIONAL_1") {
      salesQuery = salesQuery.eq("regional_id", 1);
    } else if (profile.role === "REGIONAL_2") {
      salesQuery = salesQuery.eq("regional_id", 2);
    }

    const [salesRes, logsRes] = await Promise.all([
      salesQuery,
      admin
        .from("sales_daily_kpi_logs")
        .select(
          "id, sales_id, sales_name, regional, activity_date, kpi_code, quantity, account_name, pic_contact, stage_percent, notes, created_at"
        )
        .eq("activity_date", activityDate)
        .order("created_at", { ascending: false }),
    ]);

    if (salesRes.error) return NextResponse.json({ error: salesRes.error.message }, { status: 500 });
    if (logsRes.error) return NextResponse.json({ error: logsRes.error.message }, { status: 500 });

    const allSales = salesRes.data || [];
    const allLogs = (logsRes.data || []) as DailyKpiLogRow[];

    const teamMembers = allSales
      .filter((s) => {
        if (!filterSalesName) return true;
        return normName(s.name).includes(normName(filterSalesName));
      })
      .map((s) => {
        const sNorm = normName(s.name);
        const memberLogs = allLogs.filter(
          (l) => (l.sales_id && l.sales_id === s.id) || normName(l.sales_name) === sNorm
        );
        const summary = computeDailyKpiSummary(memberLogs);
        return {
          sales_id: s.id,
          sales_name: s.name,
          sales_code: s.sales_code || "",
          regional_id: s.regional_id || 1,
          achievedCount: summary.achievedCount,
          totalKpis: summary.totalKpis,
          overallPercent: summary.overallPercent,
          totalActivities: summary.totalActivities,
          hasBelowHalf: summary.hasBelowHalf,
          missingKpis: summary.missingKpis.map((m: DailyKpiProgressItem) => ({
            code: m.code,
            shortTitle: m.shortTitle,
            actual: m.actual,
            target: m.target,
            remaining: m.remaining,
            percent: m.percent,
          })),
          kpis: summary.kpis,
        };
      });

    // Urutkan yang paling butuh perhatian di atas (achievedCount ASC, overallPercent ASC)
    teamMembers.sort((a, b) => {
      if (a.achievedCount !== b.achievedCount) return a.achievedCount - b.achievedCount;
      if (a.overallPercent !== b.overallPercent) return a.overallPercent - b.overallPercent;
      return a.sales_name.localeCompare(b.sales_name);
    });

    const totalSales = teamMembers.length;
    const fullyCompliantCount = teamMembers.filter((m) => m.achievedCount === SALES_DAILY_KPIS.length).length;
    const partialCount = teamMembers.filter(
      (m) => m.achievedCount > 0 && m.achievedCount < SALES_DAILY_KPIS.length
    ).length;
    const zeroCount = teamMembers.filter((m) => m.achievedCount === 0).length;
    const avgCompliancePercent =
      totalSales > 0
        ? Math.round(teamMembers.reduce((sum, m) => sum + m.overallPercent, 0) / totalSales)
        : 0;

    return NextResponse.json(
      {
        mode: "TEAM",
        date: activityDate,
        todayWib,
        isToday,
        currentWibHour,
        isAfter14Wib,
        teamOverview: {
          totalSales,
          fullyCompliantCount,
          partialCount,
          zeroCount,
          avgCompliancePercent,
        },
        teamMembers,
        logs: filterSalesName
          ? allLogs.filter((l) => normName(l.sales_name).includes(normName(filterSalesName)))
          : allLogs,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error("[GET /api/sales/daily-kpi]", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal memuat data KPI harian sales." },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const profile = await getSessionProfile();
    if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (!hasRole(profile, ["SALES", "MANAGER_SALES", "ADMIN"])) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const kpiCode = String(body.kpi_code || "").trim();
    if (!isValidSalesDailyKpiCode(kpiCode)) {
      return NextResponse.json({ error: "Jenis KPI harian tidak valid." }, { status: 400 });
    }

    const qtyRaw = Number(body.quantity ?? 1);
    if (!Number.isInteger(qtyRaw) || qtyRaw < 1 || qtyRaw > 500) {
      return NextResponse.json(
        { error: "Jumlah aktivitas harus bilangan bulat minimal 1." },
        { status: 400 }
      );
    }

    const accountName = String(body.account_name || "").trim();
    if (!accountName) {
      return NextResponse.json(
        { error: "Nama Perusahaan / Account wajib diisi." },
        { status: 400 }
      );
    }

    const picContact = body.pic_contact ? String(body.pic_contact).trim().slice(0, 160) : null;
    const notes = body.notes ? String(body.notes).trim().slice(0, 1000) : null;
    const rawDate = String(body.activity_date || "").trim();
    const activityDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : getTodayWibDate();

    let stagePercent: number | null = null;
    if (kpiCode === "FOLLOWUP_QUALIFIED") {
      const sp = Number(body.stage_percent ?? 50);
      stagePercent = Number.isFinite(sp) ? Math.min(100, Math.max(0, Math.round(sp))) : 50;
    } else if (body.stage_percent !== undefined && body.stage_percent !== null && body.stage_percent !== "") {
      const sp = Number(body.stage_percent);
      if (Number.isFinite(sp)) stagePercent = Math.min(100, Math.max(0, Math.round(sp)));
    }

    const admin = getAdminSupabase();

    let resolvedSalesId: string | null = profile.sales_id || null;
    let resolvedSalesName = profile.full_name || profile.email || "Sales";
    let resolvedRegional: string | null = null;

    if (resolvedSalesId) {
      const { data: sRow } = await admin
        .from("sales")
        .select("id, name, regional_id")
        .eq("id", resolvedSalesId)
        .maybeSingle();
      if (sRow) {
        resolvedSalesName = sRow.name || resolvedSalesName;
        resolvedRegional = sRow.regional_id ? `Regional ${sRow.regional_id}` : null;
      }
    } else {
      const { data: sRow } = await admin
        .from("sales")
        .select("id, name, regional_id")
        .ilike("name", resolvedSalesName)
        .maybeSingle();
      if (sRow) {
        resolvedSalesId = sRow.id;
        resolvedSalesName = sRow.name || resolvedSalesName;
        resolvedRegional = sRow.regional_id ? `Regional ${sRow.regional_id}` : null;
      }
    }

    const { data: inserted, error } = await admin
      .from("sales_daily_kpi_logs")
      .insert({
        sales_id: resolvedSalesId,
        sales_name: resolvedSalesName,
        regional: resolvedRegional,
        activity_date: activityDate,
        kpi_code: kpiCode,
        quantity: qtyRaw,
        account_name: accountName.slice(0, 200),
        pic_contact: picContact,
        stage_percent: stagePercent,
        notes,
      })
      .select(
        "id, sales_id, sales_name, regional, activity_date, kpi_code, quantity, account_name, pic_contact, stage_percent, notes, created_at"
      )
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ data: inserted }, { status: 201 });
  } catch (err) {
    console.error("[POST /api/sales/daily-kpi]", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal mencatat aktivitas KPI harian." },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const profile = await getSessionProfile();
    if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (!hasRole(profile, ["SALES", "MANAGER_SALES", "ADMIN"])) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const id = String(searchParams.get("id") || "").trim();
    if (!id) return NextResponse.json({ error: "ID aktivitas wajib diisi." }, { status: 400 });

    const admin = getAdminSupabase();
    const { data: existing, error: exErr } = await admin
      .from("sales_daily_kpi_logs")
      .select("id, sales_id, sales_name")
      .eq("id", id)
      .maybeSingle();

    if (exErr) return NextResponse.json({ error: exErr.message }, { status: 500 });
    if (!existing) return NextResponse.json({ error: "Log aktivitas tidak ditemukan." }, { status: 404 });

    if (profile.role === "SALES" && !hasRole(profile, MANAGER_ROLES)) {
      const ownsById = profile.sales_id && existing.sales_id === profile.sales_id;
      const ownsByName = normName(existing.sales_name) === normName(profile.full_name);
      if (!ownsById && !ownsByName) {
        return NextResponse.json(
          { error: "Anda hanya dapat menghapus aktivitas KPI milik Anda sendiri." },
          { status: 403 }
        );
      }
    }

    const { error: delErr } = await admin.from("sales_daily_kpi_logs").delete().eq("id", id);
    if (delErr) return NextResponse.json({ error: delErr.message }, { status: 500 });

    return NextResponse.json({ ok: true, id });
  } catch (err) {
    console.error("[DELETE /api/sales/daily-kpi]", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal menghapus log aktivitas." },
      { status: 500 }
    );
  }
}
