"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Radio,
  Navigation,
  MapPin,
  CheckCircle2,
  ClipboardCheck,
  FileCheck2,
  AlertTriangle,
  Clock,
  ExternalLink,
  Search,
  RotateCcw,
  Gauge,
} from "lucide-react";
import { LiveTrackingMap } from "@/components/teknisi/LiveTrackingMap";
import {
  formatWibTime,
  getTodayWibIso,
  type LiveTechnicianLocation,
  type LocationLogItem,
  type TrackingEventType,
  type TrackingStatus,
} from "@/lib/tech-live-tracking";

interface RentalMachineOption {
  id: string;
  sn: string;
  machine_type: string;
  client_pt: string;
  address?: string | null;
  branch_name: string;
}

interface GeoCoords {
  lat: number;
  lng: number;
  accuracy: number | null;
  speedKmh: number;
  heading: number | null;
}

const VISIT_TYPES = [
  { value: "PM", label: "PM - Maintenance" },
  { value: "CR", label: "CR - Call Repair / Service" },
  { value: "PB", label: "PB - Pasang Baru / Instalasi" },
  { value: "FU", label: "FU - Follow Up" },
  { value: "LL", label: "LL - Lain-Lain" },
];

const EVENT_LABELS: Record<string, string> = {
  START_TRIP: "Mulai Perjalanan",
  ARRIVED: "Tiba di Lokasi (Check-in)",
  FINISH_VISIT: "Selesai Kunjungan",
  STANDBY: "Kembali Standby",
};

