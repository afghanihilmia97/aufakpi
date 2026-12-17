"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  FileSpreadsheet,
  FileText,
  Search,
  X,
  AlertTriangle,
  Check,
  Trash2,
  ShieldAlert,
  Save,
} from "lucide-react";

type VisitCode = "PM" | "CR" | "PB" | "FU" | "LL";

interface VisitCellData {
  code: VisitCode;
  source: "PM" | "SERVICE" | "MANUAL";
  hasAuto: boolean;
  notes?: string | null;
}

interface VisitRecapRow {
  rental_machine_id: string;
  client_pt: string;
  sn: string;
  machine_type: string;
  branch_name: string;
  days: Record<number, VisitCellData>;
  autoDays: Record<number, "PM" | "CR">;
  visitCount: number;
  isUnvisited: boolean;
}

const MONTHS = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
] as const;

const YEARS = [2024, 2025, 2026, 2027, 2028];

const CODE_OPTIONS: {
  code: VisitCode;
  label: string;
  desc: string;
  cellClass: string;
  btnClass: string;
}[] = [
  {
    code: "PM",
    label: "PM",
    desc: "Maintenance (Preventive Maintenance)",
    cellClass: "bg-emerald-100 text-emerald-900 border-emerald-300",
    btnClass: "bg-emerald-50 hover:bg-emerald-100 text-emerald-950 border-emerald-300",
  },
  {
    code: "CR",
    label: "CR",
    desc: "Call Repair / Trouble",
    cellClass: "bg-sky-100 text-sky-900 border-sky-300",
    btnClass: "bg-sky-50 hover:bg-sky-100 text-sky-950 border-sky-300",
  },
  {
    code: "PB",
    label: "PB",
    desc: "Instalasi / Pasang Baru",
    cellClass: "bg-indigo-100 text-indigo-900 border-indigo-300",
    btnClass: "bg-indigo-50 hover:bg-indigo-100 text-indigo-950 border-indigo-300",
  },
  {
    code: "FU",
    label: "FU",
    desc: "Follow Up",
    cellClass: "bg-amber-100 text-amber-950 border-amber-300",
    btnClass: "bg-amber-50 hover:bg-amber-100 text-amber-950 border-amber-300",
  },
  {
    code: "LL",
    label: "LL",
    desc: "Lain-Lain",
    cellClass: "bg-slate-200 text-slate-900 border-slate-300",
    btnClass: "bg-slate-100 hover:bg-slate-200 text-slate-900 border-slate-300",
  },
];

const CODE_CLASS_MAP: Record<VisitCode, string> = {
  PM: "bg-emerald-100 text-emerald-900 border-emerald-300",
  CR: "bg-sky-100 text-sky-900 border-sky-300",
  PB: "bg-indigo-100 text-indigo-900 border-indigo-300",
  FU: "bg-amber-100 text-amber-950 border-amber-300",
  LL: "bg-slate-200 text-slate-900 border-slate-300",
};

function formatPct(val: number): string {
  return `${val.toFixed(2)}%`;
}

