"use client";

import React, { useEffect, useRef, useState } from "react";
import "leaflet/dist/leaflet.css";
import type L from "leaflet";
import { Pause, Play, RotateCcw } from "lucide-react";
import {
  formatDurationMinutes,
  formatWibShort,
  formatWibTime,
  type DailyTimelineSummary,
} from "@/lib/tech-live-tracking";

interface TimelineRouteMapProps {
  timeline: DailyTimelineSummary;
  selectedStopId: string | null;
  selectedTripId: string | null;
  onSelectStop?: (stopId: string) => void;
  heightClass?: string;
}

const DEFAULT_CENTER: [number, number] = [-6.2088, 106.8456];
const DEFAULT_ZOOM = 11;

function createNumberedPinHtml(num: number, isSelected: boolean): string {
  const ring = isSelected
    ? "box-shadow: 0 0 0 4px rgba(0,168,232,0.6), 0 4px 12px rgba(15,28,46,0.4); transform: scale(1.18);"
    : "box-shadow: 0 3px 8px rgba(15,28,46,0.35);";
  const bg = isSelected ? "#0F1C2E" : "#059669";
  return `<div style="width:32px;height:32px;border-radius:9999px;background:${bg};border:3px solid #ffffff;color:#ffffff;font-weight:800;font-size:12px;display:flex;align-items:center;justify-content:center;font-family:system-ui,sans-serif;${ring}">${num}</div>`;
}

function createEndpointPinHtml(label: "S" | "F"): string {
  const bg = label === "S" ? "#EA580C" : "#0F1C2E";
  return `<div style="width:24px;height:24px;border-radius:9999px;background:${bg};border:2px solid #ffffff;color:#ffffff;font-weight:800;font-size:10px;display:flex;align-items:center;justify-content:center;font-family:system-ui,sans-serif;box-shadow:0 2px 6px rgba(15,28,46,0.35);">${label}</div>`;
}

function createPlaybackPinHtml(): string {
  return `<div style="width:28px;height:28px;border-radius:9999px;background:#00A8E8;border:3px solid #0F1C2E;color:#ffffff;font-weight:800;font-size:10px;display:flex;align-items:center;justify-content:center;box-shadow:0 0 0 5px rgba(0,168,232,0.35),0 3px 10px rgba(15,28,46,0.45);">&#9654;</div>`;
}

