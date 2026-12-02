"use client";

import React, { useEffect, useState } from "react";
import type { MarketingPerformanceRow } from "@/types/database";

export default function RankingMarketingPage() {
  const [rows, setRows] = useState<MarketingPerformanceRow[]>([]);

  useEffect(() => {
    fetch("/api/dashboard").then((r) => r.json()).then((d) => setRows(d.marketing_performance || []));
  }, []);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-[#0B1F3A]">Ranking Marketing</h1>
        <p className="text-sm text-slate-500">Dihitung otomatis berdasarkan Jumlah Call Prospek &divide; Jumlah Sales yang Dipegang.</p>
        <p className="text-xs text-amber-700 mt-1">
          Call Marketing hanya menghitung sumber Google &amp; Website (lead dari FB/Meta, TikTok, &amp; Instagram hanya masuk ke hitungan Sales).
        </p>
      </div>
      <div className="bg-white rounded-2xl border border-slate-200 p-5 overflow-x-auto">
        <table className="w-full text-xs text-left">
          <thead className="bg-[#0B1F3A] text-white">
            <tr>
              <th className="p-2.5">Rank</th><th className="p-2.5">Nama Marketing</th><th className="p-2.5 text-center">Jumlah Sales</th><th className="p-2.5 text-right">Call Prospek</th><th className="p-2.5 text-right">Unit</th><th className="p-2.5 text-right">Call / Sales</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((m) => (
              <tr key={m.marketing_id} className={`border-b ${m.is_acoid_manager ? "bg-amber-50/40" : ""}`}>
                <td className="p-2.5 font-bold">#{m.rank}</td>
                <td className="p-2.5 font-bold text-[#0B1F3A]">
                  <div className="flex flex-wrap items-center gap-2">
                    <span>{m.marketing_name}</span>
                    {m.is_acoid_manager && (
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-amber-100 border border-amber-400 text-amber-800 text-[10px] font-bold">
                        &#9733; Pengelola Web Acoid
                      </span>
                    )}
                  </div>
                </td>
                <td className="p-2.5 text-center">{m.sales_count}</td>
                <td className="p-2.5 text-right">{m.total_call_prospek}</td>
                <td className="p-2.5 text-right">{m.total_unit}</td>
                <td className="p-2.5 text-right font-extrabold text-sky-700">{m.sales_count > 0 ? (m.total_call_prospek / m.sales_count).toFixed(2) : "0.00"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
