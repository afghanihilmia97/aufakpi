export const REGIONAL_1_BRANCHES = ["Jakarta", "Tangerang", "Bogor"] as const;

export const REGIONAL_2_BRANCHES = [
  "Bandung",
  "Cikarang",
  "Cirebon",
  "Purwakarta",
  "Purwokerto",
  "Semarang",
  "Solo",
  "Surabaya",
] as const;

export const ALL_11_BRANCHES = [...REGIONAL_1_BRANCHES, ...REGIONAL_2_BRANCHES] as const;

export type TrackingStatus = "STANDBY" | "ON_THE_WAY" | "AT_CLIENT" | "OFFLINE";
export type TrackingEventType = "START_TRIP" | "ARRIVED" | "FINISH_VISIT" | "STANDBY" | "PING";

export interface LiveTechnicianLocation {
  id: string;
  user_id: string;
  technician_name: string;
  branch: string;
  phone: string | null;
  status: TrackingStatus;
  effective_status: TrackingStatus;
  is_stale: boolean;
  has_pinged: boolean;
  latitude: number | null;
  longitude: number | null;
  accuracy_meters: number | null;
  speed_kmh: number | null;
  heading: number | null;
  target_client_name: string | null;
  target_machine_sn: string | null;
  target_machine_type: string | null;
  target_address: string | null;
  target_latitude: number | null;
  target_longitude: number | null;
  visit_type: string | null;
  trip_started_at: string | null;
  arrived_at: string | null;
  notes: string | null;
  last_ping_at: string | null;
  updated_at: string | null;
}

export interface LocationLogItem {
  id: string;
  user_id: string;
  technician_name: string;
  branch: string;
  event_type: TrackingEventType;
  status: TrackingStatus;
  latitude: number;
  longitude: number;
  accuracy_meters: number | null;
  speed_kmh: number | null;
  target_client_name: string | null;
  target_machine_sn: string | null;
  notes: string | null;
  recorded_at: string;
}

/** Hitung jarak Haversine dalam meter antara dua titik koordinat */
export function haversineMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

/** Ambil tanggal hari ini dalam zona waktu WIB (Asia/Jakarta, YYYY-MM-DD) */
export function getTodayWibIso(): string {
  const now = new Date();
  const wibMs = now.getTime() + 7 * 60 * 60 * 1000;
  return new Date(wibMs).toISOString().slice(0, 10);
}

/** Format timestamp ISO ke jam WIB (HH:mm WIB) */
export function formatWibTime(iso?: string | null): string {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "-";
  const wib = new Date(d.getTime() + 7 * 60 * 60 * 1000);
  const hh = String(wib.getUTCHours()).padStart(2, "0");
  const mm = String(wib.getUTCMinutes()).padStart(2, "0");
  return `${hh}:${mm} WIB`;
}

