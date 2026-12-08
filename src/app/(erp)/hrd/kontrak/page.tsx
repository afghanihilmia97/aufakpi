"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  FileText,
  Search,
  Download,
  Building2,
  CalendarPlus,
  Award,
  X,
} from "lucide-react";
import { YearMonthFilter } from "@/components/teknisi/MonthPeriodFilter";
import { useTablePagination } from "@/hooks/useTablePagination";
import { PageSizeSelect, TablePaginationBar } from "@/components/ui/TablePagination";

interface BranchItem {
  id: string;
  code: string;
  name: string;
}

interface EmployeeContract {
  id: string;
  nip: string | null;
  full_name: string;
  division: string;
  position: string | null;
  branch_name: string;
  employment_type: string;
  join_date: string | null;
  contract_end_date: string | null;
  status: string;
}

type ContractTab = "EXPIRING" | "OVERDUE" | "ALL_PKWT" | "PKWTT";

function diffDays(dateStr?: string | null): number | null {
  if (!dateStr) return null;
  const now = new Date();
  const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const target = new Date(`${String(dateStr).slice(0, 10)}T00:00:00Z`).getTime();
  if (Number.isNaN(target)) return null;
  return Math.floor((target - todayUtc) / 86400000);
}

export default function HrdKontrakPage() {
  const [rows, setRows] = useState<EmployeeContract[]>([]);
  const [branches, setBranches] = useState<BranchItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [tab, setTab] = useState<ContractTab>("EXPIRING");
  const [branch, setBranch] = useState("ALL");
  const [year, setYear] = useState("");
  const [month, setMonth] = useState("");
  const [search, setSearch] = useState("");

  const [renewTarget, setRenewTarget] = useState<EmployeeContract | null>(null);
  const [newEndDate, setNewEndDate] = useState("");

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const qs = new URLSearchParams();
      qs.set("status", "AKTIF");
      if (branch !== "ALL") qs.set("branch", branch);
      if (year) qs.set("year", year);
      if (month) qs.set("month", month);
      const res = await fetch(`/api/hrd/karyawan?${qs.toString()}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal memuat data kontrak");
      setRows(json.data || []);
      setBranches(json.branches || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Terjadi kesalahan");
    } finally {
      setLoading(false);
    }
  }, [branch, year, month]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const counts = useMemo(() => {
    let expiring = 0;
    let overdue = 0;
    let allPkwt = 0;
    let pkwtt = 0;
    for (const r of rows) {
      if (r.employment_type === "PKWTT") {
        pkwtt++;
      } else if (r.employment_type === "PKWT") {
        allPkwt++;
        const d = diffDays(r.contract_end_date);
        if (d !== null && d < 0) overdue++;
        else if (d !== null && d <= 30) expiring++;
      }
    }
    return { expiring, overdue, allPkwt, pkwtt };
  }, [rows]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows
      .filter((r) => {
        if (tab === "PKWTT") return r.employment_type === "PKWTT";
        if (tab === "ALL_PKWT") return r.employment_type === "PKWT";
        if (tab === "OVERDUE") {
          const d = diffDays(r.contract_end_date);
          return r.employment_type === "PKWT" && d !== null && d < 0;
        }
        // EXPIRING: H-30 (0..30 hari)
        const d = diffDays(r.contract_end_date);
        return r.employment_type === "PKWT" && d !== null && d >= 0 && d <= 30;
      })
      .filter((r) => {
        if (!q) return true;
        return (
          String(r.full_name || "").toLowerCase().includes(q) ||
          String(r.nip || "").toLowerCase().includes(q) ||
          String(r.division || "").toLowerCase().includes(q) ||
          String(r.branch_name || "").toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const da = diffDays(a.contract_end_date) ?? 99999;
        const db = diffDays(b.contract_end_date) ?? 99999;
        return da - db;
      });
  }, [rows, tab, search]);

  const pagination = useTablePagination(filteredRows, 20);

  const openRenewModal = (r: EmployeeContract) => {
    const base = r.contract_end_date
      ? new Date(`${String(r.contract_end_date).slice(0, 10)}T00:00:00`)
      : new Date();
    base.setFullYear(base.getFullYear() + 1);
    setNewEndDate(base.toISOString().slice(0, 10));
    setRenewTarget(r);
  };

  const handleRenewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renewTarget || !newEndDate) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const res = await fetch("/api/hrd/karyawan", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: renewTarget.id,
          employment_type: "PKWT",
          contract_end_date: newEndDate,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal memperpanjang kontrak");
      setRenewTarget(null);
      setNotice(`Kontrak ${renewTarget.full_name} diperpanjang hingga ${newEndDate}.`);
      await fetchData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memperbarui kontrak");
    } finally {
      setSaving(false);
    }
  };

  const handlePromotePkwtt = async (r: EmployeeContract) => {
    if (!confirm(`Angkat "${r.full_name}" menjadi Karyawan Tetap (PKWTT)?`)) return;
    setError("");
    setNotice("");
    try {
      const res = await fetch("/api/hrd/karyawan", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: r.id,
          employment_type: "PKWTT",
          contract_end_date: "",
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal mengangkat karyawan");
      setNotice(`${r.full_name} berhasil diangkat menjadi Karyawan Tetap (PKWTT).`);
      await fetchData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memproses");
    }
  };

  const exportCsv = () => {
    const headers = ["NIP", "Nama", "Divisi", "Jabatan", "Cabang", "Tipe", "Tanggal Masuk", "Akhir Kontrak", "Sisa Hari"];
    const dataRows = filteredRows.map((r) => {
      const d = diffDays(r.contract_end_date);
      return [
        r.nip || "-",
        r.full_name,
        r.division,
        r.position || "-",
        r.branch_name,
        r.employment_type,
        r.join_date || "-",
        r.contract_end_date || "-",
        d === null ? "-" : String(d),
      ];
    });
    const csv = [headers, ...dataRows]
      .map((line) => line.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `hrd-kontrak-pkwt-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const tabs: { key: ContractTab; label: string; count: number; tone: string }[] = [
    { key: "EXPIRING", label: "Segera Habis (H-30)", count: counts.expiring, tone: "text-amber-700" },
    { key: "OVERDUE", label: "Sudah Lewat", count: counts.overdue, tone: "text-rose-700" },
    { key: "ALL_PKWT", label: "Semua PKWT", count: counts.allPkwt, tone: "text-[#0B1F3A]" },
    { key: "PKWTT", label: "Karyawan Tetap (PKWTT)", count: counts.pkwtt, tone: "text-sky-700" },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#0B1F3A] tracking-tight">
            Kontrak & PKWT
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Pantau jatuh tempo kontrak PKWT, perpanjang kontrak, atau angkat karyawan menjadi tetap (PKWTT).
          </p>
        </div>

        <button
          type="button"
          onClick={exportCsv}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer self-start"
        >
          <Download className="w-3.5 h-3.5" />
          Export CSV
        </button>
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

      {/* Tabs */}
      <div className="flex flex-wrap gap-2">
        {tabs.map((t) => {
          const active = tab === t.key;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                active
                  ? "bg-[#0B1F3A] text-white border-[#0B1F3A]"
                  : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
              }`}
            >
              <span>{t.label}</span>
              <span
                className={`px-1.5 py-0.5 rounded-full text-[11px] font-bold tabular-nums ${
                  active ? "bg-white/20 text-white" : `bg-slate-100 ${t.tone}`
                }`}
              >
                {t.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Table */}
      <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari nama / NIP / divisi..."
                className="pl-8 pr-3 py-2 rounded-xl border border-slate-300 text-xs w-48 focus:ring-2 focus:ring-sky-500 focus:outline-none"
              />
            </div>

            <div className="inline-flex items-center gap-1.5">
              <Building2 className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
              <select
                aria-label="Filter Cabang"
                value={branch}
                onChange={(e) => setBranch(e.target.value)}
                className="px-2.5 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-[#0B1F3A] cursor-pointer"
              >
                <option value="ALL">Semua Cabang</option>
                <option value="Pusat">Pusat</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.name}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>

            <YearMonthFilter
              year={year}
              month={month}
              onYearChange={setYear}
              onMonthChange={setMonth}
              idPrefix="hrd-kontrak-period"
              label="Masuk:"
            />
          </div>

          <PageSizeSelect value={pagination.pageSize} onChange={pagination.setPageSize} id="hrd-kontrak-page-size" />
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
              <tr>
                <th className="px-4 py-3 w-12">No</th>
                <th className="px-4 py-3">Karyawan</th>
                <th className="px-4 py-3">Divisi / Cabang</th>
                <th className="px-4 py-3">Tipe</th>
                <th className="px-4 py-3">Tanggal Masuk</th>
                <th className="px-4 py-3">Akhir Kontrak</th>
                <th className="px-4 py-3 text-center">Status Jatuh Tempo</th>
                <th className="px-4 py-3 text-right">Tindakan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-slate-400">
                    Memuat data kontrak karyawan...
                  </td>
                </tr>
              ) : pagination.paginatedItems.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-slate-500">
                    Tidak ada data karyawan pada kategori kontrak ini.
                  </td>
                </tr>
              ) : (
                pagination.paginatedItems.map((r, idx) => {
                  const daysLeft = diffDays(r.contract_end_date);
                  return (
                    <tr key={r.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 text-slate-500 tabular-nums">
                        {pagination.startIndex + idx + 1}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-[#0B1F3A]">{r.full_name}</p>
                        <p className="text-[11px] text-slate-500">{r.nip || "-"} / {r.position || "-"}</p>
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {r.division} / {r.branch_name}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`px-2 py-0.5 rounded-full font-semibold ${
                            r.employment_type === "PKWTT"
                              ? "bg-sky-100 text-sky-800"
                              : "bg-amber-100 text-amber-800"
                          }`}
                        >
                          {r.employment_type}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-slate-600 tabular-nums">{r.join_date || "-"}</td>
                      <td className="px-4 py-3 font-medium text-slate-700 tabular-nums">
                        {r.employment_type === "PKWTT" ? "Tetap" : r.contract_end_date || "-"}
                      </td>
                      <td className="px-4 py-3 text-center">
                        {r.employment_type === "PKWTT" ? (
                          <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-semibold">
                            Permanen
                          </span>
                        ) : daysLeft === null ? (
                          <span className="text-slate-400">Belum diisi</span>
                        ) : daysLeft < 0 ? (
                          <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 font-bold tabular-nums">
                            Lewat {Math.abs(daysLeft)} hari
                          </span>
                        ) : daysLeft <= 30 ? (
                          <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-bold tabular-nums">
                            H-{daysLeft}
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-semibold tabular-nums">
                            {daysLeft} hari lagi
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        {r.employment_type !== "PKWTT" ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openRenewModal(r)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-sky-200 bg-sky-50 text-sky-700 font-semibold hover:bg-sky-100 cursor-pointer"
                            >
                              <CalendarPlus className="w-3.5 h-3.5" />
                              Perpanjang
                            </button>
                            <button
                              type="button"
                              onClick={() => handlePromotePkwtt(r)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold hover:bg-emerald-700 cursor-pointer"
                            >
                              <Award className="w-3.5 h-3.5" />
                              Angkat PKWTT
                            </button>
                          </div>
                        ) : (
                          <span className="text-[11px] text-slate-400">Karyawan Tetap</span>
                        )}
                      </td>
                    </tr>
                  );
                })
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

      {/* Modal Perpanjang Kontrak */}
      {renewTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-md">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <FileText className="w-4 h-4 text-[#0B1F3A]" />
                <h2 className="text-base font-bold text-[#0B1F3A]">Perpanjang Kontrak PKWT</h2>
              </div>
              <button
                type="button"
                onClick={() => setRenewTarget(null)}
                aria-label="Tutup"
                className="p-1 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleRenewSubmit} className="p-5 space-y-4 text-xs">
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                <p className="font-bold text-[#0B1F3A]">{renewTarget.full_name}</p>
                <p className="text-slate-500 mt-0.5">
                  {renewTarget.division} / {renewTarget.branch_name}
                </p>
                <p className="text-slate-500 mt-0.5">
                  Akhir kontrak saat ini: <strong>{renewTarget.contract_end_date || "-"}</strong>
                </p>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Tanggal Akhir Kontrak Baru <span className="text-rose-600">*</span>
                </label>
                <input
                  type="date"
                  required
                  value={newEndDate}
                  onChange={(e) => setNewEndDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setRenewTarget(null)}
                  className="px-4 py-2 rounded-xl border border-slate-300 font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-xl bg-[#0B1F3A] text-white font-semibold hover:bg-[#132f57] disabled:opacity-50 cursor-pointer"
                >
                  {saving ? "Menyimpan..." : "Simpan Perpanjangan"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
