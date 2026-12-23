"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  FileBadge2,
  Plus,
  Search,
  Download,
  Printer,
  ArrowUpDown,
  X,
  ExternalLink,
  AlertTriangle,
  Layers,
  History,
  FileSpreadsheet,
} from "lucide-react";
import { PageSizeSelect, TablePaginationBar } from "@/components/ui/TablePagination";
import { CounterBwColorPanel } from "@/components/teknisi/CounterBwColorPanel";
import { useTablePagination } from "@/hooks/useTablePagination";
import {
  calculateDurationLabel,
  formatNormalizedTime,
  normalizeTimeInputValue,
} from "@/lib/time-utils";
import {
  ClientKartuPelangganModal,
  type ClientKartuTarget,
} from "@/components/teknisi/ClientKartuPelangganModal";

interface RentalMachineItem {
  id: string;
  sn: string;
  machine_type: string;
  category: string;
  client_pt: string;
  address?: string | null;
  branch_name: string;
  start_date?: string | null;
  no_bukti?: string | null;
  keterangan?: string | null;
  history_count?: number;
}

interface CardEntry {
  id: string;
  source: "PM" | "SERVICE" | "MANUAL";
  source_id: string;
  rental_machine_id: string | null;
  client_pt: string;
  sn: string;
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
  counter_color_awal: number;
  counter_color_akhir: number;
  technician_name: string;
  created_at: string;
}

interface ModalMachineTarget {
  id: string;
  sn: string;
  client_pt: string;
  branch_name: string;
}

function getStatusBadgeClass(status: string): string {
  const s = status.toUpperCase();
  if (s === "PM") return "bg-emerald-100 text-emerald-900 border-emerald-200";
  if (s === "CR" || s === "SERVICE") return "bg-sky-100 text-sky-900 border-sky-200";
  return "bg-indigo-100 text-indigo-900 border-indigo-200";
}

