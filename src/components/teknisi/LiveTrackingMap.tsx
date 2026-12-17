"use client";

import React, { useEffect, useRef } from "react";
import "leaflet/dist/leaflet.css";
import type L from "leaflet";
import type {
  LiveTechnicianLocation,
  LocationLogItem,
  TrackingStatus,
} from "@/lib/tech-live-tracking";

interface LiveTrackingMapProps {
  locations: LiveTechnicianLocation[];
  selectedUserId: string | null;
  onSelectTechnician?: (userId: string) => void;
  routeLogs?: LocationLogItem[];
  heightClass?: string;
  singleFocusCoord?: { lat: number; lng: number; label?: string; status?: TrackingStatus } | null;
}

const DEFAULT_CENTER: [number, number] = [-6.2088, 106.8456]; // Jakarta
const DEFAULT_ZOOM = 10;

function getStatusColor(status: TrackingStatus): { bg: string; border: string; text: string } {
  if (status === "ON_THE_WAY") {
    return { bg: "#EA580C", border: "#FFF7ED", text: "Perjalanan" };
  }
  if (status === "AT_CLIENT") {
    return { bg: "#059669", border: "#ECFDF5", text: "Di Klien" };
  }
  return { bg: "#64748B", border: "#F8FAFC", text: status === "STANDBY" ? "Standby" : "Offline" };
}

function createPinHtml(initials: string, status: TrackingStatus, isSelected: boolean): string {
  const c = getStatusColor(status);
  const ring = isSelected
    ? "box-shadow: 0 0 0 4px rgba(0,168,232,0.55), 0 4px 10px rgba(15,28,46,0.35); transform: scale(1.15);"
    : "box-shadow: 0 3px 8px rgba(15,28,46,0.35);";
  return `<div style="width:34px;height:34px;border-radius:9999px;background:${c.bg};border:3px solid ${c.border};color:#ffffff;font-weight:800;font-size:11px;display:flex;align-items:center;justify-content:center;font-family:system-ui,sans-serif;${ring}">${initials}</div>`;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "TK";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export function LiveTrackingMap({
  locations,
  selectedUserId,
  onSelectTechnician,
  routeLogs = [],
  heightClass = "h-[460px]",
  singleFocusCoord = null,
}: LiveTrackingMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const leafletRef = useRef<typeof L | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const routeLayerRef = useRef<L.LayerGroup | null>(null);
  const hasFittedOnceRef = useRef(false);

  // Inisialisasi peta Leaflet secara dinamis di client (aman dari SSR)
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

      markersLayerRef.current = Leaflet.layerGroup().addTo(map);
      routeLayerRef.current = Leaflet.layerGroup().addTo(map);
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
        markersLayerRef.current = null;
        routeLayerRef.current = null;
      }
    };
  }, []);

  // Render marker teknisi
  useEffect(() => {
    const map = mapRef.current;
    const Leaflet = leafletRef.current;
    const layer = markersLayerRef.current;
    if (!map || !Leaflet || !layer) return;

    layer.clearLayers();

    if (singleFocusCoord) {
      const icon = Leaflet.divIcon({
        className: "aufa-gps-marker",
        html: createPinHtml("ME", singleFocusCoord.status || "ON_THE_WAY", true),
        iconSize: [34, 34],
        iconAnchor: [17, 17],
      });
      const marker = Leaflet.marker([singleFocusCoord.lat, singleFocusCoord.lng], { icon }).addTo(layer);
      if (singleFocusCoord.label) {
        marker.bindTooltip(singleFocusCoord.label, { direction: "top", offset: [0, -14] });
      }
      map.setView([singleFocusCoord.lat, singleFocusCoord.lng], 15, { animate: true });
      return;
    }

    const validCoords: [number, number][] = [];

    for (const loc of locations) {
      if (loc.latitude == null || loc.longitude == null) continue;
      const isSelected = loc.user_id === selectedUserId;
      const icon = Leaflet.divIcon({
        className: "aufa-gps-marker",
        html: createPinHtml(getInitials(loc.technician_name), loc.effective_status, isSelected),
        iconSize: [34, 34],
        iconAnchor: [17, 17],
      });

      const marker = Leaflet.marker([loc.latitude, loc.longitude], {
        icon,
        zIndexOffset: isSelected ? 1000 : loc.effective_status === "ON_THE_WAY" ? 500 : 100,
      }).addTo(layer);

      const tooltipLines = [
        `<strong>${loc.technician_name}</strong> (${loc.branch})`,
        loc.target_client_name ? `Tujuan: ${loc.target_client_name}` : getStatusColor(loc.effective_status).text,
      ];
      marker.bindTooltip(tooltipLines.join("<br/>"), { direction: "top", offset: [0, -14] });

      if (onSelectTechnician) {
        marker.on("click", () => onSelectTechnician(loc.user_id));
      }

      validCoords.push([loc.latitude, loc.longitude]);
    }

    if (!hasFittedOnceRef.current && validCoords.length > 0) {
      hasFittedOnceRef.current = true;
      if (validCoords.length === 1) {
        map.setView(validCoords[0], 14);
      } else {
        map.fitBounds(Leaflet.latLngBounds(validCoords), { padding: [40, 40], maxZoom: 14 });
      }
    }
  }, [locations, selectedUserId, onSelectTechnician, singleFocusCoord]);

  // FlyTo saat teknisi dipilih
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !selectedUserId || singleFocusCoord) return;
    const target = locations.find((l) => l.user_id === selectedUserId);
    if (target && target.latitude != null && target.longitude != null) {
      map.flyTo([target.latitude, target.longitude], 15, { duration: 0.7 });
    }
  }, [selectedUserId, locations, singleFocusCoord]);

  // Render polyline rute harian
  useEffect(() => {
    const map = mapRef.current;
    const Leaflet = leafletRef.current;
    const layer = routeLayerRef.current;
    if (!map || !Leaflet || !layer) return;

    layer.clearLayers();
    if (!routeLogs || routeLogs.length === 0) return;

    const coords: [number, number][] = routeLogs
      .filter((l) => l.latitude != null && l.longitude != null)
      .map((l) => [Number(l.latitude), Number(l.longitude)]);

    if (coords.length >= 2) {
      const polyline = Leaflet.polyline(coords, {
        color: "#00A8E8",
        weight: 4,
        opacity: 0.88,
      }).addTo(layer);

      map.fitBounds(polyline.getBounds(), { padding: [44, 44], maxZoom: 15 });
    } else if (coords.length === 1) {
      map.flyTo(coords[0], 15, { duration: 0.6 });
    }

    // Tandai titik event penting (START_TRIP, ARRIVED, FINISH_VISIT)
    for (const log of routeLogs) {
      if (log.event_type === "PING") continue;
      const color =
        log.event_type === "START_TRIP"
          ? "#EA580C"
          : log.event_type === "ARRIVED"
            ? "#059669"
            : "#0F1C2E";
      Leaflet.circleMarker([log.latitude, log.longitude], {
        radius: 6,
        fillColor: color,
        color: "#ffffff",
        weight: 2,
        fillOpacity: 1,
      })
        .bindTooltip(
          `${log.event_type}${log.target_client_name ? ` - ${log.target_client_name}` : ""}`,
          { direction: "top" }
        )
        .addTo(layer);
    }
  }, [routeLogs]);

  return (
    <div
      ref={containerRef}
      className={`w-full ${heightClass} rounded-xl overflow-hidden border border-slate-200 z-0`}
      aria-label="Peta Live GPS Tracking Teknisi"
    />
  );
}
