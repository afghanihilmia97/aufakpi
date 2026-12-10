"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { CheckCircle2, ClipboardCheck, AlertTriangle, X, CalendarOff } from "lucide-react";
import { ApprovalStepper, getStage1ManagerLabel } from "@/components/sales/ApprovalStepper";

interface ApprovalLog {
  id: string;
  entity_type: string;
  entity_id: string;
  stage: string;
  action: string;
  notes: string | null;
  actor_name: string | null;
  actor_role: string | null;
  created_at: string;
}

interface SalesOrderItem {
  id: string;
  so_number: string;
  transaction_date: string;
  customer_name: string | null;
  instansi: string | null;
  category: string;
  unit_count: number;
  nilai_transaksi: number;
  so_approval_status: string;
  so_revision_notes?: string | null;
  sales?: { name: string; regional_id?: number } | null;
}

interface BatchItem {
  id: string;
  batch_number: string;
  period_month: string;
  total_items: number;
  total_amount: number;
  status: string;
  revision_notes?: string | null;
  created_by_name?: string | null;
  created_at: string;
}

interface LeaveItem {
  id: string;
  request_number?: string;
  employee_name: string;
  employee_role?: string | null;
  target_manager_role?: string | null;
  division: string | null;
  branch_name: string;
  regional?: string | null;
  leave_type: string;
  start_date: string;
  end_date: string;
  total_days: number;
  reason: string | null;
  approval_stage: string;
  revision_notes?: string | null;
}

function canRoleActOnStage(role: string, stageStatus: string): boolean {
  if (role === "ADMIN" && ["PENDING_MANAGER", "PENDING_REGIONAL", "PENDING_HRD"].includes(stageStatus)) {
    return true;
  }
  if (stageStatus === "PENDING_MANAGER" && role.startsWith("MANAGER_")) return true;
  if (stageStatus === "PENDING_REGIONAL" && (role === "REGIONAL_1" || role === "REGIONAL_2")) return true;
  if (stageStatus === "PENDING_HRD" && role === "HRD") return true;
  return false;
}

