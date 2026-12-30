"use client";

import React, { useEffect, useState } from "react";
import {
  RankingPerolehanTable,
  type RankingSalesRowData,
  type RegionalTotals,
} from "@/components/sales/RankingPerolehanTable";

const MONTH_OPTIONS = [
  { value: 0, label: "Semua Bulan" },
  { value: 1, label: "Januari" },
  { value: 2, label: "Februari" },
  { value: 3, label: "Maret" },
  { value: 4, label: "April" },
  { value: 5, label: "Mei" },
  { value: 6, label: "Juni" },
  { value: 7, label: "Juli" },
  { value: 8, label: "Agustus" },
  { value: 9, label: "September" },
  { value: 10, label: "Oktober" },
  { value: 11, label: "November" },
  { value: 12, label: "Desember" },
];

interface RankingApiResp {
  period: {
    month_title: string;
    updated_label: string;
  };
  ranking_tables: {
    regional1: { rows: RankingSalesRowData[]; totals: RegionalTotals };
    regional2: { rows: RankingSalesRowData[]; totals: RegionalTotals };
    grand_total: RegionalTotals;
  };
}

export default function RankingSalesPage() {
  const now = new Date();
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [year, setYear] = useState(now.getFullYear());
  const [regionalId, setRegionalId] = useState("");
  const [data, setData] = useState<RankingApiResp | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    const qs = new URLSearchParams({ year: String(year), month: String(month) });
    if (regionalId) qs.set("regionalId", regionalId);
    fetch(`/api/sales/manager-dashboard?${qs.toString()}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => setData(d))
      .finally(() => setLoading(false));
  }, [month, year, regionalId]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap justify-between items-center gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#0F1C2E]">Ranking Sales</h1>
          <p className="text-sm text-slate-500">
            Urutan ranking otomatis mengikuti konfigurasi 5 kriteria di menu Perhitungan Sales.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <select
            value={month}
            onChange={(e) => setMonth(Number(e.target.value))}
            className="px-3 py-2 rounded-xl border bg-white text-sm"
          >
            {MONTH_OPTIONS.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </select>
          <select
            value={year}
            onChange={(e) => setYear(Number(e.target.value))}
            className="px-3 py-2 rounded-xl border bg-white text-sm"
          >
            {[2024, 2025, 2026, 2027].map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
          <select
            value={regionalId}
            onChange={(e) => setRegionalId(e.target.value)}
            className="px-3 py-2 rounded-xl border bg-white text-sm"
          >
            <option value="">Semua Regional</option>
            <option value="1">Regional 1</option>
            <option value="2">Regional 2</option>
          </select>
        </div>
      </div>

      {loading || !data ? (
        <div className="h-80 rounded-2xl bg-slate-200 animate-pulse" />
      ) : (
        <RankingPerolehanTable
          monthTitle={data.period.month_title}
          updatedLabel={data.period.updated_label}
          regional1={data.ranking_tables.regional1}
          regional2={data.ranking_tables.regional2}
          grandTotal={data.ranking_tables.grand_total}
          showRegional1={!regionalId || regionalId === "1"}
          showRegional2={!regionalId || regionalId === "2"}
        />
      )}
    </div>
  );
}