export default function KartuPelangganPage() {
  const [machines, setMachines] = useState<RentalMachineItem[]>([]);
  const [technicians, setTechnicians] = useState<string[]>([]);
  const [viewer, setViewer] = useState<{ id: string; role: string; full_name: string; canDelete: boolean } | null>(null);

  // Kosong ("") berarti mode default: Semua Unit (Gabungan Semua Riwayat)
  const [selectedMachineId, setSelectedMachineId] = useState<string>("");
  const [selectedMachine, setSelectedMachine] = useState<RentalMachineItem | null>(null);
  const [entries, setEntries] = useState<CardEntry[]>([]);
  const [migrationRequired, setMigrationRequired] = useState(false);

  const [machineQuery, setMachineQuery] = useState("");
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [sortDir, setSortDir] = useState<"desc" | "asc">("desc");
  const [loadingMachines, setLoadingMachines] = useState(true);
  const [loadingCard, setLoadingCard] = useState(true);

  const [showModal, setShowModal] = useState(false);
  const [editingEntryId, setEditingEntryId] = useState<string | null>(null);
  const [modalTarget, setModalTarget] = useState<ModalMachineTarget | null>(null);
  const [historyModalTarget, setHistoryModalTarget] = useState<ClientKartuTarget | null>(null);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  const dropdownRef = useRef<HTMLDivElement | null>(null);

  const todayIso = new Date().toISOString().slice(0, 10);
  const [form, setForm] = useState({
    entry_date: todayIso,
    time_in: "",
    time_out: "",
    kerusakan: "",
    perbaikan: "",
    suku_cadang: "",
    status: "PM" as "PM" | "CR" | "Instalasi",
    counter_1: 0,
    counter_2: 0,
    counter_color_awal: 0,
    counter_color_akhir: 0,
    hasCounter1: false,
    hasCounter2: false,
    technician_name: "",
  });

  async function loadMachinesAndCard(mId: string, forceReloadMachines = false) {
    setLoadingCard(true);
    const needMachines = forceReloadMachines || machines.length === 0;
    if (needMachines) setLoadingMachines(true);
    setErrorMsg("");
    try {
      const sp = new URLSearchParams();
      if (mId) sp.set("machineId", mId);
      if (!needMachines) sp.set("includeMachines", "0");
      const qs = sp.toString() ? `?${sp.toString()}` : "";
      const res = await fetch(`/api/teknisi/kartu-pelanggan${qs}`);
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error || "Gagal memuat data kartu pelanggan.");
      } else {
        if (Array.isArray(json.machines)) setMachines(json.machines);
        if (Array.isArray(json.technicians)) setTechnicians(json.technicians);
        setViewer(json.viewer || null);
        setMigrationRequired(Boolean(json.migrationRequired));
        setSelectedMachine(mId ? json.selectedMachine || null : null);
        setEntries(json.entries || []);
      }
    } catch {
      setErrorMsg("Koneksi terganggu saat memuat data kartu pelanggan.");
    } finally {
      setLoadingMachines(false);
      setLoadingCard(false);
    }
  }

  useEffect(() => {
    loadMachinesAndCard(selectedMachineId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedMachineId]);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        if (showModal) setShowModal(false);
        else if (dropdownOpen) setDropdownOpen(false);
      }
    }
    function handleClickOutside(e: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [showModal, dropdownOpen]);

  const isAllUnitsMode = !selectedMachineId;

  const machinesWithHistoryCount = useMemo(
    () => machines.filter((m) => (m.history_count || 0) > 0).length,
    [machines]
  );

  // API sudah mengurutkan unit dengan history_count > 0 di paling atas; filter mempertahankan urutan tersebut
  const filteredMachines = useMemo(() => {
    const q = machineQuery.trim().toLowerCase();
    if (!q) return machines.slice(0, 80);
    return machines
      .filter((m) =>
        `${m.client_pt} ${m.sn} ${m.machine_type} ${m.branch_name} ${m.no_bukti || ""} ${m.keterangan || ""}`
          .toLowerCase()
          .includes(q)
      )
      .slice(0, 80);
  }, [machines, machineQuery]);

  const sortedEntries = useMemo(() => {
    const copy = [...entries];
    copy.sort((a, b) => {
      const cmp = (a.tanggal || "").localeCompare(b.tanggal || "");
      const dir = sortDir === "desc" ? -cmp : cmp;
      if (dir !== 0) return dir;
      const c2 = (a.created_at || "").localeCompare(b.created_at || "");
      return sortDir === "desc" ? -c2 : c2;
    });
    return copy;
  }, [entries, sortDir]);

  const pagination = useTablePagination(sortedEntries, 20);

  function handleSelectMachine(mId: string) {
    setSelectedMachineId(mId);
    setMachineQuery("");
    setDropdownOpen(false);
  }

  function handleShowAllUnits() {
    setSelectedMachineId("");
    setMachineQuery("");
    setDropdownOpen(false);
  }

  function openAddModal() {
    if (!selectedMachine) return;
    setEditingEntryId(null);
    setModalTarget({
      id: selectedMachine.id,
      sn: selectedMachine.sn,
      client_pt: selectedMachine.client_pt,
      branch_name: selectedMachine.branch_name,
    });
    setForm({
      entry_date: todayIso,
      time_in: "",
      time_out: "",
      kerusakan: "",
      perbaikan: "",
      suku_cadang: "",
      status: "PM",
      counter_1: 0,
      counter_2: 0,
      counter_color_awal: 0,
      counter_color_akhir: 0,
      hasCounter1: false,
      hasCounter2: false,
      technician_name: viewer?.role === "TEKNISI" ? viewer.full_name : "",
    });
    setShowModal(true);
  }

  function openEditModal(entry: CardEntry) {
    const targetMachine = selectedMachine
      ? {
          id: selectedMachine.id,
          sn: selectedMachine.sn,
          client_pt: selectedMachine.client_pt,
          branch_name: selectedMachine.branch_name,
        }
      : entry.rental_machine_id
        ? {
            id: entry.rental_machine_id,
            sn: entry.sn,
            client_pt: entry.client_pt,
            branch_name: entry.branch_name,
          }
        : null;
    if (!targetMachine) return;
    setEditingEntryId(entry.source_id);
    setModalTarget(targetMachine);
    setForm({
      entry_date: entry.tanggal || todayIso,
      time_in: normalizeTimeInputValue(entry.masuk),
      time_out: normalizeTimeInputValue(entry.keluar),
      kerusakan: entry.kerusakan || "",
      perbaikan: entry.perbaikan || "",
      suku_cadang: entry.suku_cadang || "",
      status: entry.status === "CR" || entry.status === "Instalasi" ? entry.status : "PM",
      counter_1: entry.counter_1 ?? 0,
      counter_2: entry.counter_2 ?? 0,
      counter_color_awal: entry.counter_color_awal ?? 0,
      counter_color_akhir: entry.counter_color_akhir ?? 0,
      hasCounter1: entry.counter_1 != null,
      hasCounter2: entry.counter_2 != null,
      technician_name: entry.technician_name || "",
    });
    setShowModal(true);
  }

  async function handleSaveEntry(e: React.FormEvent) {
    e.preventDefault();
    if (!modalTarget) return;
    setSaving(true);
    setErrorMsg("");
    setStatusMsg("");
    try {
      const payload = {
        ...(editingEntryId ? { id: editingEntryId } : {}),
        rental_machine_id: modalTarget.id,
        sn: modalTarget.sn,
        client_pt: modalTarget.client_pt,
        branch_name: modalTarget.branch_name,
        entry_date: form.entry_date,
        time_in: normalizeTimeInputValue(form.time_in) || null,
        time_out: normalizeTimeInputValue(form.time_out) || null,
        kerusakan: form.kerusakan.trim() || null,
        perbaikan: form.perbaikan.trim() || null,
        suku_cadang: form.suku_cadang.trim() || null,
        status: form.status,
        counter_1: form.hasCounter1 || form.counter_1 > 0 ? form.counter_1 : null,
        counter_2: form.hasCounter2 || form.counter_2 > 0 ? form.counter_2 : null,
        counter_color_awal: form.counter_color_awal || 0,
        counter_color_akhir: form.counter_color_akhir || 0,
        technician_name: form.technician_name.trim() || null,
      };
      const res = await fetch("/api/teknisi/kartu-pelanggan", {
        method: editingEntryId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (res.ok) {
        setStatusMsg(
          editingEntryId
            ? "Entri kartu pelanggan berhasil diperbarui."
            : "Entri baru berhasil ditambahkan ke Kartu Pelanggan."
        );
        setShowModal(false);
        loadMachinesAndCard(selectedMachineId);
      } else {
        setErrorMsg(json.error || "Gagal menyimpan entri kartu pelanggan.");
      }
    } catch {
      setErrorMsg("Kesalahan jaringan saat menyimpan entri.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteEntry(entry: CardEntry) {
    if (!window.confirm(`Hapus entri manual tanggal ${entry.tanggal} (${entry.status})?`)) return;
    setErrorMsg("");
    setStatusMsg("");
    const res = await fetch(`/api/teknisi/kartu-pelanggan?id=${encodeURIComponent(entry.source_id)}`, {
      method: "DELETE",
    });
    const json = await res.json().catch(() => ({}));
    if (res.ok) {
      setStatusMsg("Entri manual berhasil dihapus.");
      loadMachinesAndCard(selectedMachineId);
    } else {
      setErrorMsg(json.error || "Gagal menghapus entri.");
    }
  }

  function handleExportCsv() {
    if (sortedEntries.length === 0) return;
    const headers = isAllUnitsMode
      ? [
          "Tanggal",
          "Klien / PT",
          "SN Mesin",
          "Cabang",
          "Masuk",
          "Keluar",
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
        ]
      : [
          "Tanggal",
          "Masuk",
          "Keluar",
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
    const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const lines = [
      headers.map(esc).join(","),
      ...sortedEntries.map((r) => {
        const bwUsage = Math.max(0, Number(r.counter_2 || 0) - Number(r.counter_1 || 0));
        const colorUsage = Math.max(0, Number(r.counter_color_akhir || 0) - Number(r.counter_color_awal || 0));
        const totalUsage = bwUsage + colorUsage;
        return (isAllUnitsMode
          ? [
              r.tanggal,
              r.client_pt,
              r.sn,
              r.branch_name,
              formatNormalizedTime(r.masuk),
              formatNormalizedTime(r.keluar),
              r.kerusakan,
              r.perbaikan,
              r.suku_cadang,
              r.status,
              r.counter_1 ?? 0,
              r.counter_2 ?? 0,
              bwUsage,
              r.counter_color_awal ?? 0,
              r.counter_color_akhir ?? 0,
              colorUsage,
              totalUsage,
              r.technician_name,
            ]
          : [
              r.tanggal,
              formatNormalizedTime(r.masuk),
              formatNormalizedTime(r.keluar),
              r.kerusakan,
              r.perbaikan,
              r.suku_cadang,
              r.status,
              r.counter_1 ?? 0,
              r.counter_2 ?? 0,
              bwUsage,
              r.counter_color_awal ?? 0,
              r.counter_color_akhir ?? 0,
              colorUsage,
              totalUsage,
              r.technician_name,
            ]
        )
          .map(esc)
          .join(",");
      }),
    ];
    const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    if (selectedMachine) {
      const safeSn = selectedMachine.sn.replace(/[^a-zA-Z0-9_-]/g, "_");
      a.download = `kartu-pelanggan-${safeSn}.csv`;
    } else {
      a.download = `kartu-pelanggan-semua-unit-${todayIso}.csv`;
    }
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleExportExcel() {
    if (sortedEntries.length === 0) return;
    try {
      const ExcelJS = (await import("exceljs")).default;
      const wb = new ExcelJS.Workbook();
      wb.creator = "PT Aufa Jaya Indonesia";
      wb.created = new Date();
      const ws = wb.addWorksheet("Kartu Pelanggan");

      const headers = isAllUnitsMode
        ? [
            "Tanggal",
            "Klien / PT",
            "SN Mesin",
            "Cabang",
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
          ]
        : [
            "Tanggal",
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
      });

      sortedEntries.forEach((r) => {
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
        const vals = isAllUnitsMode
          ? [
              r.tanggal,
              r.client_pt,
              r.sn,
              r.branch_name,
              masukFmt,
              keluarFmt,
              dur.label,
              r.kerusakan,
              r.perbaikan,
              r.suku_cadang,
              r.status,
              c1,
              c2,
              bwUsage,
              cc1,
              cc2,
              colorUsage,
              totalUsage,
              r.technician_name,
            ]
          : [
              r.tanggal,
              masukFmt,
              keluarFmt,
              dur.label,
              r.kerusakan,
              r.perbaikan,
              r.suku_cadang,
              r.status,
              c1,
              c2,
              bwUsage,
              cc1,
              cc2,
              colorUsage,
              totalUsage,
              r.technician_name,
            ];
        const dRow = ws.addRow(vals);
        const numStart = isAllUnitsMode ? 12 : 9;
        for (let ci = numStart; ci < numStart + 7; ci++) {
          dRow.getCell(ci).numFmt = "#,##0";
        }
      });

      ws.columns.forEach((col) => {
        col.width = 16;
      });

      const out = await wb.xlsx.writeBuffer();
      const blob = new Blob([out], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      if (selectedMachine) {
        const safeSn = selectedMachine.sn.replace(/[^a-zA-Z0-9_-]/g, "_");
        a.download = `kartu-pelanggan-${safeSn}.xlsx`;
      } else {
        a.download = `kartu-pelanggan-semua-unit-${todayIso}.xlsx`;
      }
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      setErrorMsg("Gagal mengekspor data Kartu Pelanggan ke Excel.");
    }
  }

  const noBuktiDisplay = selectedMachine
    ? selectedMachine.no_bukti?.trim() || selectedMachine.id.slice(0, 8).toUpperCase()
    : "-";

  const deskripsiDisplay = selectedMachine
    ? [
        selectedMachine.machine_type,
        selectedMachine.keterangan ? selectedMachine.keterangan : null,
        selectedMachine.branch_name ? `Cabang ${selectedMachine.branch_name}` : null,
      ]
        .filter(Boolean)
        .join(" | ")
    : "-";

  const tableColSpan = isAllUnitsMode ? 15 : 14;

  return (
    <div className="space-y-5">
      {/* CSS khusus cetak PDF agar hanya Header Kartu Pelanggan + Tabel Histori yang tercetak bersih */}
      <style jsx global>{`
        @media print {
          aside,
          header,
          nav,
          .no-print {
            display: none !important;
          }
          body,
          main {
            background: #ffffff !important;
            padding: 0 !important;
            margin: 0 !important;
          }
          .print-card-area {
            border: 1px solid #cbd5e1 !important;
            box-shadow: none !important;
          }
        }
      `}</style>

      {/* Header Halaman */}
      <div className="no-print flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#0F1C2E] flex items-center gap-2">
            <FileBadge2 className="w-6 h-6 text-[#00A8E8]" aria-hidden="true" /> Data Kartu Pelanggan
          </h1>
          <p className="text-sm text-slate-600">
            Riwayat terintegrasi perawatan (PM), perbaikan (CR/Service), pergantian suku cadang, dan entri manual mesin sewa.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportExcel}
            disabled={sortedEntries.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" /> Export Excel (.xlsx)
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={sortedEntries.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-[#0F1C2E] hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-[#00A8E8]/40 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" /> Export CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            disabled={!selectedMachine}
            title={
              selectedMachine
                ? "Cetak atau simpan PDF Kartu Pelanggan unit ini"
                : "Pilih 1 unit mesin terlebih dahulu untuk Cetak PDF per pelanggan"
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-[#0F1C2E] hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-[#00A8E8]/40 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" aria-hidden="true" /> Cetak / PDF
          </button>
          <button
            type="button"
            onClick={openAddModal}
            disabled={!selectedMachine}
            title={
              selectedMachine
                ? "Tambah entri manual untuk unit ini"
                : "Pilih 1 unit mesin terlebih dahulu untuk menambah entri manual"
            }
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0F1C2E] text-white text-xs font-semibold hover:bg-[#192F4D] focus:outline-none focus:ring-2 focus:ring-[#00A8E8]/40 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" /> Tambah
          </button>
        </div>
      </div>

      {/* Pemilih Mesin / Pelanggan (Searchable Autocomplete + Tombol Semua Unit) */}
      <div className="no-print bg-white rounded-2xl border border-slate-200 p-4 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label htmlFor="kartu-machine-search" className="block text-xs font-bold text-[#0F1C2E]">
            Pilih Unit Mesin / Pelanggan ({machines.length.toLocaleString("id-ID")} unit tersedia,{" "}
            {machinesWithHistoryCount.toLocaleString("id-ID")} unit memiliki riwayat)
          </label>
          <span className="text-[11px] font-semibold text-slate-500">
            {isAllUnitsMode
              ? "Mode aktif: Semua Unit (Gabungan Semua Riwayat)"
              : `Mode aktif: Kartu 1 Unit (${selectedMachine?.sn || "-"})`}
          </span>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <div className="relative flex-1 min-w-0" ref={dropdownRef}>
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" aria-hidden="true" />
            <input
              id="kartu-machine-search"
              type="text"
              value={machineQuery}
              onFocus={() => setDropdownOpen(true)}
              onChange={(e) => {
                setMachineQuery(e.target.value);
                setDropdownOpen(true);
              }}
              placeholder={
                selectedMachine
                  ? `Aktif: ${selectedMachine.client_pt} | SN ${selectedMachine.sn} (${selectedMachine.branch_name}) - ketik untuk ganti unit...`
                  : "Semua Unit (Gabungan Semua Riwayat) - ketik nama PT, SN Mesin, No Bukti, atau Cabang untuk filter 1 unit..."
              }
              className="w-full pl-9 pr-9 py-2.5 rounded-xl border border-slate-300 text-xs bg-white text-[#0F1C2E] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#00A8E8]/30 focus:border-[#00A8E8]"
            />
            {machineQuery && (
              <button
                type="button"
                aria-label="Hapus pencarian mesin"
                onClick={() => setMachineQuery("")}
                className="absolute right-2.5 top-2 p-1 text-slate-400 hover:text-slate-600 focus:outline-none focus:ring-2 focus:ring-[#00A8E8]/40 rounded cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            )}

            {dropdownOpen && (
              <div className="absolute z-30 mt-1 w-full max-h-80 overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-xl divide-y divide-slate-100">
                <button
                  type="button"
                  onClick={handleShowAllUnits}
                  className={`w-full text-left px-3.5 py-2.5 text-xs hover:bg-sky-50 transition flex items-center justify-between gap-2 cursor-pointer ${
                    isAllUnitsMode ? "bg-sky-50/90 font-semibold" : ""
                  }`}
                >
                  <div className="min-w-0">
                    <div className="font-bold text-[#0F1C2E] flex items-center gap-1.5">
                      <Layers className="w-3.5 h-3.5 text-[#00A8E8]" aria-hidden="true" />
                      Semua Unit (Gabungan Semua Riwayat)
                    </div>
                    <div className="text-[11px] text-slate-600">
                      Tampilkan seluruh riwayat Laporan PM, Laporan Service (Sewa), dan Entri Manual sekaligus
                    </div>
                  </div>
                  <span className="shrink-0 px-2 py-0.5 rounded-full bg-sky-100 text-sky-900 border border-sky-200 text-[10px] font-bold">
                    Semua
                  </span>
                </button>

                {loadingMachines ? (
                  <div className="p-3 text-xs text-slate-500">Memuat daftar mesin sewa...</div>
                ) : filteredMachines.length === 0 ? (
                  <div className="p-3 text-xs text-slate-500">
                    Tidak ada unit mesin yang cocok dengan pencarian &ldquo;{machineQuery}&rdquo;.
                  </div>
                ) : (
                  filteredMachines.map((m) => {
                    const isActive = m.id === selectedMachineId;
                    const count = m.history_count || 0;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => handleSelectMachine(m.id)}
                        className={`w-full text-left px-3.5 py-2.5 text-xs hover:bg-sky-50 transition flex items-center justify-between gap-2 cursor-pointer ${
                          isActive ? "bg-sky-50/80 font-semibold" : ""
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="font-bold text-[#0F1C2E] truncate">
                            {m.client_pt} | SN <span className="font-mono">{m.sn}</span>
                            {count > 0 ? (
                              <span className="ml-1.5 inline-flex items-center px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-900 border border-emerald-200 text-[10px] font-bold align-middle">
                                {count.toLocaleString("id-ID")} riwayat
                              </span>
                            ) : null}
                          </div>
                          <div className="text-[11px] text-slate-600 truncate mt-0.5">
                            {m.machine_type}
                            {m.no_bukti ? ` | No Bukti: ${m.no_bukti}` : ""}
                          </div>
                        </div>
                        <span className="shrink-0 px-2 py-0.5 rounded-full bg-slate-100 text-[10px] font-bold text-slate-700">
                          {m.branch_name}
                        </span>
                      </button>
                    );
                  })
                )}
                <div className="p-2 bg-slate-50 text-right">
                  <button
                    type="button"
                    onClick={() => setDropdownOpen(false)}
                    className="text-[11px] font-semibold text-slate-600 hover:text-[#0F1C2E] cursor-pointer"
                  >
                    Tutup Daftar
                  </button>
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={handleShowAllUnits}
            aria-pressed={isAllUnitsMode}
            className={`shrink-0 inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl border text-xs font-semibold transition focus:outline-none focus:ring-2 focus:ring-[#00A8E8]/40 cursor-pointer ${
              isAllUnitsMode
                ? "bg-[#0F1C2E] text-white border-[#0F1C2E]"
                : "bg-white text-[#0F1C2E] border-slate-300 hover:bg-slate-50"
            }`}
          >
            <Layers className="w-3.5 h-3.5" aria-hidden="true" />
            Tampilkan Semua Unit
          </button>
        </div>
      </div>

      {migrationRequired && (
        <div role="alert" className="no-print rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            Tabel <code>tech_customer_card_entries</code> belum dibuat di Supabase. Riwayat otomatis dari Laporan PM &amp; Laporan Service tetap tampil, namun jalankan SQL migrasi agar fitur Tambah Entri Manual aktif.
          </span>
        </div>
      )}

      {(statusMsg || errorMsg) && (
        <div className="no-print space-y-2">
          {statusMsg && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-900 flex items-center justify-between gap-2">
              <span>{statusMsg}</span>
              <button
                type="button"
                aria-label="Tutup pesan sukses"
                onClick={() => setStatusMsg("")}
                className="p-0.5 rounded hover:bg-emerald-100 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          )}
          {errorMsg && (
            <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-800 flex items-center justify-between gap-2">
              <span>{errorMsg}</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => loadMachinesAndCard(selectedMachineId)}
                  className="px-2.5 py-1 rounded-lg bg-rose-100 text-rose-900 hover:bg-rose-200 font-semibold cursor-pointer"
                >
                  Coba Lagi
                </button>
                <button
                  type="button"
                  aria-label="Tutup pesan error"
                  onClick={() => setErrorMsg("")}
                  className="p-0.5 rounded hover:bg-rose-100 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Kartu Info Header + Tabel Histori (Area Cetak / PDF) */}
      <div className="print-card-area bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
        {/* Header Kartu Pelanggan Standar */}
        <div className="bg-[#0F1C2E] text-white px-5 py-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-widest text-[#00A8E8]">
              PT Aufa Jaya Indonesia | Technical Operations
            </p>
            <h2 className="text-base sm:text-lg font-extrabold tracking-tight mt-0.5">
              {isAllUnitsMode
                ? "DATA KARTU PELANGGAN (SEMUA UNIT)"
                : "KARTU PELANGGAN MESIN SEWA"}
            </h2>
          </div>
          <span className="text-xs font-semibold text-slate-300 tabular-nums">
            Jumlah Data: <strong className="text-white">{sortedEntries.length.toLocaleString("id-ID")}</strong>
          </span>
        </div>

        {/* 2 Kolom Info Header */}
        {isAllUnitsMode ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-5 bg-[#F5F7FA] border-b border-slate-200 text-xs">
            <div className="space-y-2">
              <div className="flex items-start gap-2">
                <span className="w-28 shrink-0 font-semibold text-slate-500">Mode Tampilan</span>
                <span className="font-bold text-[#0F1C2E]">: Semua Unit (Gabungan Semua Riwayat)</span>
              </div>
              <div className="flex items-start gap-2">
                <span className="w-28 shrink-0 font-semibold text-slate-500">Sumber Data</span>
                <span className="font-semibold text-slate-700">
                  : Laporan PM (PM), Laporan Service Sewa (CR), dan Entri Manual Kartu Pelanggan
                </span>
              </div>
            </div>
            <div className="space-y-2">
              <div className="flex items-start gap-2">
                <span className="w-28 shrink-0 font-semibold text-slate-500">Cakupan Unit</span>
                <span className="font-bold text-[#0F1C2E] tabular-nums">
                  : {machines.length.toLocaleString("id-ID")} unit terdaftar ({machinesWithHistoryCount.toLocaleString("id-ID")} unit memiliki riwayat)
                </span>
              </div>
              <div className="flex items-start gap-2">
                <span className="w-28 shrink-0 font-semibold text-slate-500">Petunjuk</span>
                <span className="font-medium text-slate-700">
                  : Klik nama klien atau SN pada baris tabel untuk membuka Kartu Pelanggan &amp; Cetak PDF unit tersebut.
                </span>
              </div>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-5 bg-[#F5F7FA] border-b border-slate-200 text-xs">
            <div className="space-y-2">
              <div className="flex items-start gap-2">
                <span className="w-24 shrink-0 font-semibold text-slate-500">No Bukti</span>
                <span className="font-mono font-bold text-[#0F1C2E]">: {noBuktiDisplay}</span>
              </div>
              <div className="flex items-start gap-2">
                <span className="w-24 shrink-0 font-semibold text-slate-500">Konsumen</span>
                <span className="font-bold text-[#0F1C2E]">: {selectedMachine?.client_pt || "-"}</span>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-start gap-2">
                <span className="w-24 shrink-0 font-semibold text-slate-500">SN Mesin</span>
                <span className="font-mono font-bold text-[#0F1C2E]">: {selectedMachine?.sn || "-"}</span>
              </div>
              <div className="flex items-start gap-2">
                <span className="w-24 shrink-0 font-semibold text-slate-500">Deskripsi</span>
                <span className="font-semibold text-slate-700">: {deskripsiDisplay}</span>
              </div>
            </div>
          </div>
        )}

        {/* Toolbar Ringkasan & Sort */}
        <div className="no-print px-5 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-white">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
            <span className="font-semibold text-[#0F1C2E]">
              Jumlah Data: {sortedEntries.length.toLocaleString("id-ID")}
            </span>
            <span className="text-slate-300">|</span>
            <button
              type="button"
              onClick={() => setSortDir((d) => (d === "desc" ? "asc" : "desc"))}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-[#0F1C2E] focus:outline-none focus:ring-2 focus:ring-[#00A8E8]/40 cursor-pointer"
            >
              <ArrowUpDown className="w-3 h-3" aria-hidden="true" />
              Urut: {sortDir === "desc" ? "Tanggal Terbaru" : "Tanggal Terlama"}
            </button>
          </div>
          <PageSizeSelect
            id="kartu-pelanggan-pagesize"
            value={pagination.pageSize}
            onChange={pagination.setPageSize}
          />
        </div>

        {/* Tabel Histori */}
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left whitespace-nowrap">
            <thead className="bg-[#0F1C2E] text-white">
              <tr>
                <th className="p-2.5">Tanggal</th>
                {isAllUnitsMode && <th className="p-2.5">Klien &amp; SN Mesin</th>}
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
                <th className="no-print p-2.5 text-center">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {loadingCard || loadingMachines ? (
                <tr>
                  <td colSpan={tableColSpan} className="p-6 text-center text-slate-500">
                    {isAllUnitsMode
                      ? "Memuat seluruh riwayat PM, Service (Sewa), dan Entri Manual..."
                      : "Memuat histori Kartu Pelanggan untuk unit terpilih..."}
                  </td>
                </tr>
              ) : sortedEntries.length === 0 ? (
                <tr>
                  <td colSpan={tableColSpan} className="p-6 text-center text-slate-500 space-y-2">
                    <p>
                      {isAllUnitsMode
                        ? "Belum ada data riwayat PM, Service (Sewa), maupun entri manual pada cabang Anda."
                        : "Belum ada riwayat PM, Service (CR), maupun entri manual untuk unit ini."}
                    </p>
                    {!isAllUnitsMode && (
                      <div className="flex items-center justify-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={openAddModal}
                          className="px-3 py-1.5 rounded-lg bg-[#0F1C2E] text-white text-xs font-semibold hover:bg-[#192F4D] cursor-pointer"
                        >
                          Tambah Entri Manual
                        </button>
                        <button
                          type="button"
                          onClick={handleShowAllUnits}
                          className="px-3 py-1.5 rounded-lg border border-slate-300 text-[#0F1C2E] text-xs font-semibold hover:bg-slate-50 cursor-pointer"
                        >
                          Lihat Semua Unit
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ) : (
                pagination.paginatedItems.map((row) => {
                  const masukFmt = formatNormalizedTime(row.masuk);
                  const keluarFmt = formatNormalizedTime(row.keluar);
                  const dur = calculateDurationLabel(row.masuk, row.keluar);
                  return (
                    <tr
                      key={row.id}
                      className="border-b align-top transition hover:bg-slate-50/70"
                    >
                      <td className="p-2.5 font-semibold text-[#0F1C2E] tabular-nums">{row.tanggal || "-"}</td>
                      {isAllUnitsMode && (
                        <td className="p-2.5 whitespace-normal max-w-[250px]">
                          {row.client_pt ? (
                            <button
                              type="button"
                              onClick={() =>
                                setHistoryModalTarget({
                                  clientName: row.client_pt,
                                  defaultSn: row.sn || undefined,
                                  defaultBranch: row.branch_name || undefined,
                                })
                              }
                              className="inline-flex items-center gap-1 text-left font-bold text-[#0F1C2E] hover:text-[#00A8E8] hover:underline focus:outline-none focus:ring-2 focus:ring-[#00A8E8]/40 rounded cursor-pointer group"
                              title="Lihat histori lengkap Kartu Pelanggan klien"
                            >
                              <span>{row.client_pt}</span>
                              <History
                                className="w-3.5 h-3.5 text-slate-400 group-hover:text-[#00A8E8] shrink-0 transition"
                                aria-hidden="true"
                              />
                            </button>
                          ) : (
                            <div className="font-bold text-[#0F1C2E]">-</div>
                          )}
                          <div className="text-[11px] text-slate-600 mt-0.5 flex flex-wrap items-center gap-1">
                            {row.rental_machine_id ? (
                              <button
                                type="button"
                                onClick={() => handleSelectMachine(row.rental_machine_id!)}
                                className="font-mono font-semibold text-slate-800 hover:text-[#00A8E8] hover:underline cursor-pointer"
                                title="Filter ke Kartu Pelanggan khusus unit SN ini"
                              >
                                SN: {row.sn || "-"}
                              </button>
                            ) : (
                              <span>
                                SN: <span className="font-mono font-semibold text-slate-800">{row.sn || "-"}</span>
                              </span>
                            )}
                            {row.branch_name ? <span>| {row.branch_name}</span> : null}
                          </div>
                        </td>
                      )}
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
                      <td className="p-2.5 whitespace-normal max-w-[200px]">{row.kerusakan || "-"}</td>
                      <td className="p-2.5 whitespace-normal max-w-[220px]">{row.perbaikan || "-"}</td>
                      <td className="p-2.5 whitespace-normal max-w-[180px] text-teal-800 font-medium">
                        {row.suku_cadang || "-"}
                      </td>
                      <td className="p-2.5 text-center">
                        <span
                          className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${getStatusBadgeClass(row.status)}`}
                        >
                          {row.status}
                        </span>
                      </td>
                      <td className="p-2.5 text-right font-mono tabular-nums">
                        {row.counter_1 != null ? row.counter_1.toLocaleString("id-ID") : "-"}
                      </td>
                      <td className="p-2.5 text-right font-mono tabular-nums">
                        {row.counter_2 != null ? (
                          <div>
                            <div className="font-semibold text-[#0F1C2E]">
                              {row.counter_2.toLocaleString("id-ID")}
                            </div>
                            {row.counter_1 != null && row.counter_2 > row.counter_1 && (
                              <div className="text-[10px] font-bold text-emerald-700">
                                +{(row.counter_2 - row.counter_1).toLocaleString("id-ID")} copy
                              </div>
                            )}
                          </div>
                        ) : (
                          "-"
                        )}
                      </td>
                      <td className="p-2.5 text-right font-mono tabular-nums">
                        {row.counter_color_awal === 0 && row.counter_color_akhir === 0 ? (
                          <span className="text-slate-400">-</span>
                        ) : (
                          row.counter_color_awal.toLocaleString("id-ID")
                        )}
                      </td>
                      <td className="p-2.5 text-right font-mono tabular-nums">
                        {row.counter_color_awal === 0 && row.counter_color_akhir === 0 ? (
                          <span className="text-slate-400">-</span>
                        ) : (
                          <div>
                            <div className="font-semibold text-[#0F1C2E]">
                              {row.counter_color_akhir.toLocaleString("id-ID")}
                            </div>
                            {row.counter_color_akhir > row.counter_color_awal && (
                              <div className="text-[10px] font-bold text-indigo-700">
                                +
                                {(row.counter_color_akhir - row.counter_color_awal).toLocaleString(
                                  "id-ID"
                                )}{" "}
                                copy
                              </div>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="p-2.5 text-right font-mono tabular-nums font-bold text-[#0F1C2E]">
                        {(() => {
                          const bwDiff = Math.max(0, Number(row.counter_2 || 0) - Number(row.counter_1 || 0));
                          const colDiff = Math.max(
                            0,
                            Number(row.counter_color_akhir || 0) - Number(row.counter_color_awal || 0)
                          );
                          const tot = bwDiff + colDiff;
                          return tot > 0 ? `+${tot.toLocaleString("id-ID")}` : <span className="text-slate-400 font-normal">-</span>;
                        })()}
                      </td>
                      <td className="p-2.5 font-semibold">{row.technician_name || "-"}</td>
                      <td className="no-print p-2.5 text-center">
                        <div className="flex items-center justify-center gap-1 flex-wrap">
                          {row.client_pt && (
                            <button
                              type="button"
                              onClick={() =>
                                setHistoryModalTarget({
                                  clientName: row.client_pt,
                                  defaultSn: row.sn || undefined,
                                  defaultBranch: row.branch_name || undefined,
                                })
                              }
                              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-sky-50 text-[#0F1C2E] font-semibold hover:bg-sky-100 text-[11px] cursor-pointer"
                              title="Buka Modal Histori Lengkap Klien"
                            >
                              <History className="w-3 h-3 text-[#00A8E8]" aria-hidden="true" />
                              Histori
                            </button>
                          )}
                          {row.source === "MANUAL" ? (
                            <>
                              <button
                                type="button"
                                onClick={() => openEditModal(row)}
                                className="px-2 py-1 rounded bg-sky-50 text-[#0F1C2E] font-semibold hover:bg-sky-100 cursor-pointer"
                              >
                                Ubah
                              </button>
                              {viewer?.canDelete && (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteEntry(row)}
                                  className="px-2 py-1 rounded bg-rose-50 text-rose-800 font-semibold hover:bg-rose-100 cursor-pointer"
                                >
                                  Hapus
                                </button>
                              )}
                            </>
                          ) : (
                            <Link
                              href={row.source === "PM" ? "/teknisi/laporan-pm" : "/teknisi/laporan-service"}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-100 text-slate-700 font-semibold hover:bg-slate-200 text-[11px]"
                              title={row.source === "PM" ? "Kelola di Laporan PM" : "Kelola di Laporan Service (Sewa)"}
                            >
                              <ExternalLink className="w-3 h-3" aria-hidden="true" />
                              {row.source === "PM" ? "Sumber PM" : "Sumber Service"}
                            </Link>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {!loadingCard && sortedEntries.length > 0 && (
          <div className="no-print px-5 py-3">
            <TablePaginationBar
              currentPage={pagination.currentPage}
              totalPages={pagination.totalPages}
              totalItems={pagination.totalItems}
              startIndex={pagination.startIndex}
              endIndex={pagination.endIndex}
              pageSize={pagination.pageSize}
              onPageChange={pagination.setCurrentPage}
              className="px-0 pb-0"
            />
          </div>
        )}
      </div>

      {/* Modal Tambah / Ubah Entri Manual */}
      {showModal && modalTarget && (
        <div
          className="no-print fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
          onClick={() => setShowModal(false)}
        >
          <form
            onSubmit={handleSaveEntry}
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-2xl w-full p-5 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-start justify-between border-b pb-3">
              <div>
                <h2 className="text-sm font-bold text-[#0F1C2E]">
                  {editingEntryId ? "Ubah Entri Kartu Pelanggan" : "Tambah Entri Manual Kartu Pelanggan"}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {modalTarget.client_pt} | SN <span className="font-mono font-semibold">{modalTarget.sn}</span>
                </p>
              </div>
              <button
                type="button"
                aria-label="Tutup modal entri manual"
                onClick={() => setShowModal(false)}
                className="p-1 rounded hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4 text-slate-600" aria-hidden="true" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Tanggal *</label>
                <input
                  type="date"
                  required
                  value={form.entry_date}
                  onChange={(e) => setForm({ ...form, entry_date: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Jam Masuk</label>
                <input
                  type="time"
                  value={form.time_in}
                  onChange={(e) => setForm({ ...form, time_in: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Jam Keluar</label>
                <input
                  type="time"
                  value={form.time_out}
                  onChange={(e) => setForm({ ...form, time_out: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border text-xs"
                />
              </div>

              <div className="sm:col-span-3">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Status *</label>
                <select
                  value={form.status}
                  onChange={(e) => setForm({ ...form, status: e.target.value as "PM" | "CR" | "Instalasi" })}
                  className="w-full px-3 py-2 rounded-xl border text-xs bg-white cursor-pointer"
                >
                  <option value="PM">PM (Preventive Maintenance)</option>
                  <option value="CR">CR (Corrective / Service)</option>
                  <option value="Instalasi">Instalasi</option>
                </select>
              </div>
              <div className="sm:col-span-3">
                <CounterBwColorPanel
                  idPrefix="kartu-manual"
                  bwStart={form.hasCounter1 ? form.counter_1 : 0}
                  bwEnd={form.hasCounter2 ? form.counter_2 : 0}
                  colorStart={form.counter_color_awal}
                  colorEnd={form.counter_color_akhir}
                  onChangeBwStart={(v) => {
                    const n = Math.max(0, parseInt(v, 10) || 0);
                    setForm({ ...form, counter_1: n, hasCounter1: true });
                  }}
                  onChangeBwEnd={(v) => {
                    const n = Math.max(0, parseInt(v, 10) || 0);
                    setForm({ ...form, counter_2: n, hasCounter2: true });
                  }}
                  onChangeColorStart={(v) =>
                    setForm({ ...form, counter_color_awal: Math.max(0, parseInt(v, 10) || 0) })
                  }
                  onChangeColorEnd={(v) =>
                    setForm({ ...form, counter_color_akhir: Math.max(0, parseInt(v, 10) || 0) })
                  }
                />
              </div>

              <div className="sm:col-span-3">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Teknisi</label>
                <input
                  type="text"
                  list="kartu-tech-suggestions"
                  value={form.technician_name}
                  onChange={(e) => setForm({ ...form, technician_name: e.target.value })}
                  placeholder="Ketik nama teknisi..."
                  className="w-full px-3 py-2 rounded-xl border text-xs"
                />
                <datalist id="kartu-tech-suggestions">
                  {technicians.map((name) => (
                    <option key={name} value={name} />
                  ))}
                </datalist>
              </div>

              <div className="sm:col-span-3">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Kerusakan / Keluhan</label>
                <textarea
                  rows={2}
                  value={form.kerusakan}
                  onChange={(e) => setForm({ ...form, kerusakan: e.target.value })}
                  placeholder="Keluhan / kendala mesin (opsional untuk PM/Instalasi)"
                  className="w-full px-3 py-2 rounded-xl border text-xs"
                />
              </div>

              <div className="sm:col-span-3">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Perbaikan / Tindakan</label>
                <textarea
                  rows={2}
                  value={form.perbaikan}
                  onChange={(e) => setForm({ ...form, perbaikan: e.target.value })}
                  placeholder="Tindakan perawatan, instalasi, atau perbaikan yang dilakukan..."
                  className="w-full px-3 py-2 rounded-xl border text-xs"
                />
              </div>

              <div className="sm:col-span-3">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Suku Cadang</label>
                <input
                  type="text"
                  value={form.suku_cadang}
                  onChange={(e) => setForm({ ...form, suku_cadang: e.target.value })}
                  placeholder="Contoh: Drum Unit (1), Fixing Film (1)"
                  className="w-full px-3 py-2 rounded-xl border text-xs"
                />
              </div>
            </div>

            <div className="flex gap-2 pt-2 border-t">
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 rounded-xl bg-[#0F1C2E] text-white text-xs font-semibold hover:bg-[#192F4D] disabled:opacity-50 cursor-pointer"
              >
                {saving ? "Menyimpan..." : editingEntryId ? "Simpan Perubahan" : "Simpan Entri"}
              </button>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="px-4 py-2 rounded-xl border text-xs cursor-pointer"
              >
                Batal
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Histori Kartu Pelanggan per Klien */}
      <ClientKartuPelangganModal
        target={historyModalTarget}
        onClose={() => setHistoryModalTarget(null)}
        onDataChanged={() => loadMachinesAndCard(selectedMachineId)}
      />
    </div>
  );
}
