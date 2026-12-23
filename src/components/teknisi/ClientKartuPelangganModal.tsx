"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  X,
  FileSpreadsheet,
  FileText,
  Download,
  Upload,
  Search,
  AlertTriangle,
  CheckCircle2,
  History,
} from "lucide-react";
import { readSpreadsheetToObjects } from "@/lib/spreadsheet";
import {
  calculateDurationLabel,
  formatNormalizedTime,
  normalizeTimeInputValue,
} from "@/lib/time-utils";

export interface KartuCardEntry {
  id: string;
  source: "PM" | "SERVICE" | "MANUAL";
  source_id: string;
  rental_machine_id: string | null;
  client_pt: string;
  sn: string;
  machine_type?: string;
  branch_name: string;
  tanggal: string;
  masuk: string;
  keluar: string;
  kerusakan: string;
  perbaikan: string;
  suku_cadang: string;
  status: string;
  counter_1: number | null;
  counter_2: number | null;
  counter_color_awal?: number | null;
  counter_color_akhir?: number | null;
  technician_name: string;
  created_at: string;
}

export interface ClientKartuTarget {
  clientName: string;
  defaultSn?: string;
  defaultBranch?: string;
}

interface ClientMachineSummary {
  id: string;
  sn: string;
  machine_type: string;
  branch_name: string;
}

interface ClientKartuPelangganModalProps {
  target: ClientKartuTarget | null;
  onClose: () => void;
  onDataChanged: () => void;
}

const MONTHS = [
  { value: "01", label: "Januari" },
  { value: "02", label: "Februari" },
  { value: "03", label: "Maret" },
  { value: "04", label: "April" },
  { value: "05", label: "Mei" },
  { value: "06", label: "Juni" },
  { value: "07", label: "Juli" },
  { value: "08", label: "Agustus" },
  { value: "09", label: "September" },
  { value: "10", label: "Oktober" },
  { value: "11", label: "November" },
  { value: "12", label: "Desember" },
];

const MONTH_NAME_MAP: Record<string, string> = {
  jan: "01", januari: "01", january: "01",
  feb: "02", februari: "02", february: "02",
  mar: "03", maret: "03", march: "03",
  apr: "04", april: "04",
  may: "05", mei: "05",
  jun: "06", juni: "06", june: "06",
  jul: "07", juli: "07", july: "07",
  aug: "08", agu: "08", agt: "08", agustus: "08", august: "08",
  sep: "09", sept: "09", september: "09",
  oct: "10", okt: "10", oktober: "10", october: "10",
  nov: "11", november: "11",
  dec: "12", des: "12", desember: "12", december: "12",
};

function sanitizeFileSlug(name: string): string {
  return name
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60) || "Klien";
}

