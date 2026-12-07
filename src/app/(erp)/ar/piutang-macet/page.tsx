"use client";

import React, { useEffect, useMemo, useState } from "react";
import { AlertOctagon, MessageCircle, ClipboardList, X, AlertTriangle, ShieldAlert } from "lucide-react";
import { buildArReminderWaUrl, formatRupiahAr } from "@/lib/ar-helpers";
import { TablePaginationBar } from "@/components/ui/TablePagination";
import { useTablePagination } from "@/hooks/useTablePagination";

interface BranchItem { id: string; code: string; name: string; }

interface FollowupLog {
  id: string;
  followup_date: string;
  promise_date: string | null;
  note: string;
  hold_service_flag: boolean;
  created_by_name: string;
}

interface OverdueInvoice {
  id: string;
  invoice_number: string;
  client_name: string;
  branch_name: string;
  due_date: string;
  total_amount: number;
  remaining_amount: number;
  days_overdue: number;
  pic_finance_name: string | null;
  pic_finance_phone: string | null;
  logs: FollowupLog[];
  latest_followup: FollowupLog | null;
  hold_service_recommended: boolean;
}

export default function ArPiutangMacetPage() {
  const [branches, setBranches] = useState<BranchItem[]>([]);
  const [rows, setRows] = useState<OverdueInvoice[]>([]);
  const [viewerRole, setViewerRole] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  const [agingTab, setAgingTab] = useState<"ALL" | "1_30" | "31_60" | "60_PLUS">("ALL");
  const [branchFilter, setBranchFilter] = useState("ALL");
  const [activeInv, setActiveInv] = useState<OverdueInvoice | null>(null);

  const todayIso = new Date().toISOString().slice(0, 10);
  const [logForm, setLogForm] = useState({
    followup_date: todayIso,
    promise_date: "",
    note: "",
    hold_service_flag: false,
  });

  async function loadAll() {
    setLoading(true);
    setErrorMsg("");
    try {
      const qs = branchFilter !== "ALL" ? `?branch=${encodeURIComponent(branchFilter)}` : "";
      const res = await fetch(`/api/ar/followups${qs}`);
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error || "Gagal memuat data piutang macet.");
      } else {
        setBranches(json.branches || []);
        const list: OverdueInvoice[] = json.overdueInvoices || [];
        setRows(list);
        if (json.viewer?.role) setViewerRole(json.viewer.role);
        if (activeInv) {
          const refreshed = list.find((x) => x.id === activeInv.id) || null;
          setActiveInv(refreshed);
        }
      }
    } catch {
      setErrorMsg("Koneksi terganggu saat memuat data piutang macet.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [branchFilter]);

  const hasNoBranch = !loading && viewerRole === "STAFF_AR" && branches.length === 0;

  const counts = useMemo(() => {
    const d1_30 = rows.filter((r) => r.days_overdue >= 1 && r.days_overdue <= 30).length;
    const d31_60 = rows.filter((r) => r.days_overdue > 30 && r.days_overdue <= 60).length;
    const d60 = rows.filter((r) => r.days_overdue > 60).length;
    const holdCount = rows.filter((r) => r.hold_service_recommended).length;
    const totalRemaining = rows.reduce((acc, r) => acc + r.remaining_amount, 0);
    return { all: rows.length, d1_30, d31_60, d60, holdCount, totalRemaining };
  }, [rows]);

  const filtered = useMemo(() => {
    return rows.filter((r) => {
      if (agingTab === "1_30") return r.days_overdue >= 1 && r.days_overdue <= 30;
      if (agingTab === "31_60") return r.days_overdue > 30 && r.days_overdue <= 60;
      if (agingTab === "60_PLUS") return r.days_overdue > 60;
      return true;
    });
  }, [rows, agingTab]);

  const pagination = useTablePagination(filtered, 20);

  async function handleAddLog(e: React.FormEvent) {
    e.preventDefault();
    if (!activeInv) return;
    setSaving(true);
    setStatusMsg("");
    setErrorMsg("");
    try {
      const res = await fetch("/api/ar/followups", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          invoice_id: activeInv.id,
          ...logForm,
        }),
      });
      const json = await res.json();
      if (res.ok) {
        setStatusMsg(`Log follow-up untuk ${activeInv.invoice_number} berhasil dicatat.`);
        setLogForm({ followup_date: todayIso, promise_date: "", note: "", hold_service_flag: false });
        loadAll();
      } else {
        setErrorMsg(json.error || "Gagal menyimpan log follow-up.");
      }
    } catch {
      setErrorMsg("Kesalahan jaringan saat menyimpan log follow-up.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#0B1F3A] flex items-center gap-2">
            <AlertOctagon className="w-6 h-6 text-rose-600" aria-hidden="true" /> Piutang Macet &amp; Follow-Up Penagihan
          </h1>
          <p className="text-sm text-slate-600">
            Pantau tunggakan berdasarkan umur jatuh tempo, catat janji bayar, rekomendasi Hold Service, dan kirim pengingat WhatsApp.
          </p>
        </div>
        <select aria-label="Filter cabang" value={branchFilter} onChange={(e) => setBranchFilter(e.target.value)} className="px-3 py-2 rounded-xl border text-xs bg-white font-semibold cursor-pointer">
          <option value="ALL">Semua Cabang ({branches.length})</option>
          {branches.map((b) => <option key={b.id} value={b.name}>{b.name} ({b.code})</option>)}
        </select>
      </div>

      {hasNoBranch && (
        <div role="alert" className="rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-900 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" aria-hidden="true" />
          <span>Wilayah cabang akun Staff AR Anda belum diatur. Hubungi Manager AR untuk mengatur cabang di menu Users &amp; Akses AR.</span>
        </div>
      )}

      {/* Ringkasan */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <div className="text-xs font-semibold text-slate-600">Total Sisa Lewat Tempo</div>
          <div className="text-xl font-extrabold text-rose-700 mt-0.5">{formatRupiahAr(counts.totalRemaining)}</div>
        </div>
        <div className="bg-white rounded-2xl border border-rose-200 p-4">
          <div className="text-xs font-semibold text-rose-800">Macet (&gt;60 Hari)</div>
          <div className="text-xl font-extrabold text-rose-800 mt-0.5">{counts.d60} invoice</div>
        </div>
        <div className="bg-white rounded-2xl border border-amber-200 p-4">
          <div className="text-xs font-semibold text-amber-800">Waspada (31-60 Hari)</div>
          <div className="text-xl font-extrabold text-amber-800 mt-0.5">{counts.d31_60} invoice</div>
        </div>
        <div className="bg-white rounded-2xl border border-rose-300 bg-rose-50/40 p-4">
          <div className="text-xs font-semibold text-rose-900">Rekomendasi Hold Service</div>
          <div className="text-xl font-extrabold text-rose-900 mt-0.5">{counts.holdCount} klien</div>
        </div>
      </div>

      {(statusMsg || errorMsg) && (
        <div className="space-y-2">
          {statusMsg && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-900 flex items-center justify-between">
              <span>{statusMsg}</span>
              <button type="button" onClick={() => setStatusMsg("")} className="cursor-pointer"><X className="w-3.5 h-3.5" /></button>
            </div>
          )}
          {errorMsg && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-800 flex items-center justify-between">
              <span>{errorMsg}</span>
              <button type="button" onClick={() => setErrorMsg("")} className="cursor-pointer"><X className="w-3.5 h-3.5" /></button>
            </div>
          )}
        </div>
      )}

      {/* Tab Umur Tunggakan */}
      <div className="flex flex-wrap gap-2">
        {[
          { key: "ALL", label: `Semua Telat (${counts.all})` },
          { key: "1_30", label: `1-30 Hari (${counts.d1_30})` },
          { key: "31_60", label: `31-60 Hari (${counts.d31_60})` },
          { key: "60_PLUS", label: `Macet >60 Hari (${counts.d60})` },
        ].map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setAgingTab(t.key as "ALL" | "1_30" | "31_60" | "60_PLUS")}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition cursor-pointer ${
              agingTab === t.key
                ? t.key === "60_PLUS"
                  ? "bg-rose-600 text-white"
                  : "bg-[#0B1F3A] text-white"
                : "bg-white border border-slate-300 text-slate-700 hover:bg-slate-50"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Tabel Piutang Lewat Jatuh Tempo */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 overflow-x-auto">
        <table className="w-full text-xs text-left whitespace-nowrap">
          <thead className="bg-[#0B1F3A] text-white">
            <tr>
              <th className="p-2.5">Klien / PT</th>
              <th className="p-2.5">No. Invoice</th>
              <th className="p-2.5">Cabang</th>
              <th className="p-2.5 text-right">Sisa Piutang</th>
              <th className="p-2.5 text-center">Telat</th>
              <th className="p-2.5">Follow-Up Terakhir</th>
              <th className="p-2.5 text-center">Aksi</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={7} className="p-6 text-center text-slate-500">Memuat daftar piutang lewat jatuh tempo...</td></tr>
            ) : filtered.length === 0 ? (
              <tr><td colSpan={7} className="p-6 text-center text-slate-500">Tidak ada piutang macet pada kategori ini.</td></tr>
            ) : (
              pagination.paginatedItems.map((row) => {
                const waUrl = buildArReminderWaUrl({
                  phone: row.pic_finance_phone,
                  clientName: row.client_name,
                  invoiceNumber: row.invoice_number,
                  remainingAmount: row.remaining_amount,
                  dueDate: row.due_date,
                  daysOverdue: row.days_overdue,
                });
                const badgeCls =
                  row.days_overdue > 60
                    ? "bg-rose-100 text-rose-800 border-rose-200"
                    : row.days_overdue > 30
                      ? "bg-amber-100 text-amber-900 border-amber-200"
                      : "bg-sky-100 text-sky-900 border-sky-200";
                return (
                  <tr key={row.id} className="border-b hover:bg-slate-50/70">
                    <td className="p-2.5">
                      <div className="font-semibold text-[#0B1F3A] flex items-center gap-1.5">
                        {row.client_name}
                        {row.hold_service_recommended && (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-rose-600 text-white text-[10px] font-bold">
                            <ShieldAlert className="w-3 h-3" aria-hidden="true" /> Hold Service
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] text-slate-500">
                        {row.pic_finance_name ? `PIC: ${row.pic_finance_name}` : ""} {row.pic_finance_phone || ""}
                      </div>
                    </td>
                    <td className="p-2.5">
                      <div className="font-mono font-bold text-[#0B1F3A]">{row.invoice_number}</div>
                      <div className="text-[10px] text-slate-500">JT: {row.due_date}</div>
                    </td>
                    <td className="p-2.5">{row.branch_name}</td>
                    <td className="p-2.5 text-right font-extrabold text-rose-700">{formatRupiahAr(row.remaining_amount)}</td>
                    <td className="p-2.5 text-center">
                      <span className={`px-2 py-0.5 rounded-full border text-[11px] font-bold ${badgeCls}`}>
                        {row.days_overdue} hr
                      </span>
                    </td>
                    <td className="p-2.5 whitespace-normal max-w-[240px]">
                      {row.latest_followup ? (
                        <div>
                          <div className="text-slate-700 line-clamp-2">{row.latest_followup.note}</div>
                          <div className="text-[10px] text-slate-500 mt-0.5">
                            {row.latest_followup.followup_date}
                            {row.latest_followup.promise_date ? ` | Janji bayar: ${row.latest_followup.promise_date}` : ""}
                          </div>
                        </div>
                      ) : (
                        <span className="text-slate-400">Belum ada log</span>
                      )}
                    </td>
                    <td className="p-2.5 text-center">
                      <div className="flex items-center justify-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveInv(row);
                            setLogForm({
                              followup_date: todayIso,
                              promise_date: row.latest_followup?.promise_date || "",
                              note: "",
                              hold_service_flag: row.hold_service_recommended,
                            });
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#0B1F3A] text-white text-[11px] font-semibold hover:bg-[#122C52] cursor-pointer"
                        >
                          <ClipboardList className="w-3.5 h-3.5" aria-hidden="true" /> Follow-Up ({row.logs.length})
                        </button>
                        <a
                          href={waUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-semibold hover:bg-emerald-700"
                        >
                          <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" /> Kirim WA
                        </a>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
        {!loading && (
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
        )}
      </div>

      {/* Modal Log Follow-Up */}
      {activeInv && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4" onClick={() => setActiveInv(null)}>
          <div className="bg-white rounded-2xl max-w-xl w-full p-5 space-y-4 max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between border-b pb-3">
              <div>
                <h2 className="text-sm font-bold text-[#0B1F3A]">Log Follow-Up Penagihan</h2>
                <p className="text-xs text-slate-600">
                  {activeInv.client_name} | <span className="font-mono font-semibold">{activeInv.invoice_number}</span> | Sisa{" "}
                  <strong className="text-rose-700">{formatRupiahAr(activeInv.remaining_amount)}</strong>
                </p>
              </div>
              <button type="button" onClick={() => setActiveInv(null)} className="p-1 cursor-pointer"><X className="w-4 h-4" /></button>
            </div>

            <form onSubmit={handleAddLog} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Tanggal Follow-Up</label>
                  <input type="date" required value={logForm.followup_date} onChange={(e) => setLogForm({ ...logForm, followup_date: e.target.value })} className="w-full px-3 py-2 rounded-xl border text-xs" />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Tanggal Janji Bayar (Opsional)</label>
                  <input type="date" value={logForm.promise_date} onChange={(e) => setLogForm({ ...logForm, promise_date: e.target.value })} className="w-full px-3 py-2 rounded-xl border text-xs" />
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Catatan Komunikasi Penagihan *</label>
                <textarea rows={3} required value={logForm.note} onChange={(e) => setLogForm({ ...logForm, note: e.target.value })} placeholder="Contoh: Sudah menghubungi Ibu Ani (Finance), dijanjikan transfer hari Jumat..." className="w-full px-3 py-2 rounded-xl border text-xs" />
              </div>
              <label className="flex items-center gap-2 text-xs font-semibold text-rose-800 cursor-pointer">
                <input type="checkbox" checked={logForm.hold_service_flag} onChange={(e) => setLogForm({ ...logForm, hold_service_flag: e.target.checked })} className="w-4 h-4 accent-rose-600 cursor-pointer" />
                <span>Tandai Rekomendasi Hold Service (Koordinasi dengan Divisi Teknisi)</span>
              </label>
              <button type="submit" disabled={saving} className="w-full py-2 rounded-xl bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#122C52] disabled:opacity-50 cursor-pointer">
                {saving ? "Menyimpan..." : "Simpan Log Follow-Up"}
              </button>
            </form>

            <div className="border-t pt-3 space-y-2">
              <h3 className="text-xs font-bold text-[#0B1F3A]">Riwayat Follow-Up ({activeInv.logs.length})</h3>
              {activeInv.logs.length === 0 ? (
                <p className="text-xs text-slate-500">Belum ada riwayat follow-up untuk invoice ini.</p>
              ) : (
                activeInv.logs.map((l) => (
                  <div key={l.id} className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1">
                    <div className="flex items-center justify-between text-[11px] text-slate-500">
                      <span className="font-semibold text-[#0B1F3A]">{l.created_by_name}</span>
                      <span>{l.followup_date}</span>
                    </div>
                    <p className="text-slate-700">{l.note}</p>
                    <div className="flex flex-wrap gap-2 pt-0.5 text-[10px]">
                      {l.promise_date && (
                        <span className="px-2 py-0.5 rounded-full bg-sky-100 text-sky-900 font-semibold">
                          Janji Bayar: {l.promise_date}
                        </span>
                      )}
                      {l.hold_service_flag && (
                        <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 font-bold">
                          Rekomendasi Hold Service
                        </span>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