/** Format waktu relatif ringkas dalam bahasa Indonesia */
export function formatRelativeTime(iso?: string | null): string {
  if (!iso) return "Belum ada sinyal";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "-";
  const diffSec = Math.max(0, Math.floor((Date.now() - d.getTime()) / 1000));
  if (diffSec < 10) return "Baru saja";
  if (diffSec < 60) return `${diffSec} dtk lalu`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} mnt lalu`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} jam lalu`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay} hari lalu`;
}

/** Normalisasi nomor HP Indonesia ke format wa.me (628...) */
export function toWaNumber(phone?: string | null): string | null {
  if (!phone) return null;
  const digits = phone.replace(/[^\d]/g, "");
  if (!digits) return null;
  if (digits.startsWith("0")) return `62${digits.slice(1)}`;
  if (digits.startsWith("62")) return digits;
  if (digits.startsWith("8")) return `62${digits}`;
  return digits;
}

/** Geser tanggal YYYY-MM-DD maju/mundur sebanyak deltaDays */
export function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const parts = isoDate.split("-").map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return getTodayWibIso();
  const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + deltaDays));
  return dt.toISOString().slice(0, 10);
}

/** Format durasi menit menjadi label ringkas (misal "1 jam 15 mnt" / "18 mnt") */
export function formatDurationMinutes(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes));
  if (safe < 60) return `${safe} mnt`;
  const hrs = Math.floor(safe / 60);
  const rem = safe % 60;
  return rem === 0 ? `${hrs} jam` : `${hrs} jam ${rem} mnt`;
}

/** Format timestamp ISO ke HH:mm WIB singkat tanpa akhiran */
export function formatWibShort(iso?: string | null): string {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "-";
  const wib = new Date(d.getTime() + 7 * 60 * 60 * 1000);
  const hh = String(wib.getUTCHours()).padStart(2, "0");
  const mm = String(wib.getUTCMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

export interface TimelineStop {
  kind: "STOP";
  id: string;
  index: number;
  place_name: string;
  sn: string | null;
  arrived_at: string;
  departed_at: string | null;
  duration_minutes: number;
  lat: number;
  lng: number;
  notes: string | null;
}

export interface TimelineTrip {
  kind: "TRIP";
  id: string;
  coords: [number, number][];
  started_at: string;
  ended_at: string;
  duration_minutes: number;
  distance_km: number;
  avg_speed_kmh: number;
  target_client_name: string | null;
}

export type TimelineSegment = TimelineStop | TimelineTrip;

export interface TimelinePlaybackPoint {
  lat: number;
  lng: number;
  recorded_at: string;
  speed_kmh: number | null;
  event_type: TrackingEventType;
  label: string;
}

export interface DailyTimelineSummary {
  segments: TimelineSegment[];
  stops: TimelineStop[];
  trips: TimelineTrip[];
  total_distance_km: number;
  total_visits: number;
  total_travel_minutes: number;
  first_active_at: string | null;
  last_active_at: string | null;
  all_points: TimelinePlaybackPoint[];
}

function diffMinutes(startIso: string, endIso: string): number {
  const s = new Date(startIso).getTime();
  const e = new Date(endIso).getTime();
  if (Number.isNaN(s) || Number.isNaN(e) || e < s) return 0;
  return Math.round((e - s) / 60000);
}

function computePathDistanceKm(coords: [number, number][]): number {
  if (coords.length < 2) return 0;
  let meters = 0;
  for (let i = 1; i < coords.length; i++) {
    const seg = haversineMeters(coords[i - 1][0], coords[i - 1][1], coords[i][0], coords[i][1]);
    // Abaikan noise GPS sangat kecil (< 5 meter) dan lompatan ekstrem (> 50 km/detik)
    if (seg >= 5 && seg <= 50000) {
      meters += seg;
    }
  }
  return Number((meters / 1000).toFixed(2));
}

/**
 * Mengelompokkan log mentah `tech_location_logs` (berurutan kronologis ASC)
 * menjadi segmen Linimasa ala Google Maps: Stops (Lokasi Kunjungan) & Trips (Segmen Perjalanan).
 */
export function buildDailyTimeline(rawLogs: LocationLogItem[]): DailyTimelineSummary {
  const validLogs = rawLogs
    .filter((l) => l.latitude != null && l.longitude != null && !Number.isNaN(Number(l.latitude)) && !Number.isNaN(Number(l.longitude)))
    .sort((a, b) => new Date(a.recorded_at).getTime() - new Date(b.recorded_at).getTime());

  if (validLogs.length === 0) {
    return {
      segments: [],
      stops: [],
      trips: [],
      total_distance_km: 0,
      total_visits: 0,
      total_travel_minutes: 0,
      first_active_at: null,
      last_active_at: null,
      all_points: [],
    };
  }

  const allPoints: TimelinePlaybackPoint[] = validLogs.map((l) => ({
    lat: Number(l.latitude),
    lng: Number(l.longitude),
    recorded_at: l.recorded_at,
    speed_kmh: l.speed_kmh != null ? Number(l.speed_kmh) : null,
    event_type: l.event_type,
    label:
      l.event_type === "ARRIVED"
        ? `Tiba di ${l.target_client_name || "Lokasi Klien"}`
        : l.event_type === "START_TRIP"
          ? `Berangkat ke ${l.target_client_name || "Lokasi Klien"}`
          : l.event_type === "FINISH_VISIT"
            ? `Selesai di ${l.target_client_name || "Lokasi Klien"}`
            : l.target_client_name || "Perjalanan",
  }));

  const segments: TimelineSegment[] = [];
  let stopCounter = 0;
  let tripCounter = 0;

  let activeStop: TimelineStop | null = null;
  let activeTrip: {
    coords: [number, number][];
    started_at: string;
    ended_at: string;
    speeds: number[];
    target_client_name: string | null;
  } | null = null;

  const flushTrip = (endCoord?: [number, number], endTime?: string) => {
    if (!activeTrip) return;
    if (endCoord) {
      const last = activeTrip.coords[activeTrip.coords.length - 1];
      if (!last || last[0] !== endCoord[0] || last[1] !== endCoord[1]) {
        activeTrip.coords.push(endCoord);
      }
    }
    if (endTime) activeTrip.ended_at = endTime;

    const distKm = computePathDistanceKm(activeTrip.coords);
    const durMin = diffMinutes(activeTrip.started_at, activeTrip.ended_at);
    const avgSpd =
      activeTrip.speeds.length > 0
        ? Number((activeTrip.speeds.reduce((a, b) => a + b, 0) / activeTrip.speeds.length).toFixed(1))
        : durMin > 0
          ? Number(((distKm / durMin) * 60).toFixed(1))
          : 0;

    tripCounter += 1;
    segments.push({
      kind: "TRIP",
      id: `trip-${tripCounter}`,
      coords: activeTrip.coords,
      started_at: activeTrip.started_at,
      ended_at: activeTrip.ended_at,
      duration_minutes: durMin,
      distance_km: distKm,
      avg_speed_kmh: avgSpd,
      target_client_name: activeTrip.target_client_name,
    });
    activeTrip = null;
  };

  const flushStop = (departTime?: string | null) => {
    if (!activeStop) return;
    if (departTime) {
      activeStop.departed_at = departTime;
    }
    const endIso = activeStop.departed_at || activeStop.arrived_at;
    activeStop.duration_minutes = diffMinutes(activeStop.arrived_at, endIso);
    segments.push(activeStop);
    activeStop = null;
  };

  for (const log of validLogs) {
    const coord: [number, number] = [Number(log.latitude), Number(log.longitude)];
    const spd = log.speed_kmh != null && Number.isFinite(Number(log.speed_kmh)) ? Number(log.speed_kmh) : null;

    if (log.event_type === "ARRIVED") {
      flushTrip(coord, log.recorded_at);
      if (activeStop) {
        flushStop(log.recorded_at);
      }
      stopCounter += 1;
      activeStop = {
        kind: "STOP",
        id: `stop-${stopCounter}`,
        index: stopCounter,
        place_name: log.target_client_name?.trim() || "Titik Kunjungan",
        sn: log.target_machine_sn?.trim() || null,
        arrived_at: log.recorded_at,
        departed_at: null,
        duration_minutes: 0,
        lat: coord[0],
        lng: coord[1],
        notes: log.notes || null,
      };
      continue;
    }

    if (log.event_type === "FINISH_VISIT") {
      if (activeStop) {
        if (!activeStop.sn && log.target_machine_sn) activeStop.sn = log.target_machine_sn;
        flushStop(log.recorded_at);
      } else {
        flushTrip(coord, log.recorded_at);
        stopCounter += 1;
        segments.push({
          kind: "STOP",
          id: `stop-${stopCounter}`,
          index: stopCounter,
          place_name: log.target_client_name?.trim() || "Titik Kunjungan",
          sn: log.target_machine_sn?.trim() || null,
          arrived_at: log.recorded_at,
          departed_at: log.recorded_at,
          duration_minutes: 0,
          lat: coord[0],
          lng: coord[1],
          notes: log.notes || null,
        });
      }
      continue;
    }

    if (log.event_type === "START_TRIP") {
      if (activeStop) {
        flushStop(log.recorded_at);
      }
      if (activeTrip) {
        flushTrip();
      }
      activeTrip = {
        coords: [coord],
        started_at: log.recorded_at,
        ended_at: log.recorded_at,
        speeds: spd != null && spd > 0 ? [spd] : [],
        target_client_name: log.target_client_name?.trim() || null,
      };
      continue;
    }

    if (log.event_type === "STANDBY") {
      if (activeStop) flushStop(log.recorded_at);
      if (activeTrip) flushTrip(coord, log.recorded_at);
      continue;
    }

    // Event PING
    if (activeStop) {
      const distFromStop = haversineMeters(activeStop.lat, activeStop.lng, coord[0], coord[1]);
      if (log.status === "AT_CLIENT" || distFromStop <= 80) {
        activeStop.departed_at = log.recorded_at;
        continue;
      }
      // Teknisi bergerak > 80m dari lokasi stop -> tutup stop & mulai trip
      const prevCoord: [number, number] = [activeStop.lat, activeStop.lng];
      const departIso = activeStop.departed_at || log.recorded_at;
      flushStop(departIso);
      activeTrip = {
        coords: [prevCoord, coord],
        started_at: departIso,
        ended_at: log.recorded_at,
        speeds: spd != null && spd > 0 ? [spd] : [],
        target_client_name: log.target_client_name?.trim() || null,
      };
      continue;
    }

    if (log.status === "AT_CLIENT") {
      flushTrip(coord, log.recorded_at);
      stopCounter += 1;
      activeStop = {
        kind: "STOP",
        id: `stop-${stopCounter}`,
        index: stopCounter,
        place_name: log.target_client_name?.trim() || "Titik Kunjungan",
        sn: log.target_machine_sn?.trim() || null,
        arrived_at: log.recorded_at,
        departed_at: log.recorded_at,
        duration_minutes: 0,
        lat: coord[0],
        lng: coord[1],
        notes: log.notes || null,
      };
      continue;
    }

    if (!activeTrip) {
      activeTrip = {
        coords: [coord],
        started_at: log.recorded_at,
        ended_at: log.recorded_at,
        speeds: spd != null && spd > 0 ? [spd] : [],
        target_client_name: log.target_client_name?.trim() || null,
      };
    } else {
      activeTrip.coords.push(coord);
      activeTrip.ended_at = log.recorded_at;
      if (spd != null && spd > 0) activeTrip.speeds.push(spd);
      if (!activeTrip.target_client_name && log.target_client_name) {
        activeTrip.target_client_name = log.target_client_name.trim();
      }
    }
  }

  // Tutup segmen tersisa di akhir hari
  if (activeStop) flushStop();
  if (activeTrip) flushTrip();

  const stops = segments.filter((s): s is TimelineStop => s.kind === "STOP");
  const trips = segments.filter((s): s is TimelineTrip => s.kind === "TRIP");

  const totalDistanceKm = Number(
    trips.reduce((sum, t) => sum + t.distance_km, 0).toFixed(1)
  );
  const totalTravelMinutes = trips.reduce((sum, t) => sum + t.duration_minutes, 0);

  return {
    segments,
    stops,
    trips,
    total_distance_km: totalDistanceKm,
    total_visits: stops.length,
    total_travel_minutes: totalTravelMinutes,
    first_active_at: validLogs[0]?.recorded_at || null,
    last_active_at: validLogs[validLogs.length - 1]?.recorded_at || null,
    all_points: allPoints,
  };
}
