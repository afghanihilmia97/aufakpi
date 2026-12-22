"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  X,
  FileSpreadsheet,
  FileText,
  Download,
  Upload,
  Search,
  ExternalLink,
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

export interface ServiceReportRow {
  id: string;
  report_date: string;
  client_name: string;
  machine_type?: string | null;
  sn?: string | null;
  counter_awal?: number | null;
  counter_akhir?: number | null;
  counter_color_awal?: number | null;
  counter_color_akhir?: number | null;
  jam_masuk?: string | null;
  jam_keluar?: string | null;
  issue?: string | null;
  action_taken?: string | null;
  technician_name?: string | null;
  branch_name?: string | null;
  created_at?: string | null;
}

export interface ClientHistoryTarget {
  clientName: string;
  defaultSn?: string;
  defaultMachineType?: string;
  defaultBranch?: string;
}

interface ClientServiceHistoryModalProps {
  target: ClientHistoryTarget | null;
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

function parseCounterInt(val: unknown): number {
  if (val == null || val === "") return 0;
  if (typeof val === "number" && Number.isFinite(val)) return Math.max(0, Math.round(val));
  const cleaned = String(val).replace(/[^\d-]/g, "");
  if (!cleaned || cleaned === "-") return 0;
  const n = Number(cleaned);
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : 0;
}

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function ClientServiceHistoryModal({
  target,
  onClose,
  onDataChanged,
}: ClientServiceHistoryModalProps) {
  const [rows, setRows] = useState<ServiceReportRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [statusMsg, setStatusMsg] = useState("");

  // Filter internal di dalam modal
  const [snFilter, setSnFilter] = useState("ALL");
  const [yearFilter, setYearFilter] = useState("");
  const [monthFilter, setMonthFilter] = useState("");
  const [searchQuery, setSearchQuery] = useState("");

  // State export & import khusus klien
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

  async function loadClientHistory(currentTarget: ClientHistoryTarget) {
    setLoading(true);
    setErrorMsg("");
    try {
      const qs = new URLSearchParams();
      if (currentTarget.clientName) qs.set("client", currentTarget.clientName);
      if (currentTarget.defaultSn) qs.set("sn", currentTarget.defaultSn);
      const res = await fetch(`/api/teknisi/service-reports?${qs.toString()}`);
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error || "Gagal memuat histori service klien.");
        setRows([]);
      } else {
        const list = (json.data || []) as ServiceReportRow[];
        list.sort((a, b) => {
          const cmp = (b.report_date || "").localeCompare(a.report_date || "");
          if (cmp !== 0) return cmp;
          return (b.created_at || "").localeCompare(a.created_at || "");
        });
        setRows(list);
      }
    } catch {
      setErrorMsg("Koneksi terganggu saat memuat histori service klien.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!target) return;
    setSnFilter("ALL");
    setYearFilter("");
    setMonthFilter("");
    setSearchQuery("");
    setStatusMsg("");
    setErrorMsg("");
    setImportPreview(null);
    loadClientHistory(target);
  }, [target]);

