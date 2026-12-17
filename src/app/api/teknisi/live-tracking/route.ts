import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { getSessionProfile, hasRole } from "@/lib/auth-server";
import { getTechBranchScope } from "@/lib/tech-branch-scope";
import {
  ALL_11_BRANCHES,
  REGIONAL_1_BRANCHES,
  REGIONAL_2_BRANCHES,
  haversineMeters,
  type LiveTechnicianLocation,
  type TrackingStatus,
} from "@/lib/tech-live-tracking";
import type { UserProfile, UserRole } from "@/types/database";

const MONITOR_ROLES: UserRole[] = [
  "ADMIN",
  "MANAGER_TEKNISI",
  "KEPALA_TEKNISI",
  "REGIONAL_1",
  "REGIONAL_2",
];

const FIELD_ROLES: UserRole[] = [
  "TEKNISI",
  "KEPALA_TEKNISI",
  "MANAGER_TEKNISI",
  "ADMIN",
];

const STALE_THRESHOLD_MS = 30 * 60 * 1000; // 30 menit

function getAdminSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );
}

const optStr = (max = 500) =>
  z.preprocess(
    (v) => (v === "" ? null : v),
    z.string().trim().max(max).nullable().optional()
  );

const optNum = z.preprocess((v) => {
  if (v === undefined) return undefined;
  if (v === "" || v === null) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}, z.number().nullable().optional());

const updateTrackingSchema = z.object({
  status: z.enum(["STANDBY", "ON_THE_WAY", "AT_CLIENT", "OFFLINE"]),
  event_type: z
    .enum(["START_TRIP", "ARRIVED", "FINISH_VISIT", "STANDBY", "PING"])
    .default("PING"),
  latitude: optNum,
  longitude: optNum,
  accuracy_meters: optNum,
  speed_kmh: optNum,
  heading: optNum,
  target_client_name: optStr(300),
  target_machine_sn: optStr(120),
  target_machine_type: optStr(160),
  target_address: optStr(600),
  target_latitude: optNum,
  target_longitude: optNum,
  visit_type: optStr(40),
  notes: optStr(1000),
});

async function resolveAllowedBranchesForMonitor(profile: UserProfile): Promise<{
  unrestricted: boolean;
  allowedBranches: string[];
}> {
  if (profile.role === "ADMIN" || profile.role === "MANAGER_TEKNISI") {
    return { unrestricted: true, allowedBranches: [...ALL_11_BRANCHES] };
  }
  if (profile.role === "REGIONAL_1") {
    return { unrestricted: false, allowedBranches: [...REGIONAL_1_BRANCHES] };
  }
  if (profile.role === "REGIONAL_2") {
    return { unrestricted: false, allowedBranches: [...REGIONAL_2_BRANCHES] };
  }
  const scope = await getTechBranchScope(profile);
  return {
    unrestricted: scope.unrestricted,
    allowedBranches: scope.allowedBranchNames,
  };
}

function isBranchInList(branch: string | null | undefined, allowed: string[]): boolean {
  if (!branch) return false;
  const norm = branch.trim().toLowerCase();
  return allowed.some((b) => b.trim().toLowerCase() === norm);
}

function computeEffectiveLocation(
  raw: Record<string, unknown>
): LiveTechnicianLocation {
  const status = (String(raw.status || "STANDBY").toUpperCase() as TrackingStatus) || "STANDBY";
  const lastPing = raw.last_ping_at ? String(raw.last_ping_at) : null;
  const lastPingMs = lastPing ? new Date(lastPing).getTime() : 0;
  const isStale =
    status === "ON_THE_WAY" &&
    lastPingMs > 0 &&
    Date.now() - lastPingMs > STALE_THRESHOLD_MS;

  const effectiveStatus: TrackingStatus = isStale ? "OFFLINE" : status;

  return {
    id: String(raw.id || raw.user_id || ""),
    user_id: String(raw.user_id || ""),
    technician_name: String(raw.technician_name || "Teknisi"),
    branch: String(raw.branch || "Pusat"),
    phone: raw.phone ? String(raw.phone) : null,
    status,
    effective_status: effectiveStatus,
    is_stale: isStale,
    has_pinged: true,
    latitude: raw.latitude != null ? Number(raw.latitude) : null,
    longitude: raw.longitude != null ? Number(raw.longitude) : null,
    accuracy_meters: raw.accuracy_meters != null ? Number(raw.accuracy_meters) : null,
    speed_kmh: raw.speed_kmh != null ? Number(raw.speed_kmh) : 0,
    heading: raw.heading != null ? Number(raw.heading) : null,
    target_client_name: raw.target_client_name ? String(raw.target_client_name) : null,
    target_machine_sn: raw.target_machine_sn ? String(raw.target_machine_sn) : null,
    target_machine_type: raw.target_machine_type ? String(raw.target_machine_type) : null,
    target_address: raw.target_address ? String(raw.target_address) : null,
    target_latitude: raw.target_latitude != null ? Number(raw.target_latitude) : null,
    target_longitude: raw.target_longitude != null ? Number(raw.target_longitude) : null,
    visit_type: raw.visit_type ? String(raw.visit_type) : null,
    trip_started_at: raw.trip_started_at ? String(raw.trip_started_at) : null,
    arrived_at: raw.arrived_at ? String(raw.arrived_at) : null,
    notes: raw.notes ? String(raw.notes) : null,
    last_ping_at: lastPing,
    updated_at: raw.updated_at ? String(raw.updated_at) : null,
  };
}

