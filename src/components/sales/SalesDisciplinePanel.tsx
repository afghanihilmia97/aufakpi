"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, Bell, CheckCircle2 } from "lucide-react";

interface DisciplineItem {
  sales_id: string;
  sales_name: string;
  sales_code: string;
  regional_id: number;
  today_inputs: number;
  missing_today_input: boolean;
  overdue_followups: number;
  pending_revisions: number;
  has_violation: boolean;
}

export function SalesDisciplinePanel() {
  const [role, setRole] = useState<string>("");
  const [myAlert, setMyAlert] = useState<DisciplineItem | null>(null);
  const [salesAlerts, setSalesAlerts] = useState<DisciplineItem[]>([]);
  const [totalActive, setTotalActive] = useState(0);
  const [notifying, setNotifying] = useState(false);
  const [remindMsg, setRemindMsg] = useState("");

  useEffect(() => {
    let active = true;
    fetch("/api/sales/discipline-alerts")
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (!active || !j) return;
        setRole(j.viewer_role || "");
        setMyAlert(j.myAlert || null);
        setSalesAlerts(j.salesAlerts || []);
        setTotalActive(j.totalActiveSales || 0);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  if (!["ADMIN", "MANAGER_SALES", "SALES"].includes(role)) return null;

  // Tampilan untuk SALES: Banner Alert Peringatan pribadi
  if (role === "SALES") {
    if (!myAlert) return null;
    if (!myAlert.has_violation) {
      return (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-900 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>Kedisiplinan Sales hari ini tertib: input call tercatat, tidak ada prospek telat follow-up, dan tidak ada revisi tertunda.</span>
        </div>
      );
    }
    return (
      <div role="alert" className="rounded-2xl border border-rose-300 bg-rose-50 p-4 space-y-2.5">
        <div className="flex items-center gap-2 text-sm font-bold text-rose-900">
          <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>Peringatan Kedisiplinan Sales — Segera Tindak Lanjuti</span>
        </div>
        <ul className="space-y-1.5 text-xs text-rose-900 list-disc pl-5">
          {myAlert.missing_today_input && (
            <li>
              Belum ada input database call baru hari ini.{" "}
              <Link href="/pipeline" className="underline font-bold text-[#0F1C2E]">Input Pipeline sekarang →</Link>
            </li>
          )}
          {myAlert.overdue_followups > 0 && (
            <li>
              Ada <strong>{myAlert.overdue_followups} prospek</strong> yang belum di-follow-up &gt; 7 hari atau melewati jadwal FU.{" "}
              <Link href="/pipeline" className="underline font-bold text-[#0F1C2E]">Buka Pipeline →</Link>
            </li>
          )}
          {myAlert.pending_revisions > 0 && (
            <li>
              Ada <strong>{myAlert.pending_revisions} pengajuan insentif</strong> berstatus <code>REVISION_SALES</code> yang belum diajukan ulang.{" "}
              <Link href="/insentif-sales" className="underline font-bold text-[#0F1C2E]">Perbaiki &amp; Ajukan Ulang →</Link>
            </li>
          )}
        </ul>
      </div>
    );
  }

  // Tampilan untuk MANAGER_SALES / ADMIN: Panel Monitoring Kedisiplinan Sales
  async function handleSendBellReminders() {
    setNotifying(true);
    setRemindMsg("");
    try {
      const res = await fetch("/api/sales/discipline-alerts?notify=1");
      const j = await res.json();
      if (res.ok) {
        setRemindMsg(`Notifikasi lonceng peringatan terkirim ke ${j.remindedCount || 0} akun Sales.`);
      }
    } finally {
      setNotifying(false);
    }
  }

  return (
    <div className="bg-white rounded-2xl border border-amber-200 p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold text-[#0F1C2E] flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-600" aria-hidden="true" />
            Monitoring Kedisiplinan Sales ({salesAlerts.length} dari {totalActive} Sales perlu perhatian)
          </h2>
          <p className="text-xs text-slate-500">
            Pantau input database call harian, prospek telat follow-up (&gt;7 hari), dan revisi insentif tertunda.
          </p>
        </div>
        {salesAlerts.length > 0 && (
          <button
            type="button"
            disabled={notifying}
            onClick={handleSendBellReminders}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
          >
            <Bell className="w-3.5 h-3.5" /> {notifying ? "Mengirim..." : "Kirim Pengingat Lonceng"}
          </button>
        )}
      </div>

      {remindMsg && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs font-semibold text-emerald-900">
          {remindMsg}
        </div>
      )}

      {salesAlerts.length === 0 ? (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs font-semibold text-emerald-800">
          Seluruh tim Sales tertib hari ini.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left whitespace-nowrap">
            <thead className="bg-[#0F1C2E] text-white">
              <tr>
                <th className="p-2">Sales</th>
                <th className="p-2">Regional</th>
                <th className="p-2 text-center">Input Hari Ini</th>
                <th className="p-2 text-center">Prospek Telat FU (&gt;7 Hari)</th>
                <th className="p-2 text-center">Revisi Insentif Tertunda</th>
              </tr>
            </thead>
            <tbody>
              {salesAlerts.map((s) => (
                <tr key={s.sales_id} className="border-b hover:bg-slate-50">
                  <td className="p-2 font-bold text-[#0F1C2E]">{s.sales_name} ({s.sales_code})</td>
                  <td className="p-2">Regional {s.regional_id}</td>
                  <td className="p-2 text-center">
                    {s.missing_today_input ? (
                      <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 font-bold text-[10px]">Belum Input</span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold text-[10px]">{s.today_inputs} data</span>
                    )}
                  </td>
                  <td className="p-2 text-center">
                    {s.overdue_followups > 0 ? (
                      <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 font-bold text-[10px] tabular-nums">{s.overdue_followups} prospek</span>
                    ) : (
                      <span className="text-slate-400">0</span>
                    )}
                  </td>
                  <td className="p-2 text-center">
                    {s.pending_revisions > 0 ? (
                      <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 font-bold text-[10px] tabular-nums">{s.pending_revisions} revisi</span>
                    ) : (
                      <span className="text-slate-400">0</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
