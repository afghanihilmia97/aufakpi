"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Navigation,
  RefreshCw,
  FileSpreadsheet,
  Search,
  MapPin,
  Phone,
  Route,
  X,
  Clock,
  AlertTriangle,
  ShieldAlert,
  Gauge,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { LiveTrackingMap } from "@/components/teknisi/LiveTrackingMap";
import { TechnicianTimelineView } from "@/components/teknisi/TechnicianTimelineView";
import {
  formatRelativeTime,
  formatWibTime,
  getTodayWibIso,
  toWaNumber,
  type LiveTechnicianLocation,
  type LocationLogItem,
  type TrackingStatus,
} from "@/lib/tech-live-tracking";

const STATUS_META: Record<
  TrackingStatus,
  { label: string; badgeCls: string; dotCls: string }
> = {
  ON_THE_WAY: {
    label: "Sedang Perjalanan",
    badgeCls: "bg-orange-100 text-orange-900 border-orange-300",
    dotCls: "bg-orange-500",
  },
  AT_CLIENT: {
    label: "Di Lokasi Klien",
    badgeCls: "bg-emerald-100 text-emerald-900 border-emerald-300",
    dotCls: "bg-emerald-500",
  },
  STANDBY: {
    label: "Standby",
    badgeCls: "bg-slate-100 text-slate-700 border-slate-300",
    dotCls: "bg-slate-400",
  },
  OFFLINE: {
    label: "Offline",
    badgeCls: "bg-slate-200 text-slate-700 border-slate-300",
    dotCls: "bg-slate-400",
  },
};

const EVENT_LABEL: Record<string, string> = {
  START_TRIP: "Mulai Perjalanan",
  ARRIVED: "Tiba di Lokasi Klien",
  FINISH_VISIT: "Selesai Kunjungan",
  STANDBY: "Kembali Standby",
  PING: "Update Posisi GPS",
};

