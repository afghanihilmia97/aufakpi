"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Building2,
  Calendar,
  Clock,
  CreditCard,
  FileSpreadsheet,
  FileText,
  History,
  Image as ImageIcon,
  MapPin,
  Pencil,
  Phone,
  Printer,
  Trash2,
  User,
  Wrench,
  X,
} from "lucide-react";
import { calculateDurationLabel, formatNormalizedTime } from "@/lib/time-utils";

export interface ServiceCallRecord extends Record<string, unknown> {
  id: string;
  tanggal?: string | null;
  client_name?: string | null;
  issue?: string | null;
  machine_type?: string | null;
  sn?: string | null;
  address?: string | null;
  contact?: string | null;
  technician_name?: string | null;
  technician_wa?: string | null;
  branch_name?: string | null;
  jam_masuk?: string | null;
  jam_keluar?: string | null;
  status?: string | null;
  pembayaran_service?: string | null;
  keterangan?: string | null;
  file_url?: string | null;
  created_at?: string | null;
}

interface ServiceCallDetailModalProps {
  row: ServiceCallRecord;
  allRows: ServiceCallRecord[];
  hasPeriodFilter: boolean;
  canEdit: boolean;
  canDelete: boolean;
  onClose: () => void;
  onSelectRow: (nextRow: ServiceCallRecord) => void;
  onEdit: (target: ServiceCallRecord) => void;
  onDelete: (id: string, meta?: { label?: string }) => Promise<boolean>;
  onPreviewImage: (url: string) => void;
}

