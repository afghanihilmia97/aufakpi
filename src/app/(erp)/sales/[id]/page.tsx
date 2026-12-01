"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import type { SalesPerformanceRow, SalesPipeline } from "@/types/database";

export default function SalesDetailPage() {
  const params = useParams();
  const salesId = String(params?.id || "");
  const [perf, setPerf] = useState<SalesPerformanceRow | null>(null);
  const [pipelines, setPipelines] = useState<SalesPipeline[]>([]);

  useEffect(() => {
    if (!salesId) return;
    Promise.all([
      fetch(`/api/dashboard?salesId=${encodeURIComponent(salesId)}`).then((r) => r.json()),
      fetch(`/api/pipeline?salesId=${encodeURIComponent(salesId)}`).then((r) => r.json()),
    ]).then(([dash, pip]) => {
      setPerf((dash.sales_performance || [])[0] || null);
      setPipelines(pip.data || []);
    });
  }, [salesId]);

  return (
    <div className="space-y-5">
      <Link href="/sales" className="text-xs font-semibold text-sky-700 hover:underline">&larr; Kembali ke Daftar Sales</Link>
      <div className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-wrap justify-between items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#0B1F3A]">{perf?.sales_name || "Detail Sales"}</h1>
          <p className="text-xs text-slate-500">{perf?.regional_name} &bull; Marketing: {perf?.marketing_name || "-"}</p>
        </div>
        <div className="flex gap-3 text-center">
          <div className="px-4 py-2 rounded-xl bg-[#F4F8FC]"><div className="text-[11px] text-slate-500">Call Prospek</div><div className="font-bold">{perf?.call_prospek ?? 0}</div></div>
          <div className="px-4 py-2 rounded-xl bg-[#F4F8FC]"><div className="text-[11px] text-slate-500">Unit</div><div className="font-bold">{perf?.unit ?? 0}</div></div>
          <div className="px-4 py-2 rounded-xl bg-[#F4F8FC]"><div className="text-[11px] text-slate-500">Point</div><div className="font-bold text-sky-700">{perf?.point ?? 0}</div></div>
          <div className="px-4 py-2 rounded-xl bg-[#F4F8FC]"><div className="text-[11px] text-slate-500">Pencapaian</div><div className="font-bold text-emerald-600">{perf?.persentase_pencapaian ?? 0}%</div></div>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 p-5 overflow-x-auto">
        <h2 className="font-bold text-sm text-[#0B1F3A] mb-3">Riwayat Pipeline &amp; Prospek ({pipelines.length})</h2>
        <table className="w-full text-xs text-left">
          <thead className="bg-[#0B1F3A] text-white">
            <tr><th className="p-2">Tanggal</th><th className="p-2">Nama</th><th className="p-2">Instansi</th><th className="p-2">Sumber Lead</th><th className="p-2">Minat</th><th className="p-2">Kualifikasi</th><th className="p-2">Nurturing</th><th className="p-2">Pain Poin</th></tr>
          </thead>
          <tbody>
            {pipelines.map((p) => (
              <tr key={p.id} className="border-b">
                <td className="p-2">{p.tanggal_masuk}</td><td className="p-2 font-bold">{p.nama}</td><td className="p-2">{p.instansi}</td><td className="p-2">{p.sumber_lead}</td><td className="p-2">{p.minat}</td><td className="p-2 font-bold">{p.kualifikasi}</td><td className="p-2">{p.nurturing}</td><td className="p-2">{p.pain_poin}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