function normalizeHeaderKey(str: string): string {
  return str
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function normalizeHeaderKeyNoParen(str: string): string {
  return str
    .toLowerCase()
    .replace(/\(.*?\)/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function parseFlexibleDate(val: unknown): string {
  if (val == null || val === "") return "";
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    const y = val.getFullYear();
    const m = String(val.getMonth() + 1).padStart(2, "0");
    const d = String(val.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }
  if (typeof val === "number" && val > 20000 && val < 80000) {
    const dt = new Date(Math.round((val - 25569) * 86400 * 1000));
    if (!Number.isNaN(dt.getTime())) {
      const y = dt.getUTCFullYear();
      const m = String(dt.getUTCMonth() + 1).padStart(2, "0");
      const d = String(dt.getUTCDate()).padStart(2, "0");
      return `${y}-${m}-${d}`;
    }
  }
  const s = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const dmy = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);
  if (dmy) {
    const yr = dmy[3].length === 2 ? `20${dmy[3]}` : dmy[3];
    return `${yr}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}`;
  }
  const dMonY = s.match(/^(\d{1,2})[\s\/\-]([a-zA-Z]+)[\s\/\-](\d{2,4})$/);
  if (dMonY) {
    const mon = MONTH_NAME_MAP[dMonY[2].toLowerCase()];
    if (mon) {
      const yr = dMonY[3].length === 2 ? `20${dMonY[3]}` : dMonY[3];
      return `${yr}-${mon}-${dMonY[1].padStart(2, "0")}`;
    }
  }
  return "";
}

function parseNullableCounter(val: unknown): number | null {
  if (val == null || val === "") return null;
  if (typeof val === "number" && Number.isFinite(val)) return Math.max(0, Math.round(val));
  const cleaned = String(val).replace(/[^\d-]/g, "");
  if (!cleaned || cleaned === "-") return null;
  const n = Number(cleaned);
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : null;
}

function getStatusBadgeClass(status: string): string {
  const s = status.toUpperCase();
  if (s === "PM") return "bg-emerald-100 text-emerald-900 border-emerald-200";
  if (s === "CR" || s === "SERVICE") return "bg-sky-100 text-sky-900 border-sky-200";
  return "bg-indigo-100 text-indigo-900 border-indigo-200";
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function ClientKartuPelangganModal({
  target,
  onClose,
  onDataChanged,
}: ClientKartuPelangganModalProps) {
  const [entries, setEntries] = useState<KartuCardEntry[]>([]);
  const [clientMachines, setClientMachines] = useState<ClientMachineSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [statusMsg, setStatusMsg] = useState("");

  // Filter internal di dalam modal
  const [snFilter, setSnFilter] = useState("ALL");
  const [sourceFilter, setSourceFilter] = useState<"ALL" | "PM" | "CR" | "MANUAL">("ALL");
  const [yearFilter, setYearFilter] = useState("");
  const [monthFilter, setMonthFilter] = useState("");
  const [searchQuery, setSearchQuery] = useState("");

  // Export & Import state
  const [exportingExcel, setExportingExcel] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importPreview, setImportPreview] = useState<{
    fileName: string;
    validRows: Record<string, unknown>[];
    invalidCount: number;
    sampleErrors: string[];
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  async function loadClientCardHistory(currentTarget: ClientKartuTarget) {
    setLoading(true);
    setErrorMsg("");
    try {
      const qs = new URLSearchParams({ client: currentTarget.clientName, includeMachines: "0" });
      const res = await fetch(`/api/teknisi/kartu-pelanggan?${qs.toString()}`);
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error || "Gagal memuat histori kartu pelanggan klien.");
        setEntries([]);
        setClientMachines([]);
      } else {
        setEntries((json.entries || []) as KartuCardEntry[]);
        setClientMachines((json.clientMachines || []) as ClientMachineSummary[]);
      }
    } catch {
      setErrorMsg("Koneksi terganggu saat memuat histori kartu pelanggan.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!target) return;
    setSnFilter("ALL");
    setSourceFilter("ALL");
    setYearFilter("");
    setMonthFilter("");
    setSearchQuery("");
    setStatusMsg("");
    setErrorMsg("");
    setImportPreview(null);
    loadClientCardHistory(target);
  }, [target]);

  useEffect(() => {
    if (!target) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [target, onClose]);

  // Daftar unit/SN unik milik klien (dari master tech_rental_machines + riwayat)
  const uniqueUnits = useMemo(() => {
    const map = new Map<string, { sn: string; machineType: string; id?: string }>();
    for (const m of clientMachines) {
      const sn = String(m.sn || "").trim();
      if (!sn) continue;
      const key = sn.toUpperCase().replace(/\s+/g, "");
      if (!map.has(key)) {
        map.set(key, { sn, machineType: String(m.machine_type || "").trim(), id: m.id });
      }
    }
    for (const e of entries) {
      const sn = String(e.sn || "").trim();
      if (!sn) continue;
      const key = sn.toUpperCase().replace(/\s+/g, "");
      if (!map.has(key)) {
        map.set(key, { sn, machineType: String(e.machine_type || "").trim() });
      }
    }
    return Array.from(map.values());
  }, [clientMachines, entries]);

  const clientBranches = useMemo(() => {
    const set = new Set<string>();
    for (const m of clientMachines) if (m.branch_name?.trim()) set.add(m.branch_name.trim());
    for (const e of entries) if (e.branch_name?.trim()) set.add(e.branch_name.trim());
    if (set.size === 0 && target?.defaultBranch) set.add(target.defaultBranch);
    return Array.from(set);
  }, [clientMachines, entries, target]);

  const availableYears = useMemo(() => {
    const set = new Set<string>();
    for (const e of entries) {
      const yr = String(e.tanggal || "").slice(0, 4);
      if (/^\d{4}$/.test(yr)) set.add(yr);
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [entries]);

  const breakdown = useMemo(() => {
    let pm = 0;
    let cr = 0;
    let manual = 0;
    for (const e of entries) {
      if (e.source === "PM") pm += 1;
      else if (e.source === "SERVICE") cr += 1;
      else manual += 1;
    }
    return { pm, cr, manual };
  }, [entries]);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return entries.filter((e) => {
      if (snFilter !== "ALL") {
        const normRowSn = String(e.sn || "").trim().toUpperCase().replace(/\s+/g, "");
        const normTargetSn = snFilter.toUpperCase().replace(/\s+/g, "");
        if (normRowSn !== normTargetSn) return false;
      }
      if (sourceFilter === "PM" && e.source !== "PM" && e.status.toUpperCase() !== "PM") return false;
      if (sourceFilter === "CR" && e.source !== "SERVICE" && e.status.toUpperCase() !== "CR") return false;
      if (sourceFilter === "MANUAL" && e.source !== "MANUAL") return false;
      if (yearFilter && !String(e.tanggal || "").startsWith(yearFilter)) return false;
      if (monthFilter && String(e.tanggal || "").slice(5, 7) !== monthFilter) return false;
      if (q) {
        const hay = `${e.kerusakan} ${e.perbaikan} ${e.suku_cadang} ${e.technician_name} ${e.sn} ${e.machine_type || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [entries, snFilter, sourceFilter, yearFilter, monthFilter, searchQuery]);

  const latestEntry = entries[0] || null;
  const latestCounter =
    latestEntry != null
      ? latestEntry.counter_2 ?? latestEntry.counter_1 ?? null
      : null;

  const totalBwUsage = useMemo(
    () =>
      filteredEntries.reduce(
        (acc, r) => acc + Math.max(0, Number(r.counter_2 || 0) - Number(r.counter_1 || 0)),
        0
      ),
    [filteredEntries]
  );

  const totalColorUsage = useMemo(
    () =>
      filteredEntries.reduce(
        (acc, r) =>
          acc + Math.max(0, Number(r.counter_color_akhir || 0) - Number(r.counter_color_awal || 0)),
        0
      ),
    [filteredEntries]
  );

  if (!target) return null;

  const todayIso = new Date().toISOString().slice(0, 10);
  const fileSlug = sanitizeFileSlug(target.clientName);
  const primaryBranch = clientBranches[0] || target.defaultBranch || "Jakarta";

  // 1. Export Excel (.xlsx via exceljs)
  async function handleExportExcel() {
    if (!target || filteredEntries.length === 0) return;
    setExportingExcel(true);
    setErrorMsg("");
    try {
      const ExcelJS = (await import("exceljs")).default;
      const wb = new ExcelJS.Workbook();
      wb.creator = "PT Aufa Jaya Indonesia";
      wb.created = new Date();

      const ws = wb.addWorksheet("Kartu Pelanggan", {
        pageSetup: {
          paperSize: 9,
          orientation: "landscape",
          fitToPage: true,
          fitToWidth: 1,
          fitToHeight: 0,
        },
      });

      ws.mergeCells("A1:R1");
      const kop = ws.getCell("A1");
      kop.value = "PT AUFA JAYA INDONESIA - KARTU PELANGGAN";
      kop.font = { name: "Calibri", size: 14, bold: true, color: { argb: "FFFFFFFF" } };
      kop.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F1C2E" } };
      kop.alignment = { horizontal: "center", vertical: "middle" };
      ws.getRow(1).height = 28;

      ws.mergeCells("A2:R2");
      const info = ws.getCell("A2");
      info.value = `Klien: ${target.clientName} | Cabang: ${clientBranches.join(", ") || "-"} | SN Filter: ${snFilter === "ALL" ? `Semua (${uniqueUnits.length} unit)` : snFilter} | Total: ${filteredEntries.length} riwayat | Pemakaian BW: +${totalBwUsage.toLocaleString("id-ID")} | Warna: +${totalColorUsage.toLocaleString("id-ID")}`;
      info.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FF0F1C2E" } };
      info.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF5F7FA" } };
      info.alignment = { horizontal: "center", vertical: "middle" };
      ws.getRow(2).height = 20;

      ws.addRow([]);

      const headers = [
        "No",
        "Tanggal",
        "SN & Tipe Mesin",
        "Masuk",
        "Keluar",
        "Durasi",
        "Kerusakan",
        "Perbaikan",
        "Suku Cadang",
        "Status",
        "Counter Awal (BW)",
        "Counter Akhir (BW)",
        "Pemakaian BW",
        "Counter Awal (Warna)",
        "Counter Akhir (Warna)",
        "Pemakaian Warna",
        "Total Pemakaian",
        "Teknisi",
      ];
      const hRow = ws.addRow(headers);
      hRow.height = 22;
      hRow.eachCell((cell) => {
        cell.font = { name: "Calibri", size: 9.5, bold: true, color: { argb: "FFFFFFFF" } };
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F1C2E" } };
        cell.alignment = { horizontal: "center", vertical: "middle" };
        cell.border = {
          top: { style: "thin", color: { argb: "FFCBD5E1" } },
          bottom: { style: "thin", color: { argb: "FFCBD5E1" } },
          left: { style: "thin", color: { argb: "FFCBD5E1" } },
          right: { style: "thin", color: { argb: "FFCBD5E1" } },
        };
      });

      filteredEntries.forEach((r, idx) => {
        const masukFmt = formatNormalizedTime(r.masuk);
        const keluarFmt = formatNormalizedTime(r.keluar);
        const dur = calculateDurationLabel(r.masuk, r.keluar);
        const c1 = Number(r.counter_1 || 0);
        const c2 = Number(r.counter_2 || 0);
        const bwUsage = Math.max(0, c2 - c1);
        const cc1 = Number(r.counter_color_awal || 0);
        const cc2 = Number(r.counter_color_akhir || 0);
        const colorUsage = Math.max(0, cc2 - cc1);
        const totalUsage = bwUsage + colorUsage;
        const unitLabel = r.machine_type ? `${r.sn || "-"} (${r.machine_type})` : r.sn || "-";
        const dRow = ws.addRow([
          idx + 1,
          r.tanggal || "-",
          unitLabel,
          masukFmt,
          keluarFmt,
          dur.label,
          r.kerusakan || "-",
          r.perbaikan || "-",
          r.suku_cadang || "-",
          r.source === "MANUAL" ? `${r.status} (Manual)` : r.status,
          c1,
          c2,
          bwUsage,
          cc1,
          cc2,
          colorUsage,
          totalUsage,
          r.technician_name || "-",
        ]);
        dRow.eachCell((cell, colNum) => {
          cell.font = { name: "Calibri", size: 9, color: { argb: "FF0F1C2E" } };
          cell.border = {
            top: { style: "thin", color: { argb: "FFE2E8F0" } },
            bottom: { style: "thin", color: { argb: "FFE2E8F0" } },
            left: { style: "thin", color: { argb: "FFE2E8F0" } },
            right: { style: "thin", color: { argb: "FFE2E8F0" } },
          };
          if (idx % 2 === 1) {
            cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF8FAFC" } };
          }
          if ([1, 2, 4, 5, 6, 10].includes(colNum)) {
            cell.alignment = { horizontal: "center", vertical: "top" };
          } else if (colNum >= 11 && colNum <= 17) {
            cell.numFmt = "#,##0";
            cell.alignment = { horizontal: "right", vertical: "top" };
          } else {
            cell.alignment = { horizontal: "left", vertical: "top", wrapText: true };
          }
        });
      });

      const minWidths = [5, 12, 24, 9, 9, 13, 22, 26, 18, 12, 14, 14, 13, 15, 15, 13, 14, 18];
      ws.columns.forEach((col, i) => {
        col.width = minWidths[i] || 14;
      });

      const out = await wb.xlsx.writeBuffer();
      triggerDownload(
        new Blob([out], {
          type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        }),
        `Kartu-Pelanggan-${fileSlug}-${todayIso}.xlsx`
      );
    } catch {
      setErrorMsg("Gagal mengekspor Kartu Pelanggan ke Excel.");
    } finally {
      setExportingExcel(false);
    }
  }

  // 2. Cetak / PDF (jspdf Landscape A4)
  async function handleExportPdf() {
    if (!target || filteredEntries.length === 0) return;
    setExportingPdf(true);
    setErrorMsg("");
    try {
      const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([
        import("jspdf"),
        import("jspdf-autotable"),
      ]);

      const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
      const pageWidth = doc.internal.pageSize.getWidth();

      doc.setFillColor(15, 28, 46);
      doc.rect(24, 18, pageWidth - 48, 42, "F");
      doc.setTextColor(255, 255, 255);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(13);
      doc.text("PT. AUFA JAYA INDONESIA", pageWidth / 2, 34, { align: "center" });
      doc.setFontSize(10);
      doc.text(`KARTU PELANGGAN - ${target.clientName.toUpperCase()}`, pageWidth / 2, 49, {
        align: "center",
      });

      doc.setTextColor(51, 65, 85);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8.5);
      doc.text(
        `Cabang: ${clientBranches.join(", ") || "-"}  |  Unit/SN: ${snFilter === "ALL" ? `${uniqueUnits.length} unit` : snFilter}  |  Pemakaian BW: +${totalBwUsage.toLocaleString("id-ID")}  |  Warna: +${totalColorUsage.toLocaleString("id-ID")}  |  Dicetak: ${todayIso}`,
        pageWidth / 2,
        72,
        { align: "center" }
      );

      const head = [[
        "No",
        "Tanggal",
        "SN & Tipe",
        "Jam Kerja",
        "Kerusakan",
        "Perbaikan",
        "Suku Cadang",
        "Status",
        "Awal (BW)",
        "Akhir (BW)",
        "Awal (Warna)",
        "Akhir (Warna)",
        "Total",
        "Teknisi",
      ]];

      const body = filteredEntries.map((r, idx) => {
        const masukFmt = formatNormalizedTime(r.masuk);
        const keluarFmt = formatNormalizedTime(r.keluar);
        const dur = calculateDurationLabel(r.masuk, r.keluar);
        const jamStr =
          masukFmt === "-" && keluarFmt === "-"
            ? "-"
            : dur.label !== "-"
              ? `${masukFmt}-${keluarFmt}\n(${dur.label})`
              : `${masukFmt}-${keluarFmt}`;
        const c1 = Number(r.counter_1 || 0);
        const c2 = Number(r.counter_2 || 0);
        const bwUsage = Math.max(0, c2 - c1);
        const cc1 = Number(r.counter_color_awal || 0);
        const cc2 = Number(r.counter_color_akhir || 0);
        const colorUsage = Math.max(0, cc2 - cc1);
        const totalCopy = bwUsage + colorUsage;
        const hasBw = r.counter_1 != null || r.counter_2 != null;
        const hasColor = cc1 > 0 || cc2 > 0;
        return [
          String(idx + 1),
          r.tanggal || "-",
          r.machine_type ? `${r.sn || "-"}\n${r.machine_type}` : r.sn || "-",
          jamStr,
          r.kerusakan || "-",
          r.perbaikan || "-",
          r.suku_cadang || "-",
          r.status,
          hasBw ? c1.toLocaleString("id-ID") : "-",
          hasBw
            ? `${c2.toLocaleString("id-ID")}${bwUsage > 0 ? `\n(+${bwUsage.toLocaleString("id-ID")})` : ""}`
            : "-",
          hasColor ? cc1.toLocaleString("id-ID") : "-",
          hasColor
            ? `${cc2.toLocaleString("id-ID")}${colorUsage > 0 ? `\n(+${colorUsage.toLocaleString("id-ID")})` : ""}`
            : "-",
          totalCopy > 0 ? `+${totalCopy.toLocaleString("id-ID")}` : "-",
          r.technician_name || "-",
        ];
      });

      autoTable(doc, {
        startY: 82,
        margin: { left: 20, right: 20 },
        head,
        body,
        styles: {
          fontSize: 6.5,
          cellPadding: 2.5,
          lineColor: [203, 213, 225],
          lineWidth: 0.4,
          textColor: [15, 28, 46],
        },
        headStyles: {
          fillColor: [15, 28, 46],
          textColor: [255, 255, 255],
          fontStyle: "bold",
          halign: "center",
        },
        columnStyles: {
          0: { cellWidth: 18, halign: "center" },
          1: { cellWidth: 46, halign: "center" },
          2: { cellWidth: 66 },
          3: { cellWidth: 52, halign: "center" },
          4: { cellWidth: 82 },
          5: { cellWidth: 96 },
          6: { cellWidth: 64 },
          7: { cellWidth: 32, halign: "center" },
          8: { cellWidth: 44, halign: "right" },
          9: { cellWidth: 48, halign: "right" },
          10: { cellWidth: 44, halign: "right" },
          11: { cellWidth: 48, halign: "right" },
          12: { cellWidth: 40, halign: "right" },
          13: { cellWidth: 54 },
        },
      });

      doc.save(`Kartu-Pelanggan-${fileSlug}-${todayIso}.pdf`);
    } catch {
      setErrorMsg("Gagal membuat file PDF Kartu Pelanggan.");
    } finally {
      setExportingPdf(false);
    }
  }

  // 3. Download Template (.xlsx via exceljs)
  async function handleDownloadTemplate() {
    if (!target) return;
    try {
      const ExcelJS = (await import("exceljs")).default;
      const wb = new ExcelJS.Workbook();
      const ws = wb.addWorksheet("Template Kartu Pelanggan");

      const headers = [
        "Tanggal",
        "SN",
        "Masuk",
        "Keluar",
        "Kerusakan",
        "Perbaikan",
        "Suku Cadang",
        "Status",
        "Counter Awal (BW)",
        "Counter Akhir (BW)",
        "Counter Awal (Warna)",
        "Counter Akhir (Warna)",
        "Teknisi",
      ];
      const hRow = ws.addRow(headers);
      hRow.eachCell((cell) => {
        cell.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FFFFFFFF" } };
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F1C2E" } };
        cell.alignment = { horizontal: "center", vertical: "middle" };
      });

      const sampleUnit = uniqueUnits[0];
      ws.addRow([
        todayIso,
        sampleUnit?.sn || target.defaultSn || "SN123456",
        "09:00",
        "10:15",
        "Paper jam ringan",
        "Pembersihan sensor dan roller",
        "Pickup Roller (1)",
        "PM",
        125000,
        125320,
        0,
        0,
        latestEntry?.technician_name || "Nama Teknisi",
      ]);

      ws.columns.forEach((col, i) => {
        col.width = [14, 18, 10, 10, 26, 30, 22, 12, 16, 16, 18, 18, 18][i] || 14;
      });

      const out = await wb.xlsx.writeBuffer();
      triggerDownload(
        new Blob([out], {
          type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        }),
        `Template-Kartu-Pelanggan-${fileSlug}.xlsx`
      );
    } catch {
      setErrorMsg("Gagal membuat file Template Excel.");
    }
  }

  // 4. Parse Import Excel/CSV
  async function handleFileSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !target) return;
    e.target.value = "";
    setErrorMsg("");
    setStatusMsg("");
    setImportPreview(null);

    try {
      const rawObjects = await readSpreadsheetToObjects(file);
      if (rawObjects.length === 0) {
        setErrorMsg("File kosong atau tidak memiliki baris data di bawah header.");
        return;
      }

      const defaultUnit = uniqueUnits[0];
      const fallbackSn = defaultUnit?.sn || target.defaultSn || "";

      const validRows: Record<string, unknown>[] = [];
      const sampleErrors: string[] = [];
      let invalidCount = 0;

      const pick = (normMap: Map<string, unknown>, keys: string[]) => {
        for (const k of keys) {
          if (normMap.has(k)) {
            const v = normMap.get(k);
            if (v !== undefined && v !== null && String(v).trim() !== "") return v;
          }
        }
        return "";
      };

      for (let i = 0; i < rawObjects.length; i++) {
        const raw = rawObjects[i];
        const normMap = new Map<string, unknown>();
        for (const [k, v] of Object.entries(raw)) {
          normMap.set(normalizeHeaderKey(k), v);
        }
        for (const [k, v] of Object.entries(raw)) {
          const stripped = normalizeHeaderKeyNoParen(k);
          if (stripped && !normMap.has(stripped)) {
            normMap.set(stripped, v);
          }
        }

        const rawDate = pick(normMap, ["tanggal", "entry_date", "tgl", "date"]);
        const entryDate = parseFlexibleDate(rawDate);
        if (!entryDate) {
          invalidCount += 1;
          if (sampleErrors.length < 5) {
            sampleErrors.push(`Baris ${i + 2}: Tanggal tidak valid ("${String(rawDate || "-")}")`);
          }
          continue;
        }

        const clientVal = String(
          pick(normMap, ["klien", "client_pt", "nama_klien", "konsumen", "customer"]) || target.clientName
        ).trim();
        const snVal = String(
          pick(normMap, ["sn", "serial_number", "no_sn", "sn_mesin"]) || fallbackSn
        ).trim();
        const branchVal = String(
          pick(normMap, ["cabang", "branch_name", "branch"]) || primaryBranch
        ).trim();
        const rawMasuk = pick(normMap, ["masuk", "time_in", "jam_masuk", "jam_mulai"]);
        const rawKeluar = pick(normMap, ["keluar", "time_out", "jam_keluar", "jam_selesai"]);
        const timeIn = normalizeTimeInputValue(rawMasuk as string | number | null) || null;
        const timeOut = normalizeTimeInputValue(rawKeluar as string | number | null) || null;

        const rawStatus = String(pick(normMap, ["status", "jenis"]) || "PM").trim().toUpperCase();
        const statusVal: "PM" | "CR" | "Instalasi" =
          rawStatus === "CR" || rawStatus === "SERVICE"
            ? "CR"
            : rawStatus === "INSTALASI" || rawStatus === "PB"
              ? "Instalasi"
              : "PM";

        const c1 = parseNullableCounter(pick(normMap, ["counter_awal_bw", "counter_1", "counter_awal", "counter_start"]));
        const c2 = parseNullableCounter(pick(normMap, ["counter_akhir_bw", "counter_2", "counter_akhir", "counter_end"]));
        const cc1 = parseNullableCounter(
          pick(normMap, ["counter_awal_warna", "counter_color_awal", "counter_warna_awal", "color_awal", "warna_awal"])
        );
        const cc2 = parseNullableCounter(
          pick(normMap, ["counter_akhir_warna", "counter_color_akhir", "counter_warna_akhir", "color_akhir", "warna_akhir"])
        );

        validRows.push({
          entry_date: entryDate,
          client_pt: clientVal || target.clientName,
          sn: snVal,
          branch_name: branchVal,
          time_in: timeIn,
          time_out: timeOut,
          kerusakan: String(pick(normMap, ["kerusakan", "keluhan", "issue"]) || "").trim() || null,
          perbaikan: String(pick(normMap, ["perbaikan", "tindakan", "solusi", "action_taken", "notes"]) || "").trim() || null,
          suku_cadang: String(pick(normMap, ["suku_cadang", "sparepart", "part"]) || "").trim() || null,
          status: statusVal,
          counter_1: c1,
          counter_2: c2,
          counter_color_awal: cc1 ?? 0,
          counter_color_akhir: cc2 ?? 0,
          technician_name: String(pick(normMap, ["teknisi", "technician_name", "nama_teknisi"]) || "").trim() || null,
        });
      }

      if (validRows.length === 0) {
        setErrorMsg(
          sampleErrors.length > 0
            ? `Tidak ada baris valid untuk di-import. ${sampleErrors.join("; ")}`
            : "Tidak ada baris valid ditemukan di dalam file."
        );
        return;
      }

      setImportPreview({
        fileName: file.name,
        validRows,
        invalidCount,
        sampleErrors,
      });
    } catch {
      setErrorMsg("Gagal membaca file. Pastikan format .xlsx atau .csv valid.");
    }
  }

  async function handleConfirmImport() {
    if (!importPreview || !target) return;
    setImporting(true);
    setErrorMsg("");
    setStatusMsg("");
    try {
      const res = await fetch("/api/teknisi/kartu-pelanggan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rows: importPreview.validRows }),
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error || "Gagal mengimpor entri Kartu Pelanggan.");
      } else {
        const count = Number(json.inserted || importPreview.validRows.length);
        setStatusMsg(
          `Berhasil mengimpor ${count.toLocaleString("id-ID")} baris entri Kartu Pelanggan untuk ${target.clientName}.`
        );
        setImportPreview(null);
        await loadClientCardHistory(target);
        onDataChanged();
      }
    } catch {
      setErrorMsg("Kesalahan jaringan saat mengimpor data.");
    } finally {
      setImporting(false);
    }
  }

  return (
    <div
      className="no-print fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-3 sm:p-5"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="kartu-client-history-title"
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-2xl max-w-6xl w-full max-h-[92vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden"
      >
        {/* Header Modal */}
        <div className="bg-[#0F1C2E] text-white px-5 py-4 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-widest text-[#00A8E8]">
              Data Kartu Pelanggan | PT Aufa Jaya Indonesia
            </p>
            <h2
              id="kartu-client-history-title"
              className="text-base sm:text-lg font-extrabold tracking-tight flex items-center gap-2 mt-0.5 truncate"
            >
              <History className="w-5 h-5 text-[#00A8E8] shrink-0" aria-hidden="true" />
              <span className="truncate">Histori Kartu Pelanggan - {target.clientName}</span>
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal histori kartu pelanggan"
            className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Body Scrollable */}
        <div className="p-5 overflow-y-auto space-y-4 flex-1 bg-[#F5F7FA]">
          {/* 5 KPI Mini Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="bg-white rounded-xl border border-slate-200 p-3.5">
              <div className="text-[11px] font-semibold text-slate-500">Nama Klien &amp; Cabang</div>
              <div className="text-sm font-extrabold text-[#0F1C2E] mt-0.5 truncate" title={target.clientName}>
                {target.clientName}
              </div>
              <div className="text-[11px] font-semibold text-[#00A8E8] mt-0.5 truncate">
                Cabang: {clientBranches.join(", ") || "-"}
              </div>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 p-3.5">
              <div className="text-[11px] font-semibold text-slate-500">Total Riwayat</div>
              <div className="text-xl font-extrabold text-[#0F1C2E] mt-0.5 tabular-nums">
                {entries.length.toLocaleString("id-ID")}
                <span className="text-xs font-semibold text-slate-500 ml-1.5">entri</span>
              </div>
              <div className="text-[11px] text-slate-600 mt-0.5 font-medium">
                PM: <strong className="text-emerald-800">{breakdown.pm}</strong> | CR:{" "}
                <strong className="text-sky-800">{breakdown.cr}</strong> | Manual:{" "}
                <strong className="text-indigo-800">{breakdown.manual}</strong>
              </div>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 p-3.5">
              <div className="text-[11px] font-semibold text-slate-500">
                Unit / SN Terdaftar ({uniqueUnits.length})
              </div>
              {uniqueUnits.length === 0 ? (
                <div className="text-xs text-slate-500 mt-1">Belum ada SN tercatat</div>
              ) : (
                <div className="mt-1 space-y-0.5 max-h-14 overflow-y-auto">
                  {uniqueUnits.map((u) => (
                    <div key={u.sn} className="text-[11px] text-[#0F1C2E] truncate">
                      <span className="font-mono font-bold">{u.sn}</span>
                      {u.machineType ? <span className="text-slate-500"> ({u.machineType})</span> : null}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white rounded-xl border border-emerald-200 p-3.5">
              <div className="text-[11px] font-semibold text-emerald-800">Akumulasi Pemakaian</div>
              <div className="text-sm font-extrabold text-emerald-900 mt-0.5 font-mono tabular-nums">
                BW: +{totalBwUsage.toLocaleString("id-ID")}
              </div>
              <div className="text-xs font-bold text-indigo-800 mt-0.5 font-mono tabular-nums">
                Warna: +{totalColorUsage.toLocaleString("id-ID")}
              </div>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 p-3.5">
              <div className="text-[11px] font-semibold text-slate-500">Counter &amp; Kunjungan Terakhir</div>
              <div className="text-base font-extrabold text-[#0F1C2E] mt-0.5 font-mono tabular-nums">
                {latestCounter != null ? latestCounter.toLocaleString("id-ID") : "-"}
              </div>
              <div className="text-[11px] text-slate-600 mt-0.5">
                Tanggal: <strong className="text-[#0F1C2E]">{latestEntry?.tanggal || "-"}</strong>
              </div>
            </div>
          </div>

          {/* Action Bar Import & Export Khusus Klien */}
          <div className="bg-white rounded-xl border border-slate-200 p-3.5 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleExportExcel}
                disabled={filteredEntries.length === 0 || exportingExcel}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
                {exportingExcel ? "Menyiapkan..." : "Export Excel (.xlsx)"}
              </button>

              <button
                type="button"
                onClick={handleExportPdf}
                disabled={filteredEntries.length === 0 || exportingPdf}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#0F1C2E] text-white text-xs font-semibold hover:bg-[#192F4D] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                {exportingPdf ? "Menyiapkan..." : "Cetak / PDF"}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleDownloadTemplate}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-[#0F1C2E] hover:bg-slate-50 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                Download Template
              </button>

              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.csv"
                onChange={handleFileSelected}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={importing}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-emerald-300 bg-emerald-50 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 disabled:opacity-50 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                Import Excel/CSV
              </button>
            </div>
          </div>

          {/* Preview Import */}
          {importPreview && (
            <div className="rounded-xl border border-sky-300 bg-sky-50 p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div>
                <div className="font-bold text-[#0F1C2E]">
                  Siap Import dari &ldquo;{importPreview.fileName}&rdquo;
                </div>
                <div className="text-slate-700 mt-0.5">
                  <strong>{importPreview.validRows.length.toLocaleString("id-ID")}</strong> baris valid siap disimpan untuk{" "}
                  <strong>{target.clientName}</strong>
                  {importPreview.invalidCount > 0 ? (
                    <span className="text-rose-700 font-semibold">
                      {" "}
                      ({importPreview.invalidCount} baris dilewati)
                    </span>
                  ) : null}
                </div>
                {importPreview.sampleErrors.length > 0 && (
                  <ul className="mt-1 list-disc list-inside text-[11px] text-rose-700">
                    {importPreview.sampleErrors.map((err, i) => (
                      <li key={i}>{err}</li>
                    ))}
                  </ul>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleConfirmImport}
                  disabled={importing}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-700 text-white font-semibold hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                  {importing ? "Mengimpor..." : "Simpan ke Database"}
                </button>
                <button
                  type="button"
                  onClick={() => setImportPreview(null)}
                  disabled={importing}
                  className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-slate-700 font-semibold hover:bg-slate-50 cursor-pointer"
                >
                  Batal
                </button>
              </div>
            </div>
          )}

          {statusMsg && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-900 flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                {statusMsg}
              </span>
              <button type="button" aria-label="Tutup pesan" onClick={() => setStatusMsg("")} className="cursor-pointer">
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          )}

          {errorMsg && (
            <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-800 flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                {errorMsg}
              </span>
              <button
                type="button"
                onClick={() => loadClientCardHistory(target)}
                className="px-2.5 py-1 rounded-lg bg-rose-100 text-rose-900 hover:bg-rose-200 font-semibold cursor-pointer"
              >
                Coba Lagi
              </button>
            </div>
          )}

          {/* Filter Internal Modal */}
          <div className="bg-white rounded-xl border border-slate-200 p-3.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
            <div>
              <label htmlFor="kartu-modal-sn" className="block text-[11px] font-bold text-[#0F1C2E] mb-1">
                Filter SN / Unit Mesin
              </label>
              <select
                id="kartu-modal-sn"
                value={snFilter}
                onChange={(e) => setSnFilter(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white text-[#0F1C2E] cursor-pointer"
              >
                <option value="ALL">Semua SN milik klien ini ({uniqueUnits.length})</option>
                {uniqueUnits.map((u) => (
                  <option key={u.sn} value={u.sn}>
                    {u.sn} {u.machineType ? `(${u.machineType})` : ""}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="kartu-modal-source" className="block text-[11px] font-bold text-[#0F1C2E] mb-1">
                Status / Sumber
              </label>
              <select
                id="kartu-modal-source"
                value={sourceFilter}
                onChange={(e) => setSourceFilter(e.target.value as "ALL" | "PM" | "CR" | "MANUAL")}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white text-[#0F1C2E] cursor-pointer"
              >
                <option value="ALL">Semua ({entries.length})</option>
                <option value="PM">PM ({breakdown.pm})</option>
                <option value="CR">CR / Service ({breakdown.cr})</option>
                <option value="MANUAL">Manual ({breakdown.manual})</option>
              </select>
            </div>

            <div>
              <label htmlFor="kartu-modal-year" className="block text-[11px] font-bold text-[#0F1C2E] mb-1">
                Tahun
              </label>
              <select
                id="kartu-modal-year"
                value={yearFilter}
                onChange={(e) => setYearFilter(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white text-[#0F1C2E] cursor-pointer"
              >
                <option value="">Semua Tahun</option>
                {availableYears.map((yr) => (
                  <option key={yr} value={yr}>
                    {yr}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="kartu-modal-month" className="block text-[11px] font-bold text-[#0F1C2E] mb-1">
                Bulan
              </label>
              <select
                id="kartu-modal-month"
                value={monthFilter}
                onChange={(e) => setMonthFilter(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white text-[#0F1C2E] cursor-pointer"
              >
                <option value="">Semua Bulan</option>
                {MONTHS.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="kartu-modal-search" className="block text-[11px] font-bold text-[#0F1C2E] mb-1">
                Cari Kerusakan / Teknisi
              </label>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" aria-hidden="true" />
                <input
                  id="kartu-modal-search"
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Kerusakan, perbaikan, teknisi..."
                  className="w-full pl-8 pr-7 py-2 rounded-xl border border-slate-300 text-xs bg-white text-[#0F1C2E]"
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
            </div>
          </div>

          {/* Tabel Histori Kartu Pelanggan */}
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left whitespace-nowrap">
                <thead className="bg-[#0F1C2E] text-white">
                  <tr>
                    <th className="p-2.5 text-center w-10">No</th>
                    <th className="p-2.5">Tanggal</th>
                    <th className="p-2.5">SN &amp; Tipe Mesin</th>
                    <th className="p-2.5">Masuk</th>
                    <th className="p-2.5">Keluar</th>
                    <th className="p-2.5">Kerusakan</th>
                    <th className="p-2.5">Perbaikan</th>
                    <th className="p-2.5">Suku Cadang</th>
                    <th className="p-2.5 text-center">Status</th>
                    <th className="p-2.5 text-right">Counter Awal (BW)</th>
                    <th className="p-2.5 text-right">Counter Akhir (BW)</th>
                    <th className="p-2.5 text-right">Counter Awal (Warna)</th>
                    <th className="p-2.5 text-right">Counter Akhir (Warna)</th>
                    <th className="p-2.5 text-right">Total Pemakaian</th>
                    <th className="p-2.5">Teknisi</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <tr>
                      <td colSpan={15} className="p-8 text-center text-slate-500">
                        Memuat seluruh riwayat PM, CR/Service, dan Entri Manual untuk {target.clientName}...
                      </td>
                    </tr>
                  ) : filteredEntries.length === 0 ? (
                    <tr>
                      <td colSpan={15} className="p-8 text-center text-slate-500 space-y-2">
                        <p>
                          {entries.length === 0
                            ? `Belum ada riwayat Kartu Pelanggan untuk ${target.clientName}.`
                            : "Tidak ada riwayat yang cocok dengan filter di atas."}
                        </p>
                        {(snFilter !== "ALL" || sourceFilter !== "ALL" || yearFilter || monthFilter || searchQuery) && (
                          <button
                            type="button"
                            onClick={() => {
                              setSnFilter("ALL");
                              setSourceFilter("ALL");
                              setYearFilter("");
                              setMonthFilter("");
                              setSearchQuery("");
                            }}
                            className="px-3 py-1.5 rounded-lg border border-slate-300 text-[#0F1C2E] font-semibold hover:bg-slate-50 cursor-pointer"
                          >
                            Reset Filter
                          </button>
                        )}
                      </td>
                    </tr>
                  ) : (
                    filteredEntries.map((r, idx) => {
                      const masukFmt = formatNormalizedTime(r.masuk);
                      const keluarFmt = formatNormalizedTime(r.keluar);
                      const dur = calculateDurationLabel(r.masuk, r.keluar);
                      const c1 = Number(r.counter_1 || 0);
                      const c2 = Number(r.counter_2 || 0);
                      const bwUsage = Math.max(0, c2 - c1);
                      const cc1 = Number(r.counter_color_awal || 0);
                      const cc2 = Number(r.counter_color_akhir || 0);
                      const colorUsage = Math.max(0, cc2 - cc1);
                      const totalCopy = bwUsage + colorUsage;
                      return (
                        <tr key={r.id} className="border-b hover:bg-slate-50/70 align-top">
                          <td className="p-2.5 text-center text-slate-500 tabular-nums">{idx + 1}</td>
                          <td className="p-2.5 font-semibold text-[#0F1C2E] tabular-nums">
                            {r.tanggal || "-"}
                          </td>
                          <td className="p-2.5 whitespace-normal min-w-[140px] max-w-[190px]">
                            <div className="font-mono font-bold text-[#0F1C2E]">{r.sn || "-"}</div>
                            {r.machine_type && (
                              <div className="text-[11px] text-slate-500">{r.machine_type}</div>
                            )}
                          </td>
                          <td className="p-2.5 tabular-nums font-medium">{masukFmt}</td>
                          <td className="p-2.5 tabular-nums">
                            <div className="font-medium">{keluarFmt}</div>
                            {dur.label !== "-" && (
                              <div
                                className={`text-[10px] font-semibold ${
                                  dur.isInvalid ? "text-rose-700" : "text-emerald-700"
                                }`}
                              >
                                {dur.label}
                              </div>
                            )}
                          </td>
                          <td className="p-2.5 whitespace-normal min-w-[150px] max-w-[200px]">
                            {r.kerusakan || "-"}
                          </td>
                          <td className="p-2.5 whitespace-normal min-w-[170px] max-w-[220px]">
                            {r.perbaikan || "-"}
                          </td>
                          <td className="p-2.5 whitespace-normal min-w-[140px] max-w-[180px] text-teal-800 font-medium">
                            {r.suku_cadang || "-"}
                          </td>
                          <td className="p-2.5 text-center">
                            <span
                              className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${getStatusBadgeClass(r.status)}`}
                            >
                              {r.status}
                            </span>
                            {r.source === "MANUAL" && (
                              <div className="text-[9px] text-slate-500 mt-0.5">Manual</div>
                            )}
                          </td>
                          <td className="p-2.5 text-right font-mono tabular-nums">
                            {r.counter_1 != null ? (
                              c1.toLocaleString("id-ID")
                            ) : (
                              <span className="text-slate-400">-</span>
                            )}
                          </td>
                          <td className="p-2.5 text-right font-mono tabular-nums">
                            {r.counter_2 != null ? (
                              <div>
                                <div className="font-semibold text-[#0F1C2E]">
                                  {c2.toLocaleString("id-ID")}
                                </div>
                                {bwUsage > 0 && (
                                  <div className="text-[10px] font-bold text-emerald-700">
                                    +{bwUsage.toLocaleString("id-ID")} copy
                                  </div>
                                )}
                              </div>
                            ) : (
                              <span className="text-slate-400">-</span>
                            )}
                          </td>
                          <td className="p-2.5 text-right font-mono tabular-nums">
                            {cc1 === 0 && cc2 === 0 ? (
                              <span className="text-slate-400">-</span>
                            ) : (
                              cc1.toLocaleString("id-ID")
                            )}
                          </td>
                          <td className="p-2.5 text-right font-mono tabular-nums">
                            {cc1 === 0 && cc2 === 0 ? (
                              <span className="text-slate-400">-</span>
                            ) : (
                              <div>
                                <div className="font-semibold text-[#0F1C2E]">
                                  {cc2.toLocaleString("id-ID")}
                                </div>
                                {colorUsage > 0 && (
                                  <div className="text-[10px] font-bold text-indigo-700">
                                    +{colorUsage.toLocaleString("id-ID")} copy
                                  </div>
                                )}
                              </div>
                            )}
                          </td>
                          <td className="p-2.5 text-right font-mono tabular-nums font-bold text-[#0F1C2E]">
                            {totalCopy > 0 ? `+${totalCopy.toLocaleString("id-ID")}` : "-"}
                          </td>
                          <td className="p-2.5 font-semibold">{r.technician_name || "-"}</td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
