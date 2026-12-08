"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  ClipboardList,
  CheckCircle2,
  Clock,
  CalendarDays,
  RefreshCw,
  ListChecks,
  AlertCircle,
} from "lucide-react";
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
} from "recharts";
import {
  GENERAL_STATUSES,
  OwnerAgenda,
  OwnerInstruction,
  NotifyFn,
  priorityBadgeClass,
  statusBadgeClass,
} from "./types";

interface DashboardResponse {
  today: string;
  kpi: {
    totalInstruksi: number;
    instruksiSelesai: number;
    instruksiSelesaiPct: number;
    followupAktif: number;
    agendaHariIni: number;
  };
  statusDistribution: { name: string; value: number }[];
  followupProgressChart: { id: string; name: string; fullName: string; pic: string; progres: number }[];
  todayAgendas: OwnerAgenda[];
  checklistSummary: { total: number; done: number; pct: number };
  priorityTasks: OwnerInstruction[];
}

const PIE_COLORS: Record<string, string> = {
  "Belum Dikerjakan": "#64748b",
  "Sedang Dikerjakan": "#0284c7",
  Menunggu: "#d97706",
  Selesai: "#059669",
  Ditunda: "#e11d48",
};

export function DashboardTab({
  notify,
  onNavigateTab,
}: {
  notify: NotifyFn;
  onNavigateTab: (tab: string) => void;
}) {
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/owner-assistant/dashboard", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal memuat dashboard");
      setData(json);
    } catch (e) {
      notify(e instanceof Error ? e.message : "Gagal memuat dashboard", "error");
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    load();
  }, [load]);

  const handleQuickStatus = async (id: string, nextStatus: string) => {
    setUpdatingId(id);
    try {
      const res = await fetch("/api/owner-assistant", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ resource: "instructions", id, status: nextStatus }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal memperbarui status");
      notify(`Status instruksi diperbarui ke ${nextStatus}.`);
      await load();
    } catch (e) {
      notify(e instanceof Error ? e.message : "Gagal memperbarui status", "error");
    } finally {
      setUpdatingId(null);
    }
  };

  const kpi = data?.kpi;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-[#1F4E78]">Ringkasan Eksekutif Owner</h2>
          <p className="text-xs text-slate-500">
            Pantau instruksi, progres follow-up, agenda harian, dan checklist rutin secara real-time.
          </p>
        </div>
        <button
          type="button"
          onClick={load}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          Muat Ulang
        </button>
      </div>

      {/* 4 Kartu KPI */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => onNavigateTab("instruksi")}
          className="text-left rounded-2xl border border-slate-200 bg-white p-5 shadow-sm hover:border-[#1F4E78] transition-colors cursor-pointer"
        >
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Total Instruksi
              </p>
              <p className="text-3xl font-bold text-[#1F4E78] mt-2 tabular-nums">
                {loading ? "..." : kpi?.totalInstruksi ?? 0}
              </p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-[#1F4E78]/10 text-[#1F4E78] flex items-center justify-center">
              <ClipboardList className="w-5 h-5" />
            </div>
          </div>
          <p className="text-xs text-slate-500 mt-3">Seluruh instruksi Owner tercatat</p>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab("instruksi")}
          className="text-left rounded-2xl border border-emerald-200 bg-emerald-50/40 p-5 shadow-sm hover:border-emerald-400 transition-colors cursor-pointer"
        >
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-emerald-800">
                Instruksi Selesai
              </p>
              <p className="text-3xl font-bold text-emerald-700 mt-2 tabular-nums">
                {loading ? "..." : kpi?.instruksiSelesai ?? 0}
              </p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
              <CheckCircle2 className="w-5 h-5" />
            </div>
          </div>
          <p className="text-xs text-emerald-800/80 mt-3 tabular-nums">
            Tingkat penyelesaian <strong>{kpi?.instruksiSelesaiPct ?? 0}%</strong>
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab("followup")}
          className="text-left rounded-2xl border border-amber-200 bg-amber-50/40 p-5 shadow-sm hover:border-amber-400 transition-colors cursor-pointer"
        >
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-amber-800">
                Follow-up Aktif
              </p>
              <p className="text-3xl font-bold text-amber-700 mt-2 tabular-nums">
                {loading ? "..." : kpi?.followupAktif ?? 0}
              </p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center">
              <Clock className="w-5 h-5" />
            </div>
          </div>
          <p className="text-xs text-amber-800/80 mt-3">Tugas masih dalam pemantauan</p>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab("agenda")}
          className="text-left rounded-2xl border border-sky-200 bg-sky-50/40 p-5 shadow-sm hover:border-sky-400 transition-colors cursor-pointer"
        >
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-sky-900">
                Agenda Hari Ini
              </p>
              <p className="text-3xl font-bold text-sky-700 mt-2 tabular-nums">
                {loading ? "..." : kpi?.agendaHariIni ?? 0}
              </p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-sky-100 text-sky-700 flex items-center justify-center">
              <CalendarDays className="w-5 h-5" />
            </div>
          </div>
          <p className="text-xs text-sky-900/80 mt-3 tabular-nums">
            Tanggal {data?.today || "-"}
          </p>
        </button>
      </div>

      {/* 2 Grafik Recharts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h3 className="text-sm font-bold text-[#1F4E78]">Distribusi Status Tugas</h3>
          <p className="text-xs text-slate-500 mb-3">
            Gabungan Instruksi Owner dan Follow-up Tugas
          </p>
          {loading ? (
            <div className="h-60 flex items-center justify-center text-xs text-slate-400">
              Memuat grafik...
            </div>
          ) : (data?.statusDistribution || []).length === 0 ? (
            <div className="h-60 flex items-center justify-center text-xs text-slate-400">
              Belum ada data tugas tercatat.
            </div>
          ) : (
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={data?.statusDistribution || []}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={52}
                    outerRadius={84}
                    paddingAngle={3}
                  >
                    {(data?.statusDistribution || []).map((entry) => (
                      <Cell key={entry.name} fill={PIE_COLORS[entry.name] || "#1F4E78"} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(val) => [`${val} tugas`, "Jumlah"]} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
          <div className="flex flex-wrap gap-2 mt-2">
            {(data?.statusDistribution || []).map((s) => (
              <span
                key={s.name}
                className="inline-flex items-center gap-1.5 text-[11px] text-slate-600 bg-slate-50 px-2 py-0.5 rounded-full border border-slate-200"
              >
                <span
                  className="w-2 h-2 rounded-full"
                  style={{ backgroundColor: PIE_COLORS[s.name] || "#1F4E78" }}
                />
                {s.name}: <strong className="tabular-nums">{s.value}</strong>
              </span>
            ))}
          </div>
        </div>

        <div className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h3 className="text-sm font-bold text-[#1F4E78]">Progres Follow-up Aktif (%)</h3>
          <p className="text-xs text-slate-500 mb-3">
            Persentase penyelesaian tugas aktif yang sedang dipantau
          </p>
          {loading ? (
            <div className="h-64 flex items-center justify-center text-xs text-slate-400">
              Memuat grafik...
            </div>
          ) : (data?.followupProgressChart || []).length === 0 ? (
            <div className="h-64 flex items-center justify-center text-xs text-slate-400">
              Tidak ada follow-up aktif saat ini.
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={data?.followupProgressChart || []}
                  layout="vertical"
                  margin={{ top: 4, right: 20, left: 10, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                  <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 11 }} unit="%" />
                  <YAxis type="category" dataKey="name" width={150} tick={{ fontSize: 11 }} />
                  <Tooltip formatter={(val) => [`${val}%`, "Progres"]} />
                  <Bar dataKey="progres" fill="#1F4E78" radius={[0, 6, 6, 0]} barSize={18} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Widget Agenda Hari Ini + Checklist Rutin */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-bold text-[#1F4E78]">Agenda Owner Hari Ini</h3>
            <button
              type="button"
              onClick={() => onNavigateTab("agenda")}
              className="text-xs font-semibold text-[#1F4E78] hover:underline cursor-pointer"
            >
              Lihat Semua Agenda
            </button>
          </div>
          {(data?.todayAgendas || []).length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">
              Tidak ada jadwal agenda Owner hari ini.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {(data?.todayAgendas || []).map((a) => (
                <div key={a.id} className="py-2.5 flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-bold text-[#1F4E78]">
                      {a.jam || "Tentatif"} / {a.agenda}
                    </p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Lokasi: {a.lokasi || "-"} | Peserta: {a.peserta || "-"}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 px-2 py-0.5 rounded-full text-[11px] font-semibold border ${statusBadgeClass(a.status)}`}
                  >
                    {a.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-2">
                <ListChecks className="w-4 h-4 text-[#1F4E78]" />
                <h3 className="text-sm font-bold text-[#1F4E78]">Ringkasan Checklist Rutin</h3>
              </div>
              <span className="text-lg font-extrabold text-[#1F4E78] tabular-nums">
                {data?.checklistSummary.pct ?? 0}%
              </span>
            </div>
            <p className="text-xs text-slate-500 mb-4 tabular-nums">
              {data?.checklistSummary.done ?? 0} dari {data?.checklistSummary.total ?? 0} aktivitas rutin selesai.
            </p>
            <div className="w-full h-3 rounded-full bg-slate-100 overflow-hidden">
              <div
                className="h-full bg-[#1F4E78] rounded-full transition-all duration-300"
                style={{ width: `${data?.checklistSummary.pct ?? 0}%` }}
              />
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigateTab("checklist")}
            className="mt-5 w-full py-2.5 rounded-xl bg-[#1F4E78] text-white text-xs font-semibold hover:bg-[#163a5a] cursor-pointer"
          >
            Buka Checklist Rutin
          </button>
        </div>
      </div>

      {/* Tabel Prioritas Hari Ini */}
      <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-600" />
            <div>
              <h3 className="text-sm font-bold text-[#1F4E78]">Prioritas Hari Ini</h3>
              <p className="text-xs text-slate-500">
                Diurutkan dari Prioritas Tinggi dan deadline terdekat. Ubah status langsung di tabel.
              </p>
            </div>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
              <tr>
                <th className="px-4 py-3 w-10">No</th>
                <th className="px-4 py-3">Instruksi</th>
                <th className="px-4 py-3">PIC</th>
                <th className="px-4 py-3">Deadline</th>
                <th className="px-4 py-3 text-center">Prioritas</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                    Memuat prioritas...
                  </td>
                </tr>
              ) : (data?.priorityTasks || []).length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                    Semua instruksi Owner sudah selesai.
                  </td>
                </tr>
              ) : (
                (data?.priorityTasks || []).map((t, idx) => (
                  <tr key={t.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 text-slate-500 tabular-nums">{idx + 1}</td>
                    <td className="px-4 py-3 font-semibold text-[#1F4E78]">{t.instruksi}</td>
                    <td className="px-4 py-3 text-slate-600">{t.pic || "-"}</td>
                    <td className="px-4 py-3 text-slate-700 tabular-nums whitespace-nowrap">
                      {t.deadline || "-"}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span
                        className={`px-2 py-0.5 rounded-full font-semibold border ${priorityBadgeClass(t.prioritas)}`}
                      >
                        {t.prioritas}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <select
                        aria-label={`Ubah status ${t.instruksi}`}
                        disabled={updatingId === t.id}
                        value={t.status}
                        onChange={(e) => handleQuickStatus(t.id, e.target.value)}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 cursor-pointer"
                      >
                        {GENERAL_STATUSES.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