export default function ApprovalCenterPage() {
  const [viewerRole, setViewerRole] = useState("");
  const [salesOrders, setSalesOrders] = useState<SalesOrderItem[]>([]);
  const [batches, setBatches] = useState<BatchItem[]>([]);
  const [leaves, setLeaves] = useState<LeaveItem[]>([]);
  const [logs, setLogs] = useState<ApprovalLog[]>([]);
  const [migrationRequired, setMigrationRequired] = useState(false);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<"SALES_ORDER" | "INCENTIVE_BATCH" | "LEAVE_REQUEST">("SALES_ORDER");
  const [onlyMyQueue, setOnlyMyQueue] = useState(true);
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [revTarget, setRevTarget] = useState<{ entity_type: string; entity_id: string; label: string } | null>(null);
  const [revNotes, setRevNotes] = useState("");

  const loadQueue = useCallback(async () => {
    setLoading(true);
    setErrorMsg("");
    try {
      const res = await fetch("/api/approvals");
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error || "Gagal memuat antrean approval.");
      } else {
        setViewerRole(json.viewer?.role || "");
        setSalesOrders(json.salesOrders || []);
        setBatches(json.incentiveBatches || []);
        setLeaves(json.leaveRequests || []);
        setLogs(json.logs || []);
        setMigrationRequired(Boolean(json.migrationRequired));
      }
    } catch {
      setErrorMsg("Koneksi terganggu saat memuat antrean approval.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadQueue();
  }, [loadQueue]);

  async function processAction(entity_type: string, entity_id: string, action: "APPROVE" | "REVISION", notes?: string) {
    setProcessingId(entity_id);
    setStatusMsg("");
    setErrorMsg("");
    try {
      const res = await fetch("/api/approvals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entity_type, entity_id, action, notes }),
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error || "Gagal memproses persetujuan.");
      } else {
        setStatusMsg(
          action === "APPROVE"
            ? `Berhasil disetujui! Status kini: ${String(json.status || "").replace(/_/g, " ")}.`
            : "Dokumen dikembalikan dengan catatan revisi."
        );
        setRevTarget(null);
        setRevNotes("");
        loadQueue();
      }
    } finally {
      setProcessingId(null);
    }
  }

  const mySoCount = salesOrders.filter((x) => canRoleActOnStage(viewerRole, x.so_approval_status)).length;
  const myBatchCount = batches.filter((x) => canRoleActOnStage(viewerRole, x.status)).length;
  const myLeaveCount = leaves.filter((x) => canRoleActOnStage(viewerRole, x.approval_stage)).length;

  const shownSo = onlyMyQueue ? salesOrders.filter((x) => canRoleActOnStage(viewerRole, x.so_approval_status)) : salesOrders;
  const shownBatches = onlyMyQueue ? batches.filter((x) => canRoleActOnStage(viewerRole, x.status)) : batches;
  const shownLeaves = onlyMyQueue ? leaves.filter((x) => canRoleActOnStage(viewerRole, x.approval_stage)) : leaves;

  const getLogsFor = (id: string) => logs.filter((l) => l.entity_id === id);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#0F1C2E] flex items-center gap-2">
            <ClipboardCheck className="w-6 h-6 text-[#00A8E8]" aria-hidden="true" /> Antrean Approval Berjenjang (3 Tahap)
          </h1>
          <p className="text-sm text-slate-600">
            Alur persetujuan terpadu:{" "}
            <strong>{tab === "LEAVE_REQUEST" ? "Tahap 1 Manager Divisi" : "Tahap 1 Sales Manager"}</strong> &gt;{" "}
            <strong>Tahap 2 Regional Head</strong> &gt; <strong>Tahap 3 HRD</strong>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/cuti"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#00A8E8] text-white text-xs font-semibold hover:bg-sky-600"
          >
            <CalendarOff className="w-3.5 h-3.5" /> Antrean Cuti Terpusat (/cuti)
          </Link>
          <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-[#0F1C2E] cursor-pointer">
            <input
              type="checkbox"
              checked={onlyMyQueue}
              onChange={(e) => setOnlyMyQueue(e.target.checked)}
              className="w-4 h-4 accent-[#00A8E8] cursor-pointer"
            />
            Hanya Antrean Tahap Saya
          </label>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: "SALES_ORDER", label: "Sales Order", pending: mySoCount },
          { id: "INCENTIVE_BATCH", label: "Batch Insentif", pending: myBatchCount },
          { id: "LEAVE_REQUEST", label: "Pengajuan Cuti", pending: myLeaveCount },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id as typeof tab)}
            className={`px-4 py-2 rounded-xl text-xs font-bold border transition cursor-pointer inline-flex items-center gap-2 ${
              tab === t.id
                ? "bg-[#0F1C2E] text-white border-[#0F1C2E]"
                : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
            }`}
          >
            <span>{t.label}</span>
            <span className={`px-1.5 py-0.5 rounded-full text-[10px] ${tab === t.id ? "bg-[#00A8E8] text-white" : "bg-amber-100 text-amber-900"}`}>
              {t.pending}
            </span>
          </button>
        ))}
      </div>

      {migrationRequired && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-900 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <span>Jalankan SQL migrasi terbaru di Supabase agar tabel <code>sales_approval_logs</code> &amp; kolom approval aktif penuh.</span>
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

      {loading ? (
        <div className="bg-white rounded-2xl border p-8 text-center text-xs text-slate-500">Memuat antrean approval...</div>
      ) : (
        <div className="space-y-3">
          {tab === "SALES_ORDER" &&
            (shownSo.length === 0 ? (
              <div className="bg-white rounded-2xl border p-8 text-center text-xs text-slate-500">
                Tidak ada Sales Order pada filter ini.
              </div>
            ) : (
              shownSo.map((so) => {
                const actionable = canRoleActOnStage(viewerRole, so.so_approval_status);
                const itemLogs = getLogsFor(so.id);
                return (
                  <div key={so.id} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-sm font-extrabold text-[#0F1C2E]">{so.so_number}</span>
                          <span className="text-xs text-slate-500">{so.transaction_date}</span>
                        </div>
                        <div className="text-xs text-slate-700">
                          <strong>{so.customer_name || "-"}</strong> ({so.instansi || "-"}) • Sales: <strong>{so.sales?.name || "-"}</strong> • {so.unit_count} unit •{" "}
                          <strong className="text-emerald-800">Rp {Number(so.nilai_transaksi || 0).toLocaleString("id-ID")}</strong>
                        </div>
                        <div className="pt-1">
                          <ApprovalStepper status={so.so_approval_status} />
                        </div>
                      </div>
                      {actionable && (
                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={processingId === so.id}
                            onClick={() => processAction("SALES_ORDER", so.id, "APPROVE")}
                            className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                          </button>
                          <button
                            type="button"
                            disabled={processingId === so.id}
                            onClick={() => setRevTarget({ entity_type: "SALES_ORDER", entity_id: so.id, label: so.so_number })}
                            className="px-3.5 py-2 rounded-xl bg-rose-50 text-rose-800 border border-rose-200 text-xs font-semibold hover:bg-rose-100 cursor-pointer"
                          >
                            Revisi
                          </button>
                        </div>
                      )}
                    </div>
                    {itemLogs.length > 0 && (
                      <div className="pt-2 border-t border-slate-100 text-[11px] text-slate-600 space-y-1">
                        {itemLogs.map((l) => (
                          <div key={l.id}>
                            <strong className="text-[#0F1C2E]">{l.stage}</strong> ({l.action}) oleh {l.actor_name} — {l.notes || "-"}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })
            ))}

          {tab === "INCENTIVE_BATCH" &&
            (shownBatches.length === 0 ? (
              <div className="bg-white rounded-2xl border p-8 text-center text-xs text-slate-500">
                Tidak ada Batch Insentif pada filter ini.
              </div>
            ) : (
              shownBatches.map((b) => {
                const actionable = canRoleActOnStage(viewerRole, b.status);
                const itemLogs = getLogsFor(b.id);
                return (
                  <div key={b.id} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-sm font-extrabold text-[#0F1C2E]">{b.batch_number}</span>
                          <span className="text-xs text-slate-500">Periode {b.period_month}</span>
                        </div>
                        <div className="text-xs text-slate-700">
                          {b.total_items} item closing • Total Insentif:{" "}
                          <strong className="text-emerald-800">Rp {Number(b.total_amount || 0).toLocaleString("id-ID")}</strong>
                          {b.created_by_name ? ` • Dibuat oleh ${b.created_by_name}` : ""}
                        </div>
                        <div className="pt-1">
                          <ApprovalStepper status={b.status} />
                        </div>
                      </div>
                      {actionable && (
                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={processingId === b.id}
                            onClick={() => processAction("INCENTIVE_BATCH", b.id, "APPROVE")}
                            className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                          </button>
                          <button
                            type="button"
                            disabled={processingId === b.id}
                            onClick={() => setRevTarget({ entity_type: "INCENTIVE_BATCH", entity_id: b.id, label: b.batch_number })}
                            className="px-3.5 py-2 rounded-xl bg-rose-50 text-rose-800 border border-rose-200 text-xs font-semibold hover:bg-rose-100 cursor-pointer"
                          >
                            Revisi
                          </button>
                        </div>
                      )}
                    </div>
                    {itemLogs.length > 0 && (
                      <div className="pt-2 border-t border-slate-100 text-[11px] text-slate-600 space-y-1">
                        {itemLogs.map((l) => (
                          <div key={l.id}>
                            <strong className="text-[#0F1C2E]">{l.stage}</strong> ({l.action}) oleh {l.actor_name} — {l.notes || "-"}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })
            ))}

          {tab === "LEAVE_REQUEST" &&
            (shownLeaves.length === 0 ? (
              <div className="bg-white rounded-2xl border p-8 text-center text-xs text-slate-500">
                Tidak ada Pengajuan Cuti pada filter ini.
              </div>
            ) : (
              shownLeaves.map((lv) => {
                const actionable = canRoleActOnStage(viewerRole, lv.approval_stage);
                const itemLogs = getLogsFor(lv.id);
                return (
                  <div key={lv.id} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="text-sm font-bold text-[#0F1C2E] flex flex-wrap items-center gap-2">
                          {lv.request_number && <span className="font-mono text-xs text-[#00A8E8]">{lv.request_number}</span>}
                          <span>{lv.employee_name}</span>
                          <span className="text-xs font-normal text-slate-500">
                            ({lv.division || "-"} • {lv.branch_name}{lv.regional ? ` • ${lv.regional}` : ""})
                          </span>
                        </div>
                        <div className="text-xs text-slate-700">
                          {lv.leave_type} • {lv.start_date} s/d {lv.end_date} ({lv.total_days} hari)
                          {lv.reason ? ` — ${lv.reason}` : ""}
                        </div>
                        <div className="pt-1">
                          <ApprovalStepper
                            status={lv.approval_stage}
                            stage1Label={getStage1ManagerLabel({
                              targetManagerRole: lv.target_manager_role,
                              requesterRole: lv.employee_role,
                              division: lv.division,
                            })}
                          />
                        </div>
                      </div>
                      {actionable && (
                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={processingId === lv.id}
                            onClick={() => processAction("LEAVE_REQUEST", lv.id, "APPROVE")}
                            className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                          </button>
                          <button
                            type="button"
                            disabled={processingId === lv.id}
                            onClick={() => setRevTarget({ entity_type: "LEAVE_REQUEST", entity_id: lv.id, label: lv.employee_name })}
                            className="px-3.5 py-2 rounded-xl bg-rose-50 text-rose-800 border border-rose-200 text-xs font-semibold hover:bg-rose-100 cursor-pointer"
                          >
                            Revisi / Tolak
                          </button>
                        </div>
                      )}
                    </div>
                    {itemLogs.length > 0 && (
                      <div className="pt-2 border-t border-slate-100 text-[11px] text-slate-600 space-y-1">
                        {itemLogs.map((l) => (
                          <div key={l.id}>
                            <strong className="text-[#0F1C2E]">{l.stage}</strong> ({l.action}) oleh {l.actor_name} — {l.notes || "-"}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })
            ))}
        </div>
      )}

      {/* Modal Revisi */}
      {revTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4" onClick={() => setRevTarget(null)}>
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => {
              e.preventDefault();
              processAction(revTarget.entity_type, revTarget.entity_id, "REVISION", revNotes);
            }}
            className="bg-white rounded-2xl max-w-md w-full p-5 space-y-4 shadow-2xl"
          >
            <h2 className="text-sm font-bold text-[#0F1C2E]">Catatan Revisi ({revTarget.label})</h2>
            <textarea
              rows={3}
              required
              value={revNotes}
              onChange={(e) => setRevNotes(e.target.value)}
              placeholder="Tuliskan alasan revisi / perbaikan yang diperlukan..."
              className="w-full px-3 py-2 rounded-xl border text-xs"
            />
            <div className="flex gap-2">
              <button type="submit" disabled={Boolean(processingId)} className="flex-1 py-2 rounded-xl bg-rose-600 text-white text-xs font-semibold cursor-pointer">
                Kirim Revisi
              </button>
              <button type="button" onClick={() => setRevTarget(null)} className="px-4 py-2 rounded-xl border text-xs cursor-pointer">Batal</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
