"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  BadgeDollarSign,
  CheckCircle2,
  AlertTriangle,
  FileSpreadsheet,
  FileText,
  Layers,
  X,
} from "lucide-react";
import { ApprovalStepper } from "@/components/sales/ApprovalStepper";
import { NumericInput } from "@/components/ui/NumericInput";
import {
  generateIncentiveBatchExcel,
  generateIncentiveBatchPdf,
} from "@/lib/sales-documents";
import { formatIndoDecimal } from "@/lib/sales-ranking-utils";

interface IncentiveReq {
  id: string;
  transaction_id: string;
  sales_id: string;
  batch_id: string | null;
  so_number: string | null;
  customer_name: string | null;
  instansi: string | null;
  jenis_transaksi: string;
  machine_type: string | null;
  unit_count: number;
  nilai_transaksi: number;
  incentive_amount: number;
  notes: string | null;
  status: string;
  revision_notes: string | null;
  created_at: string;
  sales?: { id: string; name: string; sales_code: string; regional_id: number } | null;
  transaction?: {
    id: string;
    transaction_date?: string | null;
    category?: string | null;
    unit_count?: number | null;
    jumlah_poin?: number | null;
  } | null;
}

interface IncentiveBatch {
  id: string;
  batch_number: string;
  period_month: string;
  regional_id: number | null;
  total_items: number;
  total_amount: number;
  status: string;
  revision_notes: string | null;
  created_by_name: string | null;
  created_at: string;
}

const REQ_BADGE: Record<string, string> = {
  PENDING_MANAGER: "bg-amber-100 text-amber-900 border-amber-200",
  APPROVED_MANAGER: "bg-emerald-100 text-emerald-900 border-emerald-200",
  REVISION_SALES: "bg-rose-100 text-rose-800 border-rose-200",
  REJECTED: "bg-rose-200 text-rose-900 border-rose-300",
  BATCHED: "bg-sky-100 text-sky-900 border-sky-200",
};