export function TimelineRouteMap({
  timeline,
  selectedStopId,
  selectedTripId,
  onSelectStop,
  heightClass = "h-[460px]",
}: TimelineRouteMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const leafletRef = useRef<typeof L | null>(null);
  const baseLayerRef = useRef<L.LayerGroup | null>(null);
  const highlightLayerRef = useRef<L.LayerGroup | null>(null);
  const playbackLayerRef = useRef<L.LayerGroup | null>(null);
  const stopMarkersRef = useRef<Map<string, L.Marker>>(new Map());

  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<1 | 2 | 5>(1);
  const [playIndex, setPlayIndex] = useState(0);

  const points = timeline.all_points;
  const maxIndex = Math.max(0, points.length - 1);

  // Reset playback saat data tanggal/teknisi berubah
  useEffect(() => {
    setPlaying(false);
    setPlayIndex(0);
  }, [timeline]);

  // Inisialisasi Leaflet dinamis di client
  useEffect(() => {
    let cancelled = false;
    async function initMap() {
      if (!containerRef.current || mapRef.current) return;
      const leafletMod = await import("leaflet");
      const Leaflet = (leafletMod.default || leafletMod) as typeof L;
      if (cancelled || !containerRef.current) return;

      leafletRef.current = Leaflet;
      const map = Leaflet.map(containerRef.current, {
        center: DEFAULT_CENTER,
        zoom: DEFAULT_ZOOM,
        zoomControl: true,
      });

      Leaflet.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: "&copy; OpenStreetMap contributors",
        maxZoom: 19,
      }).addTo(map);

      baseLayerRef.current = Leaflet.layerGroup().addTo(map);
      highlightLayerRef.current = Leaflet.layerGroup().addTo(map);
      playbackLayerRef.current = Leaflet.layerGroup().addTo(map);
      mapRef.current = map;

      setTimeout(() => {
        map.invalidateSize();
      }, 150);
    }

    initMap();

    return () => {
      cancelled = true;
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
        baseLayerRef.current = null;
        highlightLayerRef.current = null;
        playbackLayerRef.current = null;
        stopMarkersRef.current.clear();
      }
    };
  }, []);

  // Render jalur penuh + pin bernomor + Start/Finish
  useEffect(() => {
    const map = mapRef.current;
    const Leaflet = leafletRef.current;
    const baseLayer = baseLayerRef.current;
    if (!map || !Leaflet || !baseLayer) return;

    baseLayer.clearLayers();
    stopMarkersRef.current.clear();

    const coords: [number, number][] = points.map((p) => [p.lat, p.lng]);

    if (coords.length >= 2) {
      const mainPoly = Leaflet.polyline(coords, {
        color: "#2563EB",
        weight: 4,
        opacity: 0.78,
      }).addTo(baseLayer);

      // Pin Start & Finish
      const startPt = points[0];
      const endPt = points[points.length - 1];
      Leaflet.marker([startPt.lat, startPt.lng], {
        icon: Leaflet.divIcon({
          className: "aufa-timeline-endpoint",
          html: createEndpointPinHtml("S"),
          iconSize: [24, 24],
          iconAnchor: [12, 12],
        }),
        zIndexOffset: 200,
      })
        .bindTooltip(`Mulai: ${formatWibTime(startPt.recorded_at)}`, { direction: "top" })
        .addTo(baseLayer);

      if (coords.length > 1) {
        Leaflet.marker([endPt.lat, endPt.lng], {
          icon: Leaflet.divIcon({
            className: "aufa-timeline-endpoint",
            html: createEndpointPinHtml("F"),
            iconSize: [24, 24],
            iconAnchor: [12, 12],
          }),
          zIndexOffset: 200,
        })
          .bindTooltip(`Selesai: ${formatWibTime(endPt.recorded_at)}`, { direction: "top" })
          .addTo(baseLayer);
      }

      map.fitBounds(mainPoly.getBounds(), { padding: [46, 46], maxZoom: 15 });
    } else if (coords.length === 1) {
      map.setView(coords[0], 15);
    }

    // Pin bernomor untuk setiap Stop / Lokasi Kunjungan
    for (const stop of timeline.stops) {
      const isSelected = stop.id === selectedStopId;
      const icon = Leaflet.divIcon({
        className: "aufa-timeline-stop",
        html: createNumberedPinHtml(stop.index, isSelected),
        iconSize: [32, 32],
        iconAnchor: [16, 16],
      });

      const marker = Leaflet.marker([stop.lat, stop.lng], {
        icon,
        zIndexOffset: isSelected ? 1200 : 600,
      }).addTo(baseLayer);

      const timeRange = stop.departed_at
        ? `${formatWibShort(stop.arrived_at)} - ${formatWibShort(stop.departed_at)} WIB`
        : `${formatWibTime(stop.arrived_at)}`;
      const popupHtml = `
        <div style="font-family:system-ui,sans-serif;font-size:12px;line-height:1.4;min-width:170px;">
          <div style="font-weight:800;color:#0F1C2E;">#${stop.index} ${stop.place_name}</div>
          ${stop.sn ? `<div style="font-family:monospace;font-size:11px;color:#475569;margin-top:2px;">SN: ${stop.sn}</div>` : ""}
          <div style="color:#0369A1;font-weight:600;margin-top:4px;">${timeRange}</div>
          <div style="color:#059669;font-weight:700;font-size:11px;">Durasi: ${formatDurationMinutes(stop.duration_minutes)}</div>
        </div>
      `;
      marker.bindPopup(popupHtml);
      if (onSelectStop) {
        marker.on("click", () => onSelectStop(stop.id));
      }
      stopMarkersRef.current.set(stop.id, marker);
    }
  }, [timeline, points, selectedStopId, onSelectStop]);

  // FlyTo + buka popup saat kartu Lokasi (Stop) diklik
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !selectedStopId) return;
    const stop = timeline.stops.find((s) => s.id === selectedStopId);
    if (!stop) return;
    map.flyTo([stop.lat, stop.lng], 16, { duration: 0.65 });
    const marker = stopMarkersRef.current.get(stop.id);
    if (marker) {
      setTimeout(() => marker.openPopup(), 250);
    }
  }, [selectedStopId, timeline.stops]);

  // Highlight tebal + fitBounds saat segmen Perjalanan (Trip) diklik
  useEffect(() => {
    const map = mapRef.current;
    const Leaflet = leafletRef.current;
    const hLayer = highlightLayerRef.current;
    if (!map || !Leaflet || !hLayer) return;

    hLayer.clearLayers();
    if (!selectedTripId) return;
    const trip = timeline.trips.find((t) => t.id === selectedTripId);
    if (!trip || trip.coords.length < 2) return;

    // Halo navy di bawah garis cyan terang
    Leaflet.polyline(trip.coords, {
      color: "#0F1C2E",
      weight: 9,
      opacity: 0.45,
    }).addTo(hLayer);

    const activeLine = Leaflet.polyline(trip.coords, {
      color: "#00A8E8",
      weight: 6,
      opacity: 1,
    }).addTo(hLayer);

    map.fitBounds(activeLine.getBounds(), { padding: [52, 52], maxZoom: 16 });
  }, [selectedTripId, timeline.trips]);

  // Timer playback 100% client-side
  useEffect(() => {
    if (!playing || points.length < 2) return;
    const delayMs = speed === 5 ? 160 : speed === 2 ? 400 : 800;
    const timer = setInterval(() => {
      setPlayIndex((prev) => {
        if (prev >= points.length - 1) {
          setPlaying(false);
          return points.length - 1;
        }
        return prev + 1;
      });
    }, delayMs);
    return () => clearInterval(timer);
  }, [playing, speed, points.length]);

  // Render marker playback bergerak di atas rute
  useEffect(() => {
    const map = mapRef.current;
    const Leaflet = leafletRef.current;
    const pLayer = playbackLayerRef.current;
    if (!map || !Leaflet || !pLayer) return;

    pLayer.clearLayers();
    if (points.length === 0) return;

    const pt = points[Math.min(playIndex, points.length - 1)];
    if (!pt) return;

    // Hanya tampilkan marker playback saat user sudah memutar / menggeser slider
    if (playing || playIndex > 0) {
      const marker = Leaflet.marker([pt.lat, pt.lng], {
        icon: Leaflet.divIcon({
          className: "aufa-timeline-playback",
          html: createPlaybackPinHtml(),
          iconSize: [28, 28],
          iconAnchor: [14, 14],
        }),
        zIndexOffset: 1500,
      }).addTo(pLayer);

      marker.bindTooltip(
        `${formatWibTime(pt.recorded_at)} | ${pt.label}${pt.speed_kmh ? ` (${pt.speed_kmh.toFixed(0)} km/j)` : ""}`,
        { direction: "top", offset: [0, -14] }
      );

      if (playing) {
        map.panTo([pt.lat, pt.lng], { animate: true, duration: 0.35 });
      }
    }
  }, [playIndex, playing, points]);

  const currentPt = points[Math.min(playIndex, maxIndex)] || null;

  return (
    <div className="space-y-2.5">
      <div
        ref={containerRef}
        className={`w-full ${heightClass} rounded-xl overflow-hidden border border-slate-200 z-0`}
        aria-label="Peta Linimasa Rute Teknisi"
      />

      {/* Bar Kontrol Playback Rute */}
      {points.length >= 2 && (
        <div className="rounded-xl border border-slate-200 bg-[#F5F7FA] px-3.5 py-2.5 flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                if (!playing && playIndex >= maxIndex) {
                  setPlayIndex(0);
                }
                setPlaying((p) => !p);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0F1C2E] text-white text-xs font-bold hover:bg-[#192F4D] cursor-pointer"
            >
              {playing ? (
                <>
                  <Pause className="w-3.5 h-3.5" aria-hidden="true" /> Jeda
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5" aria-hidden="true" /> Putar Rute
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                setPlaying(false);
                setPlayIndex(0);
              }}
              aria-label="Ulangi dari awal"
              title="Ulangi dari awal"
              className="p-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          <div className="flex items-center gap-1">
            {([1, 2, 5] as const).map((sp) => (
              <button
                key={sp}
                type="button"
                onClick={() => setSpeed(sp)}
                className={`px-2 py-1 rounded-md text-[11px] font-bold cursor-pointer ${
                  speed === sp
                    ? "bg-[#00A8E8] text-[#0F1C2E]"
                    : "bg-white border border-slate-300 text-slate-600 hover:bg-slate-100"
                }`}
              >
                {sp}x
              </button>
            ))}
          </div>

          <div className="flex-1 min-w-[160px] flex items-center gap-2.5">
            <input
              type="range"
              min={0}
              max={maxIndex}
              value={playIndex}
              onChange={(e) => {
                setPlaying(false);
                setPlayIndex(Number(e.target.value));
              }}
              aria-label="Slider waktu playback rute"
              className="w-full accent-[#00A8E8] cursor-pointer"
            />
            <div className="text-[11px] font-mono font-bold text-[#0F1C2E] whitespace-nowrap shrink-0">
              {currentPt ? formatWibShort(currentPt.recorded_at) : "--:--"} WIB
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