function normClient(name: unknown): string {
  return String(name ?? "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

function getTicketDate(r: ServiceCallRecord): string {
  const raw = String(r.tanggal || (r.created_at ? String(r.created_at).slice(0, 10) : "")).trim();
  return raw || "-";
}

function getStatusBadgeClass(status: string): string {
  if (status === "Selesai") return "bg-emerald-100 text-emerald-900 border-emerald-200";
  if (status === "Dalam proses") return "bg-sky-100 text-sky-900 border-sky-200";
  return "bg-amber-100 text-amber-900 border-amber-200";
}

function getHeaderStatusClass(status: string): string {
  if (status === "Selesai") return "bg-emerald-500/20 text-emerald-200 border-emerald-400/40";
  if (status === "Dalam proses") return "bg-[#00A8E8]/25 text-sky-200 border-[#00A8E8]/50";
  return "bg-amber-500/20 text-amber-200 border-amber-400/40";
}

export function ServiceCallDetailModal({
  row,
  allRows,
  hasPeriodFilter,
  canEdit,
  canDelete,
  onClose,
  onSelectRow,
  onEdit,
  onDelete,
  onPreviewImage,
}: ServiceCallDetailModalProps) {
  const [activeTab, setActiveTab] = useState<"detail" | "history">("detail");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [fullRows, setFullRows] = useState<ServiceCallRecord[] | null>(null);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [exporting, setExporting] = useState<"excel" | "pdf" | null>(null);

  useEffect(() => {
    setConfirmDelete(false);
  }, [row.id]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (confirmDelete) {
          setConfirmDelete(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [confirmDelete, onClose]);

  useEffect(() => {
    if (!hasPeriodFilter || fullRows !== null) return;
    let cancelled = false;
    setLoadingHistory(true);
    fetch("/api/teknisi/service-calls")
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!cancelled && json && Array.isArray(json.data)) {
          setFullRows(json.data as ServiceCallRecord[]);
        }
      })
      .catch(() => {
        // Fallback to allRows
      })
      .finally(() => {
        if (!cancelled) setLoadingHistory(false);
      });
    return () => {
      cancelled = true;
    };
  }, [hasPeriodFilter, fullRows]);

  const clientKey = normClient(row.client_name);

  const clientHistory = useMemo(() => {
    const source = fullRows ?? allRows;
    const matched = source.filter((item) => normClient(item.client_name) === clientKey && clientKey.length > 0);
    // Pastikan tiket yang sedang dibuka selalu ada di daftar
    if (!matched.some((m) => m.id === row.id)) {
      matched.push(row);
    }
    return matched.sort((a, b) => {
      const dCmp = getTicketDate(b).localeCompare(getTicketDate(a));
      if (dCmp !== 0) return dCmp;
      return String(b.created_at || "").localeCompare(String(a.created_at || ""));
    });
  }, [fullRows, allRows, clientKey, row]);

  const historyStats = useMemo(() => {
    const total = clientHistory.length;
    const done = clientHistory.filter((r) => String(r.status || "").trim() === "Selesai").length;
    return { total, done, open: total - done };
  }, [clientHistory]);

  const ticketDate = getTicketDate(row);
  const ticketStatus = String(row.status || "Menunggu antrian");
  const startFmt = formatNormalizedTime(row.jam_masuk as string | number | null);
  const endFmt = formatNormalizedTime(row.jam_keluar as string | number | null);
  const durInfo = calculateDurationLabel(
    row.jam_masuk as string | number | null,
    row.jam_keluar as string | number | null
  );
  const jamKerjaText = startFmt === "-" && endFmt === "-" ? "-" : `${startFmt} - ${endFmt}`;

  async function handleDeleteConfirm() {
    setDeleting(true);
    const label = `Tiket Service Call ${String(row.client_name || "-")} (${ticketDate})`;
    const ok = await onDelete(String(row.id), { label });
    setDeleting(false);
    if (ok) {
      setConfirmDelete(false);
      onClose();
    }
  }

  async function handleExportHistoryExcel() {
    if (clientHistory.length === 0) return;
    setExporting("excel");
    try {
      const ExcelJS = (await import("exceljs")).default;
      const wb = new ExcelJS.Workbook();
      wb.creator = "PT Aufa Jaya Indonesia";
      wb.created = new Date();
      const ws = wb.addWorksheet("Histori Service Call");

      const clientTitle = String(row.client_name || "Klien").trim();
      ws.mergeCells("A1:I1");
      const titleCell = ws.getCell("A1");
      titleCell.value = `PT AUFA JAYA INDONESIA - HISTORI SERVICE CALL (${clientTitle.toUpperCase()})`;
      titleCell.font = { name: "Calibri", size: 12, bold: true, color: { argb: "FFFFFFFF" } };
      titleCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F1C2E" } };
      titleCell.alignment = { horizontal: "left", vertical: "middle" };
      ws.getRow(1).height = 26;

      ws.mergeCells("A2:I2");
      const subCell = ws.getCell("A2");
      subCell.value = `Total Kunjungan: ${historyStats.total} | Selesai: ${historyStats.done} | Aktif / Antrian: ${historyStats.open} | Cabang: ${String(row.branch_name || "-")}`;
      subCell.font = { name: "Calibri", size: 9.5, italic: true, color: { argb: "FF334155" } };
      ws.getRow(2).height = 18;

      const headers = [
        "No",
        "Tanggal",
        "Tipe Mesin",
        "Keluhan",
        "Teknisi",
        "Jam Kerja",
        "Durasi",
        "Pembayaran",
        "Status",
      ];
      const hRow = ws.addRow(headers);
      hRow.height = 22;
      hRow.eachCell((cell) => {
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

      clientHistory.forEach((item, idx) => {
        const sFmt = formatNormalizedTime(item.jam_masuk as string | number | null);
        const eFmt = formatNormalizedTime(item.jam_keluar as string | number | null);
        const jText = sFmt === "-" && eFmt === "-" ? "-" : `${sFmt} - ${eFmt}`;
        const dLbl = calculateDurationLabel(
          item.jam_masuk as string | number | null,
          item.jam_keluar as string | number | null
        ).label;
        const dRow = ws.addRow([
          idx + 1,
          getTicketDate(item),
          String(item.machine_type || "-"),
          String(item.issue || "-"),
          String(item.technician_name || "-"),
          jText,
          dLbl,
          String(item.pembayaran_service || "-"),
          String(item.status || "Menunggu antrian"),
        ]);
        dRow.eachCell((cell, colNum) => {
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
          cell.alignment = {
            horizontal: colNum === 1 ? "center" : "left",
            vertical: "top",
            wrapText: true,
          };
        });
      });

      const widths = [6, 13, 22, 34, 20, 15, 14, 18, 18];
      widths.forEach((w, i) => {
        ws.getColumn(i + 1).width = w;
      });

      const out = await wb.xlsx.writeBuffer();
      const blob = new Blob([out], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      const safeName = clientTitle.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
      a.download = `histori-service-call-${safeName || "klien"}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setExporting(null);
    }
  }

  async function handleExportHistoryPdf() {
    if (clientHistory.length === 0) return;
    setExporting("pdf");
    try {
      const { jsPDF } = await import("jspdf");
      const autoTable = (await import("jspdf-autotable")).default;
      const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
      const clientTitle = String(row.client_name || "Klien").trim();

      doc.setFillColor(15, 28, 46);
      doc.rect(0, 0, doc.internal.pageSize.getWidth(), 56, "F");
      doc.setTextColor(255, 255, 255);
      doc.setFontSize(13);
      doc.setFont("helvetica", "bold");
      doc.text(`PT AUFA JAYA INDONESIA - HISTORI SERVICE CALL`, 28, 25);
      doc.setFontSize(9.5);
      doc.setFont("helvetica", "normal");
      doc.text(
        `Klien: ${clientTitle} | Cabang: ${String(row.branch_name || "-")} | Total: ${historyStats.total} (Selesai: ${historyStats.done}, Aktif: ${historyStats.open})`,
        28,
        43
      );

      const head = [["No", "Tanggal", "Tipe Mesin", "Keluhan", "Teknisi", "Jam Kerja", "Pembayaran", "Status"]];
      const body = clientHistory.map((item, idx) => {
        const sFmt = formatNormalizedTime(item.jam_masuk as string | number | null);
        const eFmt = formatNormalizedTime(item.jam_keluar as string | number | null);
        const dLbl = calculateDurationLabel(
          item.jam_masuk as string | number | null,
          item.jam_keluar as string | number | null
        ).label;
        const jamCell =
          sFmt === "-" && eFmt === "-"
            ? "-"
            : dLbl !== "-"
              ? `${sFmt} - ${eFmt}\n(${dLbl})`
              : `${sFmt} - ${eFmt}`;
        return [
          String(idx + 1),
          getTicketDate(item),
          String(item.machine_type || "-"),
          String(item.issue || "-"),
          String(item.technician_name || "-"),
          jamCell,
          String(item.pembayaran_service || "-"),
          String(item.status || "Menunggu antrian"),
        ];
      });

      autoTable(doc, {
        startY: 68,
        head,
        body,
        theme: "grid",
        styles: { fontSize: 8, cellPadding: 4, textColor: [15, 28, 46] },
        headStyles: { fillColor: [15, 28, 46], textColor: [255, 255, 255], fontStyle: "bold" },
        alternateRowStyles: { fillColor: [248, 250, 252] },
        margin: { left: 24, right: 24 },
      });

      const safeName = clientTitle.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
      doc.save(`histori-service-call-${safeName || "klien"}.pdf`);
    } finally {
      setExporting(null);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Detail Tiket dan Histori Service Call"
    >
      <div
        className="bg-white rounded-2xl max-w-4xl w-full shadow-2xl border border-slate-200 overflow-hidden max-h-[92vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header Modal */}
        <div className="bg-[#0F1C2E] text-white px-5 pt-4 pb-0">
          <div className="flex items-start justify-between gap-3 pb-3.5">
            <div className="space-y-1.5 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-base font-extrabold text-white truncate">
                  {String(row.client_name || "Klien")}
                </h3>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${getHeaderStatusClass(ticketStatus)}`}
                >
                  {ticketStatus}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-300">
                <span className="inline-flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-[#00A8E8]" aria-hidden="true" />
                  {String(row.branch_name || "-")}
                </span>
                <span className="inline-flex items-center gap-1">
                  <Printer className="w-3.5 h-3.5 text-[#00A8E8]" aria-hidden="true" />
                  {String(row.machine_type || "Tipe mesin belum diisi")}
                </span>
                <span className="inline-flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5 text-[#00A8E8]" aria-hidden="true" />
                  {ticketDate}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup modal detail"
              className="p-1.5 rounded-lg hover:bg-white/10 text-slate-300 hover:text-white cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          {/* 2 Tab */}
          <div className="flex items-center gap-1 border-t border-white/10 pt-2">
            <button
              type="button"
              onClick={() => setActiveTab("detail")}
              className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold rounded-t-xl transition cursor-pointer ${
                activeTab === "detail"
                  ? "bg-[#F5F7FA] text-[#0F1C2E]"
                  : "text-slate-300 hover:text-white hover:bg-white/5"
              }`}
            >
              <Wrench className="w-3.5 h-3.5" aria-hidden="true" />
              Detail Tiket
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("history")}
              className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold rounded-t-xl transition cursor-pointer ${
                activeTab === "history"
                  ? "bg-[#F5F7FA] text-[#0F1C2E]"
                  : "text-slate-300 hover:text-white hover:bg-white/5"
              }`}
            >
              <History className="w-3.5 h-3.5" aria-hidden="true" />
              Histori Klien
              <span
                className={`px-1.5 py-0.5 rounded-full text-[10px] font-extrabold ${
                  activeTab === "history"
                    ? "bg-[#00A8E8]/15 text-[#0F1C2E]"
                    : "bg-white/15 text-white"
                }`}
              >
                {historyStats.total}
              </span>
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto bg-[#F5F7FA] flex-1 space-y-4">
          {activeTab === "detail" ? (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                <div className="bg-white rounded-xl border border-slate-200 p-3.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 mb-1">
                    <Calendar className="w-3.5 h-3.5 text-[#00A8E8]" aria-hidden="true" />
                    <span>Tanggal</span>
                  </div>
                  <div className="text-sm font-bold text-[#0F1C2E] tabular-nums">{ticketDate}</div>
                </div>

                <div className="bg-white rounded-xl border border-slate-200 p-3.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 mb-1">
                    <Building2 className="w-3.5 h-3.5 text-[#00A8E8]" aria-hidden="true" />
                    <span>Klien &amp; Cabang</span>
                  </div>
                  <div className="text-sm font-bold text-[#0F1C2E] break-words">
                    {String(row.client_name || "-")}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    Cabang: {String(row.branch_name || "-")}
                  </div>
                </div>

                <div className="bg-white rounded-xl border border-slate-200 p-3.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 mb-1">
                    <Phone className="w-3.5 h-3.5 text-[#00A8E8]" aria-hidden="true" />
                    <span>Kontak Klien</span>
                  </div>
                  <div className="text-sm font-semibold text-[#0F1C2E] break-all">
                    {row.contact ? String(row.contact) : "-"}
                  </div>
                </div>

                <div className="bg-white rounded-xl border border-slate-200 p-3.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 mb-1">
                    <Printer className="w-3.5 h-3.5 text-[#00A8E8]" aria-hidden="true" />
                    <span>Tipe Mesin{row.sn ? " & SN" : ""}</span>
                  </div>
                  <div className="text-sm font-bold text-[#0F1C2E] break-words">
                    {row.machine_type ? String(row.machine_type) : "-"}
                  </div>
                  {Boolean(row.sn) && (
                    <div className="text-[11px] font-mono text-slate-600 mt-0.5">
                      SN: {String(row.sn)}
                    </div>
                  )}
                </div>

                <div className="bg-white rounded-xl border border-slate-200 p-3.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 mb-1">
                    <User className="w-3.5 h-3.5 text-[#00A8E8]" aria-hidden="true" />
                    <span>Teknisi Ditugaskan</span>
                  </div>
                  <div className="text-sm font-bold text-[#0F1C2E]">
                    {row.technician_name ? String(row.technician_name) : "-"}
                  </div>
                  {Boolean(row.technician_wa) && (
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      WA: {String(row.technician_wa)}
                    </div>
                  )}
                </div>

                <div className="bg-white rounded-xl border border-slate-200 p-3.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 mb-1">
                    <Clock className="w-3.5 h-3.5 text-[#00A8E8]" aria-hidden="true" />
                    <span>Jam Kerja &amp; Durasi</span>
                  </div>
                  <div className="text-sm font-bold text-[#0F1C2E] tabular-nums">{jamKerjaText}</div>
                  {durInfo.label !== "-" && (
                    <div
                      className={`text-[11px] font-semibold mt-0.5 ${
                        durInfo.isInvalid ? "text-rose-700" : "text-emerald-700"
                      }`}
                    >
                      Durasi: {durInfo.label}
                    </div>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="bg-white rounded-xl border border-slate-200 p-3.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 mb-1">
                    <CreditCard className="w-3.5 h-3.5 text-[#00A8E8]" aria-hidden="true" />
                    <span>Pembayaran / Biaya Service</span>
                  </div>
                  <div className="text-sm font-bold text-emerald-800 break-words">
                    {row.pembayaran_service ? String(row.pembayaran_service) : "-"}
                  </div>
                </div>

                <div className="bg-white rounded-xl border border-slate-200 p-3.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 mb-1">
                    <MapPin className="w-3.5 h-3.5 text-[#00A8E8]" aria-hidden="true" />
                    <span>Alamat Klien</span>
                  </div>
                  <div className="text-xs text-slate-700 leading-relaxed whitespace-pre-wrap break-words">
                    {row.address ? String(row.address) : "-"}
                  </div>
                </div>
              </div>

              <div className="bg-white rounded-xl border border-slate-200 p-3.5">
                <div className="text-[11px] font-semibold text-slate-500 mb-1">Keluhan / Kerusakan</div>
                <div className="text-xs text-[#0F1C2E] leading-relaxed whitespace-pre-wrap break-words font-medium">
                  {row.issue ? String(row.issue) : "-"}
                </div>
              </div>

              <div className="bg-white rounded-xl border border-slate-200 p-3.5">
                <div className="text-[11px] font-semibold text-slate-500 mb-1">Tindakan / Keterangan</div>
                <div className="text-xs text-slate-700 leading-relaxed whitespace-pre-wrap break-words">
                  {row.keterangan ? String(row.keterangan) : "-"}
                </div>
              </div>

              {Boolean(row.file_url) && (
                <div className="bg-white rounded-xl border border-slate-200 p-3.5 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#0F1C2E]">
                    <ImageIcon className="w-4 h-4 text-emerald-600" aria-hidden="true" />
                    <span>Bukti Foto / Lampiran tersedia</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onPreviewImage(String(row.file_url))}
                    className="px-3 py-1.5 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs font-semibold hover:bg-emerald-100 cursor-pointer"
                  >
                    Lihat Foto
                  </button>
                </div>
              )}

              {/* Konfirmasi Hapus Inline */}
              {confirmDelete && canDelete && (
                <div className="rounded-xl border border-rose-300 bg-rose-50 p-3.5 space-y-2.5">
                  <div className="flex items-start gap-2 text-xs text-rose-900">
                    <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" aria-hidden="true" />
                    <div>
                      <p className="font-bold">Konfirmasi Hapus Tiket Service Call</p>
                      <p className="mt-0.5 text-rose-800">
                        Yakin ingin menghapus tiket Service Call milik{" "}
                        <strong>{String(row.client_name || "-")}</strong> tanggal{" "}
                        <strong>{ticketDate}</strong>? Tindakan ini tidak dapat dibatalkan.
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      disabled={deleting}
                      onClick={() => setConfirmDelete(false)}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      Batal
                    </button>
                    <button
                      type="button"
                      disabled={deleting}
                      onClick={handleDeleteConfirm}
                      className="px-3.5 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
                    >
                      {deleting ? "Menghapus..." : "Ya, Hapus Tiket"}
                    </button>
                  </div>
                </div>
              )}
            </>
          ) : (
            /* Tab 2: Histori Klien */
            <div className="space-y-4">
              {/* Ringkasan KPI + Export */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="grid grid-cols-3 gap-2.5 flex-1 min-w-[260px]">
                  <div className="bg-white rounded-xl border border-slate-200 px-3.5 py-2.5">
                    <div className="text-[11px] font-semibold text-slate-500">Total Kunjungan</div>
                    <div className="text-lg font-extrabold text-[#0F1C2E] tabular-nums">
                      {historyStats.total}
                    </div>
                  </div>
                  <div className="bg-white rounded-xl border border-emerald-200 px-3.5 py-2.5">
                    <div className="text-[11px] font-semibold text-emerald-700">Selesai</div>
                    <div className="text-lg font-extrabold text-emerald-800 tabular-nums">
                      {historyStats.done}
                    </div>
                  </div>
                  <div className="bg-white rounded-xl border border-amber-200 px-3.5 py-2.5">
                    <div className="text-[11px] font-semibold text-amber-700">Aktif / Antrian</div>
                    <div className="text-lg font-extrabold text-amber-800 tabular-nums">
                      {historyStats.open}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={exporting !== null || clientHistory.length === 0}
                    onClick={handleExportHistoryExcel}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
                    {exporting === "excel" ? "Mengekspor..." : "Export Excel"}
                  </button>
                  <button
                    type="button"
                    disabled={exporting !== null || clientHistory.length === 0}
                    onClick={handleExportHistoryPdf}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-700 text-white text-xs font-semibold hover:bg-rose-800 disabled:opacity-50 cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                    {exporting === "pdf" ? "Mengekspor..." : "Export PDF"}
                  </button>
                </div>
              </div>

              {loadingHistory ? (
                <div className="bg-white rounded-xl border border-slate-200 p-6 text-center text-xs text-slate-500">
                  Memuat seluruh histori klien...
                </div>
              ) : (
                <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                  <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-200 text-[11px] text-slate-600">
                    Klik salah satu baris riwayat di bawah untuk melihat detail tiket tersebut.
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-[#0F1C2E] text-white">
                        <tr>
                          <th className="p-2.5 whitespace-nowrap">Tanggal</th>
                          <th className="p-2.5 whitespace-nowrap">Tipe Mesin</th>
                          <th className="p-2.5">Keluhan</th>
                          <th className="p-2.5 whitespace-nowrap">Teknisi</th>
                          <th className="p-2.5 whitespace-nowrap">Jam Kerja</th>
                          <th className="p-2.5 whitespace-nowrap">Pembayaran</th>
                          <th className="p-2.5 whitespace-nowrap">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {clientHistory.map((item) => {
                          const isCurrent = item.id === row.id;
                          const sFmt = formatNormalizedTime(item.jam_masuk as string | number | null);
                          const eFmt = formatNormalizedTime(item.jam_keluar as string | number | null);
                          const dInfo = calculateDurationLabel(
                            item.jam_masuk as string | number | null,
                            item.jam_keluar as string | number | null
                          );
                          const st = String(item.status || "Menunggu antrian");
                          return (
                            <tr
                              key={item.id}
                              onClick={() => {
                                onSelectRow(item);
                                setActiveTab("detail");
                              }}
                              className={`cursor-pointer transition-colors align-top ${
                                isCurrent
                                  ? "bg-sky-50 ring-1 ring-inset ring-[#00A8E8]"
                                  : "hover:bg-sky-50/60"
                              }`}
                            >
                              <td className="p-2.5 font-semibold text-[#0F1C2E] whitespace-nowrap tabular-nums">
                                <div>{getTicketDate(item)}</div>
                                {isCurrent && (
                                  <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded bg-[#00A8E8]/15 text-[#0F1C2E] text-[10px] font-bold">
                                    Sedang Dibuka
                                  </span>
                                )}
                              </td>
                              <td className="p-2.5 text-slate-700 whitespace-nowrap">
                                {item.machine_type ? String(item.machine_type) : "-"}
                              </td>
                              <td className="p-2.5 text-slate-700 max-w-[240px] whitespace-normal">
                                {item.issue ? String(item.issue) : "-"}
                              </td>
                              <td className="p-2.5 font-semibold text-[#0F1C2E] whitespace-nowrap">
                                {item.technician_name ? String(item.technician_name) : "-"}
                              </td>
                              <td className="p-2.5 whitespace-nowrap">
                                {sFmt === "-" && eFmt === "-" ? (
                                  <span className="text-slate-400">-</span>
                                ) : (
                                  <div>
                                    <div className="font-semibold text-[#0F1C2E] tabular-nums">
                                      {sFmt} - {eFmt}
                                    </div>
                                    {dInfo.label !== "-" && (
                                      <div
                                        className={`text-[10px] font-medium ${
                                          dInfo.isInvalid ? "text-rose-700" : "text-emerald-700"
                                        }`}
                                      >
                                        {dInfo.label}
                                      </div>
                                    )}
                                  </div>
                                )}
                              </td>
                              <td className="p-2.5 font-semibold text-emerald-800 whitespace-normal max-w-[140px]">
                                {item.pembayaran_service ? String(item.pembayaran_service) : "-"}
                              </td>
                              <td className="p-2.5 whitespace-nowrap">
                                <span
                                  className={`px-2 py-0.5 rounded-full border text-[11px] font-bold ${getStatusBadgeClass(st)}`}
                                >
                                  {st}
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer Modal */}
        <div className="px-5 py-3.5 bg-white border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div>
            {activeTab === "detail" && canDelete && !confirmDelete && (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-rose-200 bg-rose-50 text-rose-700 text-xs font-semibold hover:bg-rose-100 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" /> Hapus
              </button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Tutup
            </button>
            {activeTab === "detail" && canEdit && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onEdit(row);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0F1C2E] text-white text-xs font-semibold hover:bg-[#1a2d47] cursor-pointer"
              >
                <Pencil className="w-3.5 h-3.5" aria-hidden="true" /> Edit Tiket
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