export default function LiveTrackingMonitoringPage() {
  const [branches, setBranches] = useState<string[]>([]);
  const [locations, setLocations] = useState<LiveTechnicianLocation[]>([]);
  const [branchFilter, setBranchFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState<"ALL" | TrackingStatus>("ALL");
  const [searchQuery, setSearchQuery] = useState("");

  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<"live" | "timeline">("live");
  const [routeDate, setRouteDate] = useState<string>(() => getTodayWibIso());
  const [routeLogs, setRouteLogs] = useState<LocationLogItem[]>([]);
  const [showRoutePanel, setShowRoutePanel] = useState(false);
  const [loadingRoute, setLoadingRoute] = useState(false);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [forbidden, setForbidden] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  const loadLocations = useCallback(async (silent = false) => {
    if (silent) setRefreshing(true);
    else setLoading(true);
    setErrorMsg("");
    try {
      const qs = branchFilter !== "ALL" ? `?branch=${encodeURIComponent(branchFilter)}` : "";
      const res = await fetch(`/api/teknisi/live-tracking${qs}`);
      const json = await res.json();
      if (res.status === 403) {
        setForbidden(true);
        setErrorMsg(json.error || "Akses ditolak.");
        return;
      }
      if (!res.ok) {
        setErrorMsg(json.error || "Gagal memuat lokasi teknisi.");
        return;
      }
      setBranches(json.branches || []);
      setLocations(json.locations || []);
    } catch {
      setErrorMsg("Koneksi terganggu saat memuat data Live GPS.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [branchFilter]);

  useEffect(() => {
    loadLocations(false);
  }, [loadLocations]);

  // Supabase Realtime subscription (debounced) + fallback polling 60 detik hanya saat Mode Peta Live & tab aktif
  useEffect(() => {
    if (viewMode !== "live") return;
    const supabase = createClient();
    let rtDebounce: ReturnType<typeof setTimeout> | null = null;
    const channel = supabase
      .channel("tech-live-locations-monitor")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "tech_live_locations" },
        () => {
          if (typeof document !== "undefined" && document.visibilityState !== "visible") return;
          if (rtDebounce) clearTimeout(rtDebounce);
          rtDebounce = setTimeout(() => {
            loadLocations(true);
          }, 1500);
        }
      )
      .subscribe();

    const interval = setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState !== "visible") return;
      loadLocations(true);
    }, 60000);

    return () => {
      if (rtDebounce) clearTimeout(rtDebounce);
      clearInterval(interval);
      supabase.removeChannel(channel);
    };
  }, [loadLocations, viewMode]);

  const loadRouteHistory = useCallback(async (userId: string, dateIso: string) => {
    setLoadingRoute(true);
    setErrorMsg("");
    try {
      const qs = new URLSearchParams({ user_id: userId, date: dateIso });
      const res = await fetch(`/api/teknisi/live-tracking/history?${qs.toString()}`);
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error || "Gagal memuat riwayat rute harian.");
        setRouteLogs([]);
      } else {
        setRouteLogs(json.logs || []);
        setShowRoutePanel(true);
      }
    } catch {
      setErrorMsg("Koneksi terganggu saat memuat riwayat rute.");
    } finally {
      setLoadingRoute(false);
    }
  }, []);

  const filteredLocations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return locations.filter((loc) => {
      if (statusFilter !== "ALL" && loc.effective_status !== statusFilter) return false;
      if (q) {
        const hay = `${loc.technician_name} ${loc.branch} ${loc.target_client_name || ""} ${loc.target_machine_sn || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [locations, statusFilter, searchQuery]);

  const kpi = useMemo(() => {
    let onTheWay = 0;
    let atClient = 0;
    let standbyOffline = 0;
    let activeTotal = 0;

    for (const loc of locations) {
      if (loc.effective_status === "ON_THE_WAY") {
        onTheWay += 1;
        activeTotal += 1;
      } else if (loc.effective_status === "AT_CLIENT") {
        atClient += 1;
        activeTotal += 1;
      } else {
        standbyOffline += 1;
        if (loc.effective_status === "STANDBY") activeTotal += 1;
      }
    }
    return { activeTotal, onTheWay, atClient, standbyOffline };
  }, [locations]);

  const selectedTech = useMemo(
    () => locations.find((l) => l.user_id === selectedUserId) || null,
    [locations, selectedUserId]
  );

  // Export Rute / Status Harian ke Excel (exceljs)
  async function handleExportExcel() {
    setExporting(true);
    setErrorMsg("");
    try {
      const ExcelJS = (await import("exceljs")).default;
      const wb = new ExcelJS.Workbook();
      wb.creator = "PT Aufa Jaya Indonesia";
      wb.created = new Date();

      const hasRoute = showRoutePanel && selectedTech && routeLogs.length > 0;
      const ws = wb.addWorksheet(hasRoute ? "Rute Harian Teknisi" : "Status Live Teknisi");

      if (hasRoute && selectedTech) {
        ws.mergeCells("A1:I1");
        const titleCell = ws.getCell("A1");
        titleCell.value = `PT AUFA JAYA INDONESIA - RIWAYAT RUTE HARIAN TEKNISI (${selectedTech.technician_name.toUpperCase()})`;
        titleCell.font = { name: "Calibri", size: 13, bold: true, color: { argb: "FFFFFFFF" } };
        titleCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F1C2E" } };
        titleCell.alignment = { horizontal: "center", vertical: "middle" };
        ws.getRow(1).height = 26;

        ws.mergeCells("A2:I2");
        ws.getCell("A2").value = `Cabang: ${selectedTech.branch} | Tanggal: ${routeDate} | Total Titik Log: ${routeLogs.length}`;
        ws.getCell("A2").alignment = { horizontal: "center", vertical: "middle" };

        ws.addRow([]);
        const header = ws.addRow([
          "No",
          "Waktu (WIB)",
          "Event",
          "Status",
          "Klien Tujuan",
          "SN Mesin",
          "Kecepatan (km/j)",
          "Latitude",
          "Longitude",
        ]);
        header.eachCell((c) => {
          c.font = { bold: true, color: { argb: "FFFFFFFF" } };
          c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F1C2E" } };
          c.alignment = { horizontal: "center", vertical: "middle" };
        });

        routeLogs.forEach((l, idx) => {
          ws.addRow([
            idx + 1,
            formatWibTime(l.recorded_at),
            EVENT_LABEL[l.event_type] || l.event_type,
            l.status,
            l.target_client_name || "-",
            l.target_machine_sn || "-",
            l.speed_kmh != null ? Number(l.speed_kmh.toFixed(1)) : 0,
            l.latitude,
            l.longitude,
          ]);
        });
        ws.columns.forEach((col, i) => {
          col.width = [6, 14, 22, 14, 28, 16, 16, 14, 14][i] || 15;
        });
      } else {
        ws.mergeCells("A1:I1");
        const titleCell = ws.getCell("A1");
        titleCell.value = "PT AUFA JAYA INDONESIA - LIVE GPS TRACKING TEKNISI";
        titleCell.font = { name: "Calibri", size: 13, bold: true, color: { argb: "FFFFFFFF" } };
        titleCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F1C2E" } };
        titleCell.alignment = { horizontal: "center", vertical: "middle" };
        ws.getRow(1).height = 26;

        ws.addRow([]);
        const header = ws.addRow([
          "No",
          "Nama Teknisi",
          "Cabang",
          "Status",
          "Klien Tujuan",
          "SN Mesin",
          "Kecepatan (km/j)",
          "Update Terakhir (WIB)",
          "Koordinat",
        ]);
        header.eachCell((c) => {
          c.font = { bold: true, color: { argb: "FFFFFFFF" } };
          c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F1C2E" } };
          c.alignment = { horizontal: "center", vertical: "middle" };
        });

        filteredLocations.forEach((loc, idx) => {
          ws.addRow([
            idx + 1,
            loc.technician_name,
            loc.branch,
            STATUS_META[loc.effective_status].label,
            loc.target_client_name || "-",
            loc.target_machine_sn || "-",
            loc.speed_kmh != null ? Number(loc.speed_kmh.toFixed(1)) : 0,
            formatWibTime(loc.last_ping_at),
            loc.latitude != null && loc.longitude != null
              ? `${loc.latitude.toFixed(5)}, ${loc.longitude.toFixed(5)}`
              : "-",
          ]);
        });
        ws.columns.forEach((col, i) => {
          col.width = [6, 24, 15, 18, 28, 16, 16, 18, 24][i] || 16;
        });
      }

      const out = await wb.xlsx.writeBuffer();
      const blob = new Blob([out], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      const slug = hasRoute && selectedTech
        ? `Rute-${selectedTech.technician_name.replace(/[^a-zA-Z0-9]+/g, "-")}-${routeDate}`
        : `Live-GPS-Teknisi-${getTodayWibIso()}`;
      a.download = `${slug}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      setErrorMsg("Gagal mengekspor data rute ke Excel.");
    } finally {
      setExporting(false);
    }
  }

  if (forbidden) {
    return (
      <div className="bg-white rounded-2xl border border-rose-200 p-8 text-center max-w-lg mx-auto my-10 space-y-3">
        <ShieldAlert className="w-10 h-10 text-rose-600 mx-auto" aria-hidden="true" />
        <h1 className="text-lg font-bold text-[#0F1C2E]">Akses Dibatasi</h1>
        <p className="text-xs text-slate-600">{errorMsg}</p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold text-[#0F1C2E] flex items-center gap-2">
              <Navigation className="w-6 h-6 text-[#00A8E8]" aria-hidden="true" />
              Live GPS Tracking Teknisi
            </h1>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-900 border border-emerald-300 text-xs font-bold">
              <span className="w-2 h-2 rounded-full bg-emerald-600 animate-pulse" aria-hidden="true" />
              Live Tracking
            </span>
          </div>
          <p className="text-sm text-slate-600 mt-0.5">
            Pantau pergerakan teknisi lapangan secara real-time, status perjalanan, dan riwayat rute kunjungan harian.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportExcel}
            disabled={exporting || locations.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 disabled:opacity-50 cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
            {exporting ? "Menyiapkan..." : "Export Rute Excel"}
          </button>
          <button
            type="button"
            onClick={() => loadLocations(true)}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[#0F1C2E] text-white text-xs font-semibold hover:bg-[#192F4D] focus:outline-none focus:ring-2 focus:ring-[#00A8E8]/40 disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`} aria-hidden="true" />
            Refresh Lokasi
          </button>
        </div>
      </div>

      {/* Switch Mode: Peta Live vs Linimasa Teknisi (Google Maps Style) */}
      <div className="inline-flex items-center gap-1 p-1 rounded-2xl bg-slate-200/80 border border-slate-200">
        <button
          type="button"
          onClick={() => setViewMode("live")}
          className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
            viewMode === "live"
              ? "bg-[#0F1C2E] text-white shadow-xs"
              : "text-slate-700 hover:text-[#0F1C2E]"
          }`}
        >
          <Navigation className="w-3.5 h-3.5" aria-hidden="true" />
          Peta Live
        </button>
        <button
          type="button"
          onClick={() => setViewMode("timeline")}
          className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
            viewMode === "timeline"
              ? "bg-[#0F1C2E] text-white shadow-xs"
              : "text-slate-700 hover:text-[#0F1C2E]"
          }`}
        >
          <Route className="w-3.5 h-3.5" aria-hidden="true" />
          Linimasa Teknisi (Google Maps Style)
        </button>
      </div>

      {viewMode === "timeline" ? (
        <TechnicianTimelineView
          technicians={locations}
          branches={branches}
          initialUserId={selectedUserId}
          initialDate={routeDate}
        />
      ) : (
        <>
          {/* 4 KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <div className="text-xs font-semibold text-slate-500">Total Teknisi Aktif</div>
          <div className="text-2xl font-extrabold text-[#0F1C2E] mt-1 tabular-nums">
            {kpi.activeTotal.toLocaleString("id-ID")}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            Dari {locations.length.toLocaleString("id-ID")} teknisi terpantau
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-orange-200 p-4">
          <div className="text-xs font-semibold text-orange-800">Sedang Perjalanan</div>
          <div className="text-2xl font-extrabold text-orange-600 mt-1 tabular-nums">
            {kpi.onTheWay.toLocaleString("id-ID")}
          </div>
          <div className="text-[11px] text-orange-700/80 mt-0.5">Menuju lokasi klien</div>
        </div>

        <div className="bg-white rounded-2xl border border-emerald-200 p-4">
          <div className="text-xs font-semibold text-emerald-800">Di Lokasi Klien</div>
          <div className="text-2xl font-extrabold text-emerald-700 mt-1 tabular-nums">
            {kpi.atClient.toLocaleString("id-ID")}
          </div>
          <div className="text-[11px] text-emerald-700/80 mt-0.5">Sedang pengerjaan / check-in</div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <div className="text-xs font-semibold text-slate-600">Standby / Offline</div>
          <div className="text-2xl font-extrabold text-slate-700 mt-1 tabular-nums">
            {kpi.standbyOffline.toLocaleString("id-ID")}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">Siap tugas atau belum aktif</div>
        </div>
      </div>

      {errorMsg && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-800 flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
            {errorMsg}
          </span>
          <button
            type="button"
            onClick={() => loadLocations(false)}
            className="px-2.5 py-1 rounded-lg bg-rose-100 text-rose-900 hover:bg-rose-200 font-semibold cursor-pointer"
          >
            Coba Lagi
          </button>
        </div>
      )}

      {/* Split 2 Kolom: Kiri 35% (Daftar Teknisi) | Kanan 65% (Peta + Detail + Rute) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Kolom Kiri (35% -> 4/12 cols) */}
        <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[680px]">
          <div className="p-3.5 border-b border-slate-200 space-y-2.5 bg-[#F5F7FA]">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" aria-hidden="true" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari nama teknisi, cabang, klien, atau SN..."
                className="w-full pl-8 pr-8 py-2 rounded-xl border border-slate-300 text-xs bg-white text-[#0F1C2E]"
              />
              {searchQuery && (
                <button
                  type="button"
                  aria-label="Hapus pencarian"
                  onClick={() => setSearchQuery("")}
                  className="absolute right-2 top-2 p-0.5 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <select
                aria-label="Filter cabang"
                value={branchFilter}
                onChange={(e) => setBranchFilter(e.target.value)}
                disabled={branches.length <= 1}
                className="w-full px-2.5 py-1.5 rounded-xl border border-slate-300 text-xs bg-white text-[#0F1C2E] font-semibold cursor-pointer"
              >
                {branches.length > 1 && <option value="ALL">Semua Cabang ({branches.length})</option>}
                {branches.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter status teknisi"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as "ALL" | TrackingStatus)}
                className="w-full px-2.5 py-1.5 rounded-xl border border-slate-300 text-xs bg-white text-[#0F1C2E] font-semibold cursor-pointer"
              >
                <option value="ALL">Semua Status</option>
                <option value="ON_THE_WAY">Sedang Perjalanan</option>
                <option value="AT_CLIENT">Di Lokasi Klien</option>
                <option value="STANDBY">Standby</option>
                <option value="OFFLINE">Offline</option>
              </select>
            </div>
          </div>

          <div className="overflow-y-auto divide-y divide-slate-100 flex-1">
            {loading ? (
              <div className="p-6 text-center text-xs text-slate-500">
                Memuat daftar posisi teknisi...
              </div>
            ) : filteredLocations.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                Tidak ada teknisi yang cocok dengan filter saat ini.
              </div>
            ) : (
              filteredLocations.map((loc) => {
                const meta = STATUS_META[loc.effective_status];
                const isSelected = loc.user_id === selectedUserId;
                return (
                  <button
                    key={loc.user_id}
                    type="button"
                    onClick={() => {
                      setSelectedUserId(loc.user_id);
                      setShowRoutePanel(false);
                      setRouteLogs([]);
                    }}
                    className={`w-full text-left p-3.5 transition hover:bg-sky-50/70 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-[#00A8E8] cursor-pointer ${
                      isSelected ? "bg-sky-50 border-l-4 border-l-[#00A8E8]" : ""
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-bold text-xs text-[#0F1C2E] truncate">
                          {loc.technician_name}
                        </div>
                        <div className="text-[11px] text-slate-500">{loc.branch}</div>
                      </div>
                      <span
                        className={`shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-bold ${meta.badgeCls}`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${meta.dotCls}`} aria-hidden="true" />
                        {meta.label}
                      </span>
                    </div>

                    {loc.target_client_name && (
                      <div className="mt-1.5 text-[11px] text-slate-700 truncate flex items-center gap-1">
                        <MapPin className="w-3 h-3 text-[#00A8E8] shrink-0" aria-hidden="true" />
                        <span className="truncate font-semibold">{loc.target_client_name}</span>
                        {loc.visit_type && (
                          <span className="px-1.5 py-0.2 rounded bg-slate-100 text-[10px] font-bold text-slate-700 shrink-0">
                            {loc.visit_type}
                          </span>
                        )}
                      </div>
                    )}

                    <div className="mt-1.5 flex items-center justify-between text-[10px] text-slate-500">
                      <span className="flex items-center gap-1">
                        <Clock className="w-3 h-3" aria-hidden="true" />
                        {formatRelativeTime(loc.last_ping_at)}
                      </span>
                      {loc.effective_status === "ON_THE_WAY" && loc.speed_kmh != null && (
                        <span className="font-semibold text-orange-700 tabular-nums">
                          {Math.round(loc.speed_kmh)} km/j
                        </span>
                      )}
                      {loc.is_stale && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 font-bold">
                          Sinyal &gt; 30 mnt lalu
                        </span>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Kolom Kanan (65% -> 8/12 cols) */}
        <div className="lg:col-span-8 space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-3 shadow-sm">
            <LiveTrackingMap
              locations={filteredLocations}
              selectedUserId={selectedUserId}
              onSelectTechnician={(uid) => {
                setSelectedUserId(uid);
                setShowRoutePanel(false);
                setRouteLogs([]);
              }}
              routeLogs={showRoutePanel ? routeLogs : []}
              heightClass="h-[460px]"
            />
          </div>

          {/* Floating Detail Card Teknisi Terpilih */}
          {selectedTech && (
            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-extrabold text-[#0F1C2E]">
                      {selectedTech.technician_name}
                    </h2>
                    <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[11px] font-bold">
                      Cabang {selectedTech.branch}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] font-bold ${STATUS_META[selectedTech.effective_status].badgeCls}`}
                    >
                      {STATUS_META[selectedTech.effective_status].label}
                    </span>
                    {selectedTech.is_stale && (
                      <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[11px] font-bold">
                        Sinyal &gt; 30 mnt lalu
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-slate-600 mt-1 flex flex-wrap items-center gap-x-4 gap-y-1">
                    <span className="inline-flex items-center gap-1">
                      <Gauge className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                      Kecepatan: <strong>{Math.round(selectedTech.speed_kmh || 0)} km/j</strong>
                    </span>
                    <span>
                      Akurasi GPS:{" "}
                      <strong>
                        {selectedTech.accuracy_meters != null
                          ? `±${Math.round(selectedTech.accuracy_meters)} m`
                          : "-"}
                      </strong>
                    </span>
                    <span>
                      Update: <strong>{formatWibTime(selectedTech.last_ping_at)}</strong> (
                      {formatRelativeTime(selectedTech.last_ping_at)})
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {toWaNumber(selectedTech.phone) ? (
                    <a
                      href={`https://wa.me/${toWaNumber(selectedTech.phone)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
                    >
                      <Phone className="w-3.5 h-3.5" aria-hidden="true" /> Hubungi WA
                    </a>
                  ) : (
                    <span className="px-3 py-2 rounded-xl bg-slate-100 text-slate-500 text-xs font-semibold">
                      No WA belum diisi
                    </span>
                  )}

                  <button
                    type="button"
                    onClick={() => setViewMode("timeline")}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#00A8E8] text-[#0F1C2E] text-xs font-bold hover:bg-[#38BDF8] cursor-pointer"
                  >
                    <Route className="w-3.5 h-3.5" aria-hidden="true" />
                    Linimasa / Rute
                  </button>

                  <button
                    type="button"
                    onClick={() => loadRouteHistory(selectedTech.user_id, routeDate)}
                    disabled={loadingRoute}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#0F1C2E] text-white text-xs font-semibold hover:bg-[#192F4D] cursor-pointer disabled:opacity-50"
                  >
                    <Route className="w-3.5 h-3.5" aria-hidden="true" />
                    {loadingRoute ? "Memuat..." : "Rute Cepat"}
                  </button>
                </div>
              </div>

              {selectedTech.target_client_name && (
                <div className="rounded-xl bg-[#F5F7FA] border border-slate-200 p-3 text-xs grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <span className="text-slate-500 font-semibold">Tujuan Klien: </span>
                    <strong className="text-[#0F1C2E]">{selectedTech.target_client_name}</strong>
                    {selectedTech.visit_type ? ` (${selectedTech.visit_type})` : ""}
                  </div>
                  <div>
                    <span className="text-slate-500 font-semibold">SN / Mesin: </span>
                    <strong className="font-mono text-[#0F1C2E]">
                      {selectedTech.target_machine_sn || "-"}
                    </strong>
                    {selectedTech.target_machine_type ? ` | ${selectedTech.target_machine_type}` : ""}
                  </div>
                  {selectedTech.target_address && (
                    <div className="sm:col-span-2 text-slate-600">
                      <span className="font-semibold text-slate-500">Alamat: </span>
                      {selectedTech.target_address}
                    </div>
                  )}
                </div>
              )}

              {/* Panel Timeline Rute Hari Ini */}
              {showRoutePanel && (
                <div className="border-t border-slate-200 pt-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xs font-bold text-[#0F1C2E]">
                      Timeline Perjalanan ({routeDate}) - {routeLogs.length} titik terekam
                    </h3>
                    <div className="flex items-center gap-2">
                      <input
                        type="date"
                        aria-label="Tanggal rute"
                        value={routeDate}
                        onChange={(e) => {
                          setRouteDate(e.target.value);
                          loadRouteHistory(selectedTech.user_id, e.target.value);
                        }}
                        className="px-2.5 py-1 rounded-lg border border-slate-300 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setShowRoutePanel(false);
                          setRouteLogs([]);
                        }}
                        className="text-xs font-semibold text-slate-500 hover:text-[#0F1C2E] cursor-pointer"
                      >
                        Tutup Rute
                      </button>
                    </div>
                  </div>

                  {routeLogs.length === 0 ? (
                    <p className="text-xs text-slate-500">
                      Belum ada riwayat perjalanan terekam pada tanggal {routeDate}.
                    </p>
                  ) : (
                    <div className="max-h-52 overflow-y-auto space-y-1.5 pr-1">
                      {routeLogs
                        .filter((l) => l.event_type !== "PING" || routeLogs.length <= 25)
                        .map((log) => (
                          <div
                            key={log.id}
                            className="flex items-start justify-between gap-2 rounded-lg bg-slate-50 border border-slate-100 px-3 py-2 text-xs"
                          >
                            <div className="min-w-0">
                              <span className="font-bold text-[#0F1C2E]">
                                {EVENT_LABEL[log.event_type] || log.event_type}
                              </span>
                              {log.target_client_name && (
                                <span className="text-slate-700"> - {log.target_client_name}</span>
                              )}
                              {log.target_machine_sn && (
                                <span className="text-slate-500 font-mono text-[11px]">
                                  {" "}
                                  ({log.target_machine_sn})
                                </span>
                              )}
                            </div>
                            <span className="shrink-0 font-mono text-[11px] font-semibold text-slate-600">
                              {formatWibTime(log.recorded_at)}
                            </span>
                          </div>
                        ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
        </>
      )}
    </div>
  );
}
