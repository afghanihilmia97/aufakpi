import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { createServerSupabase } from "@/lib/supabase/server";
import { getSessionProfile } from "@/lib/auth-server";
import { computeDailyKpiSummary, getTodayWibDate } from "@/lib/sales-daily-kpi";

export const dynamic = "force-dynamic";

function getAdminSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );
}

export async function GET() {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const supabase = await createServerSupabase();
  const [listRes, countRes] = await Promise.all([
    supabase
      .from("user_notifications")
      .select("id, user_id, type, title, message, reference_id, link_url, is_read, created_at")
      .eq("user_id", profile.id)
      .order("created_at", { ascending: false })
      .limit(20),
    supabase
      .from("user_notifications")
      .select("id", { count: "exact", head: true })
      .eq("user_id", profile.id)
      .eq("is_read", false),
  ]);

  const baseData = listRes.error ? [] : listRes.data || [];
  let unreadCount = listRes.error
    ? 0
    : countRes.count ?? baseData.filter((n) => !n.is_read).length;

  // Sinkronkan alert otomatis 7 KPI Harian khusus role SALES pada lonceng notifikasi topbar
  if (profile.role === "SALES") {
    try {
      const admin = getAdminSupabase();
      const todayWib = getTodayWibDate();
      const { data: dayLogs } = await admin
        .from("sales_daily_kpi_logs")
        .select("sales_id, sales_name, kpi_code, quantity")
        .eq("activity_date", todayWib);

      let resolvedSalesName = profile.full_name || "";
      if (profile.sales_id) {
        const { data: sRow } = await admin
          .from("sales")
          .select("name")
          .eq("id", profile.sales_id)
          .maybeSingle();
        if (sRow?.name) resolvedSalesName = sRow.name;
      }

      const norm = (v: string | null | undefined) => String(v || "").trim().toLowerCase();
      const myNameNorm = norm(resolvedSalesName);
      const profileNameNorm = norm(profile.full_name);

      const myLogs = (dayLogs || []).filter((r) => {
        if (profile.sales_id && r.sales_id && r.sales_id === profile.sales_id) return true;
        const rn = norm(r.sales_name);
        return (myNameNorm && rn === myNameNorm) || (profileNameNorm && rn === profileNameNorm);
      });

      const summary = computeDailyKpiSummary(myLogs);
      if (summary.missingKpis.length > 0) {
        const alertItem = {
          id: `sales-daily-kpi-${todayWib}`,
          user_id: profile.id,
          type: "SALES_DAILY_KPI_ALERT",
          title: `Alert KPI Harian: ${summary.missingKpis.length} dari 7 KPI Belum Tercapai`,
          message: summary.missingKpis
            .map((m) => `${m.shortTitle}: ${m.actual}/${m.target} (kurang ${m.remaining})`)
            .join(" · "),
          reference_id: todayWib,
          link_url: "/dashboard",
          is_read: false,
          created_at: new Date().toISOString(),
        };
        unreadCount += summary.missingKpis.length;
        return NextResponse.json(
          {
            data: [alertItem, ...baseData],
            unreadCount,
            dailyKpiMissingCount: summary.missingKpis.length,
          },
          { headers: { "Cache-Control": "no-store" } }
        );
      }
    } catch (err) {
      console.error("[GET /api/notifications] daily KPI sync error:", err);
    }
  }

  return NextResponse.json(
    {
      data: baseData,
      unreadCount,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function PATCH(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let body: { id?: string; markAllRead?: boolean };
  try {
    body = (await request.json()) as { id?: string; markAllRead?: boolean };
  } catch {
    return NextResponse.json({ error: "Format JSON tidak valid." }, { status: 400 });
  }

  if (body.id && body.id.startsWith("sales-daily-kpi-")) {
    return NextResponse.json({ ok: true, id: body.id });
  }

  const supabase = await createServerSupabase();

  if (body.markAllRead) {
    const { error } = await supabase
      .from("user_notifications")
      .update({ is_read: true })
      .eq("user_id", profile.id)
      .eq("is_read", false);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true, markAllRead: true });
  }

  if (!body.id) {
    return NextResponse.json({ error: "ID notifikasi wajib diisi." }, { status: 400 });
  }

  const { error } = await supabase
    .from("user_notifications")
    .update({ is_read: true })
    .eq("id", body.id)
    .eq("user_id", profile.id);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, id: body.id });
}