function formatDurationSince(iso?: string | null, nowMs?: number): string {
  if (!iso) return "00:00";
  const start = new Date(iso).getTime();
  if (Number.isNaN(start)) return "00:00";
  const diffSec = Math.max(0, Math.floor(((nowMs || Date.now()) - start) / 1000));
  const hrs = Math.floor(diffSec / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  const secs = diffSec % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export default function StatusLapanganGpsPage() {
  const [current, setCurrent] = useState<LiveTechnicianLocation | null>(null);
  const [machines, setMachines] = useState<RentalMachineOption[]>([]);
  const [timeline, setTimeline] = useState<LocationLogItem[]>([]);

  // Form saat STANDBY
  const [manualMode, setManualMode] = useState(false);
  const [machineSearch, setMachineSearch] = useState("");
  const [selectedMachineId, setSelectedMachineId] = useState("");
  const [manualClient, setManualClient] = useState("");
  const [manualSn, setManualSn] = useState("");
  const [manualMachineType, setManualMachineType] = useState("");
  const [manualAddress, setManualAddress] = useState("");
  const [visitType, setVisitType] = useState("CR");
  const [notes, setNotes] = useState("");

  // GPS Browser State
  const [geo, setGeo] = useState<GeoCoords | null>(null);
  const [geoStatus, setGeoStatus] = useState<"checking" | "active" | "denied" | "unsupported">("checking");
  const [geoErrorText, setGeoErrorText] = useState("");
  const geoRef = useRef<GeoCoords | null>(null);

  // UI state
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [nowTick, setNowTick] = useState(() => Date.now());

  const loadInitial = useCallback(async () => {
    setLoading(true);
    setErrorMsg("");
    try {
      const [mineRes, machinesRes, histRes] = await Promise.all([
        fetch("/api/teknisi/live-tracking?mine=1"),
        fetch("/api/teknisi/rental-machines"),
        fetch(`/api/teknisi/live-tracking/history?date=${getTodayWibIso()}`),
      ]);

      if (mineRes.ok) {
        const mineJson = await mineRes.json();
        setCurrent(mineJson.current || null);
      } else {
        const err = await mineRes.json().catch(() => ({}));
        setErrorMsg(err.error || "Gagal memuat status lapangan.");
      }

      if (machinesRes.ok) {
        const mJson = await machinesRes.json();
        setMachines((mJson.data || []) as RentalMachineOption[]);
      }

      if (histRes.ok) {
        const hJson = await histRes.json();
        setTimeline((hJson.logs || []) as LocationLogItem[]);
      }
    } catch {
      setErrorMsg("Koneksi terganggu saat memuat data Status Lapangan.");
    } finally {
      setLoading(false);
    }
  }, []);

  const refreshTimeline = useCallback(async () => {
    try {
      const res = await fetch(`/api/teknisi/live-tracking/history?date=${getTodayWibIso()}`);
      if (res.ok) {
        const json = await res.json();
        setTimeline((json.logs || []) as LocationLogItem[]);
      }
    } catch {
      // Abaikan gangguan sesaat pada timeline
    }
  }, []);

  useEffect(() => {
    loadInitial();
  }, [loadInitial]);

  // Timer 1 detik untuk durasi perjalanan live saat ON_THE_WAY
  useEffect(() => {
    if (current?.status !== "ON_THE_WAY") return;
    const t = setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState !== "visible") return;
      setNowTick(Date.now());
    }, 1000);
    return () => clearInterval(t);
  }, [current?.status]);

  // Browser Geolocation watchPosition
  useEffect(() => {
    if (typeof window === "undefined" || !("geolocation" in navigator)) {
      setGeoStatus("unsupported");
      setGeoErrorText("Browser tidak mendukung fitur GPS Geolocation.");
      return;
    }

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const speedMps = pos.coords.speed;
        const speedKmh = speedMps != null && speedMps >= 0 ? speedMps * 3.6 : 0;
        const nextGeo: GeoCoords = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: pos.coords.accuracy != null ? pos.coords.accuracy : null,
          speedKmh: Number(speedKmh.toFixed(1)),
          heading: pos.coords.heading != null && Number.isFinite(pos.coords.heading) ? pos.coords.heading : null,
        };
        geoRef.current = nextGeo;
        setGeo(nextGeo);
        setGeoStatus("active");
        setGeoErrorText("");
      },
      (err) => {
        setGeoStatus("denied");
        if (err.code === err.PERMISSION_DENIED) {
          setGeoErrorText("Izin lokasi GPS ditolak oleh browser.");
        } else if (err.code === err.POSITION_UNAVAILABLE) {
          setGeoErrorText("Sinyal GPS perangkat belum tersedia. Pastikan GPS/Location HP aktif.");
        } else {
          setGeoErrorText("Waktu tunggu sinyal GPS habis. Coba bergerak ke area terbuka.");
        }
      },
      {
        enableHighAccuracy: true,
        maximumAge: 10000,
        timeout: 20000,
      }
    );

    return () => {
      navigator.geolocation.clearWatch(watchId);
    };
  }, []);

  const sendUpdate = useCallback(
    async (params: {
      status: TrackingStatus;
      event_type: TrackingEventType;
      target_client_name?: string | null;
      target_machine_sn?: string | null;
      target_machine_type?: string | null;
      target_address?: string | null;
      visit_type?: string | null;
      notes?: string | null;
      silent?: boolean;
    }) => {
      if (!params.silent) {
        setSubmitting(true);
        setErrorMsg("");
        setStatusMsg("");
      }

      const coords = geoRef.current;

      try {
        const res = await fetch("/api/teknisi/live-tracking", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            status: params.status,
            event_type: params.event_type,
            latitude: coords?.lat ?? null,
            longitude: coords?.lng ?? null,
            accuracy_meters: coords?.accuracy ?? null,
            speed_kmh: coords?.speedKmh ?? 0,
            heading: coords?.heading ?? null,
            ...(params.target_client_name !== undefined
              ? { target_client_name: params.target_client_name }
              : {}),
            ...(params.target_machine_sn !== undefined
              ? { target_machine_sn: params.target_machine_sn }
              : {}),
            ...(params.target_machine_type !== undefined
              ? { target_machine_type: params.target_machine_type }
              : {}),
            ...(params.target_address !== undefined
              ? { target_address: params.target_address }
              : {}),
            ...(params.visit_type !== undefined ? { visit_type: params.visit_type } : {}),
            ...(params.notes !== undefined ? { notes: params.notes } : {}),
          }),
        });
        const json = await res.json();
        if (!res.ok) {
          if (!params.silent) {
            setErrorMsg(json.error || "Gagal mengirim update lokasi.");
          }
          return false;
        }
        if (json.data) {
          setCurrent(json.data as LiveTechnicianLocation);
        }
        if (!params.silent) {
          await refreshTimeline();
        }
        return true;
      } catch {
        if (!params.silent) {
          setErrorMsg("Kesalahan jaringan saat memperbarui status lapangan.");
        }
        return false;
      } finally {
        if (!params.silent) {
          setSubmitting(false);
        }
      }
    },
    [refreshTimeline]
  );

  // Auto-ping setiap 30 detik selama ON_THE_WAY atau AT_CLIENT
  useEffect(() => {
    const activeStatus = current?.status;
    if (activeStatus !== "ON_THE_WAY" && activeStatus !== "AT_CLIENT") return;

    const interval = setInterval(() => {
      if (document.visibilityState === "visible") {
        sendUpdate({
          status: activeStatus,
          event_type: "PING",
          silent: true,
        });
      }
    }, 30000);

    return () => clearInterval(interval);
  }, [current?.status, sendUpdate]);

  const filteredMachines = useMemo(() => {
    const q = machineSearch.trim().toLowerCase();
    if (!q) return machines.slice(0, 60);
    return machines
      .filter((m) =>
        `${m.client_pt} ${m.sn} ${m.machine_type} ${m.branch_name} ${m.address || ""}`
          .toLowerCase()
          .includes(q)
      )
      .slice(0, 60);
  }, [machines, machineSearch]);

  const selectedMachine = useMemo(
    () => machines.find((m) => m.id === selectedMachineId) || null,
    [machines, selectedMachineId]
  );

  async function handleStartTrip(e: React.FormEvent) {
    e.preventDefault();
    const clientName = manualMode ? manualClient.trim() : selectedMachine?.client_pt || "";
    const sn = manualMode ? manualSn.trim() : selectedMachine?.sn || "";
    const machineType = manualMode ? manualMachineType.trim() : selectedMachine?.machine_type || "";
    const address = manualMode ? manualAddress.trim() : selectedMachine?.address || "";

    if (!clientName) {
      setErrorMsg("Pilih klien / mesin tujuan terlebih dahulu atau ketik nama klien secara manual.");
      return;
    }

    const ok = await sendUpdate({
      status: "ON_THE_WAY",
      event_type: "START_TRIP",
      target_client_name: clientName,
      target_machine_sn: sn || null,
      target_machine_type: machineType || null,
      target_address: address || null,
      visit_type: visitType,
      notes: notes.trim() || null,
    });

    if (ok) {
      setStatusMsg(`Perjalanan ke ${clientName} dimulai. GPS mengirim posisi otomatis tiap 30 detik.`);
    }
  }

  async function handleCheckIn() {
    const ok = await sendUpdate({
      status: "AT_CLIENT",
      event_type: "ARRIVED",
    });
    if (ok) {
      setStatusMsg("Check-in berhasil. Anda sekarang tercatat Di Lokasi Klien.");
    }
  }

  async function handleFinishVisit() {
    const ok = await sendUpdate({
      status: "STANDBY",
      event_type: "FINISH_VISIT",
    });
    if (ok) {
      setStatusMsg("Kunjungan selesai dicatat. Status kembali Standby.");
      setSelectedMachineId("");
      setManualClient("");
      setManualSn("");
      setManualMachineType("");
      setManualAddress("");
      setNotes("");
    }
  }

  async function handleCancelToStandby() {
    const ok = await sendUpdate({
      status: "STANDBY",
      event_type: "STANDBY",
    });
    if (ok) {
      setStatusMsg("Perjalanan dibatalkan. Status kembali Standby.");
    }
  }

  const activeStatus: TrackingStatus = current?.status || "STANDBY";
  const mapsQuery = encodeURIComponent(
    current?.target_address || current?.target_client_name || ""
  );

  const visibleTimeline = useMemo(
    () => timeline.filter((l) => l.event_type !== "PING"),
    [timeline]
  );

  return (
    <div className="max-w-xl mx-auto space-y-4 pb-8">
      {/* Header Mobile-First */}
      <div className="bg-[#0F1C2E] text-white rounded-2xl p-4 shadow-sm flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-extrabold flex items-center gap-2">
            <Radio className="w-5 h-5 text-[#00A8E8]" aria-hidden="true" />
            Status Lapangan (GPS)
          </h1>
          <p className="text-xs text-slate-300 mt-0.5">
            Update posisi &amp; status kunjungan lapangan secara real-time.
          </p>
        </div>

        {geoStatus === "active" ? (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/50 text-emerald-200 text-xs font-bold">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" aria-hidden="true" />
            GPS Aktif
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-500/20 border border-amber-400/50 text-amber-200 text-xs font-bold">
            <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
            {geoStatus === "checking" ? "Mencari GPS..." : "GPS Belum Aktif"}
          </span>
        )}
      </div>

      {/* Peringatan Izin GPS Browser */}
      {(geoStatus === "denied" || geoStatus === "unsupported") && (
        <div role="alert" className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950 space-y-1.5">
          <div className="font-bold flex items-center gap-1.5">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" aria-hidden="true" />
            {geoErrorText || "Izin Lokasi GPS Belum Diaktifkan"}
          </div>
          <p className="text-amber-900 leading-relaxed">
            Cara mengaktifkan: ketuk ikon gembok / pengaturan situs di sebelah alamat URL browser HP Anda, pilih <strong>Izin (Permissions)</strong>, aktifkan <strong>Lokasi (Location)</strong>, lalu muat ulang halaman ini.
          </p>
        </div>
      )}

      {statusMsg && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-900">
          {statusMsg}
        </div>
      )}
      {errorMsg && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-800">
          {errorMsg}
        </div>
      )}

      {loading ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-xs text-slate-500">
          Memuat status lapangan Anda...
        </div>
      ) : activeStatus === "ON_THE_WAY" ? (
        /* STATE 2: SEDANG PERJALANAN */
        <div className="bg-white rounded-2xl border-2 border-orange-300 p-4 space-y-4 shadow-sm">
          <div className="flex items-start justify-between gap-2">
            <div>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-orange-100 text-orange-900 border border-orange-300 text-[11px] font-bold">
                <Navigation className="w-3 h-3" aria-hidden="true" />
                SEDANG PERJALANAN
              </span>
              <h2 className="text-base font-extrabold text-[#0F1C2E] mt-1.5">
                {current?.target_client_name || "Lokasi Klien"}
              </h2>
              <p className="text-xs text-slate-600">
                {current?.visit_type ? `Jenis: ${current.visit_type}` : ""}
                {current?.target_machine_sn ? ` | SN: ${current.target_machine_sn}` : ""}
              </p>
            </div>
            <div className="text-right">
              <div className="text-[10px] font-semibold text-slate-500 uppercase">Durasi</div>
              <div className="text-lg font-extrabold text-orange-600 font-mono tabular-nums">
                {formatDurationSince(current?.trip_started_at, nowTick)}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="rounded-xl bg-[#F5F7FA] border border-slate-200 p-2.5 flex items-center gap-2">
              <Gauge className="w-4 h-4 text-orange-600 shrink-0" aria-hidden="true" />
              <div>
                <div className="text-[10px] text-slate-500">Kecepatan</div>
                <div className="font-bold text-[#0F1C2E] tabular-nums">
                  {Math.round(geo?.speedKmh ?? current?.speed_kmh ?? 0)} km/j
                </div>
              </div>
            </div>
            <div className="rounded-xl bg-[#F5F7FA] border border-slate-200 p-2.5 flex items-center gap-2">
              <MapPin className="w-4 h-4 text-[#00A8E8] shrink-0" aria-hidden="true" />
              <div>
                <div className="text-[10px] text-slate-500">Akurasi GPS</div>
                <div className="font-bold text-[#0F1C2E] tabular-nums">
                  {geo?.accuracy != null ? `±${Math.round(geo.accuracy)} m` : "-"}
                </div>
              </div>
            </div>
          </div>

          {geo && (
            <LiveTrackingMap
              locations={[]}
              selectedUserId={null}
              heightClass="h-[200px]"
              singleFocusCoord={{
                lat: geo.lat,
                lng: geo.lng,
                label: "Posisi Anda Saat Ini",
                status: "ON_THE_WAY",
              }}
            />
          )}

          <div className="space-y-2.5 pt-1">
            <button
              type="button"
              onClick={handleCheckIn}
              disabled={submitting}
              className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-emerald-600 text-white text-sm font-extrabold hover:bg-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
            >
              <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
              {submitting ? "Memproses..." : "Tiba di Lokasi (Check-in)"}
            </button>

            <div className="grid grid-cols-2 gap-2">
              <a
                href={`https://www.google.com/maps/dir/?api=1&destination=${mapsQuery}`}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[44px] px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-[#0F1C2E] text-xs font-bold hover:bg-slate-50 flex items-center justify-center gap-1.5"
              >
                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                Buka Google Maps
              </a>

              <button
                type="button"
                onClick={handleCancelToStandby}
                disabled={submitting}
                className="min-h-[44px] px-3 py-2.5 rounded-xl border border-rose-200 bg-rose-50 text-rose-800 text-xs font-bold hover:bg-rose-100 flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                Batal ke Standby
              </button>
            </div>
          </div>
        </div>
      ) : activeStatus === "AT_CLIENT" ? (
        /* STATE 3: DI LOKASI KLIEN */
        <div className="bg-white rounded-2xl border-2 border-emerald-300 p-4 space-y-4 shadow-sm">
          <div>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-900 border border-emerald-300 text-[11px] font-bold">
              <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
              DI LOKASI KLIEN
            </span>
            <h2 className="text-base font-extrabold text-[#0F1C2E] mt-1.5">
              {current?.target_client_name || "Lokasi Klien"}
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Check-in: <strong className="text-[#0F1C2E]">{formatWibTime(current?.arrived_at)}</strong>
              {current?.visit_type ? ` | Jenis: ${current.visit_type}` : ""}
            </p>
            {(current?.target_machine_sn || current?.target_machine_type) && (
              <p className="text-xs text-slate-600 mt-0.5">
                Mesin: <strong className="font-mono text-[#0F1C2E]">{current?.target_machine_sn || "-"}</strong>
                {current?.target_machine_type ? ` (${current.target_machine_type})` : ""}
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <Link
              href="/teknisi/laporan-service"
              className="min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#0F1C2E] text-white text-xs font-bold hover:bg-[#192F4D] flex items-center justify-center gap-1.5"
            >
              <ClipboardCheck className="w-4 h-4" aria-hidden="true" />
              Isi Laporan Service
            </Link>
            <Link
              href="/teknisi/laporan-pm"
              className="min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#0F1C2E] text-white text-xs font-bold hover:bg-[#192F4D] flex items-center justify-center gap-1.5"
            >
              <FileCheck2 className="w-4 h-4" aria-hidden="true" />
              Isi Laporan PM
            </Link>
          </div>

          <button
            type="button"
            onClick={handleFinishVisit}
            disabled={submitting}
            className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-[#00A8E8] text-[#0F1C2E] text-sm font-extrabold hover:bg-[#38BDF8] focus:outline-none focus:ring-2 focus:ring-[#00A8E8]/40 disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
          >
            {submitting ? "Menyimpan..." : "Selesai & Lanjut Kunjungan"}
          </button>
        </div>
      ) : (
        /* STATE 1: STANDBY */
        <form
          onSubmit={handleStartTrip}
          className="bg-white rounded-2xl border border-slate-200 p-4 space-y-4 shadow-sm"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-300 text-[11px] font-bold">
              STANDBY
            </span>
            <button
              type="button"
              onClick={() => setManualMode((v) => !v)}
              className="text-xs font-semibold text-[#0077B6] hover:underline cursor-pointer"
            >
              {manualMode ? "Pilih dari Master Mesin Sewa" : "Ketik Klien Manual"}
            </button>
          </div>

          {!manualMode ? (
            <div className="space-y-2">
              <label htmlFor="field-machine-search" className="block text-xs font-bold text-[#0F1C2E]">
                Pilih Klien &amp; SN Mesin Tujuan
              </label>
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" aria-hidden="true" />
                <input
                  id="field-machine-search"
                  type="text"
                  value={machineSearch}
                  onChange={(e) => setMachineSearch(e.target.value)}
                  placeholder="Cari nama PT / SN / tipe mesin..."
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-300 text-xs bg-white"
                />
              </div>
              <select
                aria-label="Pilih unit mesin tujuan"
                value={selectedMachineId}
                onChange={(e) => setSelectedMachineId(e.target.value)}
                required
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-xs bg-white text-[#0F1C2E] font-semibold cursor-pointer"
              >
                <option value="">-- Pilih Klien &amp; SN Mesin ({machines.length} unit) --</option>
                {filteredMachines.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.client_pt} | SN {m.sn} ({m.machine_type})
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div className="space-y-2.5">
              <div>
                <label htmlFor="manual-client" className="block text-xs font-bold text-[#0F1C2E] mb-1">
                  Nama Klien / PT *
                </label>
                <input
                  id="manual-client"
                  type="text"
                  required
                  value={manualClient}
                  onChange={(e) => setManualClient(e.target.value)}
                  placeholder="Contoh: PT Maju Bersama"
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-xs"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label htmlFor="manual-sn" className="block text-xs font-semibold text-slate-600 mb-1">
                    SN Mesin (Opsional)
                  </label>
                  <input
                    id="manual-sn"
                    type="text"
                    value={manualSn}
                    onChange={(e) => setManualSn(e.target.value)}
                    placeholder="SN mesin"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="manual-type" className="block text-xs font-semibold text-slate-600 mb-1">
                    Tipe Mesin (Opsional)
                  </label>
                  <input
                    id="manual-type"
                    type="text"
                    value={manualMachineType}
                    onChange={(e) => setManualMachineType(e.target.value)}
                    placeholder="Tipe mesin"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="manual-addr" className="block text-xs font-semibold text-slate-600 mb-1">
                  Alamat Tujuan (Opsional)
                </label>
                <input
                  id="manual-addr"
                  type="text"
                  value={manualAddress}
                  onChange={(e) => setManualAddress(e.target.value)}
                  placeholder="Alamat lokasi klien"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                />
              </div>
            </div>
          )}

          <div>
            <label htmlFor="field-visit-type" className="block text-xs font-bold text-[#0F1C2E] mb-1">
              Jenis Kunjungan
            </label>
            <select
              id="field-visit-type"
              value={visitType}
              onChange={(e) => setVisitType(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-xs bg-white font-semibold text-[#0F1C2E] cursor-pointer"
            >
              {VISIT_TYPES.map((vt) => (
                <option key={vt.value} value={vt.value}>
                  {vt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="field-notes" className="block text-xs font-semibold text-slate-600 mb-1">
              Catatan Singkat (Opsional)
            </label>
            <input
              id="field-notes"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Contoh: Bawa sparepart drum unit"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-orange-600 text-white text-sm font-extrabold hover:bg-orange-700 focus:outline-none focus:ring-2 focus:ring-orange-500/40 disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
          >
            <Navigation className="w-5 h-5" aria-hidden="true" />
            {submitting ? "Memulai..." : "Mulai Perjalanan"}
          </button>
        </form>
      )}

      {/* Kartu Timeline Hari Ini */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 shadow-sm">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-[#0F1C2E] flex items-center gap-1.5">
            <Clock className="w-4 h-4 text-[#00A8E8]" aria-hidden="true" />
            Timeline Hari Ini ({getTodayWibIso()})
          </h2>
          <span className="text-[11px] font-semibold text-slate-500">
            {visibleTimeline.length} aktivitas
          </span>
        </div>

        {visibleTimeline.length === 0 ? (
          <p className="text-xs text-slate-500 py-2">
            Belum ada aktivitas perjalanan tercatat hari ini. Mulai perjalanan untuk mencatat rute Anda.
          </p>
        ) : (
          <div className="space-y-2">
            {visibleTimeline.map((log) => (
              <div
                key={log.id}
                className="flex items-start justify-between gap-2 rounded-xl bg-[#F5F7FA] border border-slate-200 px-3 py-2.5 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-bold text-[#0F1C2E]">
                    {EVENT_LABELS[log.event_type] || log.event_type}
                  </div>
                  {log.target_client_name && (
                    <div className="text-slate-600 truncate mt-0.5">
                      {log.target_client_name}
                      {log.target_machine_sn ? ` (SN ${log.target_machine_sn})` : ""}
                    </div>
                  )}
                </div>
                <span className="shrink-0 font-mono text-[11px] font-bold text-slate-600">
                  {formatWibTime(log.recorded_at)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