export default function InsentifSalesPage() {
  const [requests, setRequests] = useState<IncentiveReq[]>([]);
  const [batches, setBatches] = useState<IncentiveBatch[]>([]);
  const [viewerRole, setViewerRole] = useState<string>("");
  const [migrationRequired, setMigrationRequired] = useState(false);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<"REQUESTS" | "BATCHES">("REQUESTS");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [processing, setProcessing] = useState(false);

  // Modal Revisi (Manager -> Sales)
  const [revRow, setRevRow] = useState<IncentiveReq | null>(null);
  const [revNotes, setRevNotes] = useState("");

  // Modal Ajukan Ulang (Sales)
  const [resubmitRow, setResubmitRow] = useState<IncentiveReq | null>(null);
  const [resubmitAmount, setResubmitAmount] = useState(0);
  const [resubmitNotes, setResubmitNotes] = useState("");

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg("");
    try {
      const res = await fetch("/api/sales/incentives");
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error || "Gagal memuat data insentif sales.");
      } else {
        setRequests(json.requests || []);
        setBatches(json.batches || []);
        setViewerRole(json.viewer?.role || "");
        setMigrationRequired(Boolean(json.migrationRequired));
      }
    } catch {
      setErrorMsg("Koneksi terganggu saat memuat data insentif.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const isManager =
    viewerRole === "ADMIN" || viewerRole === "MANAGER_SALES" || viewerRole === "MANAGER_FINANCE";

  async function handleManagerReject(id: string) {
    const reason = window.prompt("Masukkan alasan penolakan claim insentif:");
    if (!reason || reason.trim().length < 3) return;
    setProcessing(true);
    setStatusMsg("");
    setErrorMsg("");
    const res = await fetch("/api/sales/incentives", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "REJECT_MANAGER", id, revision_notes: reason.trim() }),
    });
    const json = await res.json();
    setProcessing(false);
    if (res.ok) {
      setStatusMsg("Claim insentif ditolak.");
      loadData();
    } else {
      setErrorMsg(json.error || "Gagal menolak pengajuan.");
    }
  }

  async function handleManagerApprove(id: string) {
    setProcessing(true);
    setStatusMsg("");
    setErrorMsg("");
    const res = await fetch("/api/sales/incentives", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "APPROVE_MANAGER", id }),
    });
    const json = await res.json();
    setProcessing(false);
    if (res.ok) {
      setStatusMsg("Pengajuan disetujui Sales Manager (siap dimasukkan ke Batch Rekap).");
      loadData();
    } else {
      setErrorMsg(json.error || "Gagal menyetujui pengajuan.");
    }
  }

  async function handleManagerRevision(e: React.FormEvent) {
    e.preventDefault();
    if (!revRow) return;
    setProcessing(true);
    setStatusMsg("");
    setErrorMsg("");
    const res = await fetch("/api/sales/incentives", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "REVISION_SALES", id: revRow.id, revision_notes: revNotes }),
    });
    const json = await res.json();
    setProcessing(false);
    if (res.ok) {
      setStatusMsg("Pengajuan dikembalikan ke Sales dengan catatan revisi & notifikasi lonceng.");
      setRevRow(null);
      setRevNotes("");
      loadData();
    } else {
      setErrorMsg(json.error || "Gagal mengirim revisi.");
    }
  }

  async function handleCreateBatch() {
    if (selectedIds.length === 0) return;
    setProcessing(true);
    setStatusMsg("");
    setErrorMsg("");
    const res = await fetch("/api/sales/incentives", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "CREATE_BATCH", request_ids: selectedIds }),
    });
    const json = await res.json();
    setProcessing(false);
    if (res.ok) {
      setStatusMsg(`Batch ${json.data?.batch_number || ""} berhasil dibuat dan dikirim ke Tahap 2 (Regional Head).`);
      setSelectedIds([]);
      setActiveTab("BATCHES");
      loadData();
    } else {
      setErrorMsg(json.error || "Gagal membuat batch insentif.");
    }
  }

  async function handleResubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!resubmitRow) return;
    setProcessing(true);
    setStatusMsg("");
    setErrorMsg("");
    const res = await fetch("/api/sales/incentives", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        transaction_id: resubmitRow.transaction_id,
        incentive_amount: resubmitAmount,
        notes: resubmitNotes,
      }),
    });
    const json = await res.json();
    setProcessing(false);
    if (res.ok) {
      setStatusMsg("Pengajuan insentif berhasil diajukan ulang ke Sales Manager.");
      setResubmitRow(null);
      loadData();
    } else {
      setErrorMsg(json.error || "Gagal mengajukan ulang.");
    }
  }

  const pendingManagerCount = requests.filter((r) => r.status === "PENDING_MANAGER").length;
  const approvedReadyCount = requests.filter((r) => r.status === "APPROVED_MANAGER" && !r.batch_id).length;
  const revisionCount = requests.filter((r) => r.status === "REVISION_SALES").length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#0F1C2E] flex items-center gap-2">
            <BadgeDollarSign className="w-6 h-6 text-[#00A8E8]" aria-hidden="true" /> Claim Insentive
          </h1>
          <p className="text-sm text-slate-600">
            Daftar pengajuan claim insentif dari Data Closing Mesin, verifikasi Manager Sales &amp; Finance, hingga Batch Rekap (PDF/Excel).
          </p>
        </div>

        <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setActiveTab("REQUESTS")}
            className={`px-3.5 py-1.5 rounded-lg transition cursor-pointer ${
              activeTab === "REQUESTS" ? "bg-[#0F1C2E] text-white" : "text-slate-600"
            }`}
          >
            Pengajuan ({requests.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("BATCHES")}
            className={`px-3.5 py-1.5 rounded-lg transition cursor-pointer ${
              activeTab === "BATCHES" ? "bg-[#0F1C2E] text-white" : "text-slate-600"
            }`}
          >
            Batch Rekap ({batches.length})
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <div className="text-xs font-semibold text-slate-600">Menunggu Manager</div>
          <div className="text-2xl font-extrabold text-amber-700 mt-0.5 tabular-nums">{pendingManagerCount}</div>
        </div>
        <div className="bg-white rounded-2xl border border-emerald-200 p-4">
          <div className="text-xs font-semibold text-emerald-800">Siap Dibuat Batch</div>
          <div className="text-2xl font-extrabold text-emerald-800 mt-0.5 tabular-nums">{approvedReadyCount}</div>
        </div>
        <div className="bg-white rounded-2xl border border-rose-200 p-4">
          <div className="text-xs font-semibold text-rose-800">Perlu Revisi Sales</div>
          <div className="text-2xl font-extrabold text-rose-700 mt-0.5 tabular-nums">{revisionCount}</div>
        </div>
        <div className="bg-white rounded-2xl border border-sky-200 p-4">
          <div className="text-xs font-semibold text-sky-900">Total Batch Rekap</div>
          <div className="text-2xl font-extrabold text-[#0F1C2E] mt-0.5 tabular-nums">{batches.length}</div>
        </div>
      </div>

      {migrationRequired && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-900 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <span>Tabel <code>sales_incentive_requests</code> / <code>sales_incentive_batches</code> belum dibuat di Supabase. Jalankan SQL migrasi terlebih dahulu.</span>
        </div>
      )}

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

      {activeTab === "REQUESTS" ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
          {isManager && (
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
              <div className="text-xs text-slate-600">
                Centang pengajuan berstatus <strong>APPROVED MANAGER</strong> lalu gabungkan ke dalam 1 Batch Pengajuan.
              </div>
              <button
                type="button"
                disabled={selectedIds.length === 0 || processing}
                onClick={handleCreateBatch}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0F1C2E] text-white text-xs font-semibold hover:bg-[#192F4D] disabled:opacity-40 cursor-pointer"
              >
                <Layers className="w-3.5 h-3.5" /> Buat 1 Batch Pengajuan ({selectedIds.length})
              </button>
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left whitespace-nowrap">
              <thead className="bg-[#0F1C2E] text-white">
                <tr>
                  {isManager && <th className="p-2.5 w-8 text-center">Pilih</th>}
                  <th className="p-2.5">No. SO &amp; Tanggal</th>
                  <th className="p-2.5">Sales</th>
                  <th className="p-2.5">Klien / Instansi</th>
                  <th className="p-2.5">Transaksi</th>
                  <th className="p-2.5 text-right">Insentif (Rp)</th>
                  <th className="p-2.5">Status &amp; Catatan</th>
                  <th className="p-2.5 text-center">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={isManager ? 8 : 7} className="p-6 text-center text-slate-500">Memuat pengajuan insentif...</td></tr>
                ) : requests.length === 0 ? (
                  <tr><td colSpan={isManager ? 8 : 7} className="p-6 text-center text-slate-500">Belum ada pengajuan insentif.</td></tr>
                ) : (
                  requests.map((r) => {
                    const canBatch = isManager && r.status === "APPROVED_MANAGER" && !r.batch_id;
                    const checked = selectedIds.includes(r.id);
                    return (
                      <tr key={r.id} className="border-b hover:bg-slate-50/70 align-top">
                        {isManager && (
                          <td className="p-2.5 text-center">
                            {canBatch ? (
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={(e) =>
                                  setSelectedIds((prev) =>
                                    e.target.checked ? [...prev, r.id] : prev.filter((x) => x !== r.id)
                                  )
                                }
                                className="w-4 h-4 accent-[#00A8E8] cursor-pointer"
                              />
                            ) : (
                              <span className="text-slate-300">-</span>
                            )}
                          </td>
                        )}
                        <td className="p-2.5">
                          <div className="font-mono font-bold text-[#0F1C2E]">{r.so_number || "-"}</div>
                          <div className="text-[10px] text-slate-500">
                            Closing: {r.transaction?.transaction_date || String(r.created_at || "").slice(0, 10)}
                          </div>
                        </td>
                        <td className="p-2.5 font-semibold text-[#0F1C2E]">{r.sales?.name || "-"}</td>
                        <td className="p-2.5">
                          <div className="font-semibold">{r.customer_name || "-"}</div>
                          <div className="text-[11px] text-slate-500">{r.instansi || "-"}</div>
                        </td>
                        <td className="p-2.5">
                          <span className="font-semibold">{r.transaction?.category || r.jenis_transaksi}</span> ({r.unit_count} unit
                          {r.transaction?.jumlah_poin !== null && r.transaction?.jumlah_poin !== undefined
                            ? ` / ${formatIndoDecimal(Number(r.transaction.jumlah_poin))} pt`
                            : ""})
                          <div className="text-[10px] text-slate-500">{r.machine_type || "-"}</div>
                        </td>
                        <td className="p-2.5 text-right font-extrabold text-emerald-800 tabular-nums">
                          Rp {Number(r.incentive_amount || 0).toLocaleString("id-ID")}
                        </td>
                        <td className="p-2.5 whitespace-normal max-w-[240px]">
                          <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${REQ_BADGE[r.status] || "bg-slate-100 text-slate-700"}`}>
                            {r.status.replace(/_/g, " ")}
                          </span>
                          {r.revision_notes && (
                            <div className="text-[11px] text-rose-700 font-semibold mt-1">Revisi: {r.revision_notes}</div>
                          )}
                          {r.notes && <div className="text-[11px] text-slate-500 mt-0.5">{r.notes}</div>}
                        </td>
                        <td className="p-2.5 text-center">
                          {isManager && r.status === "PENDING_MANAGER" && (
                            <div className="flex items-center justify-center gap-1">
                              <button
                                type="button"
                                disabled={processing}
                                onClick={() => handleManagerApprove(r.id)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-semibold hover:bg-emerald-700 cursor-pointer"
                              >
                                <CheckCircle2 className="w-3 h-3" /> Approve
                              </button>
                              <button
                                type="button"
                                disabled={processing}
                                onClick={() => { setRevRow(r); setRevNotes(""); }}
                                className="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-800 border border-amber-200 text-[11px] font-semibold hover:bg-amber-100 cursor-pointer"
                              >
                                Revisi
                              </button>
                              <button
                                type="button"
                                disabled={processing}
                                onClick={() => handleManagerReject(r.id)}
                                className="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-800 border border-rose-200 text-[11px] font-semibold hover:bg-rose-100 cursor-pointer"
                              >
                                Tolak
                              </button>
                            </div>
                          )}
                          {r.status === "REVISION_SALES" && (viewerRole === "SALES" || viewerRole === "ADMIN") && (
                            <button
                              type="button"
                              onClick={() => {
                                setResubmitRow(r);
                                setResubmitAmount(Number(r.incentive_amount || 0));
                                setResubmitNotes(r.notes || "");
                              }}
                              className="px-3 py-1 rounded-lg bg-[#00A8E8] text-white text-[11px] font-semibold hover:bg-sky-600 cursor-pointer"
                            >
                              Ajukan Ulang
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {batches.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-xs text-slate-500">
              Belum ada Batch Pengajuan Insentif.
            </div>
          ) : (
            batches.map((b) => {
              const batchItems = requests
                .filter((r) => r.batch_id === b.id)
                .map((r) => ({
                  so_number: r.so_number,
                  sales_name: r.sales?.name || "-",
                  customer_name: r.customer_name,
                  instansi: r.instansi,
                  jenis_transaksi: r.jenis_transaksi,
                  machine_type: r.machine_type,
                  unit_count: r.unit_count,
                  nilai_transaksi: Number(r.nilai_transaksi || 0),
                  incentive_amount: Number(r.incentive_amount || 0),
                }));
              return (
                <div key={b.id} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-sm font-extrabold text-[#0F1C2E]">{b.batch_number}</span>
                        <span className="text-xs text-slate-500">Periode {b.period_month}</span>
                      </div>
                      <div className="text-xs text-slate-600 mt-0.5">
                        {b.total_items} item closing • Total Insentif:{" "}
                        <strong className="text-emerald-800 tabular-nums">
                          Rp {Number(b.total_amount || 0).toLocaleString("id-ID")}
                        </strong>
                      </div>
                      <div className="mt-2">
                        <ApprovalStepper status={b.status} />
                      </div>
                      {b.revision_notes && (
                        <div className="mt-2 text-xs font-semibold text-rose-700">
                          Catatan Revisi: {b.revision_notes}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => generateIncentiveBatchExcel(b, batchItems)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 cursor-pointer"
                      >
                        <FileSpreadsheet className="w-3.5 h-3.5" /> Export Batch Excel
                      </button>
                      <button
                        type="button"
                        onClick={() => generateIncentiveBatchPdf(b, batchItems)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#0F1C2E] text-white text-xs font-semibold hover:bg-[#192F4D] cursor-pointer"
                      >
                        <FileText className="w-3.5 h-3.5" /> Export Batch PDF
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Modal Revisi Manager -> Sales */}
      {revRow && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4" onClick={() => setRevRow(null)}>
          <form onSubmit={handleManagerRevision} onClick={(e) => e.stopPropagation()} className="bg-white rounded-2xl max-w-md w-full p-5 space-y-4 shadow-2xl">
            <h2 className="text-sm font-bold text-[#0F1C2E]">Kembalikan untuk Revisi ({revRow.so_number})</h2>
            <textarea
              rows={3}
              required
              value={revNotes}
              onChange={(e) => setRevNotes(e.target.value)}
              placeholder="Tuliskan catatan perbaikan yang wajib dilengkapi Sales..."
              className="w-full px-3 py-2 rounded-xl border text-xs"
            />
            <div className="flex gap-2">
              <button type="submit" disabled={processing} className="flex-1 py-2 rounded-xl bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 cursor-pointer">
                Kirim Revisi ke Sales
              </button>
              <button type="button" onClick={() => setRevRow(null)} className="px-4 py-2 rounded-xl border text-xs cursor-pointer">Batal</button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Ajukan Ulang Sales */}
      {resubmitRow && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4" onClick={() => setResubmitRow(null)}>
          <form onSubmit={handleResubmit} onClick={(e) => e.stopPropagation()} className="bg-white rounded-2xl max-w-md w-full p-5 space-y-4 shadow-2xl">
            <h2 className="text-sm font-bold text-[#0F1C2E]">Ajukan Ulang Insentif ({resubmitRow.so_number})</h2>
            {resubmitRow.revision_notes && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800">
                <strong>Catatan Revisi:</strong> {resubmitRow.revision_notes}
              </div>
            )}
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Nominal Insentif (Rp)</label>
              <NumericInput min={0} value={resubmitAmount} onValueChange={setResubmitAmount} className="w-full px-3 py-2 rounded-xl border text-sm tabular-nums" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Catatan Perbaikan</label>
              <textarea rows={2} value={resubmitNotes} onChange={(e) => setResubmitNotes(e.target.value)} className="w-full px-3 py-2 rounded-xl border text-xs" />
            </div>
            <div className="flex gap-2">
              <button type="submit" disabled={processing} className="flex-1 py-2 rounded-xl bg-[#0F1C2E] text-white text-xs font-semibold cursor-pointer">
                Ajukan Ulang ke Manager
              </button>
              <button type="button" onClick={() => setResubmitRow(null)} className="px-4 py-2 rounded-xl border text-xs cursor-pointer">Batal</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
