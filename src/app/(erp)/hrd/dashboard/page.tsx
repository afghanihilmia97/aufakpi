"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Users,
  UserCheck,
  CalendarClock,
  FileWarning,
  Building2,
  CheckCircle2,
  XCircle,
  RefreshCw,
  ArrowRight,
  Search,
  Download,
} from "lucide-react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Cell,
} from "recharts";
import { useTablePagination } from "@/hooks/useTablePagination";
import { PageSizeSelect, TablePaginationBar } from "@/components/ui/TablePagination";
import { ApprovalStepper, getStage1ManagerLabel } from "@/components/sales/ApprovalStepper";

interface BranchItem {
  id: string;
  code: string;
  name: string;
}

interface DivisionDist {
  division: string;
  total: number;
}

interface ExpiringContract {
  id: string;
  nip: string;
  full_name: string;
  division: string;
  position: string;
  branch_name: string;
  contract_end_date: string;
  days_left: number;
}

interface PendingLeave {
  id: string;
  employee_name: string;
  division: string | null;
  branch_name: string;
  leave_type: string;
  start_date: string;
  end_date: string;
  total_days: number;
  reason: string | null;
  status: string;
  attachment_url: string | null;
  created_at: string;
}

interface DashboardPayload {
  branches: BranchItem[];
  kpi: {
    totalActiveEmployees: number;
    teknisiCount: number;
    salesCount: number;
    officeCount: number;
    attendancePct: number;
    hadirToday: number;
    terlambatToday?: number;
    izinToday: number;
    cutiToday: number;
    pendingLeavesCount: number;
    expiringContractsCount: number;
  };
  divisionDistribution: DivisionDist[];
  expiringContracts: ExpiringContract[];
  pendingLeaves: PendingLeave[];
}

const BAR_COLORS = [
  "#0284c7",
  "#4f46e5",
  "#0d9488",
  "#d97706",
  "#7c3aed",
  "#db2777",
  "#059669",
  "#475569",
];

function formatDateId(d?: string | null): string {
  if (!d) return "-";
  const dt = new Date(`${String(d).slice(0, 10)}T00:00:00`);
  if (Number.isNaN(dt.getTime())) return String(d);
  return dt.toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" });
}

function formatLeaveType(t?: string): string {
  const map: Record<string, string> = {
    CUTI_TAHUNAN: "Cuti Tahunan",
    IZIN: "Izin",
    SAKIT: "Sakit",
    CUTI_KHUSUS: "Cuti Khusus",
  };
  return map[t || ""] || t || "-";
}

