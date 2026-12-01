"use client";

import React, { useEffect, useState } from "react";
import type { SalesPerformanceRow } from "@/types/database";

export default function LaporanPage() {
  const now = new Date();
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [year, setYear] = useState(now.getFullYear());
  const [rows, setRows] = useState<SalesPerformanceRow[]>([]);

  useEffect(() => {
    fetch(`/api/dashboard?month=${month}&year=${year}`).then((r) => r.json()).then((d) => setRows(d.sales_performance || []));
  }, [month, year]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap justify-between items-center gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#0B1F3A]">Laporan Regional 1, Regional 2 &amp; Grand Total</h1>
          <p className="text-sm text-slate-500">Data aktual dari database Supabase — siap export Excel (.xlsx) dan PDF.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <select value={month} onChange={(e) => setMonth(Number(e.target.value))} className="px-3 py-2 rounded-xl border bg-white text-xs">
            {Array.from({ length: 12 }, (_, i) => <option key={i + 1} value={i + 1}>Bulan {i + 1}</option>)}
          </select>
          <select value={year} onChange={(e) => setYear(Number(e.target.value))} className="px-3 py-2 rounded-xl border bg-white text-xs">
            {[2025, 2026, 2027].map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
          <a href={`/api/export/excel?month=${month}&year=${year}`} className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold">Export Excel (.xlsx)</a>
          <a href={`/api/export/pdf?month=${month}&year=${year}`} className="px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-semibold">Export PDF</a>
        </div>
      </div>
      <div className="bg-white rounded-2xl border border-slate-200 p-5 overflow-x-auto">
        <table className="w-full text-xs text-left whitespace-nowrap">
          <thead className="bg-[#0B1F3A] text-white">
            <tr>
              <th className="p-2">Rank</th><th className="p-2">Nama Sales</th><th className="p-2">Regional</th><th className="p-2">Marketing</th><th className="p-2 text-right">Call Prospek</th><th className="p-2 text-right">Unit</th><th className="p-2 text-right">Point</th><th className="p-2 text-right">Jual Baru</th><th className="p-2 text-right">Rekondisi</th><th className="p-2 text-right">Ex Kantor</th><th className="p-2 text-right">Sewa BW</th><th className="p-2 text-right">Sewa Colour</th><th className="p-2 text-right">Highspeed</th><th className="p-2 text-right">% Pencapaian</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.sales_id} className="border-b">
                <td className="p-2 font-bold">{r.rank}</td><td className="p-2 font-bold">{r.sales_name}</td><td className="p-2">{r.regional_name}</td><td className="p-2">{r.marketing_name}</td><td className="p-2 text-right">{r.call_prospek}</td><td className="p-2 text-right">{r.unit}</td><td className="p-2 text-right font-bold text-sky-700">{r.point}</td><td className="p-2 text-right">{r.jual_baru}</td><td className="p-2 text-right">{r.jual_rekondisi}</td><td className="p-2 text-right">{r.ex_kantor}</td><td className="p-2 text-right">{r.sewa_bw}</td><td className="p-2 text-right">{r.sewa_colour}</td><td className="p-2 text-right">{r.jual_highspeed}</td><td className="p-2 text-right font-bold">{r.persentase_pencapaian}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
