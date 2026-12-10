import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getSessionProfile } from "@/lib/auth-server";

function getAdminSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );
}

function getJakartaTodayIso(): { iso: string; isWorkday: boolean } {
  const now = new Date();
  const wib = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  const iso = wib.toISOString().slice(0, 10);
  const day = wib.getUTCDay(); // 0 = Sun, 1..6 = Mon..Sat
  return { iso, isWorkday: day >= 1 && day <= 6 };
}

export interface SalesDisciplineItem {
  sales_id: string;
  sales_name: string;
  sales_code: string;
  regional_id: number;
  user_id: string | null;
  today_inputs: number;
  missing_today_input: boolean;
  overdue_followups: number;
  pending_revisions: number;
  has_violation: boolean;
}

export async function GET(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!["ADMIN", "MANAGER_SALES", "SALES"].includes(profile.role)) {
    return NextResponse.json({ viewer_role: profile.role, myAlert: null, salesAlerts: [] });
  }

  const { searchParams } = new URL(request.url);
  const sendReminder = searchParams.get("notify") === "1" && ["ADMIN", "MANAGER_SALES"].includes(profile.role);

  const { iso: todayIso, isWorkday } = getJakartaTodayIso();
  const admin = getAdminSupabase();

  let salesQuery = admin
    .from("sales")
    .select("id, name, sales_code, regional_id, user_id")
    .eq("is_active", true)
    .order("name", { ascending: true });
  if (profile.role === "SALES" && profile.sales_id) {
    salesQuery = salesQuery.eq("id", profile.sales_id);
  }

  const [salesRes, pipeRes, incRes] = await Promise.all([
    salesQuery,
    admin
      .from("sales_pipeline")
      .select("id, sales_id, tanggal_masuk, prospektif, nurturing, last_activity_at, next_followup_date")
      .limit(10000),
    admin
      .from("sales_incentive_requests")
      .select("id, sales_id, status")
      .eq("status", "REVISION_SALES")
      .limit(2000),
  ]);

  const salesList = salesRes.data || [];
  const pipeRows = pipeRes.data || [];
  const revRows = incRes.error ? [] : incRes.data || [];

  const todayCountBySales = new Map<string, number>();
  const overdueBySales = new Map<string, number>();
  const revBySales = new Map<string, number>();

  const nowMs = Date.now();
  for (const p of pipeRows) {
    if (!p.sales_id) continue;
    if (p.tanggal_masuk === todayIso) {
      todayCountBySales.set(p.sales_id, (todayCountBySales.get(p.sales_id) || 0) + 1);
    }
    if (p.prospektif === "Prospek" && p.nurturing !== "Closing") {
      const refMs = p.last_activity_at
        ? new Date(p.last_activity_at).getTime()
        : new Date(`${p.tanggal_masuk}T00:00:00Z`).getTime();
      const stale = (nowMs - refMs) / 86400000 > 7;
      const overdueFu = Boolean(p.next_followup_date && p.next_followup_date < todayIso);
      if (stale || overdueFu) {
        overdueBySales.set(p.sales_id, (overdueBySales.get(p.sales_id) || 0) + 1);
      }
    }
  }

  for (const r of revRows) {
    if (!r.sales_id) continue;
    revBySales.set(r.sales_id, (revBySales.get(r.sales_id) || 0) + 1);
  }

  const items: SalesDisciplineItem[] = salesList.map((s) => {
    const todayInputs = todayCountBySales.get(s.id) || 0;
    const missingToday = isWorkday && todayInputs === 0;
    const overdue = overdueBySales.get(s.id) || 0;
    const pendingRev = revBySales.get(s.id) || 0;
    return {
      sales_id: s.id,
      sales_name: s.name,
      sales_code: s.sales_code,
      regional_id: s.regional_id,
      user_id: s.user_id || null,
      today_inputs: todayInputs,
      missing_today_input: missingToday,
      overdue_followups: overdue,
      pending_revisions: pendingRev,
      has_violation: missingToday || overdue > 0 || pendingRev > 0,
    };
  });

  if (sendReminder) {
    const violators = items.filter((i) => i.has_violation && i.user_id);
    if (violators.length > 0) {
      try {
        await admin.from("user_notifications").insert(
          violators.map((v) => {
            const parts: string[] = [];
            if (v.missing_today_input) parts.push("Belum input database call hari ini");
            if (v.overdue_followups > 0) parts.push(`${v.overdue_followups} prospek telat follow-up (>7 hari)`);
            if (v.pending_revisions > 0) parts.push(`${v.pending_revisions} revisi insentif belum diajukan ulang`);
            return {
              user_id: v.user_id!,
              type: "SALES_DISCIPLINE_ALERT",
              title: "Peringatan Kedisiplinan Sales",
              message: parts.join(" • "),
              link_url: "/pipeline",
              is_read: false,
              created_by: profile.id,
            };
          })
        );
      } catch {
        // Non-blocking
      }
    }
  }

  const nonCompliant = items
    .filter((i) => i.has_violation)
    .sort((a, b) => b.overdue_followups + b.pending_revisions * 5 - (a.overdue_followups + a.pending_revisions * 5));

  return NextResponse.json({
    viewer_role: profile.role,
    today: todayIso,
    isWorkday,
    myAlert: profile.role === "SALES" ? items[0] || null : null,
    salesAlerts: profile.role === "SALES" ? [] : nonCompliant,
    totalActiveSales: items.length,
    remindedCount: sendReminder ? nonCompliant.filter((i) => i.user_id).length : 0,
  });
}