export default function HrdDashboardPage() {
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [branch, setBranch] = useState("ALL");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [actionId, setActionId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const fetchDashboard = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const qs = new URLSearchParams();
      if (branch !== "ALL") qs.set("branch", branch);
      const res = await fetch(`/api/hrd/dashboard?${qs.toString()}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal memuat Dashboard HRD");
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Terjadi kesalahan");
    } finally {
      setLoading(false);
    }
  }, [branch]);

  useEffect(() => {
    fetchDashboard();
  }, [fetchDashboard]);

  const handleLeaveDecision = async (id: string, status: "DISETUJUI" | "DITOLAK") => {
    let notes = "";
    if (status === "DITOLAK") {
      const input = window.prompt("Masukkan alasan penolakan pengajuan cuti (minimal 3 karakter):");
      if (!input || input.trim().length < 3) return;
      notes = input.trim();
    }
    setActionId(id);
    setNotice("");
    setError("");
    try {
      const res = await fetch("/api/cuti", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id,
          action: status === "DISETUJUI" ? "APPROVE" : "REJECT",
          notes: notes || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal memperbarui status pengajuan");
      setNotice(
        status === "DISETUJUI"
          ? "Pengajuan cuti disetujui final oleh HRD & kuota cuti otomatis diperbarui."
          : "Pengajuan cuti telah ditolak dan notifikasi dikirim ke karyawan."
      );
      await fetchDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memproses pengajuan");
    } finally {
      setActionId(null);
    }
  };

  const filteredPendingLeaves = useMemo(() => {
    const list = data?.pendingLeaves || [];
    const q = search.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (l) =>
        String(l.employee_name || "").toLowerCase().includes(q) ||
        String(l.division || "").toLowerCase().includes(q) ||
        String(l.branch_name || "").toLowerCase().includes(q) ||
        String(l.reason || "").toLowerCase().includes(q)
    );
  }, [data?.pendingLeaves, search]);

  const pagination = useTablePagination(filteredPendingLeaves, 20);

  const exportPendingCsv = () => {
    const headers = [
      "Nama Karyawan",
      "Divisi",
      "Cabang",
      "Jenis",
      "Mulai",
      "Selesai",
      "Hari",
      "Alasan",
      "Status",
    ];
    const rows = filteredPendingLeaves.map((r) => [
      r.employee_name,
      r.division || "-",
      r.branch_name,
      formatLeaveType(r.leave_type),
      r.start_date,
      r.end_date,
      String(r.total_days),
      (r.reason || "").replace(/"/g, '""'),
      r.status,
    ]);
    const csv = [headers, ...rows]
      .map((line) => line.map((c) => `"${c}"`).join(","))
      .join("\n");
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `hrd-cuti-pending-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const kpi = data?.kpi;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#0B1F3A] tracking-tight">
            Dashboard HRD & SDM
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Ringkasan karyawan aktif, kehadiran hari ini, persetujuan cuti, dan pengingat kontrak PKWT.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex items-center gap-1.5">
            <Building2 className="w-4 h-4 text-slate-500" aria-hidden="true" />
            <select
              aria-label="Filter Cabang"
              value={branch}
              onChange={(e) => setBranch(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-[#0B1F3A] cursor-pointer focus:ring-2 focus:ring-sky-500 focus:outline-none"
            >
              <option value="ALL">Semua Cabang</option>
              <option value="Pusat">Pusat</option>
              {(data?.branches || []).map((b) => (
                <option key={b.id} value={b.name}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={fetchDashboard}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            Muat Ulang
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          {notice}
        </div>
      )}

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <Link
          href="/hrd/karyawan"
          className="group rounded-2xl border border-slate-200 bg-white p-5 shadow-sm hover:border-sky-300 transition-colors"
        >
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Total Karyawan Aktif
              </p>
              <p className="text-3xl font-bold text-[#0B1F3A] mt-2 tabular-nums">
                {loading ? "..." : kpi?.totalActiveEmployees ?? 0}
              </p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center">
              <Users className="w-5 h-5" />
            </div>
          </div>
          <p className="text-xs text-slate-500 mt-3 tabular-nums">
            Teknisi <strong className="text-slate-700">{kpi?.teknisiCount ?? 0}</strong> / Sales{" "}
            <strong className="text-slate-700">{kpi?.salesCount ?? 0}</strong> / Office{" "}
            <strong className="text-slate-700">{kpi?.officeCount ?? 0}</strong>
          </p>
        </Link>

        <Link
          href="/hrd/absensi"
          className="group rounded-2xl border border-slate-200 bg-white p-5 shadow-sm hover:border-emerald-300 transition-colors"
        >
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Kehadiran Hari Ini
              </p>
              <p className="text-3xl font-bold text-emerald-700 mt-2 tabular-nums">
                {loading ? "..." : `${kpi?.attendancePct ?? 0}%`}
              </p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <UserCheck className="w-5 h-5" />
            </div>
          </div>
          <p className="text-xs text-slate-500 mt-3 tabular-nums">
            Hadir <strong className="text-emerald-700">{kpi?.hadirToday ?? 0}</strong> / Telat{" "}
            <strong className="text-amber-700">{kpi?.terlambatToday ?? 0}</strong> / Izin{" "}
            <strong className="text-orange-700">{kpi?.izinToday ?? 0}</strong> / Cuti{" "}
            <strong className="text-sky-700">{kpi?.cutiToday ?? 0}</strong>
          </p>
        </Link>

        <Link
          href="/hrd/cuti"
          className="group rounded-2xl border border-amber-200 bg-amber-50/40 p-5 shadow-sm hover:border-amber-400 transition-colors"
        >
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-amber-800">
                Pengajuan Cuti / Izin
              </p>
              <p className="text-3xl font-bold text-amber-700 mt-2 tabular-nums">
                {loading ? "..." : kpi?.pendingLeavesCount ?? 0}
              </p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center">
              <CalendarClock className="w-5 h-5" />
            </div>
          </div>
          <p className="text-xs text-amber-800/80 mt-3">
            Menunggu persetujuan HRD
          </p>
        </Link>

        <Link
          href="/hrd/kontrak"
          className="group rounded-2xl border border-rose-200 bg-rose-50/40 p-5 shadow-sm hover:border-rose-400 transition-colors"
        >
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-rose-800">
                Kontrak PKWT Habis (H-30)
              </p>
              <p className="text-3xl font-bold text-rose-700 mt-2 tabular-nums">
                {loading ? "..." : kpi?.expiringContractsCount ?? 0}
              </p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-rose-100 text-rose-700 flex items-center justify-center">
              <FileWarning className="w-5 h-5" />
            </div>
          </div>
          <p className="text-xs text-rose-800/80 mt-3">
            Perlu perpanjangan atau pengangkatan PKWTT
          </p>
        </Link>
      </div>

      {/* 2 Side-by-Side Panels (58% / 42%) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-bold text-[#0B1F3A]">
                Sebaran Karyawan per Divisi
              </h2>
              <p className="text-xs text-slate-500">
                Komposisi karyawan berstatus aktif pada filter cabang terpilih
              </p>
            </div>
            <Link
              href="/hrd/karyawan"
              className="inline-flex items-center gap-1 text-xs font-semibold text-sky-700 hover:text-sky-800"
            >
              Kelola Karyawan <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {loading ? (
            <div className="h-64 flex items-center justify-center text-sm text-slate-400">
              Memuat grafik divisi...
            </div>
          ) : (data?.divisionDistribution || []).length === 0 ? (
            <div className="h-64 flex flex-col items-center justify-center text-sm text-slate-500 gap-2">
              <p>Belum ada data karyawan aktif.</p>
              <Link
                href="/hrd/karyawan"
                className="px-3 py-1.5 rounded-lg bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#132f57]"
              >
                Sinkronkan dari Data Teknisi & Akun Login
              </Link>
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={data?.divisionDistribution || []}
                  margin={{ top: 10, right: 16, left: -12, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="division" tick={{ fontSize: 11, fill: "#475569" }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "#475569" }} />
                  <Tooltip
                    formatter={(val) => [`${val} orang`, "Karyawan Aktif"]}
                    contentStyle={{
                      borderRadius: "12px",
                      border: "1px solid #e2e8f0",
                      fontSize: "12px",
                    }}
                  />
                  <Bar dataKey="total" radius={[8, 8, 0, 0]} maxBarSize={44}>
                    {(data?.divisionDistribution || []).map((_, idx) => (
                      <Cell key={idx} fill={BAR_COLORS[idx % BAR_COLORS.length]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm flex flex-col">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h2 className="text-base font-bold text-[#0B1F3A]">
                Pengingat Kontrak PKWT (H-30)
              </h2>
              <p className="text-xs text-slate-500">
                Kontrak berakhir dalam 30 hari atau sudah lewat
              </p>
            </div>
            <Link
              href="/hrd/kontrak"
              className="inline-flex items-center gap-1 text-xs font-semibold text-rose-700 hover:text-rose-800"
            >
              Semua <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          <div className="flex-1 overflow-y-auto max-h-64 divide-y divide-slate-100">
            {loading ? (
              <p className="py-10 text-center text-sm text-slate-400">Memuat pengingat kontrak...</p>
            ) : (data?.expiringContracts || []).length === 0 ? (
              <p className="py-10 text-center text-sm text-slate-500">
                Tidak ada kontrak PKWT yang mendekati jatuh tempo H-30.
              </p>
            ) : (
              (data?.expiringContracts || []).map((c) => {
                const isOverdue = c.days_left < 0;
                return (
                  <div key={c.id} className="py-2.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#0B1F3A] truncate">
                        {c.full_name}
                      </p>
                      <p className="text-xs text-slate-500 truncate">
                        {c.division} / {c.branch_name} / Selesai {formatDateId(c.contract_end_date)}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 px-2.5 py-1 rounded-full text-[11px] font-bold tabular-nums ${
                        isOverdue
                          ? "bg-rose-100 text-rose-800"
                          : c.days_left <= 7
                            ? "bg-rose-50 text-rose-700 border border-rose-200"
                            : "bg-amber-100 text-amber-800"
                      }`}
                    >
                      {isOverdue ? `Lewat ${Math.abs(c.days_left)} hr` : `H-${c.days_left}`}
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Bottom Table: Pending Leaves Approval */}
      <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[#0B1F3A]">
              Antrean Persetujuan Cuti (Tahap 3 — HRD)
            </h2>
            <p className="text-xs text-slate-500">
              Pengajuan cuti seluruh divisi berstatus PENDING_HRD yang siap di-ACC final, atau buka{" "}
              <Link href="/hrd/cuti" className="font-semibold text-sky-700 hover:underline">
                Cuti &amp; Izin →
              </Link>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari nama / divisi..."
                className="pl-8 pr-3 py-2 rounded-xl border border-slate-300 text-xs w-48 focus:ring-2 focus:ring-sky-500 focus:outline-none"
              />
            </div>
            <PageSizeSelect value={pagination.pageSize} onChange={pagination.setPageSize} id="hrd-dash-page-size" />
            <button
              type="button"
              onClick={exportPendingCsv}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
              <tr>
                <th className="px-4 py-3 w-12">No</th>
                <th className="px-4 py-3">Karyawan</th>
                <th className="px-4 py-3">Divisi / Cabang</th>
                <th className="px-4 py-3">Jenis</th>
                <th className="px-4 py-3">Tanggal</th>
                <th className="px-4 py-3 text-center">Durasi</th>
                <th className="px-4 py-3">Alasan</th>
                <th className="px-4 py-3 text-right">Aksi Cepat</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-slate-400">
                    Memuat pengajuan menunggu approval...
                  </td>
                </tr>
              ) : pagination.paginatedItems.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-slate-500">
                    Tidak ada pengajuan cuti atau izin yang menunggu persetujuan.
                  </td>
                </tr>
              ) : (
                pagination.paginatedItems.map((row, idx) => (
                  <tr key={row.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 text-slate-500 tabular-nums">
                      {pagination.startIndex + idx + 1}
                    </td>
                    <td className="px-4 py-3 font-semibold text-[#0B1F3A]">
                      <div>{row.employee_name}</div>
                      <div className="mt-1">
                        <ApprovalStepper
                          status={(row as unknown as { approval_status?: string }).approval_status || "PENDING_HRD"}
                          compact
                          stage1Label={getStage1ManagerLabel({
                            targetManagerRole: (row as unknown as { target_manager_role?: string | null }).target_manager_role,
                            requesterRole: (row as unknown as { employee_role?: string | null }).employee_role,
                            division: row.division,
                          })}
                        />
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      {row.division || "-"} / {row.branch_name}
                    </td>
                    <td className="px-4 py-3">
                      <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-semibold">
                        {formatLeaveType(row.leave_type)}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-600 whitespace-nowrap tabular-nums">
                      {formatDateId(row.start_date)} s/d {formatDateId(row.end_date)}
                    </td>
                    <td className="px-4 py-3 text-center font-bold text-[#0B1F3A] tabular-nums">
                      {row.total_days} hr
                    </td>
                    <td className="px-4 py-3 text-slate-600 max-w-[220px] truncate" title={row.reason || ""}>
                      {row.reason || "-"}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={actionId === row.id}
                          onClick={() => handleLeaveDecision(row.id, "DISETUJUI")}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Approve Final
                        </button>
                        <Link
                          href="/hrd/cuti"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 font-semibold hover:bg-slate-50"
                        >
                          Tinjau
                        </Link>
                        <button
                          type="button"
                          disabled={actionId === row.id}
                          onClick={() => handleLeaveDecision(row.id, "DITOLAK")}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-600 text-white font-semibold hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          Tolak
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <TablePaginationBar
          currentPage={pagination.currentPage}
          totalPages={pagination.totalPages}
          totalItems={pagination.totalItems}
          startIndex={pagination.startIndex}
          endIndex={pagination.endIndex}
          pageSize={pagination.pageSize}
          onPageChange={pagination.setCurrentPage}
        />
      </div>
    </div>
  );
}
