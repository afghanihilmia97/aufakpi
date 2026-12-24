"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Calendar,
  Car,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileSpreadsheet,
  MapPin,
  Route,
  Search,
  X,
} from "lucide-react";
import { TimelineRouteMap } from "@/components/teknisi/TimelineRouteMap";
import {
  buildDailyTimeline,
  formatDurationMinutes,
  formatWibShort,
  formatWibTime,
  getTodayWibIso,
  shiftIsoDate,
  type LiveTechnicianLocation,
  type LocationLogItem,
} from "@/lib/tech-live-tracking";

interface TechnicianTimelineViewProps {
  technicians: LiveTechnicianLocation[];
  branches?: string[];
  initialUserId: string | null;
  initialDate?: string;
}

const STATUS_DOT_CLS: Record<string, string> = {
  ON_THE_WAY: "bg-orange-500",
  AT_CLIENT: "bg-emerald-500",
  STANDBY: "bg-sky-500",
  OFFLINE: "bg-slate-400",
};

const STATUS_SHORT_LABEL: Record<string, string> = {
  ON_THE_WAY: "Perjalanan",
  AT_CLIENT: "Di Klien",
  STANDBY: "Standby",
  OFFLINE: "Offline",
};

const EVENT_LABEL: Record<string, string> = {
  START_TRIP: "Mulai Perjalanan",
  ARRIVED: "Tiba di Lokasi Klien",
  FINISH_VISIT: "Selesai Kunjungan",
  STANDBY: "Kembali Standby",
  PING: "Update Posisi GPS",
};

function formatKmId(km: number): string {
  return `${km.toLocaleString("id-ID", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} km`;
}

