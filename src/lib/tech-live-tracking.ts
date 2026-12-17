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