export async function GET(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(request.url);
  const mineOnly = searchParams.get("mine") === "1";
  const branchParam = (searchParams.get("branch") || "").trim();
  const admin = getAdminSupabase();

  // Mode khusus halaman mobile teknisi: ambil status aktif milik user login sendiri
  if (mineOnly) {
    if (!hasRole(profile, FIELD_ROLES)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const [locRes, scope] = await Promise.all([
      admin
        .from("tech_live_locations")
        .select("*")
        .eq("user_id", profile.id)
        .maybeSingle(),
      getTechBranchScope(profile),
    ]);

    const current = locRes.data
      ? computeEffectiveLocation(locRes.data as Record<string, unknown>)
      : null;

    return NextResponse.json({
      viewer: {
        id: profile.id,
        role: profile.role,
        full_name: profile.full_name,
        allowed_branches: scope.unrestricted ? [...ALL_11_BRANCHES] : scope.allowedBranchNames,
      },
      current,
    });
  }

  // Mode monitoring peta live
  if (!hasRole(profile, MONITOR_ROLES)) {
    return NextResponse.json(
      { error: "Halaman Live GPS Tracking hanya dapat diakses oleh Admin, Manager Teknisi, Kepala Teknisi, dan Regional." },
      { status: 403 }
    );
  }

  const { unrestricted, allowedBranches } = await resolveAllowedBranchesForMonitor(profile);

  if (!unrestricted && allowedBranches.length === 0) {
    return NextResponse.json({
      viewer: { id: profile.id, role: profile.role, full_name: profile.full_name },
      branches: [],
      locations: [],
    });
  }

  if (branchParam && branchParam !== "ALL" && !unrestricted && !isBranchInList(branchParam, allowedBranches)) {
    return NextResponse.json({ error: "Cabang di luar wilayah akses Anda." }, { status: 403 });
  }

  const [liveRes, techRes] = await Promise.all([
    admin
      .from("tech_live_locations")
      .select("*")
      .order("last_ping_at", { ascending: false })
      .limit(500),
    admin
      .from("tech_technicians")
      .select("id, user_id, name, phone, is_active, branch:branch_id(name)")
      .eq("is_active", true)
      .order("name", { ascending: true })
      .limit(500),
  ]);

  if (liveRes.error) {
    return NextResponse.json({ error: liveRes.error.message }, { status: 500 });
  }

  const liveByUserId = new Map<string, LiveTechnicianLocation>();
  const results: LiveTechnicianLocation[] = [];

  for (const row of liveRes.data || []) {
    const loc = computeEffectiveLocation(row as Record<string, unknown>);
    if (!unrestricted && !isBranchInList(loc.branch, allowedBranches)) continue;
    if (branchParam && branchParam !== "ALL" && loc.branch.toLowerCase() !== branchParam.toLowerCase()) continue;
    liveByUserId.set(loc.user_id, loc);
    results.push(loc);
  }

  // Gabungkan master teknisi aktif yang belum pernah ping sebagai OFFLINE
  for (const t of techRes.data || []) {
    const uid = t.user_id ? String(t.user_id) : "";
    if (!uid || liveByUserId.has(uid)) continue;
    const rel = t.branch as unknown as { name?: string } | { name?: string }[] | null;
    const bObj = Array.isArray(rel) ? rel[0] : rel;
    const bName = bObj?.name ? String(bObj.name).trim() : "Pusat";
    if (!unrestricted && !isBranchInList(bName, allowedBranches)) continue;
    if (branchParam && branchParam !== "ALL" && bName.toLowerCase() !== branchParam.toLowerCase()) continue;

    results.push({
      id: `tech-${t.id}`,
      user_id: uid,
      technician_name: String(t.name || "Teknisi"),
      branch: bName,
      phone: t.phone ? String(t.phone) : null,
      status: "OFFLINE",
      effective_status: "OFFLINE",
      is_stale: false,
      has_pinged: false,
      latitude: null,
      longitude: null,
      accuracy_meters: null,
      speed_kmh: 0,
      heading: null,
      target_client_name: null,
      target_machine_sn: null,
      target_machine_type: null,
      target_address: null,
      target_latitude: null,
      target_longitude: null,
      visit_type: null,
      trip_started_at: null,
      arrived_at: null,
      notes: null,
      last_ping_at: null,
      updated_at: null,
    });
  }

  // Urutkan: ON_THE_WAY -> AT_CLIENT -> STANDBY -> OFFLINE, lalu last_ping_at terbaru
  const priority: Record<TrackingStatus, number> = {
    ON_THE_WAY: 1,
    AT_CLIENT: 2,
    STANDBY: 3,
    OFFLINE: 4,
  };

  results.sort((a, b) => {
    const p = priority[a.effective_status] - priority[b.effective_status];
    if (p !== 0) return p;
    return (b.last_ping_at || "").localeCompare(a.last_ping_at || "");
  });

  return NextResponse.json({
    viewer: {
      id: profile.id,
      role: profile.role,
      full_name: profile.full_name,
    },
    branches: allowedBranches,
    locations: results,
  });
}

export async function POST(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, FIELD_ROLES)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Format JSON tidak valid." }, { status: 400 });
  }

  const parsed = updateTrackingSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Validasi payload lokasi gagal." },
      { status: 400 }
    );
  }

  const d = parsed.data;
  const admin = getAdminSupabase();

  // Ambil profil teknisi (cabang + nomor HP) dan posisi live sebelumnya secara paralel
  const [scope, techRes, existingRes] = await Promise.all([
    getTechBranchScope(profile),
    admin
      .from("tech_technicians")
      .select("name, phone, branch:branch_id(name)")
      .eq("user_id", profile.id)
      .maybeSingle(),
    admin
      .from("tech_live_locations")
      .select("*")
      .eq("user_id", profile.id)
      .maybeSingle(),
  ]);

  const techBranchRel = techRes.data?.branch as unknown as { name?: string } | { name?: string }[] | null;
  const techBranchObj = Array.isArray(techBranchRel) ? techBranchRel[0] : techBranchRel;
  const resolvedBranch =
    scope.allowedBranchNames[0] ||
    techBranchObj?.name?.trim() ||
    (existingRes.data?.branch ? String(existingRes.data.branch) : "") ||
    "Jakarta";

  const resolvedName = techRes.data?.name?.trim() || profile.full_name || profile.username || "Teknisi";
  const resolvedPhone = techRes.data?.phone?.trim() || (existingRes.data?.phone ? String(existingRes.data.phone) : null);
  const existing = (existingRes.data || null) as Record<string, unknown> | null;
  const nowIso = new Date().toISOString();

  const isResetEvent = d.event_type === "FINISH_VISIT" || d.event_type === "STANDBY";
  const isPing = d.event_type === "PING";

  const payload = {
    user_id: profile.id,
    technician_name: resolvedName,
    branch: resolvedBranch,
    phone: resolvedPhone,
    status: d.status,
    latitude: d.latitude ?? (existing?.latitude != null ? Number(existing.latitude) : null),
    longitude: d.longitude ?? (existing?.longitude != null ? Number(existing.longitude) : null),
    accuracy_meters:
      d.accuracy_meters ?? (existing?.accuracy_meters != null ? Number(existing.accuracy_meters) : null),
    speed_kmh: d.speed_kmh ?? (isResetEvent ? 0 : existing?.speed_kmh != null ? Number(existing.speed_kmh) : 0),
    heading: d.heading ?? (existing?.heading != null ? Number(existing.heading) : null),
    target_client_name: isResetEvent
      ? null
      : d.target_client_name !== undefined
        ? d.target_client_name
        : existing?.target_client_name
          ? String(existing.target_client_name)
          : null,
    target_machine_sn: isResetEvent
      ? null
      : d.target_machine_sn !== undefined
        ? d.target_machine_sn
        : existing?.target_machine_sn
          ? String(existing.target_machine_sn)
          : null,
    target_machine_type: isResetEvent
      ? null
      : d.target_machine_type !== undefined
        ? d.target_machine_type
        : existing?.target_machine_type
          ? String(existing.target_machine_type)
          : null,
    target_address: isResetEvent
      ? null
      : d.target_address !== undefined
        ? d.target_address
        : existing?.target_address
          ? String(existing.target_address)
          : null,
    target_latitude: isResetEvent
      ? null
      : d.target_latitude !== undefined
        ? d.target_latitude
        : existing?.target_latitude != null
          ? Number(existing.target_latitude)
          : null,
    target_longitude: isResetEvent
      ? null
      : d.target_longitude !== undefined
        ? d.target_longitude
        : existing?.target_longitude != null
          ? Number(existing.target_longitude)
          : null,
    visit_type: isResetEvent
      ? null
      : d.visit_type !== undefined
        ? d.visit_type
        : existing?.visit_type
          ? String(existing.visit_type)
          : null,
    trip_started_at:
      d.event_type === "START_TRIP"
        ? nowIso
        : isResetEvent
          ? null
          : existing?.trip_started_at
            ? String(existing.trip_started_at)
            : null,
    arrived_at:
      d.event_type === "ARRIVED"
        ? nowIso
        : d.event_type === "START_TRIP" || isResetEvent
          ? null
          : existing?.arrived_at
            ? String(existing.arrived_at)
            : null,
    notes: d.notes !== undefined ? d.notes : isPing && existing?.notes ? String(existing.notes) : null,
    last_ping_at: nowIso,
    updated_at: nowIso,
  };

  const { data: upserted, error: upsertErr } = await admin
    .from("tech_live_locations")
    .upsert(payload, { onConflict: "user_id" })
    .select("*")
    .single();

  if (upsertErr) {
    return NextResponse.json({ error: upsertErr.message }, { status: 500 });
  }

  // Simpan log ke tech_location_logs jika koordinat tersedia
  let logged = false;
  if (payload.latitude != null && payload.longitude != null) {
    let shouldLog = !isPing; // Semua transisi status (START_TRIP, ARRIVED, FINISH_VISIT, STANDBY) selalu dicatat

    if (isPing) {
      const { data: lastLog } = await admin
        .from("tech_location_logs")
        .select("latitude, longitude, recorded_at")
        .eq("user_id", profile.id)
        .order("recorded_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (!lastLog) {
        shouldLog = true;
      } else {
        const elapsedSec = (Date.now() - new Date(lastLog.recorded_at).getTime()) / 1000;
        const distMeters = haversineMeters(
          Number(lastLog.latitude),
          Number(lastLog.longitude),
          payload.latitude,
          payload.longitude
        );
        if (elapsedSec >= 60 || distMeters > 50) {
          shouldLog = true;
        }
      }
    }

    if (shouldLog) {
      const { error: logErr } = await admin.from("tech_location_logs").insert({
        user_id: profile.id,
        technician_name: resolvedName,
        branch: resolvedBranch,
        event_type: d.event_type,
        status: d.status,
        latitude: payload.latitude,
        longitude: payload.longitude,
        accuracy_meters: payload.accuracy_meters,
        speed_kmh: payload.speed_kmh ?? 0,
        target_client_name:
          d.event_type === "FINISH_VISIT"
            ? (existing?.target_client_name ? String(existing.target_client_name) : d.target_client_name ?? null)
            : payload.target_client_name,
        target_machine_sn:
          d.event_type === "FINISH_VISIT"
            ? (existing?.target_machine_sn ? String(existing.target_machine_sn) : d.target_machine_sn ?? null)
            : payload.target_machine_sn,
        notes: d.notes ?? null,
        recorded_at: nowIso,
      });
      if (!logErr) logged = true;
    }
  }

  return NextResponse.json({
    ok: true,
    logged,
    data: computeEffectiveLocation(upserted as Record<string, unknown>),
  });
}
