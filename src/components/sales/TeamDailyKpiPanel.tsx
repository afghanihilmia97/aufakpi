"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  RefreshCw,
} from "lucide-react";
import { formatWibDateLabel, getTodayWibDate } from "@/lib/sales-daily-kpi";

interface MissingKpiItem {
  code: string;
  shortTitle: string;
  actual: number;
  target: number;
  remaining: number;
  percent: number;
}

interface TeamMemberRow {
  sales_id: string;
  sales_name: string;
  sales_code: string;
  regional_id: number;
  achievedCount: number;
  totalKpis: number;
  overallPercent: number;
  totalActivities: number;
  hasBelowHalf: boolean;
  missingKpis: MissingKpiItem[];
}

interface TeamDailyKpiResponse {
  mode: "TEAM";
  date: string;
  todayWib: string;
  isToday: boolean;
  teamOverview: {
    totalSales: number;
    fullyCompliantCount: number;
    partialCount: number;
    zeroCount: number;
    avgCompliancePercent: number;
  };
  teamMembers: TeamMemberRow[];
}

export function TeamDailyKpiPanel({ regionalId }: { regionalId?: string }) {
  const [selectedDate, setSelectedDate] = useState<string>(() => getTodayWibDate());
  const [statusFilter, setStatusFilter] = useState<"ALL" | "INCOMPLETE" | "COMPLETE">("ALL");
  const [data, setData] = useState<TeamDailyKpiResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");

  const loadData = useCallback(async (dateVal: string) => {
    setLoading(true);
    setErrorMsg("");
    try {
      const res = await fetch(`/api/sales/daily-kpi?date=${encodeURIComponent(dateVal)}`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error || "Gagal memuat kepatuhan KPI harian tim sales.");
        return;
      }
      if (json.mode === "TEAM") {
        setData(json as TeamDailyKpiResponse);
      }
    } catch {
      setErrorMsg("Gangguan jaringan saat memuat data kepatuhan KPI harian.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData(selectedDate);
  }, [selectedDate, loadData]);

  const filteredMembers = useMemo(() => {
    const members = data?.teamMembers || [];
    return members.filter((m) => {
      if (regionalId && String(m.regional_id) !== String(regionalId)) return false;
      if (statusFilter === "COMPLETE") return m.achievedCount === m.totalKpis;
      if (statusFilter === "INCOMPLETE") return m.achievedCount < m.totalKpis;
      return true;
    });
  }, [data, regionalId, statusFilter]);

  const scopedCounts = useMemo(() => {
    const members = (data?.teamMembers || []).filter(
      (m) => !regionalId || String(m.regional_id) === String(regionalId)
    );
    const total = members.length;
    const complete = members.filter((m) => m.achievedCount === m.totalKpis).length;
    const partial = members.filter((m) => m.achievedCount > 0 && m.achievedCount < m.totalKpis).length;
    const zero = members.filter((m) => m.achievedCount === 0).length;
    return { total, complete, partial, zero };
  }, [data, regionalId]);

  const dateLabel = formatWibDateLabel(selectedDate);

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-extrabold text-[#0F1C2E] flex items-center gap-2">
            <ClipboardCheck className="w-4 h-4 text-[#00A8E8]" aria-hidden="true" />
            Kepatuhan 7 KPI Harian Tim Sales ({data?.isToday ? "Hari Ini" : dateLabel})
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Pantau sales yang belum memenuhi 7 KPI harian wajib ({dateLabel}) untuk bahan coaching cepat.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1.5 bg-[#F5F7FA] border border-slate-200 rounded-xl px-3 py-1.5">
            <Calendar className="w-3.5 h-3.5 text-slate-500" />
            <input
              type="date"
              aria-label="Tanggal kepatuhan KPI tim"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value || getTodayWibDate())}
              className="bg-transparent text-xs font-semibold text-[#0F1C2E] focus:outline-none"
            />
          </div>

          <div className="inline-flex rounded-xl bg-slate-100 p-1 border border-slate-200">
            {(
              [
                { id: "ALL", label: "Semua" },
                { id: "INCOMPLETE", label: "Belum Lengkap" },
                { id: "COMPLETE", label: "Lengkap 7/7" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setStatusFilter(opt.id)}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                  statusFilter === opt.id
                    ? "bg-[#0F1C2E] text-white"
                    : "text-slate-600 hover:text-[#0F1C2E]"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => void loadData(selectedDate)}
            className="p-2 rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 cursor-pointer"
            title="Refresh kepatuhan harian"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {/* Ringkasan 4 Chip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="rounded-xl bg-[#F5F7FA] border border-slate-200 px-3.5 py-2.5">
          <div className="text-[11px] font-semibold text-slate-500">Total Sales Aktif</div>
          <div className="text-lg font-extrabold text-[#0F1C2E]">{scopedCounts.total}</div>
        </div>
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5">
          <div className="text-[11px] font-semibold text-emerald-700">Lengkap 7/7 KPI</div>
          <div className="text-lg font-extrabold text-emerald-800">{scopedCounts.complete}</div>
        </div>
        <div className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5">
          <div className="text-[11px] font-semibold text-amber-700">Sebagian (1–6 KPI)</div>
          <div className="text-lg font-extrabold text-amber-800">{scopedCounts.partial}</div>
        </div>
        <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5">
          <div className="text-[11px] font-semibold text-rose-700">Belum Tercapai (0/7)</div>
          <div className="text-lg font-extrabold text-rose-800">{scopedCounts.zero}</div>
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-semibold text-rose-700">
          {errorMsg}
        </div>
      )}

      {/* Tabel Kepatuhan Per Sales */}
      <div className="overflow-x-auto">
        <table className="w-full text-xs text-left border-collapse">
          <thead>
            <tr className="bg-[#0F1C2E] text-white">
              <th className="p-2.5 rounded-tl-xl font-bold">Nama Sales</th>
              <th className="p-2.5 font-bold whitespace-nowrap">Regional</th>
              <th className="p-2.5 font-bold text-center whitespace-nowrap">Kepatuhan KPI</th>
              <th className="p-2.5 font-bold text-center whitespace-nowrap">Aktivitas</th>
              <th className="p-2.5 rounded-tr-xl font-bold">KPI Belum Mencapai Target</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr>
                <td colSpan={5} className="p-6 text-center text-slate-400">
                  Memuat kepatuhan KPI harian tim sales...
                </td>
              </tr>
            ) : filteredMembers.length === 0 ? (
              <tr>
                <td colSpan={5} className="p-6 text-center text-slate-400">
                  Tidak ada data sales untuk filter yang dipilih.
                </td>
              </tr>
            ) : (
              filteredMembers.map((m) => {
                const isFull = m.achievedCount === m.totalKpis;
                const badgeCls = isFull
                  ? "bg-emerald-100 text-emerald-800 border-emerald-200"
                  : m.achievedCount >= 4
                    ? "bg-amber-100 text-amber-800 border-amber-200"
                    : "bg-rose-100 text-rose-700 border-rose-200";
                return (
                  <tr key={m.sales_id} className="hover:bg-slate-50/80">
                    <td className="p-2.5 font-bold text-[#0F1C2E] whitespace-nowrap">
                      {m.sales_name}
                      {m.sales_code && (
                        <span className="ml-1.5 text-[10px] font-semibold text-slate-400">
                          ({m.sales_code})
                        </span>
                      )}
                    </td>
                    <td className="p-2.5 text-slate-600 whitespace-nowrap">
                      Regional {m.regional_id}
                    </td>
                    <td className="p-2.5 text-center whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[11px] font-extrabold ${badgeCls}`}
                      >
                        {isFull ? (
                          <CheckCircle2 className="w-3 h-3" />
                        ) : (
                          <AlertTriangle className="w-3 h-3" />
                        )}
                        {m.achievedCount}/{m.totalKpis} ({m.overallPercent}%)
                      </span>
                    </td>
                    <td className="p-2.5 text-center font-bold text-[#0F1C2E] tabular-nums">
                      {m.totalActivities}
                    </td>
                    <td className="p-2.5">
                      {isFull ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold text-[11px]">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Semua 7 KPI harian tercapai
                        </span>
                      ) : (
                        <div className="flex flex-wrap gap-1">
                          {m.missingKpis.map((mk) => (
                            <span
                              key={mk.code}
                              className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10.5px] font-semibold border ${
                                mk.percent < 50
                                  ? "bg-rose-50 text-rose-700 border-rose-200"
                                  : "bg-amber-50 text-amber-800 border-amber-200"
                              }`}
                            >
                              {mk.shortTitle}: {mk.actual}/{mk.target}
                            </span>
                          ))}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
