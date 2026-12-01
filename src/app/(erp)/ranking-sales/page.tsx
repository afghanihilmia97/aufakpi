"use client";

import React, { useEffect, useState } from "react";
import type { SalesPerformanceRow } from "@/types/database";

export default function RankingSalesPage() {
  const [regionalId, setRegionalId] = useState("");
  const [rows, setRows] = useState<SalesPerformanceRow[]>([]);

  useEffect(() => {
    const qs = regionalId ? `?regionalId=${regionalId}` : "";
    fetch(`/api/dashboard${qs}`).then((r) => r.json()).then((d) => setRows(d.sales_performance || []));
  }, [regionalId]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap justify-between items-center gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#0B1F3A]">Ranking Sales Otomatis</h1>
          <p className="text-sm text-slate-500">Data live langsung dari PostgreSQL / Supabase.</p>
        </div>
        <select value={regionalId} onChange={(e) => setRegionalId(e.target.value)} className="px-3 py-2 rounded-xl border bg-white text-sm">
          <option value="">Ranking Gabungan</option>
          <option value="1">Regional 1</option>
          <option value="2">Regional 2</option>
        </select>
      </div>
      <div className="bg-white rounded-2xl border border-slate-200 p-5 overflow-x-auto">
        <table className="w-full text-xs text-left">
          <thead className="bg-[#0B1F3A] text-white">
            <tr>
              <th className="p-2.5">Rank</th><th className="p-2.5">Nama Sales</th><th className="p-2.5">Regional</th><th className="p-2.5 text-right">Call Prospek</th><th className="p-2.5 text-right">Unit</th><th className="p-2.5 text-right">Point</th><th className="p-2.5 text-right">Pencapaian</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.sales_id} className="border-b">
                <td className="p-2.5 font-bold">#{r.rank}</td>
                <td className="p-2.5 font-bold text-[#0B1F3A]">{r.sales_name}</td>
                <td className="p-2.5">{r.regional_name}</td>
                <td className="p-2.5 text-right">{r.call_prospek}</td>
                <td className="p-2.5 text-right font-semibold">{r.unit}</td>
                <td className="p-2.5 text-right font-extrabold text-sky-700">{r.point}</td>
                <td className="p-2.5 text-right font-semibold text-emerald-600">{r.persentase_pencapaian}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