export function TechnicianTimelineView({
  technicians,
  branches = [],
  initialUserId,
  initialDate,
}: TechnicianTimelineViewProps) {
  const todayIso = getTodayWibIso();
  const [branchFilter, setBranchFilter] = useState<string>("ALL");
  const [selectedUserId, setSelectedUserId] = useState<string>(
    initialUserId || technicians[0]?.user_id || ""
  );
  const [techSearch, setTechSearch] = useState<string>("");
  const [pickerOpen, setPickerOpen] = useState<boolean>(false);
  const pickerRef = useRef<HTMLDivElement | null>(null);
  const [selectedDate, setSelectedDate] = useState<string>(initialDate || todayIso);

  const [logs, setLogs] = useState<LocationLogItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [exporting, setExporting] = useState(false);

  const [selectedStopId, setSelectedStopId] = useState<string | null>(null);
  const [selectedTripId, setSelectedTripId] = useState<string | null>(null);

  const availableBranches = useMemo(() => {
    if (branches.length > 0) return branches;
    return Array.from(new Set(technicians.map((t) => t.branch).filter(Boolean))).sort((a, b) =>
      a.localeCompare(b, "id-ID")
    );
  }, [branches, technicians]);

  const branchScopedTechnicians = useMemo(() => {
    if (branchFilter === "ALL") return technicians;
    const target = branchFilter.trim().toLowerCase();
    return technicians.filter((t) => (t.branch || "").trim().toLowerCase() === target);
  }, [technicians, branchFilter]);

  const filteredTechnicians = useMemo(() => {
    const q = techSearch.trim().toLowerCase();
    if (!q) return branchScopedTechnicians;
    return branchScopedTechnicians.filter((t) =>
      `${t.technician_name} ${t.branch}`.toLowerCase().includes(q)
    );
  }, [branchScopedTechnicians, techSearch]);

  // Tutup dropdown saat klik di luar atau tekan Escape
  useEffect(() => {
    if (!pickerOpen) return;
    function handleOutsideClick(e: MouseEvent) {
      if (pickerRef.current && !pickerRef.current.contains(e.target as Node)) {
        setPickerOpen(false);
      }
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setPickerOpen(false);
    }
    document.addEventListener("mousedown", handleOutsideClick);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [pickerOpen]);

  // Sinkronkan jika teknisi awal dipilih dari kartu Peta Live
  useEffect(() => {
    if (initialUserId) {
      setSelectedUserId(initialUserId);
    } else if (!selectedUserId && technicians.length > 0) {
      setSelectedUserId(technicians[0].user_id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialUserId, technicians.length]);

  // Jika filter cabang berubah dan teknisi aktif berada di luar cabang terpilih, pilih teknisi pertama di cabang itu
  useEffect(() => {
    if (branchFilter === "ALL") return;
    const existsInBranch = branchScopedTechnicians.some((t) => t.user_id === selectedUserId);
    if (!existsInBranch) {
      setSelectedUserId(branchScopedTechnicians[0]?.user_id || "");
    }
  }, [branchFilter, branchScopedTechnicians, selectedUserId]);

  // Fetch SEKALI saat teknisi atau tanggal berubah (TANPA polling berkala agar hemat bandwidth)
  useEffect(() => {
    if (!selectedUserId) {
      setLogs([]);
      return;
    }
    let cancelled = false;
    async function loadTimeline() {
      setLoading(true);
      setErrorMsg("");
      setSelectedStopId(null);
      setSelectedTripId(null);
      try {
        const qs = new URLSearchParams({
          user_id: selectedUserId,
          date: selectedDate,
        });
        const res = await fetch(`/api/teknisi/live-tracking/history?${qs.toString()}`);
        const json = await res.json();
        if (cancelled) return;
        if (!res.ok) {
          setErrorMsg(json.error || "Gagal memuat data linimasa perjalanan.");
          setLogs([]);
        } else {
          setLogs((json.logs || []) as LocationLogItem[]);
        }
      } catch {
        if (!cancelled) {
          setErrorMsg("Koneksi terganggu saat memuat data linimasa.");
          setLogs([]);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    loadTimeline();
    return () => {
      cancelled = true;
    };
  }, [selectedUserId, selectedDate]);

  const timeline = useMemo(() => buildDailyTimeline(logs), [logs]);

  const activeTech = useMemo(
    () => technicians.find((t) => t.user_id === selectedUserId) || null,
    [technicians, selectedUserId]
  );

  const activeHoursLabel = useMemo(() => {
    if (!timeline.first_active_at) return "-";
    const start = formatWibShort(timeline.first_active_at);
    const end = timeline.last_active_at ? formatWibShort(timeline.last_active_at) : start;
    return `${start} - ${end} WIB`;
  }, [timeline.first_active_at, timeline.last_active_at]);

  async function handleExportTimelineExcel() {
    if (!activeTech || logs.length === 0) return;
    setExporting(true);
    setErrorMsg("");
    try {
      const ExcelJS = (await import("exceljs")).default;
      const wb = new ExcelJS.Workbook();
      wb.creator = "PT Aufa Jaya Indonesia";
      wb.created = new Date();

      // Sheet 1: Ringkasan Linimasa (Stops & Trips)
      const ws = wb.addWorksheet("Linimasa Harian");
      ws.mergeCells("A1:H1");
      const kop = ws.getCell("A1");
      kop.value = `PT AUFA JAYA INDONESIA - LINIMASA PERJALANAN TEKNISI (${activeTech.technician_name.toUpperCase()})`;
      kop.font = { name: "Calibri", size: 13, bold: true, color: { argb: "FFFFFFFF" } };
      kop.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F1C2E" } };
      kop.alignment = { horizontal: "center", vertical: "middle" };
      ws.getRow(1).height = 26;

      ws.mergeCells("A2:H2");
      const sub = ws.getCell("A2");
      sub.value = `Cabang: ${activeTech.branch} | Tanggal: ${selectedDate} | Total Jarak: ${formatKmId(timeline.total_distance_km)} | Kunjungan: ${timeline.total_visits} Klien | Waktu di Jalan: ${formatDurationMinutes(timeline.total_travel_minutes)} | Jam Aktif: ${activeHoursLabel}`;
      sub.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FF0F1C2E" } };
      sub.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF5F7FA" } };
      sub.alignment = { horizontal: "center", vertical: "middle" };
      ws.getRow(2).height = 20;

      ws.addRow([]);
      const hRow = ws.addRow([
        "No",
        "Tipe Segmen",
        "Lokasi / Tujuan",
        "SN Mesin",
        "Mulai (WIB)",
        "Selesai (WIB)",
        "Durasi",
        "Jarak (km)",
      ]);
      hRow.eachCell((c) => {
        c.font = { bold: true, color: { argb: "FFFFFFFF" } };
        c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F1C2E" } };
        c.alignment = { horizontal: "center", vertical: "middle" };
      });

      timeline.segments.forEach((seg, idx) => {
        if (seg.kind === "STOP") {
          ws.addRow([
            idx + 1,
            `Kunjungan #${seg.index}`,
            seg.place_name,
            seg.sn || "-",
            formatWibTime(seg.arrived_at),
            seg.departed_at ? formatWibTime(seg.departed_at) : "-",
            formatDurationMinutes(seg.duration_minutes),
            0,
          ]);
        } else {
          ws.addRow([
            idx + 1,
            "Perjalanan",
            seg.target_client_name ? `Menuju ${seg.target_client_name}` : "Perjalanan",
            "-",
            formatWibTime(seg.started_at),
            formatWibTime(seg.ended_at),
            formatDurationMinutes(seg.duration_minutes),
            seg.distance_km,
          ]);
        }
      });

      ws.columns.forEach((col, i) => {
        col.width = [6, 16, 30, 16, 14, 14, 14, 12][i] || 14;
      });

      // Sheet 2: Log Koordinat Mentah
      const wsLogs = wb.addWorksheet("Log Koordinat");
      const lh = wsLogs.addRow([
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
      lh.eachCell((c) => {
        c.font = { bold: true, color: { argb: "FFFFFFFF" } };
        c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F1C2E" } };
        c.alignment = { horizontal: "center", vertical: "middle" };
      });

      logs.forEach((l, idx) => {
        wsLogs.addRow([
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
      wsLogs.columns.forEach((col, i) => {
        col.width = [6, 14, 22, 14, 28, 16, 16, 14, 14][i] || 15;
      });

      const out = await wb.xlsx.writeBuffer();
      const blob = new Blob([out], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      const slug = activeTech.technician_name.replace(/[^a-zA-Z0-9]+/g, "-");
      a.download = `Linimasa-${slug}-${selectedDate}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      setErrorMsg("Gagal mengekspor linimasa ke Excel.");
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="space-y-4">
      {/* Header Bar Linimasa */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3 relative z-[1050]">
        <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[260px]">
          {/* Dropdown Filter Cabang */}
          {availableBranches.length > 0 && (
            <div className="min-w-[145px]">
              <label htmlFor="timeline-branch-filter" className="sr-only">
                Filter Cabang Linimasa
              </label>
              <select
                id="timeline-branch-filter"
                value={branchFilter}
                disabled={availableBranches.length <= 1}
                onChange={(e) => {
                  setBranchFilter(e.target.value);
                  setTechSearch("");
                }}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold bg-white text-[#0F1C2E] cursor-pointer disabled:bg-slate-100 disabled:cursor-not-allowed"
              >
                {availableBranches.length > 1 && (
                  <option value="ALL">Semua Cabang ({availableBranches.length})</option>
                )}
                {availableBranches.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Searchable Combobox Pilih Teknisi */}
          <div ref={pickerRef} className="relative min-w-[240px] flex-1 sm:max-w-[300px]">
            <label htmlFor="timeline-tech-search" className="sr-only">
              Cari dan Pilih Teknisi
            </label>
            <Search
              className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5 pointer-events-none"
              aria-hidden="true"
            />
            <input
              id="timeline-tech-search"
              type="text"
              role="combobox"
              aria-expanded={pickerOpen}
              aria-controls="timeline-tech-listbox"
              aria-autocomplete="list"
              value={pickerOpen ? techSearch : activeTech ? `${activeTech.technician_name} (${activeTech.branch})` : techSearch}
              onFocus={() => {
                setPickerOpen(true);
                setTechSearch("");
              }}
              onChange={(e) => {
                setTechSearch(e.target.value);
                if (!pickerOpen) setPickerOpen(true);
              }}
              placeholder={
                activeTech
                  ? `${activeTech.technician_name} (${activeTech.branch})`
                  : "Cari nama teknisi atau cabang..."
              }
              className="w-full pl-8 pr-12 py-2 rounded-xl border border-slate-300 text-xs font-bold bg-white text-[#0F1C2E] placeholder:font-normal placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#00A8E8]/30 focus:border-[#00A8E8]"
            />

            <div className="absolute right-2 top-1.5 flex items-center gap-0.5">
              {pickerOpen && techSearch && (
                <button
                  type="button"
                  aria-label="Hapus pencarian teknisi"
                  onClick={() => setTechSearch("")}
                  className="p-1 rounded text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
              <button
                type="button"
                aria-label="Buka daftar teknisi"
                onClick={() => {
                  setPickerOpen((prev) => {
                    if (!prev) setTechSearch("");
                    return !prev;
                  });
                }}
                className="p-1 rounded text-slate-500 hover:text-[#0F1C2E] cursor-pointer"
              >
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform ${pickerOpen ? "rotate-180" : ""}`}
                  aria-hidden="true"
                />
              </button>
            </div>

            {pickerOpen && (
              <div
                id="timeline-tech-listbox"
                role="listbox"
                className="absolute left-0 right-0 mt-1.5 max-h-72 overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-2xl divide-y divide-slate-100 z-[1200]"
              >
                {filteredTechnicians.length === 0 ? (
                  <div className="px-3.5 py-4 text-center text-xs text-slate-500">
                    Tidak ada teknisi cocok dengan &ldquo;{techSearch}&rdquo;.
                  </div>
                ) : (
                  filteredTechnicians.map((t) => {
                    const isSelected = t.user_id === selectedUserId;
                    const dotCls = STATUS_DOT_CLS[t.effective_status] || "bg-slate-400";
                    const statusLabel = STATUS_SHORT_LABEL[t.effective_status] || t.effective_status;
                    return (
                      <button
                        key={t.user_id}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        onClick={() => {
                          setSelectedUserId(t.user_id);
                          setTechSearch("");
                          setPickerOpen(false);
                        }}
                        className={`w-full text-left px-3 py-2.5 text-xs flex items-center justify-between gap-2 hover:bg-sky-50 transition cursor-pointer ${
                          isSelected ? "bg-sky-50/90" : ""
                        }`}
                      >
                        <div className="min-w-0 flex items-center gap-2">
                          <span
                            className={`w-2 h-2 rounded-full shrink-0 ${dotCls}`}
                            title={statusLabel}
                            aria-hidden="true"
                          />
                          <div className="min-w-0">
                            <div className="font-bold text-[#0F1C2E] truncate">
                              {t.technician_name}
                            </div>
                            <div className="text-[10px] text-slate-500">{statusLabel}</div>
                          </div>
                        </div>
                        <span className="shrink-0 px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[10px] font-bold">
                          {t.branch}
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedDate((d) => shiftIsoDate(d, -1))}
              className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-[#0F1C2E] hover:bg-slate-50 cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
              Kemarin
            </button>

            <div className="relative">
              <Calendar
                className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="date"
                aria-label="Pilih tanggal linimasa"
                value={selectedDate}
                max={todayIso}
                onChange={(e) => setSelectedDate(e.target.value || todayIso)}
                className="pl-8 pr-2.5 py-2 rounded-xl border border-slate-300 text-xs font-semibold bg-white text-[#0F1C2E]"
              />
            </div>

            <button
              type="button"
              disabled={selectedDate >= todayIso}
              onClick={() => setSelectedDate((d) => shiftIsoDate(d, 1))}
              className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-[#0F1C2E] hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            >
              Besok
              <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => setSelectedDate(todayIso)}
              className={`px-3 py-2 rounded-xl text-xs font-bold cursor-pointer ${
                selectedDate === todayIso
                  ? "bg-[#0F1C2E] text-white"
                  : "border border-slate-300 bg-white text-[#0F1C2E] hover:bg-slate-50"
              }`}
            >
              Hari Ini
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={handleExportTimelineExcel}
          disabled={exporting || logs.length === 0}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
        >
          <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
          {exporting ? "Menyiapkan..." : "Export Linimasa (.xlsx)"}
        </button>
      </div>

      {/* 4 Ringkasan KPI Harian Mini */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <div className="text-[11px] font-semibold text-slate-500">Total Jarak Tempuh</div>
          <div className="text-xl font-extrabold text-[#0F1C2E] mt-1 tabular-nums">
            {formatKmId(timeline.total_distance_km)}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            {timeline.trips.length} segmen perjalanan
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-emerald-200 p-4">
          <div className="text-[11px] font-semibold text-emerald-800">Total Kunjungan</div>
          <div className="text-xl font-extrabold text-emerald-700 mt-1 tabular-nums">
            {timeline.total_visits.toLocaleString("id-ID")} Klien
          </div>
          <div className="text-[11px] text-emerald-700/80 mt-0.5">Titik berhenti terekam</div>
        </div>

        <div className="bg-white rounded-2xl border border-sky-200 p-4">
          <div className="text-[11px] font-semibold text-sky-800">Total Waktu di Jalan</div>
          <div className="text-xl font-extrabold text-sky-700 mt-1 tabular-nums">
            {formatDurationMinutes(timeline.total_travel_minutes)}
          </div>
          <div className="text-[11px] text-sky-700/80 mt-0.5">Akumulasi durasi perjalanan</div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <div className="text-[11px] font-semibold text-slate-500">Jam Aktif</div>
          <div className="text-base sm:text-lg font-extrabold text-[#0F1C2E] mt-1 tabular-nums">
            {activeHoursLabel}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            {logs.length.toLocaleString("id-ID")} titik GPS
          </div>
        </div>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-800 flex items-center gap-2"
        >
          <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Split 2 Kolom: Daftar Linimasa Vertikal (Kiri) + Peta Rute & Playback (Kanan) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Panel Kiri: Daftar Linimasa Google Maps Style */}
        <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[600px]">
          <div className="px-4 py-3 border-b border-slate-200 bg-[#F5F7FA] flex items-center justify-between gap-2">
            <div className="min-w-0">
              <h2 className="text-xs font-extrabold text-[#0F1C2E] uppercase tracking-wide">
                Linimasa Harian ({selectedDate})
              </h2>
              <p className="text-[11px] text-slate-500 truncate">
                {activeTech ? `${activeTech.technician_name} | Cabang ${activeTech.branch}` : "Pilih teknisi"}
              </p>
            </div>
            {(selectedStopId || selectedTripId) && (
              <button
                type="button"
                onClick={() => {
                  setSelectedStopId(null);
                  setSelectedTripId(null);
                }}
                className="text-[11px] font-semibold text-[#0284C7] hover:underline cursor-pointer shrink-0"
              >
                Reset Fokus
              </button>
            )}
          </div>

          <div className="overflow-y-auto p-4 flex-1">
            {loading ? (
              <div className="py-12 text-center text-xs text-slate-500">
                Memuat linimasa perjalanan untuk tanggal {selectedDate}...
              </div>
            ) : timeline.segments.length === 0 ? (
              <div className="py-12 text-center space-y-2">
                <Route className="w-8 h-8 text-slate-300 mx-auto" aria-hidden="true" />
                <p className="text-xs font-semibold text-slate-700">
                  Belum ada rekaman perjalanan pada tanggal ini
                </p>
                <p className="text-[11px] text-slate-500">
                  Coba pilih tanggal sebelumnya atau teknisi lain yang aktif di lapangan.
                </p>
              </div>
            ) : (
              <div className="relative space-y-3">
                {/* Garis vertikal penghubung */}
                <div
                  className="absolute left-[15px] top-4 bottom-4 w-0.5 bg-slate-200 pointer-events-none"
                  aria-hidden="true"
                />

                {timeline.segments.map((seg) => {
                  if (seg.kind === "STOP") {
                    const isSelected = selectedStopId === seg.id;
                    const rangeLabel = seg.departed_at
                      ? `${formatWibShort(seg.arrived_at)} - ${formatWibShort(seg.departed_at)} WIB`
                      : formatWibTime(seg.arrived_at);
                    return (
                      <div key={seg.id} className="relative pl-10">
                        <span
                          className={`absolute left-0 top-2.5 w-8 h-8 rounded-full border-2 border-white shadow-sm flex items-center justify-center text-xs font-extrabold text-white ${
                            isSelected ? "bg-[#0F1C2E] ring-2 ring-[#00A8E8]" : "bg-emerald-600"
                          }`}
                        >
                          {seg.index}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedStopId(seg.id);
                            setSelectedTripId(null);
                          }}
                          className={`w-full text-left rounded-xl border p-3 transition cursor-pointer ${
                            isSelected
                              ? "border-[#00A8E8] bg-sky-50/70 shadow-xs"
                              : "border-slate-200 bg-white hover:bg-slate-50"
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="font-bold text-xs text-[#0F1C2E] flex items-center gap-1.5">
                                <MapPin className="w-3.5 h-3.5 text-emerald-600 shrink-0" aria-hidden="true" />
                                <span className="truncate">{seg.place_name}</span>
                              </div>
                              {seg.sn && (
                                <div className="text-[11px] font-mono text-slate-600 mt-0.5">
                                  SN: {seg.sn}
                                </div>
                              )}
                            </div>
                            <span className="shrink-0 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-900 text-[10px] font-bold">
                              {formatDurationMinutes(seg.duration_minutes)}
                            </span>
                          </div>
                          <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-slate-600">
                            <Clock className="w-3 h-3 text-slate-400" aria-hidden="true" />
                            <span className="font-medium tabular-nums">{rangeLabel}</span>
                          </div>
                        </button>
                      </div>
                    );
                  }

                  // Segmen Perjalanan (Trip)
                  const isSelected = selectedTripId === seg.id;
                  return (
                    <div key={seg.id} className="relative pl-10">
                      <span
                        className={`absolute left-1.5 top-2.5 w-5 h-5 rounded-full border-2 border-dashed flex items-center justify-center ${
                          isSelected
                            ? "bg-[#00A8E8] border-[#0F1C2E] text-[#0F1C2E]"
                            : "bg-sky-50 border-sky-400 text-sky-700"
                        }`}
                      >
                        <Car className="w-3 h-3" aria-hidden="true" />
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedTripId(seg.id);
                          setSelectedStopId(null);
                        }}
                        className={`w-full text-left rounded-xl border border-dashed px-3 py-2 text-xs transition cursor-pointer ${
                          isSelected
                            ? "border-[#00A8E8] bg-sky-50 text-[#0F1C2E] font-semibold"
                            : "border-sky-300/80 bg-[#F5F7FA] text-slate-700 hover:bg-sky-50/50"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-[#0F1C2E]">
                            Perjalanan • {formatKmId(seg.distance_km)} • {formatDurationMinutes(seg.duration_minutes)}
                          </span>
                          <span className="text-[10px] font-mono text-slate-500 shrink-0">
                            {formatWibShort(seg.started_at)} - {formatWibShort(seg.ended_at)}
                          </span>
                        </div>
                        {seg.target_client_name && (
                          <div className="text-[11px] text-slate-600 truncate mt-0.5">
                            Menuju: {seg.target_client_name}
                          </div>
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Panel Kanan: Peta Rute Linimasa + Playback */}
        <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-3 shadow-sm">
          <TimelineRouteMap
            timeline={timeline}
            selectedStopId={selectedStopId}
            selectedTripId={selectedTripId}
            onSelectStop={(id) => {
              setSelectedStopId(id);
              setSelectedTripId(null);
            }}
            heightClass="h-[480px]"
          />
        </div>
      </div>
    </div>
  );
}
