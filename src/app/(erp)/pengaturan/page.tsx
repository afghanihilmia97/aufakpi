"use client";

import { NumericInput } from "@/components/ui/NumericInput";

import React, { useEffect, useState } from "react";

interface SalesRow { id: string; name: string; regional_id: number; default_monthly_target: number; }
interface AuditRow { id: string; created_at: string; actor_name: string; actor_role: string; action: string; entity_type: string; }

export default function PengaturanPage() {
  const now = new Date();
  const [tab, setTab] = useState<"TARGETS" | "AUDIT">("TARGETS");
  const [sales, setSales] = useState<SalesRow[]>([]);
  const [logs, setLogs] = useState<AuditRow[]>([]);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    fetch("/api/sales").then((r) => r.json()).then((j) => setSales(j.data || []));
    fetch("/api/audit-logs").then((r) => r.json()).then((j) => setLogs(j.data || []));
  }, []);

  async function saveTarget(s: SalesRow) {
    const res = await fetch("/api/settings/targets", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sales_id: s.id,
        year: now.getFullYear(),
        month: now.getMonth() + 1,
        target_call_prospek: 50,
        target_unit: 5,
        target_point: s.default_monthly_target,
      }),
    });
    if (res.ok) setMsg(`Target bulanan ${s.name} berhasil disimpan.`);
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap justify-between items-center gap-2">
        <div>
          <h1 className="text-2xl font-bold text-[#0B1F3A]">Pengaturan Target &amp; Audit Log</h1>
          <p className="text-sm text-slate-500">Atur target bulanan Sales dan pantau riwayat perubahan sistem.</p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={() => setTab("TARGETS")} className={`px-4 py-2 rounded-xl text-xs font-semibold ${tab === "TARGETS" ? "bg-[#0B1F3A] text-white" : "bg-white border"}`}>Target Bulanan</button>
          <button type="button" onClick={() => setTab("AUDIT")} className={`px-4 py-2 rounded-xl text-xs font-semibold ${tab === "AUDIT" ? "bg-[#0B1F3A] text-white" : "bg-white border"}`}>Audit Log</button>
        </div>
      </div>
      {msg && <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs">{msg}</div>}

      {tab === "TARGETS" ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {sales.map((s, idx) => (
            <div key={s.id} className="p-3 rounded-xl bg-[#F4F8FC] flex items-center justify-between gap-2">
              <div><div className="text-xs font-bold text-[#0B1F3A]">{s.name}</div><div className="text-[11px] text-slate-500">Regional {s.regional_id}</div></div>
              <div className="flex gap-1.5">
                <NumericInput min={1} value={s.default_monthly_target} onValueChange={(v) => { const c = [...sales]; c[idx].default_monthly_target = v; setSales(c); }} className="w-20 px-2 py-1 rounded-lg border bg-white text-right text-xs font-bold tabular-nums" />
                <button type="button" onClick={() => saveTarget(s)} className="px-2.5 py-1 rounded-lg bg-[#0B1F3A] text-white text-xs font-semibold">Simpan</button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-[#0B1F3A] text-white">
              <tr><th className="p-2.5">Waktu</th><th className="p-2.5">Pengguna</th><th className="p-2.5">Role</th><th className="p-2.5">Aksi</th><th className="p-2.5">Entitas</th></tr>
            </thead>
            <tbody>
              {logs.map((l) => (
                <tr key={l.id} className="border-b">
                  <td className="p-2.5 text-slate-500">{new Date(l.created_at).toLocaleString("id-ID")}</td><td className="p-2.5 font-semibold">{l.actor_name}</td><td className="p-2.5">{l.actor_role}</td><td className="p-2.5 font-bold text-sky-700">{l.action}</td><td className="p-2.5">{l.entity_type}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