export default function RekapKunjunganTeknisiPage() {
  const now = new Date();
  const [branches, setBranches] = useState<string[]>([]);
  const [selectedBranch, setSelectedBranch] = useState<string>("");
  const [year, setYear] = useState<number>(now.getFullYear() === 2026 ? 2026 : now.getFullYear());
  const [month, setMonth] = useState<number>(now.getMonth() + 1);
  const [daysInMonth, setDaysInMonth] = useState<number>(new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate());
  const [workingDays, setWorkingDays] = useState<number>(27);
  const [workingDaysInput, setWorkingDaysInput] = useState<string>("27");
  const [savingWorkingDays, setSavingWorkingDays] = useState(false);

  const [rows, setRows] = useState<VisitRecapRow[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "visited" | "unvisited">("all");

  const [loading, setLoading] = useState(true);
  const [forbidden, setForbidden] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [statusMsg, setStatusMsg] = useState("");

  // State modal/picker untuk edit sel tanggal
  const [activeCell, setActiveCell] = useState<{
    row: VisitRecapRow;
    day: number;
  } | null>(null);
  const [savingCellKey, setSavingCellKey] = useState<string | null>(null);

  async function loadData(branchParam: string, yr: number, mo: number) {
    setLoading(true);
    setErrorMsg("");
    setForbidden(false);
    try {
      const qs = new URLSearchParams({
        year: String(yr),
        month: String(mo),
      });
      if (branchParam) qs.set("branch", branchParam);
      const res = await fetch(`/api/teknisi/rekap-kunjungan?${qs.toString()}`);
      const json = await res.json();
      if (res.status === 403) {
        setForbidden(true);
        setErrorMsg(json.error || "Akses ditolak.");
        return;
      }
      if (!res.ok) {
        setErrorMsg(json.error || "Gagal memuat data rekap kunjungan teknisi.");
        return;
      }
      setBranches(json.branches || []);
      setSelectedBranch(json.selectedBranch || "");
      setDaysInMonth(json.daysInMonth || new Date(yr, mo, 0).getDate());
      const wd = Number(json.workingDays || 27);
      setWorkingDays(wd);
      setWorkingDaysInput(String(wd));
      setRows(json.rows || []);
    } catch {
      setErrorMsg("Koneksi terganggu saat memuat data rekap kunjungan.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData(selectedBranch, year, month);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedBranch, year, month]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && activeCell) {
        setActiveCell(null);
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [activeCell]);

  // 11 Metrik otomatis real-time dari seluruh unit mesin cabang terpilih
  const metrics = useMemo(() => {
    let jumlahPM = 0;
    let jumlahCR = 0;
    let jumlahPB = 0;
    let jumlahFU = 0;
    let jumlahLL = 0;
    let belumDikunjungi = 0;
    let sudahDikunjungi = 0;

    for (const r of rows) {
      const cellValues = Object.values(r.days);
      if (cellValues.length === 0) belumDikunjungi += 1;
      else sudahDikunjungi += 1;

      for (const c of cellValues) {
        if (c.code === "PM") jumlahPM += 1;
        else if (c.code === "CR") jumlahCR += 1;
        else if (c.code === "PB") jumlahPB += 1;
        else if (c.code === "FU") jumlahFU += 1;
        else if (c.code === "LL") jumlahLL += 1;
      }
    }

    const totalMesin = rows.length;
    const safeWd = Math.max(1, workingDays || 27);
    const persentaseKunjungan = totalMesin > 0 ? (sudahDikunjungi / totalMesin) * 100 : 0;
    const persentaseBelumDikunjungi = totalMesin > 0 ? (belumDikunjungi / totalMesin) * 100 : 0;
    const persentasePanggilanPerHari =
      totalMesin > 0 ? (jumlahCR / (totalMesin * safeWd)) * 100 : 0;

    return {
      jumlahPM,
      jumlahCR,
      jumlahPB,
      jumlahFU,
      jumlahLL,
      totalMesin,
      belumDikunjungi,
      sudahDikunjungi,
      persentaseKunjungan,
      persentaseBelumDikunjungi,
      persentasePanggilanPerHari,
    };
  }, [rows, workingDays]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return rows.filter((r) => {
      if (statusFilter === "visited" && r.isUnvisited) return false;
      if (statusFilter === "unvisited" && !r.isUnvisited) return false;
      if (q) {
        const hay = `${r.client_pt} ${r.sn} ${r.machine_type}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [rows, searchQuery, statusFilter]);

  const dayNumbers = useMemo(() => {
    return Array.from({ length: daysInMonth }, (_, i) => i + 1);
  }, [daysInMonth]);

  async function handleSelectCellCode(newCode: VisitCode | "") {
    if (!activeCell || !selectedBranch) return;
    const { row, day } = activeCell;
    const cellKey = `${row.rental_machine_id}-${day}`;
    const hasAuto = Boolean(row.autoDays?.[day]);
    const prevRows = rows;

    // Optimistic update agar matriks & 11 metrik langsung berubah real-time
    setRows((current) =>
      current.map((r) => {
        if (r.rental_machine_id !== row.rental_machine_id) return r;
        const nextDays = { ...r.days };
        if (newCode === "") {
          delete nextDays[day];
        } else {
          nextDays[day] = {
            code: newCode,
            source: "MANUAL",
            hasAuto,
          };
        }
        const visitCount = Object.keys(nextDays).length;
        return {
          ...r,
          days: nextDays,
          visitCount,
          isUnvisited: visitCount === 0,
        };
      })
    );

    setActiveCell(null);
    setSavingCellKey(cellKey);
    setErrorMsg("");

    try {
      const res = await fetch("/api/teknisi/rekap-kunjungan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rental_machine_id: row.rental_machine_id,
          cabang: selectedBranch,
          konsumen: row.client_pt,
          period_year: year,
          period_month: month,
          visit_day: day,
          visit_code: newCode,
          has_auto_source: hasAuto,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setRows(prevRows);
        setErrorMsg(json.error || "Gagal menyimpan perubahan sel kunjungan.");
      }
    } catch {
      setRows(prevRows);
      setErrorMsg("Kesalahan jaringan saat menyimpan sel kunjungan.");
    } finally {
      setSavingCellKey(null);
    }
  }

  async function handleSaveWorkingDays(e?: React.FormEvent) {
    if (e) e.preventDefault();
    if (!selectedBranch) return;
    const parsed = Math.max(1, Math.min(31, Math.round(Number(workingDaysInput) || 27)));
    setWorkingDays(parsed);
    setWorkingDaysInput(String(parsed));
    setSavingWorkingDays(true);
    setErrorMsg("");
    setStatusMsg("");
    try {
      const res = await fetch("/api/teknisi/rekap-kunjungan", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cabang: selectedBranch,
          period_year: year,
          period_month: month,
          working_days: parsed,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error || "Gagal menyimpan Hari Kerja.");
      } else {
        setStatusMsg(`Hari Kerja Bulan Ini (${parsed} hari) tersimpan untuk Cabang ${selectedBranch}.`);
      }
    } catch {
      setErrorMsg("Kesalahan jaringan saat menyimpan Hari Kerja.");
    } finally {
      setSavingWorkingDays(false);
    }
  }

  function handleExport(format: "excel" | "pdf") {
    if (!selectedBranch) return;
    const qs = new URLSearchParams({
      format,
      branch: selectedBranch,
      year: String(year),
      month: String(month),
    });
    window.open(`/api/teknisi/rekap-kunjungan/export?${qs.toString()}`, "_blank", "noopener,noreferrer");
  }

  const monthName = MONTHS[month - 1] || "Januari";

  if (forbidden) {
    return (
      <div className="bg-white rounded-2xl border border-rose-200 p-8 text-center max-w-lg mx-auto my-10 space-y-3">
        <ShieldAlert className="w-10 h-10 text-rose-600 mx-auto" aria-hidden="true" />
        <h1 className="text-lg font-bold text-[#0F1C2E]">Akses Dibatasi</h1>
        <p className="text-xs text-slate-600">
          {errorMsg || "Halaman Rekap Kunjungan Teknisi hanya tersedia untuk Admin, Manager Teknisi, dan Kepala Teknisi."}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header Halaman */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#0F1C2E] flex items-center gap-2">
            <FileSpreadsheet className="w-6 h-6 text-[#00A8E8]" aria-hidden="true" /> Rekap Kunjungan Teknisi
          </h1>
          <p className="text-sm text-slate-600">
            Matriks kunjungan harian tanggal 1 s/d {daysInMonth} per unit mesin sewa. Klik sel tanggal mana saja untuk mengisi atau mengubah kode kunjungan.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => handleExport("excel")}
            disabled={!selectedBranch || loading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" /> Export Excel (.xlsx)
          </button>
          <button
            type="button"
            onClick={() => handleExport("pdf")}
            disabled={!selectedBranch || loading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[#0F1C2E] text-white text-xs font-semibold hover:bg-[#192F4D] focus:outline-none focus:ring-2 focus:ring-[#00A8E8]/40 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5" aria-hidden="true" /> Cetak PDF
          </button>
        </div>
      </div>

      {/* Bar Filter Atas */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div>
            <label htmlFor="rekap-branch" className="block text-[11px] font-bold text-[#0F1C2E] mb-1">
              Cabang
            </label>
            <select
              id="rekap-branch"
              value={selectedBranch}
              onChange={(e) => setSelectedBranch(e.target.value)}
              disabled={branches.length <= 1}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white text-[#0F1C2E] font-semibold focus:outline-none focus:ring-2 focus:ring-[#00A8E8]/30 focus:border-[#00A8E8] disabled:bg-slate-100 cursor-pointer"
            >
              {branches.length === 0 ? (
                <option value="">Tidak ada cabang</option>
              ) : (
                branches.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))
              )}
            </select>
          </div>

          <div>
            <label htmlFor="rekap-month" className="block text-[11px] font-bold text-[#0F1C2E] mb-1">
              Bulan
            </label>
            <select
              id="rekap-month"
              value={month}
              onChange={(e) => setMonth(Number(e.target.value))}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white text-[#0F1C2E] font-semibold focus:outline-none focus:ring-2 focus:ring-[#00A8E8]/30 focus:border-[#00A8E8] cursor-pointer"
            >
              {MONTHS.map((label, idx) => (
                <option key={label} value={idx + 1}>
                  {label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="rekap-year" className="block text-[11px] font-bold text-[#0F1C2E] mb-1">
              Tahun
            </label>
            <select
              id="rekap-year"
              value={year}
              onChange={(e) => setYear(Number(e.target.value))}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white text-[#0F1C2E] font-semibold focus:outline-none focus:ring-2 focus:ring-[#00A8E8]/30 focus:border-[#00A8E8] cursor-pointer"
            >
              {YEARS.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="rekap-status" className="block text-[11px] font-bold text-[#0F1C2E] mb-1">
              Filter Status
            </label>
            <select
              id="rekap-status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as "all" | "visited" | "unvisited")}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white text-[#0F1C2E] font-semibold focus:outline-none focus:ring-2 focus:ring-[#00A8E8]/30 focus:border-[#00A8E8] cursor-pointer"
            >
              <option value="all">Semua ({rows.length.toLocaleString("id-ID")})</option>
              <option value="visited">
                Sudah Dikunjungi ({metrics.sudahDikunjungi.toLocaleString("id-ID")})
              </option>
              <option value="unvisited">
                Belum Dikunjungi / Merah ({metrics.belumDikunjungi.toLocaleString("id-ID")})
              </option>
            </select>
          </div>

          <div>
            <label htmlFor="rekap-search" className="block text-[11px] font-bold text-[#0F1C2E] mb-1">
              Pencarian Konsumen
            </label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" aria-hidden="true" />
              <input
                id="rekap-search"
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari PT / Konsumen / SN..."
                className="w-full pl-8 pr-8 py-2 rounded-xl border border-slate-300 text-xs bg-white text-[#0F1C2E] focus:outline-none focus:ring-2 focus:ring-[#00A8E8]/30 focus:border-[#00A8E8]"
              />
              {searchQuery && (
                <button
                  type="button"
                  aria-label="Hapus pencarian konsumen"
                  onClick={() => setSearchQuery("")}
                  className="absolute right-2 top-2 p-0.5 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Legenda Kode Kunjungan */}
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 text-[11px]">
          <span className="font-bold text-slate-600">Kode:</span>
          {CODE_OPTIONS.map((opt) => (
            <span
              key={opt.code}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border font-semibold ${opt.cellClass}`}
            >
              <strong>{opt.code}</strong>
              <span className="font-normal opacity-90">{opt.desc.split(" (")[0]}</span>
            </span>
          ))}
          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded border border-[#C0504D] bg-[#C0504D] text-white font-semibold">
            Belum Dikunjungi (0 Kunjungan)
          </span>
        </div>
      </div>

      {/* Pesan Status / Error */}
      {(statusMsg || errorMsg) && (
        <div className="space-y-2">
          {statusMsg && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-900 flex items-center justify-between gap-2">
              <span>{statusMsg}</span>
              <button
                type="button"
                aria-label="Tutup notifikasi"
                onClick={() => setStatusMsg("")}
                className="p-0.5 rounded hover:bg-emerald-100 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          )}
          {errorMsg && (
            <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-800 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{errorMsg}</span>
              </div>
              <button
                type="button"
                onClick={() => loadData(selectedBranch, year, month)}
                className="px-2.5 py-1 rounded-lg bg-rose-100 text-rose-900 hover:bg-rose-200 font-semibold cursor-pointer"
              >
                Coba Lagi
              </button>
            </div>
          )}
        </div>
      )}

      {/* Matriks Tabel Tanggal 1 s/d 31 */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
        <div className="bg-[#0F1C2E] text-white px-5 py-3.5 flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-widest text-[#00A8E8]">
              PT. AUFA JAYA INDONESIA
            </p>
            <h2 className="text-sm sm:text-base font-extrabold tracking-tight mt-0.5">
              REKAP KUNJUNGAN TEKNISI {selectedBranch ? `CABANG ${selectedBranch.toUpperCase()}` : ""}
            </h2>
          </div>
          <div className="text-xs text-slate-300 tabular-nums">
            Menampilkan <strong className="text-white">{filteredRows.length.toLocaleString("id-ID")}</strong> dari{" "}
            <strong className="text-white">{rows.length.toLocaleString("id-ID")}</strong> unit mesin
          </div>
        </div>

        <div className="overflow-x-auto max-h-[65vh]">
          <table className="w-full text-[11px] border-collapse">
            <thead className="sticky top-0 z-20 bg-[#0F1C2E] text-white">
              <tr>
                <th className="sticky left-0 z-30 bg-[#0F1C2E] border border-slate-700 px-2 py-2 text-center w-10 min-w-[40px]">
                  NO
                </th>
                <th className="sticky left-[40px] z-30 bg-[#0F1C2E] border border-slate-700 px-3 py-2 text-left min-w-[230px] max-w-[260px] shadow-[2px_0_4px_-2px_rgba(0,0,0,0.3)]">
                  Konsumen
                </th>
                {dayNumbers.map((d) => (
                  <th
                    key={d}
                    className="border border-slate-700 px-1 py-2 text-center min-w-[36px] w-9 tabular-nums font-bold"
                  >
                    {d}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={2 + daysInMonth} className="p-8 text-center text-slate-500 text-xs">
                    Memuat matriks rekap kunjungan Cabang {selectedBranch || "..."} ({monthName} {year})...
                  </td>
                </tr>
              ) : filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={2 + daysInMonth} className="p-8 text-center text-slate-500 text-xs space-y-2">
                    <p>
                      {rows.length === 0
                        ? `Belum ada unit mesin sewa aktif pada Cabang ${selectedBranch || "-"}.`
                        : "Tidak ada unit mesin yang cocok dengan filter pencarian atau status yang dipilih."}
                    </p>
                    {(searchQuery || statusFilter !== "all") && (
                      <button
                        type="button"
                        onClick={() => {
                          setSearchQuery("");
                          setStatusFilter("all");
                        }}
                        className="px-3 py-1.5 rounded-lg border border-slate-300 text-[#0F1C2E] font-semibold hover:bg-slate-50 cursor-pointer"
                      >
                        Reset Filter
                      </button>
                    )}
                  </td>
                </tr>
              ) : (
                filteredRows.map((row, idx) => {
                  const rowBg = row.isUnvisited
                    ? "bg-[#C0504D]/20 hover:bg-[#C0504D]/25"
                    : idx % 2 === 1
                      ? "bg-slate-50/70 hover:bg-sky-50/50"
                      : "bg-white hover:bg-sky-50/50";
                  const stickyBg = row.isUnvisited
                    ? "bg-[#F3D4D3] text-[#7A1C1A]"
                    : idx % 2 === 1
                      ? "bg-slate-50 text-[#0F1C2E]"
                      : "bg-white text-[#0F1C2E]";

                  return (
                    <tr key={row.rental_machine_id} className={rowBg}>
                      <td
                        className={`sticky left-0 z-10 border border-slate-200 px-2 py-1.5 text-center font-semibold tabular-nums ${stickyBg}`}
                      >
                        {idx + 1}
                      </td>
                      <td
                        className={`sticky left-[40px] z-10 border border-slate-200 px-3 py-1.5 min-w-[230px] max-w-[260px] shadow-[2px_0_4px_-2px_rgba(15,28,46,0.12)] ${stickyBg}`}
                      >
                        <div className="font-bold truncate" title={row.client_pt}>
                          {row.client_pt || "-"}
                        </div>
                        <div
                          className={`text-[10px] font-mono truncate ${
                            row.isUnvisited ? "text-[#7A1C1A]/80" : "text-slate-500"
                          }`}
                          title={`SN: ${row.sn} | ${row.machine_type}`}
                        >
                          SN: {row.sn || "-"}
                        </div>
                      </td>

                      {dayNumbers.map((d) => {
                        const cell = row.days[d];
                        const isSaving = savingCellKey === `${row.rental_machine_id}-${d}`;
                        const codeCls = cell ? CODE_CLASS_MAP[cell.code] : "";
                        return (
                          <td
                            key={d}
                            className="border border-slate-200 p-0.5 text-center align-middle"
                          >
                            <button
                              type="button"
                              onClick={() => setActiveCell({ row, day: d })}
                              aria-label={`${row.client_pt} SN ${row.sn} tanggal ${d} ${monthName}: ${cell ? cell.code : "kosong"}`}
                              title={`${row.client_pt} (${row.sn}) - Tgl ${d} ${monthName} ${year}${
                                cell ? ` [${cell.code} - ${cell.source === "MANUAL" ? "Manual" : cell.source}]` : " [Klik untuk isi]"
                              }`}
                              className={`w-full h-7 rounded text-[10px] font-extrabold transition flex items-center justify-center focus:outline-none focus:ring-2 focus:ring-[#00A8E8] cursor-pointer ${
                                cell
                                  ? `border ${codeCls}`
                                  : row.isUnvisited
                                    ? "hover:bg-[#C0504D]/25 text-[#7A1C1A]/50"
                                    : "hover:bg-sky-100/70 text-slate-300"
                              } ${isSaving ? "opacity-50" : ""}`}
                            >
                              {cell ? cell.code : ""}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Panel Perhitungan Otomatis 11 Metrik + Input Hari Kerja */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
        <div className="bg-[#0F1C2E] text-white px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xs sm:text-sm font-extrabold tracking-tight">
            Kunjungan Teknisi Periode 1 {monthName} s/d {daysInMonth} {monthName} {year} - Cabang{" "}
            {selectedBranch || "-"}
          </h2>

          <form onSubmit={handleSaveWorkingDays} className="flex items-center gap-2">
            <label htmlFor="rekap-working-days" className="text-xs font-semibold text-slate-200 whitespace-nowrap">
              Hari Kerja Bulan Ini:
            </label>
            <input
              id="rekap-working-days"
              type="number"
              min={1}
              max={31}
              value={workingDaysInput}
              onChange={(e) => {
                setWorkingDaysInput(e.target.value);
                const v = Number(e.target.value);
                if (Number.isFinite(v) && v >= 1 && v <= 31) setWorkingDays(Math.round(v));
              }}
              className="w-16 px-2.5 py-1 rounded-lg bg-white text-[#0F1C2E] text-xs font-bold text-center tabular-nums focus:outline-none focus:ring-2 focus:ring-[#00A8E8]"
            />
            <button
              type="submit"
              disabled={savingWorkingDays || !selectedBranch}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#00A8E8] text-[#0F1C2E] text-xs font-bold hover:bg-[#38BDF8] focus:outline-none focus:ring-2 focus:ring-white disabled:opacity-50 cursor-pointer"
            >
              <Save className="w-3 h-3" aria-hidden="true" />
              {savingWorkingDays ? "Menyimpan..." : "Simpan"}
            </button>
          </form>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 text-xs">
          {/* Kolom Kiri (6 Metrik) */}
          <div className="divide-y divide-slate-100">
            <div className="flex items-center justify-between px-5 py-3">
              <span className="text-slate-700 font-medium">Jumlah Kunjungan Maintenance / PM</span>
              <span className="font-extrabold text-emerald-800 tabular-nums text-sm">
                {metrics.jumlahPM.toLocaleString("id-ID")}
              </span>
            </div>
            <div className="flex items-center justify-between px-5 py-3">
              <span className="text-slate-700 font-medium">Jumlah Kunjungan Call Repair / Trouble (CR)</span>
              <span className="font-extrabold text-sky-800 tabular-nums text-sm">
                {metrics.jumlahCR.toLocaleString("id-ID")}
              </span>
            </div>
            <div className="flex items-center justify-between px-5 py-3">
              <span className="text-slate-700 font-medium">Jumlah Kunjungan Instalasi / PB</span>
              <span className="font-extrabold text-indigo-800 tabular-nums text-sm">
                {metrics.jumlahPB.toLocaleString("id-ID")}
              </span>
            </div>
            <div className="flex items-center justify-between px-5 py-3">
              <span className="text-slate-700 font-medium">Jumlah Kunjungan Follow Up / FU</span>
              <span className="font-extrabold text-amber-800 tabular-nums text-sm">
                {metrics.jumlahFU.toLocaleString("id-ID")}
              </span>
            </div>
            <div className="flex items-center justify-between px-5 py-3">
              <span className="text-slate-700 font-medium">Jumlah Kunjungan Lain Lain / LL</span>
              <span className="font-extrabold text-slate-800 tabular-nums text-sm">
                {metrics.jumlahLL.toLocaleString("id-ID")}
              </span>
            </div>
            <div className="flex items-center justify-between px-5 py-3 bg-[#F5F7FA]">
              <span className="font-bold text-[#0F1C2E]">Total Mesin</span>
              <span className="font-extrabold text-[#0F1C2E] tabular-nums text-sm">
                {metrics.totalMesin.toLocaleString("id-ID")}
              </span>
            </div>
          </div>

          {/* Kolom Kanan (5 Metrik) */}
          <div className="divide-y divide-slate-100">
            <div className="flex items-center justify-between px-5 py-3 bg-[#C0504D]/10">
              <span className="font-bold text-[#9B2C2A]">Yang Belum Dikunjungi</span>
              <span className="font-extrabold text-[#9B2C2A] tabular-nums text-sm">
                {metrics.belumDikunjungi.toLocaleString("id-ID")}
              </span>
            </div>
            <div className="flex items-center justify-between px-5 py-3">
              <span className="text-slate-700 font-medium">Yang Sudah Dikunjungi</span>
              <span className="font-extrabold text-emerald-800 tabular-nums text-sm">
                {metrics.sudahDikunjungi.toLocaleString("id-ID")}
              </span>
            </div>
            <div className="flex items-center justify-between px-5 py-3">
              <span className="font-semibold text-[#0F1C2E]">Persentase Kunjungan</span>
              <span className="font-extrabold text-emerald-800 tabular-nums text-sm">
                {formatPct(metrics.persentaseKunjungan)}
              </span>
            </div>
            <div className="flex items-center justify-between px-5 py-3 bg-[#C0504D]/10">
              <span className="font-bold text-[#9B2C2A]">Persentase Konsumen Yang Belum Dikunjungi</span>
              <span className="font-extrabold text-[#9B2C2A] tabular-nums text-sm">
                {formatPct(metrics.persentaseBelumDikunjungi)}
              </span>
            </div>
            <div className="flex items-center justify-between px-5 py-3">
              <div>
                <div className="font-semibold text-[#0F1C2E]">Persentasi Panggilan Per Hari</div>
                <div className="text-[10px] text-slate-500">
                  Rumus: CR / (Total Mesin x {workingDays} Hari Kerja) x 100%
                </div>
              </div>
              <span className="font-extrabold text-[#0F1C2E] tabular-nums text-sm">
                {formatPct(metrics.persentasePanggilanPerHari)}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Modal Picker Edit Sel Tanggal */}
      {activeCell && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          onClick={() => setActiveCell(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="rekap-cell-modal-title"
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-sm w-full p-5 space-y-4 shadow-2xl border border-slate-200"
          >
            <div className="flex items-start justify-between gap-2 border-b border-slate-200 pb-3">
              <div className="min-w-0">
                <h3 id="rekap-cell-modal-title" className="text-sm font-bold text-[#0F1C2E] truncate">
                  {activeCell.row.client_pt}
                </h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  SN <span className="font-mono font-semibold">{activeCell.row.sn}</span> | Tanggal{" "}
                  <strong>
                    {activeCell.day} {monthName} {year}
                  </strong>
                </p>
              </div>
              <button
                type="button"
                aria-label="Tutup pilihan kode"
                onClick={() => setActiveCell(null)}
                className="p-1 rounded hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4 text-slate-600" aria-hidden="true" />
              </button>
            </div>

            <div className="space-y-2">
              {CODE_OPTIONS.map((opt) => {
                const isSelected = activeCell.row.days[activeCell.day]?.code === opt.code;
                return (
                  <button
                    key={opt.code}
                    type="button"
                    onClick={() => handleSelectCellCode(opt.code)}
                    className={`w-full px-3.5 py-2.5 rounded-xl border text-left text-xs flex items-center justify-between gap-2 transition focus:outline-none focus:ring-2 focus:ring-[#00A8E8] cursor-pointer ${opt.btnClass} ${
                      isSelected ? "ring-2 ring-[#0F1C2E]" : ""
                    }`}
                  >
                    <div>
                      <span className="font-extrabold mr-2">{opt.code}</span>
                      <span className="font-medium">{opt.desc}</span>
                    </div>
                    {isSelected && <Check className="w-4 h-4 shrink-0" aria-hidden="true" />}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => handleSelectCellCode("")}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-rose-200 bg-rose-50 text-rose-800 text-xs font-semibold hover:bg-rose-100 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" /> Kosongkan / Hapus
              </button>
              <button
                type="button"
                onClick={() => setActiveCell(null)}
                className="px-3.5 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Batal
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