  useEffect(() => {
    if (!target) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [target, onClose]);

  // Daftar unit / SN unik milik klien
  const uniqueUnits = useMemo(() => {
    const map = new Map<string, { sn: string; machineType: string }>();
    for (const r of rows) {
      const sn = String(r.sn || "").trim();
      const mt = String(r.machine_type || "").trim();
      if (!sn) continue;
      const key = sn.toUpperCase().replace(/\s+/g, "");
      if (!map.has(key)) {
        map.set(key, { sn, machineType: mt });
      }
    }
    return Array.from(map.values());
  }, [rows]);

  // Daftar cabang unik klien
  const clientBranches = useMemo(() => {
    const set = new Set<string>();
    for (const r of rows) {
      if (r.branch_name?.trim()) set.add(r.branch_name.trim());
    }
    if (set.size === 0 && target?.defaultBranch) set.add(target.defaultBranch);
    return Array.from(set);
  }, [rows, target]);

  // Daftar tahun unik yang tersedia
  const availableYears = useMemo(() => {
    const set = new Set<string>();
    for (const r of rows) {
      const yr = String(r.report_date || "").slice(0, 4);
      if (/^\d{4}$/.test(yr)) set.add(yr);
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [rows]);

  // Baris terfilter sesuai filter internal modal
  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return rows.filter((r) => {
      if (snFilter !== "ALL") {
        const normRowSn = String(r.sn || "").trim().toUpperCase().replace(/\s+/g, "");
        const normTargetSn = snFilter.toUpperCase().replace(/\s+/g, "");
        if (normRowSn !== normTargetSn) return false;
      }
      if (yearFilter) {
        if (!String(r.report_date || "").startsWith(yearFilter)) return false;
      }
      if (monthFilter) {
        const mo = String(r.report_date || "").slice(5, 7);
        if (mo !== monthFilter) return false;
      }
      if (q) {
        const hay = `${r.issue || ""} ${r.action_taken || ""} ${r.technician_name || ""} ${r.sn || ""} ${r.machine_type || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [rows, snFilter, yearFilter, monthFilter, searchQuery]);

  // Counter terakhir, tanggal service terakhir, dan akumulasi pemakaian BW & Warna
  const latestRecord = rows[0] || null;
  const latestCounter =
    latestRecord != null
      ? Number(latestRecord.counter_akhir || latestRecord.counter_awal || 0)
      : null;

  const totalBwUsage = useMemo(
    () =>
      filteredRows.reduce(
        (acc, r) => acc + Math.max(0, Number(r.counter_akhir || 0) - Number(r.counter_awal || 0)),
        0
      ),
    [filteredRows]
  );

  const totalColorUsage = useMemo(
    () =>
      filteredRows.reduce(
        (acc, r) =>
          acc + Math.max(0, Number(r.counter_color_akhir || 0) - Number(r.counter_color_awal || 0)),
        0
      ),
    [filteredRows]
  );

  if (!target) return null;

  const todayIso = new Date().toISOString().slice(0, 10);
  const fileSlug = sanitizeFileSlug(target.clientName);
  const primaryBranch = clientBranches[0] || target.defaultBranch || "-";

  // 1. Export Excel (.xlsx via exceljs)
  async function handleExportExcel() {
    if (!target || filteredRows.length === 0) return;
    setExportingExcel(true);
    setErrorMsg("");
    try {
      const ExcelJS = (await import("exceljs")).default;
      const wb = new ExcelJS.Workbook();
      wb.creator = "PT Aufa Jaya Indonesia";
      wb.created = new Date();

      const ws = wb.addWorksheet("Histori Service", {
        pageSetup: {
          paperSize: 9,
          orientation: "landscape",
          fitToPage: true,
          fitToWidth: 1,
          fitToHeight: 0,
        },
      });

      // Kop
      ws.mergeCells("A1:R1");
      const kop = ws.getCell("A1");
      kop.value = "PT AUFA JAYA INDONESIA - HISTORI SERVICE KLIEN";
      kop.font = { name: "Calibri", size: 14, bold: true, color: { argb: "FFFFFFFF" } };
      kop.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F1C2E" } };
      kop.alignment = { horizontal: "center", vertical: "middle" };
      ws.getRow(1).height = 28;

      ws.mergeCells("A2:R2");
      const info1 = ws.getCell("A2");
      info1.value = `Klien: ${target.clientName} | Cabang: ${clientBranches.join(", ") || "-"} | Total Service: ${filteredRows.length} kunjungan | Pemakaian BW: +${totalBwUsage.toLocaleString("id-ID")} | Pemakaian Warna: +${totalColorUsage.toLocaleString("id-ID")}`;
      info1.font = { name: "Calibri", size: 10.5, bold: true, color: { argb: "FF0F1C2E" } };
      info1.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF5F7FA" } };
      info1.alignment = { horizontal: "center", vertical: "middle" };
      ws.getRow(2).height = 20;

      ws.addRow([]);

      const headers = [
        "No",
        "Tanggal",
        "Tipe Mesin",
        "SN",
        "Jam Masuk",
        "Jam Keluar",
        "Durasi",
        "Counter Awal (BW)",
        "Counter Akhir (BW)",
        "Pemakaian BW",
        "Counter Awal (Warna)",
        "Counter Akhir (Warna)",
        "Pemakaian Warna",
        "Total Pemakaian",
        "Teknisi",
        "Cabang",
        "Keluhan",
        "Tindakan / Solusi",
      ];
      const headerRow = ws.addRow(headers);
      headerRow.height = 22;
      headerRow.eachCell((cell) => {
        cell.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FFFFFFFF" } };
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F1C2E" } };
        cell.alignment = { horizontal: "center", vertical: "middle" };
        cell.border = {
          top: { style: "thin", color: { argb: "FFCBD5E1" } },
          bottom: { style: "thin", color: { argb: "FFCBD5E1" } },
          left: { style: "thin", color: { argb: "FFCBD5E1" } },
          right: { style: "thin", color: { argb: "FFCBD5E1" } },
        };
      });

      filteredRows.forEach((r, idx) => {
        const cAwal = Number(r.counter_awal || 0);
        const cAkhir = Number(r.counter_akhir || 0);
        const bwUsage = Math.max(0, cAkhir - cAwal);
        const ccAwal = Number(r.counter_color_awal || 0);
        const ccAkhir = Number(r.counter_color_akhir || 0);
        const colorUsage = Math.max(0, ccAkhir - ccAwal);
        const totalUsage = bwUsage + colorUsage;
        const masukFmt = formatNormalizedTime(r.jam_masuk);
        const keluarFmt = formatNormalizedTime(r.jam_keluar);
        const dur = calculateDurationLabel(r.jam_masuk, r.jam_keluar);
        const dataRow = ws.addRow([
          idx + 1,
          r.report_date || "-",
          r.machine_type || "-",
          r.sn || "-",
          masukFmt,
          keluarFmt,
          dur.label,
          cAwal,
          cAkhir,
          bwUsage,
          ccAwal,
          ccAkhir,
          colorUsage,
          totalUsage,
          r.technician_name || "-",
          r.branch_name || "-",
          r.issue || "-",
          r.action_taken || "-",
        ]);
        dataRow.eachCell((cell, colNum) => {
          cell.font = { name: "Calibri", size: 9.5, color: { argb: "FF0F1C2E" } };
          cell.border = {
            top: { style: "thin", color: { argb: "FFE2E8F0" } },
            bottom: { style: "thin", color: { argb: "FFE2E8F0" } },
            left: { style: "thin", color: { argb: "FFE2E8F0" } },
            right: { style: "thin", color: { argb: "FFE2E8F0" } },
          };
          if (idx % 2 === 1) {
            cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF8FAFC" } };
          }
          if ([1, 2, 5, 6, 7].includes(colNum)) {
            cell.alignment = { horizontal: "center", vertical: "top" };
          } else if (colNum >= 8 && colNum <= 14) {
            cell.numFmt = "#,##0";
            cell.alignment = { horizontal: "right", vertical: "top" };
          } else {
            cell.alignment = { horizontal: "left", vertical: "top", wrapText: true };
          }
        });
      });

      // Auto-width kolom
      const minWidths = [5, 13, 18, 16, 11, 11, 14, 15, 15, 14, 16, 16, 14, 15, 18, 14, 28, 32];
      ws.columns.forEach((col, i) => {
        let maxLen = minWidths[i] || 14;
        col.eachCell?.({ includeEmpty: false }, (cell, rowNum) => {
          if (rowNum <= 3) return;
          const len = String(cell.value ?? "").length;
          if (len + 2 > maxLen) maxLen = Math.min(45, len + 2);
        });
        col.width = maxLen;
      });

      const out = await wb.xlsx.writeBuffer();
      triggerBlobDownload(
        new Blob([out], {
          type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        }),
        `Histori-Service-${fileSlug}-${todayIso}.xlsx`
      );
    } catch {
      setErrorMsg("Gagal membuat file Export Excel.");
    } finally {
      setExportingExcel(false);
    }
  }

  // 2. Export PDF (jspdf Landscape A4)
  async function handleExportPdf() {
    if (!target || filteredRows.length === 0) return;
    setExportingPdf(true);
    setErrorMsg("");
    try {
      const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([
        import("jspdf"),
        import("jspdf-autotable"),
      ]);

      const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
      const pageWidth = doc.internal.pageSize.getWidth();

      // Kop PT Aufa Jaya Indonesia
      doc.setFillColor(15, 28, 46);
      doc.rect(24, 18, pageWidth - 48, 42, "F");
      doc.setTextColor(255, 255, 255);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(13);
      doc.text("PT. AUFA JAYA INDONESIA", pageWidth / 2, 34, { align: "center" });
      doc.setFontSize(10);
      doc.text(`HISTORI SERVICE KLIEN - ${target.clientName.toUpperCase()}`, pageWidth / 2, 49, {
        align: "center",
      });

      doc.setTextColor(51, 65, 85);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8.5);
      doc.text(
        `Cabang: ${clientBranches.join(", ") || "-"}  |  Total Service: ${filteredRows.length}  |  Pemakaian BW: +${totalBwUsage.toLocaleString("id-ID")}  |  Warna: +${totalColorUsage.toLocaleString("id-ID")}  |  Dicetak: ${todayIso}`,
        pageWidth / 2,
        72,
        { align: "center" }
      );

      const head = [[
        "No",
        "Tanggal",
        "Tipe Mesin",
        "SN",
        "Jam Kerja",
        "Awal (BW)",
        "Akhir (BW)",
        "Awal (Warna)",
        "Akhir (Warna)",
        "Total",
        "Teknisi",
        "Cabang",
        "Keluhan",
        "Tindakan / Solusi",
      ]];

      const body = filteredRows.map((r, idx) => {
        const cAwal = Number(r.counter_awal || 0);
        const cAkhir = Number(r.counter_akhir || 0);
        const bwUsage = Math.max(0, cAkhir - cAwal);
        const ccAwal = Number(r.counter_color_awal || 0);
        const ccAkhir = Number(r.counter_color_akhir || 0);
        const colorUsage = Math.max(0, ccAkhir - ccAwal);
        const totalCopy = bwUsage + colorUsage;
        const hasColor = ccAwal > 0 || ccAkhir > 0;
        const masukFmt = formatNormalizedTime(r.jam_masuk);
        const keluarFmt = formatNormalizedTime(r.jam_keluar);
        const dur = calculateDurationLabel(r.jam_masuk, r.jam_keluar);
        const jamStr =
          masukFmt === "-" && keluarFmt === "-"
            ? "-"
            : dur.label !== "-"
              ? `${masukFmt}-${keluarFmt}\n(${dur.label})`
              : `${masukFmt}-${keluarFmt}`;
        return [
          String(idx + 1),
          r.report_date || "-",
          r.machine_type || "-",
          r.sn || "-",
          jamStr,
          cAwal.toLocaleString("id-ID"),
          `${cAkhir.toLocaleString("id-ID")}${bwUsage > 0 ? `\n(+${bwUsage.toLocaleString("id-ID")})` : ""}`,
          hasColor ? ccAwal.toLocaleString("id-ID") : "-",
          hasColor
            ? `${ccAkhir.toLocaleString("id-ID")}${colorUsage > 0 ? `\n(+${colorUsage.toLocaleString("id-ID")})` : ""}`
            : "-",
          totalCopy > 0 ? `+${totalCopy.toLocaleString("id-ID")}` : "-",
          r.technician_name || "-",
          r.branch_name || "-",
          r.issue || "-",
          r.action_taken || "-",
        ];
      });

      autoTable(doc, {
        startY: 82,
        margin: { left: 20, right: 20 },
        head,
        body,
        styles: {
          fontSize: 6.5,
          cellPadding: 2.6,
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
          2: { cellWidth: 58 },
          3: { cellWidth: 52 },
          4: { cellWidth: 54, halign: "center" },
          5: { cellWidth: 44, halign: "right" },
          6: { cellWidth: 48, halign: "right" },
          7: { cellWidth: 44, halign: "right" },
          8: { cellWidth: 48, halign: "right" },
          9: { cellWidth: 40, halign: "right" },
          10: { cellWidth: 54 },
          11: { cellWidth: 44 },
          12: { cellWidth: 112 },
          13: { cellWidth: 120 },
        },
      });

      doc.save(`Histori-Service-${fileSlug}-${todayIso}.pdf`);
    } catch {
      setErrorMsg("Gagal membuat file Export PDF.");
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
      const ws = wb.addWorksheet("Template Service Klien");

      const headers = [
        "Tanggal",
        "Tipe Mesin",
        "SN",
        "Jam Masuk",
        "Jam Keluar",
        "Counter Awal (BW)",
        "Counter Akhir (BW)",
        "Counter Awal (Warna)",
        "Counter Akhir (Warna)",
        "Teknisi",
        "Cabang",
        "Keluhan",
        "Tindakan",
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
        sampleUnit?.machineType || target.defaultMachineType || "Canon iR ADV 4545",
        sampleUnit?.sn || target.defaultSn || "SN123456",
        "09:00",
        "10:30",
        125000,
        125450,
        0,
        0,
        latestRecord?.technician_name || "Nama Teknisi",
        primaryBranch !== "-" ? primaryBranch : "Jakarta",
        "Paper jam di tray 1",
        "Bersihkan pickup roller dan test print normal",
      ]);

      ws.columns.forEach((col, i) => {
        col.width = [14, 22, 18, 12, 12, 16, 16, 18, 18, 20, 15, 28, 34][i] || 16;
      });

      const out = await wb.xlsx.writeBuffer();
      triggerBlobDownload(
        new Blob([out], {
          type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        }),
        `Template-Service-${fileSlug}.xlsx`
      );
    } catch {
      setErrorMsg("Gagal membuat file Template Excel.");
    }
  }

  // 4. Parse file Import Excel/CSV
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
      const fallbackMachineType = defaultUnit?.machineType || target.defaultMachineType || "";
      const fallbackBranch = primaryBranch !== "-" ? primaryBranch : "";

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

        const rawDate = pick(normMap, ["tanggal", "report_date", "tanggal_service", "tanggal_laporan", "tgl", "date"]);
        const reportDate = parseFlexibleDate(rawDate);
        if (!reportDate) {
          invalidCount += 1;
          if (sampleErrors.length < 5) {
            sampleErrors.push(`Baris ${i + 2}: Tanggal tidak valid ("${String(rawDate || "-")}")`);
          }
          continue;
        }

        const clientVal = String(
          pick(normMap, ["klien", "client_name", "nama_klien", "customer", "perusahaan", "pt"]) ||
            target.clientName
        ).trim();
        const machineTypeVal = String(
          pick(normMap, ["tipe_mesin", "machine_type", "tipe", "type", "mesin", "model"]) ||
            fallbackMachineType
        ).trim();
        const snVal = String(
          pick(normMap, ["sn", "serial_number", "no_sn", "sn_mesin"]) || fallbackSn
        ).trim();
        const counterAwal = parseCounterInt(
          pick(normMap, ["counter_awal_bw", "counter_awal", "counter_1", "counter_start", "awal_counter", "cnt_awal"])
        );
        const counterAkhir = parseCounterInt(
          pick(normMap, ["counter_akhir_bw", "counter_akhir", "counter_2", "counter_end", "akhir_counter", "cnt_akhir"])
        );
        const counterColorAwal = parseCounterInt(
          pick(normMap, [
            "counter_awal_warna",
            "counter_color_awal",
            "counter_warna_awal",
            "color_awal",
            "warna_awal",
            "counter_color_start",
          ])
        );
        const counterColorAkhir = parseCounterInt(
          pick(normMap, [
            "counter_akhir_warna",
            "counter_color_akhir",
            "counter_warna_akhir",
            "color_akhir",
            "warna_akhir",
            "counter_color_end",
          ])
        );
        const jamMasuk =
          normalizeTimeInputValue(
            pick(normMap, ["jam_masuk", "masuk", "time_in", "jam_mulai", "start_time"]) as
              | string
              | number
              | null
          ) || null;
        const jamKeluar =
          normalizeTimeInputValue(
            pick(normMap, ["jam_keluar", "keluar", "time_out", "jam_selesai", "end_time"]) as
              | string
              | number
              | null
          ) || null;
        const techVal = String(
          pick(normMap, ["teknisi", "technician_name", "nama_teknisi"]) || ""
        ).trim();
        const branchVal = String(
          pick(normMap, ["cabang", "branch_name", "nama_cabang", "branch"]) || fallbackBranch
        ).trim();
        const issueVal = String(
          pick(normMap, ["keluhan", "issue", "keluhan_awal", "kerusakan", "keluhan_kerusakan"]) || ""
        ).trim();
        const actionVal = String(
          pick(normMap, ["tindakan", "tindakan_solusi", "action_taken", "tindakan_perbaikan", "solusi", "perbaikan"]) || ""
        ).trim();

        validRows.push({
          report_date: reportDate,
          client_name: clientVal || target.clientName,
          machine_type: machineTypeVal || null,
          sn: snVal || null,
          counter_awal: counterAwal,
          counter_akhir: counterAkhir,
          counter_color_awal: counterColorAwal,
          counter_color_akhir: counterColorAkhir,
          jam_masuk: jamMasuk,
          jam_keluar: jamKeluar,
          technician_name: techVal || null,
          branch_name: branchVal || null,
          issue: issueVal || null,
          action_taken: actionVal || null,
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
      const res = await fetch("/api/teknisi/service-reports/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rows: importPreview.validRows }),
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error || "Gagal mengimpor histori service klien.");
      } else {
        const insertedCount = Number(json.inserted || importPreview.validRows.length);
        setStatusMsg(
          `Berhasil mengimpor ${insertedCount.toLocaleString("id-ID")} baris histori service untuk ${target.clientName}.`
        );
        setImportPreview(null);
        await loadClientHistory(target);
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
      className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-3 sm:p-5"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="client-history-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-2xl max-w-6xl w-full max-h-[92vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden"
      >
        {/* Header Modal */}
        <div className="bg-[#0F1C2E] text-white px-5 py-4 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-widest text-[#00A8E8]">
              Laporan Service (Sewa) | PT Aufa Jaya Indonesia
            </p>
            <h2
              id="client-history-modal-title"
              className="text-base sm:text-lg font-extrabold tracking-tight flex items-center gap-2 mt-0.5 truncate"
            >
              <History className="w-5 h-5 text-[#00A8E8] shrink-0" aria-hidden="true" />
              <span className="truncate">Histori Service Klien - {target.clientName}</span>
            </h2>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/teknisi/kartu-pelanggan"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-semibold transition"
            >
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              Lihat Kartu Pelanggan
            </Link>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup modal histori service klien"
              className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Body Scrollable */}
        <div className="p-5 overflow-y-auto space-y-4 flex-1 bg-[#F5F7FA]">
          {/* KPI Mini Cards */}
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
              <div className="text-[11px] font-semibold text-slate-500">Total Kunjungan Service</div>
              <div className="text-xl font-extrabold text-[#0F1C2E] mt-0.5 tabular-nums">
                {rows.length.toLocaleString("id-ID")}
                <span className="text-xs font-semibold text-slate-500 ml-1.5">kunjungan</span>
              </div>
              {filteredRows.length !== rows.length && (
                <div className="text-[11px] text-sky-700 font-semibold mt-0.5">
                  Tampil: {filteredRows.length.toLocaleString("id-ID")} sesuai filter
                </div>
              )}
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
              <div className="text-[11px] font-semibold text-slate-500">Counter &amp; Service Terakhir</div>
              <div className="text-base font-extrabold text-[#0F1C2E] mt-0.5 font-mono tabular-nums">
                {latestCounter != null ? latestCounter.toLocaleString("id-ID") : "-"}
              </div>
              <div className="text-[11px] text-slate-600 mt-0.5">
                Tanggal: <strong className="text-[#0F1C2E]">{latestRecord?.report_date || "-"}</strong>
              </div>
            </div>
          </div>

          {/* Action Bar Import & Export Khusus Klien */}
          <div className="bg-white rounded-xl border border-slate-200 p-3.5 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleExportExcel}
                disabled={filteredRows.length === 0 || exportingExcel}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
                {exportingExcel ? "Menyiapkan..." : "Export Excel (.xlsx)"}
              </button>

              <button
                type="button"
                onClick={handleExportPdf}
                disabled={filteredRows.length === 0 || exportingPdf}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#0F1C2E] text-white text-xs font-semibold hover:bg-[#192F4D] focus:outline-none focus:ring-2 focus:ring-[#00A8E8]/40 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                {exportingPdf ? "Menyiapkan..." : "Export PDF"}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleDownloadTemplate}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-[#0F1C2E] hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-[#00A8E8]/40 cursor-pointer"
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
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-emerald-300 bg-emerald-50 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 disabled:opacity-50 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                Import Excel/CSV
              </button>
            </div>
          </div>

          {/* Preview Import Khusus Klien */}
          {importPreview && (
            <div className="rounded-xl border border-sky-300 bg-sky-50 p-3.5 space-y-2.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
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
                        ({importPreview.invalidCount} baris dilewati karena tanggal tidak valid)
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
            </div>
          )}

          {/* Feedback Status / Error */}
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
                onClick={() => loadClientHistory(target)}
                className="px-2.5 py-1 rounded-lg bg-rose-100 text-rose-900 hover:bg-rose-200 font-semibold cursor-pointer"
              >
                Coba Lagi
              </button>
            </div>
          )}

          {/* Filter Internal di dalam Modal */}
          <div className="bg-white rounded-xl border border-slate-200 p-3.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            <div>
              <label htmlFor="modal-sn-filter" className="block text-[11px] font-bold text-[#0F1C2E] mb-1">
                Filter SN / Unit Mesin
              </label>
              <select
                id="modal-sn-filter"
                value={snFilter}
                onChange={(e) => setSnFilter(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white text-[#0F1C2E] cursor-pointer"
              >
                <option value="ALL">Semua SN / Unit ({uniqueUnits.length})</option>
                {uniqueUnits.map((u) => (
                  <option key={u.sn} value={u.sn}>
                    {u.sn} {u.machineType ? `(${u.machineType})` : ""}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="modal-year-filter" className="block text-[11px] font-bold text-[#0F1C2E] mb-1">
                Tahun
              </label>
              <select
                id="modal-year-filter"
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
              <label htmlFor="modal-month-filter" className="block text-[11px] font-bold text-[#0F1C2E] mb-1">
                Bulan
              </label>
              <select
                id="modal-month-filter"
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
              <label htmlFor="modal-search-input" className="block text-[11px] font-bold text-[#0F1C2E] mb-1">
                Cari Keluhan / Teknisi
              </label>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" aria-hidden="true" />
                <input
                  id="modal-search-input"
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Keluhan, tindakan, teknisi..."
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

          {/* Tabel Histori di dalam Modal */}
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left whitespace-nowrap">
                <thead className="bg-[#0F1C2E] text-white">
                  <tr>
                    <th className="p-2.5 text-center w-10">No</th>
                    <th className="p-2.5">Tanggal</th>
                    <th className="p-2.5">Tipe Mesin</th>
                    <th className="p-2.5">SN</th>
                    <th className="p-2.5">Jam Kerja</th>
                    <th className="p-2.5 text-right">Counter Awal (BW)</th>
                    <th className="p-2.5 text-right">Counter Akhir (BW)</th>
                    <th className="p-2.5 text-right">Counter Awal (Warna)</th>
                    <th className="p-2.5 text-right">Counter Akhir (Warna)</th>
                    <th className="p-2.5 text-right">Total Pemakaian</th>
                    <th className="p-2.5">Teknisi</th>
                    <th className="p-2.5">Cabang</th>
                    <th className="p-2.5">Keluhan</th>
                    <th className="p-2.5">Tindakan / Solusi</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <tr>
                      <td colSpan={14} className="p-8 text-center text-slate-500">
                        Memuat seluruh histori service untuk {target.clientName}...
                      </td>
                    </tr>
                  ) : filteredRows.length === 0 ? (
                    <tr>
                      <td colSpan={14} className="p-8 text-center text-slate-500 space-y-2">
                        <p>
                          {rows.length === 0
                            ? `Belum ada riwayat service tercatat untuk ${target.clientName}.`
                            : "Tidak ada histori service yang cocok dengan filter di atas."}
                        </p>
                        {(snFilter !== "ALL" || yearFilter || monthFilter || searchQuery) && (
                          <button
                            type="button"
                            onClick={() => {
                              setSnFilter("ALL");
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
                    filteredRows.map((r, idx) => {
                      const cAwal = Number(r.counter_awal || 0);
                      const cAkhir = Number(r.counter_akhir || 0);
                      const bwUsage = Math.max(0, cAkhir - cAwal);
                      const ccAwal = Number(r.counter_color_awal || 0);
                      const ccAkhir = Number(r.counter_color_akhir || 0);
                      const colorUsage = Math.max(0, ccAkhir - ccAwal);
                      const totalCopy = bwUsage + colorUsage;
                      const masukFmt = formatNormalizedTime(r.jam_masuk);
                      const keluarFmt = formatNormalizedTime(r.jam_keluar);
                      const dur = calculateDurationLabel(r.jam_masuk, r.jam_keluar);
                      return (
                        <tr key={r.id} className="border-b hover:bg-slate-50/70 align-top">
                          <td className="p-2.5 text-center text-slate-500 tabular-nums">{idx + 1}</td>
                          <td className="p-2.5 font-semibold text-[#0F1C2E] tabular-nums">
                            {r.report_date || "-"}
                          </td>
                          <td className="p-2.5">{r.machine_type || "-"}</td>
                          <td className="p-2.5 font-mono font-semibold text-slate-800">{r.sn || "-"}</td>
                          <td className="p-2.5 tabular-nums">
                            {masukFmt === "-" && keluarFmt === "-" ? (
                              <span className="text-slate-400">-</span>
                            ) : (
                              <div>
                                <div className="font-semibold text-[#0F1C2E]">
                                  {masukFmt} - {keluarFmt}
                                </div>
                                {dur.label !== "-" && (
                                  <div
                                    className={`text-[10px] font-semibold ${
                                      dur.isInvalid ? "text-rose-700" : "text-emerald-700"
                                    }`}
                                  >
                                    {dur.label}
                                  </div>
                                )}
                              </div>
                            )}
                          </td>
                          <td className="p-2.5 text-right font-mono tabular-nums">
                            {cAwal.toLocaleString("id-ID")}
                          </td>
                          <td className="p-2.5 text-right font-mono tabular-nums">
                            <div className="font-semibold text-[#0F1C2E]">
                              {cAkhir.toLocaleString("id-ID")}
                            </div>
                            {bwUsage > 0 && (
                              <div className="text-[11px] font-bold text-emerald-700">
                                +{bwUsage.toLocaleString("id-ID")} copy
                              </div>
                            )}
                          </td>
                          <td className="p-2.5 text-right font-mono tabular-nums">
                            {ccAwal === 0 && ccAkhir === 0 ? (
                              <span className="text-slate-400">-</span>
                            ) : (
                              ccAwal.toLocaleString("id-ID")
                            )}
                          </td>
                          <td className="p-2.5 text-right font-mono tabular-nums">
                            {ccAwal === 0 && ccAkhir === 0 ? (
                              <span className="text-slate-400">-</span>
                            ) : (
                              <div>
                                <div className="font-semibold text-[#0F1C2E]">
                                  {ccAkhir.toLocaleString("id-ID")}
                                </div>
                                {colorUsage > 0 && (
                                  <div className="text-[11px] font-bold text-indigo-700">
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
                          <td className="p-2.5">{r.branch_name || "-"}</td>
                          <td className="p-2.5 whitespace-normal min-w-[180px] max-w-[240px]">
                            {r.issue || "-"}
                          </td>
                          <td className="p-2.5 whitespace-normal min-w-[200px] max-w-[260px]">
                            {r.action_taken || "-"}
                          </td>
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
