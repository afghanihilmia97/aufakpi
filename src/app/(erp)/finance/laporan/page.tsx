"use client";

import React, { useEffect, useState } from "react";
import { FileBarChart2, Download, Calendar, ShieldCheck } from "lucide-react";
import { formatRupiahFin } from "@/lib/finance-helpers";
import { TablePaginationBar } from "@/components/ui/TablePagination";
import { useTablePagination } from "@/hooks/useTablePagination";

interface CashflowItem { key: string; label: string; amount: number; }
interface BranchPnlRow {
  branch_name: string;
  revenue_ar: number;
  other_in: number;
  ap_expense: number;
  payroll_expense: number;
  claim_expense: number;
  other_expense: number;
  net_profit: number;
}
interface AuditLogRow {
  id: string;
  module: string;
  action: string;
  summary: string;
  actor_name: string | null;
  created_at: string;
}

function getCurrentYm() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export default function FinanceLaporanPage() {
  const [tab, setTab] = useState<"REPORT" | "AUDIT">("REPORT");
  const [period, setPeriod] = useState(getCurrentYm);
  const [cashflowIn, setCashflowIn] = useState<CashflowItem[]>([]);
  const [cashflowOut, setCashflowOut] = useState<CashflowItem[]>([]);
  const [totalIn, setTotalIn] = useState(0);
  const [totalOut, setTotalOut] = useState(0);
  const [googleAdsRef, setGoogleAdsRef] = useState(0);
  const [branchPnl, setBranchPnl] = useState<BranchPnlRow[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRow[]>([]);
  const pagination = useTablePagination(auditLogs, 20);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetch(`/api/finance/reports?period=${encodeURIComponent(period)}`)
      .then((r) => r.json())
      .then((j) => {
        if (!active) return;
        setCashflowIn(j.cashflowIn || []);
        setCashflowOut(j.cashflowOut || []);
        setTotalIn(j.totalIn || 0);
        setTotalOut(j.totalOut || 0);
        setGoogleAdsRef(j.googleAdsCostRef || 0);
        setBranchPnl(j.branchPnl || []);
        setAuditLogs(j.auditLogs || []);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [period]);

  function handleExportCsv() {
    const headers = ["Cabang", "Pendapatan AR", "Pemasukan Lain", "Hutang AP", "Payroll & Insentif", "Claim Ops", "Biaya Lain", "Laba/Rugi Bersih"];
    const lines = [
      headers.join(","),
      ...branchPnl.map((r) =>
        [r.branch_name, r.revenue_ar, r.other_in, r.ap_expense, r.payroll_expense, r.claim_expense, r.other_expense, r.net_profit].join(",")
      ),
    ];
    const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `laporan-keuangan-cabang-${period}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#0B1F3A] flex items-center gap-2">
            <FileBarChart2 className="w-6 h-6 text-sky-600" aria-hidden="true" /> Laporan Keuangan &amp; Audit Log
          </h1>
          <p className="text-sm text-slate-600">Arus Kas (Cashflow), Laba Rugi Sederhana per Cabang, dan jejak Audit Log Keuangan.</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 border rounded-xl px-2.5 py-1.5 bg-white">
            <Calendar className="w-3.5 h-3.5 text-slate-500" />
            <input type="month" value={period} onChange={(e) => setPeriod(e.target.value)} className="text-xs font-semibold bg-transparent focus:outline-none cursor-pointer" />
          </div>
          <button type="button" onClick={() => setTab("REPORT")} className={`px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer ${tab === "REPORT" ? "bg-[#0B1F3A] text-white" : "bg-white border"}`}>
            Cashflow &amp; Laba Rugi
          </button>
          <button type="button" onClick={() => setTab("AUDIT")} className={`inline-flex items-center gap-1 px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer ${tab === "AUDIT" ? "bg-sky-600 text-white" : "bg-white border"}`}>
            <ShieldCheck className="w-3.5 h-3.5" /> Audit Log ({auditLogs.length})
          </button>
          {tab === "REPORT" && (
            <button type="button" onClick={handleExportCsv} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-[#0B1F3A] hover:bg-slate-50 cursor-pointer">
              <Download className="w-3.5 h-3.5" /> Export CSV
            </button>
          )}
        </div>
      </div>

      {tab === "REPORT" ? (
        <div className="space-y-5">
          {/* Ringkasan Cashflow */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white rounded-2xl border border-emerald-200 p-5 space-y-2.5">
              <div className="flex justify-between items-center border-b pb-2">
                <h2 className="text-sm font-bold text-emerald-900">Arus Kas Masuk (Cash-In)</h2>
                <span className="text-sm font-extrabold text-emerald-800">{formatRupiahFin(totalIn)}</span>
              </div>
              {cashflowIn.length === 0 ? (
                <p className="text-xs text-slate-500">Belum ada pemasukan pada periode {period}.</p>
              ) : (
                cashflowIn.map((i) => (
                  <div key={i.key} className="flex justify-between text-xs">
                    <span className="text-slate-600">{i.label}</span>
                    <span className="font-bold text-[#0B1F3A]">{formatRupiahFin(i.amount)}</span>
                  </div>
                ))
              )}
            </div>

            <div className="bg-white rounded-2xl border border-rose-200 p-5 space-y-2.5">
              <div className="flex justify-between items-center border-b pb-2">
                <h2 className="text-sm font-bold text-rose-900">Arus Kas Keluar (Cash-Out)</h2>
                <span className="text-sm font-extrabold text-rose-800">{formatRupiahFin(totalOut)}</span>
              </div>
              {cashflowOut.length === 0 ? (
                <p className="text-xs text-slate-500">Belum ada pengeluaran pada periode {period}.</p>
              ) : (
                cashflowOut.map((o) => (
                  <div key={o.key} className="flex justify-between text-xs">
                    <span className="text-slate-600">{o.label}</span>
                    <span className="font-bold text-rose-700">{formatRupiahFin(o.amount)}</span>
                  </div>
                ))
              )}
              {googleAdsRef > 0 && (
                <div className="pt-2 border-t text-[11px] text-slate-500 flex justify-between">
                  <span>Referensi Belanja Google Ads (Divisi Marketing):</span>
                  <span className="font-semibold">{formatRupiahFin(googleAdsRef)}</span>
                </div>
              )}
            </div>
          </div>

          {/* Tabel Laba Rugi Sederhana per Cabang */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 overflow-x-auto">
            <h2 className="text-sm font-bold text-[#0B1F3A] mb-3">Laba Rugi Sederhana per Cabang ({period})</h2>
            <table className="w-full text-xs text-left whitespace-nowrap">
              <thead className="bg-[#0B1F3A] text-white">
                <tr>
                  <th className="p-2.5">Cabang</th>
                  <th className="p-2.5 text-right">Pendapatan AR</th>
                  <th className="p-2.5 text-right">Masuk Lain</th>
                  <th className="p-2.5 text-right">Supplier AP</th>
                  <th className="p-2.5 text-right">Payroll</th>
                  <th className="p-2.5 text-right">Claim Ops</th>
                  <th className="p-2.5 text-right">Biaya Lain</th>
                  <th className="p-2.5 text-right">Net Surplus/Defisit</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={8} className="p-6 text-center text-slate-500">Memuat laporan...</td></tr>
                ) : (
                  branchPnl.map((r) => (
                    <tr key={r.branch_name} className="border-b hover:bg-slate-50/70">
                      <td className="p-2.5 font-semibold text-[#0B1F3A]">{r.branch_name}</td>
                      <td className="p-2.5 text-right text-emerald-800 font-semibold">{formatRupiahFin(r.revenue_ar)}</td>
                      <td className="p-2.5 text-right">{formatRupiahFin(r.other_in)}</td>
                      <td className="p-2.5 text-right text-rose-700">{formatRupiahFin(r.ap_expense)}</td>
                      <td className="p-2.5 text-right text-rose-700">{formatRupiahFin(r.payroll_expense)}</td>
                      <td className="p-2.5 text-right text-rose-700">{formatRupiahFin(r.claim_expense)}</td>
                      <td className="p-2.5 text-right text-rose-700">{formatRupiahFin(r.other_expense)}</td>
                      <td className={`p-2.5 text-right font-extrabold ${r.net_profit >= 0 ? "text-emerald-800" : "text-rose-700"}`}>
                        {formatRupiahFin(r.net_profit)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 overflow-x-auto">
          <h2 className="text-sm font-bold text-[#0B1F3A] mb-3">Audit Log Transaksi Keuangan</h2>
          <table className="w-full text-xs text-left whitespace-nowrap">
            <thead className="bg-[#0B1F3A] text-white">
              <tr>
                <th className="p-2.5">Waktu</th>
                <th className="p-2.5">Modul</th>
                <th className="p-2.5">Aksi</th>
                <th className="p-2.5">Ringkasan</th>
                <th className="p-2.5">Pelaku</th>
              </tr>
            </thead>
            <tbody>
              {auditLogs.length === 0 ? (
                <tr><td colSpan={5} className="p-6 text-center text-slate-500">Belum ada catatan audit log keuangan.</td></tr>
              ) : (
                pagination.paginatedItems.map((l) => (
                  <tr key={l.id} className="border-b hover:bg-slate-50/70">
                    <td className="p-2.5 text-slate-500">{new Date(l.created_at).toLocaleString("id-ID")}</td>
                    <td className="p-2.5 font-semibold">{l.module}</td>
                    <td className="p-2.5 font-mono font-bold text-sky-700">{l.action}</td>
                    <td className="p-2.5 whitespace-normal max-w-[360px]">{l.summary}</td>
                    <td className="p-2.5 font-semibold text-[#0B1F3A]">{l.actor_name || "-"}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
          <TablePaginationBar
            currentPage={pagination.currentPage}
            totalPages={pagination.totalPages}
            totalItems={pagination.totalItems}
            startIndex={pagination.startIndex}
            endIndex={pagination.endIndex}
            pageSize={pagination.pageSize}
            onPageChange={pagination.setCurrentPage}
            onPageSizeChange={pagination.setPageSize}
            showPageSizeSelect={true}
            className="px-0 pb-0"
          />
        </div>
      )}
    </div>
  );
}
