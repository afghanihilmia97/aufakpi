import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getSessionProfile, hasRole } from "@/lib/auth-server";

export const dynamic = "force-dynamic";
import { getTechBranchScope } from "@/lib/tech-branch-scope";
import {
  REGIONAL_1_BRANCHES,
  REGIONAL_2_BRANCHES,
  getTodayWibIso,
} from "@/lib/tech-live-tracking";
import type { UserRole } from "@/types/database";

const ALL_ALLOWED: UserRole[] = [
  "ADMIN",
  "MANAGER_TEKNISI",
  "KEPALA_TEKNISI",
  "REGIONAL_1",
  "REGIONAL_2",
  "TEKNISI",
];

function getAdminSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );
}

export async function GET(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, ALL_ALLOWED)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const requestedUserId = (searchParams.get("user_id") || "").trim();
  const dateParam = (searchParams.get("date") || "").trim();

  const targetUserId =
    profile.role === "TEKNISI" ? profile.id : requestedUserId || profile.id;

  const dateIso = /^\d{4}-\d{2}-\d{2}$/.test(dateParam) ? dateParam : getTodayWibIso();
  // Rentang 1 hari WIB (UTC+7)
  const startUtc = new Date(`${dateIso}T00:00:00+07:00`).toISOString();
  const endUtc = new Date(`${dateIso}T23:59:59.999+07:00`).toISOString();

  const admin = getAdminSupabase();
  const { data: logs, error } = await admin
    .from("tech_location_logs")
    .select(
      "id, user_id, technician_name, branch, event_type, status, latitude, longitude, speed_kmh, target_client_name, target_machine_sn, notes, recorded_at"
    )
    .eq("user_id", targetUserId)
    .gte("recorded_at", startUtc)
    .lte("recorded_at", endUtc)
    .order("recorded_at", { ascending: true })
    .limit(2000);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  let scopedLogs = logs || [];

  // Isolasi cabang / regional untuk non-unrestricted monitor
  if (
    profile.role !== "ADMIN" &&
    profile.role !== "MANAGER_TEKNISI" &&
    profile.role !== "TEKNISI"
  ) {
    let allowed: string[] = [];
    if (profile.role === "REGIONAL_1") allowed = [...REGIONAL_1_BRANCHES];
    else if (profile.role === "REGIONAL_2") allowed = [...REGIONAL_2_BRANCHES];
    else {
      const scope = await getTechBranchScope(profile);
      allowed = scope.allowedBranchNames;
    }
    const lowerSet = new Set(allowed.map((b) => b.toLowerCase()));
    scopedLogs = scopedLogs.filter((l) =>
      lowerSet.has(String(l.branch || "").trim().toLowerCase())
    );
  }

  const isPastDate = dateIso < getTodayWibIso();
  return NextResponse.json(
    {
      date: dateIso,
      user_id: targetUserId,
      logs: scopedLogs,
    },
    {
      headers: isPastDate
        ? { "Cache-Control": "private, max-age=300, stale-while-revalidate=600" }
        : { "Cache-Control": "no-store" },
    }
  );
}
