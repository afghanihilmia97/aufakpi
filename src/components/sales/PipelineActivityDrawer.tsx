"use client";

import React, { useEffect, useState } from "react";
import { X, Plus, Clock, Calendar, CheckCircle2, AlertTriangle } from "lucide-react";
import type { SalesPipeline } from "@/types/database";

interface ActivityRow {
  id: string;
  activity_date: string;
  activity_type: string;
  notes: string;
  blocking_reason: string | null;
  next_followup_date: string | null;
  readiness_score: number;
}

const READINESS_CRITERIA = [
  { key: "kebutuhan_jelas", label: "Kebutuhan Jelas (+20)" },
  { key: "budget_cocok", label: "Budget / Harga Cocok (+20)" },
  { key: "sudah_penawaran", label: "Sudah Kirim Penawaran (+20)" },
  { key: "responsif_visit", label: "Responsif / Sudah Visit (+20)" },
  { key: "target_bulan_ini", label: "Target Closing Bulan Ini (+20)" },
] as const;

export function getReadinessBadge(score?: number | null) {
  const s = Number(score || 0);
  if (s >= 70) return { label: `${s}% Hot`, cls: "bg-emerald-100 text-emerald-900 border-emerald-200" };
  if (s >= 40) return { label: `${s}% Warm`, cls: "bg-amber-100 text-amber-900 border-amber-200" };
  return { label: `${s}% Cold`, cls: "bg-slate-100 text-slate-700 border-slate-200" };
}

export function PipelineActivityDrawer({
  lead,
  canEdit,
  onClose,
  onUpdated,
}: {
  lead: SalesPipeline | null;
  canEdit: boolean;
  onClose: () => void;
  onUpdated: () => void;
}) {
  const [activities, setActivities] = useState<ActivityRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [migrationRequired, setMigrationRequired] = useState(false);

  const [activityType, setActivityType] = useState<"Call" | "WhatsApp" | "Visit" | "Penawaran" | "Demo">("Call");
  const [notes, setNotes] = useState("");
  const [blockingReason, setBlockingReason] = useState("");
  const [nextFollowupDate, setNextFollowupDate] = useState("");
  const [targetMonth, setTargetMonth] = useState("");
  const [checklist, setChecklist] = useState({
    kebutuhan_jelas: false,
    budget_cocok: false,
    sudah_penawaran: false,
    responsif_visit: false,
    target_bulan_ini: false,
  });

  useEffect(() => {
    if (!lead) return;
    setBlockingReason(lead.blocking_reason || "");
    setNextFollowupDate(lead.next_followup_date || "");
    setTargetMonth(lead.target_closing_month || new Date().toISOString().slice(0, 7));
    setErrorMsg("");
    setLoading(true);
    fetch(`/api/pipeline/activities?pipelineId=${encodeURIComponent(lead.id)}`)
      .then((r) => r.json())
      .then((j) => {
        setActivities(j.data || []);
        setMigrationRequired(Boolean(j.migrationRequired));
      })
      .catch(() => setErrorMsg("Gagal memuat riwayat aktivitas."))
      .finally(() => setLoading(false));
  }, [lead]);

  if (!lead) return null;

  const computedScore =
    Object.values(checklist).filter(Boolean).length * 20;
  const badge = getReadinessBadge(computedScore);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!lead) return;
    setSaving(true);
    setErrorMsg("");
    try {
      const res = await fetch("/api/pipeline/activities", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          pipeline_id: lead.id,
          activity_type: activityType,
          notes,
          blocking_reason: blockingReason || null,
          next_followup_date: nextFollowupDate || null,
          target_closing_month: targetMonth || null,
          readiness_checklist: checklist,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error || "Gagal menyimpan aktivitas.");
      } else {
        setNotes("");
        setActivities((prev) => [json.data, ...prev]);
        onUpdated();
      }
    } catch {
      setErrorMsg("Kesalahan jaringan saat menyimpan aktivitas.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex justify-end" onClick={onClose}>
      <div
        className="bg-white w-full max-w-xl h-full overflow-y-auto shadow-2xl flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="bg-[#0F1C2E] text-white p-5 flex items-start justify-between gap-3 sticky top-0 z-10">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-widest text-[#00A8E8]">
              Riwayat Activity &amp; Progres Leads
            </p>
            <h2 className="text-base font-bold mt-0.5">{lead.nama}</h2>
            <p className="text-xs text-slate-300">
              {lead.instansi} • {lead.no_wha} • {lead.database_type || "INBOUND"} ({lead.acquisition_type || "ORGANIC"})
            </p>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-white/10 cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-5 flex-1">
          {migrationRequired && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
              <span>Tabel <code>sales_lead_activities</code> belum dibuat di Supabase. Jalankan SQL migrasi terlebih dahulu.</span>
            </div>
          )}

          {errorMsg && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-800">
              {errorMsg}
            </div>
          )}

          {/* Form Tambah Activity */}
          {canEdit && (
            <form onSubmit={handleSave} className="rounded-2xl border border-slate-200 bg-[#F5F7FA] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold text-[#0F1C2E] flex items-center gap-1.5">
                  <Plus className="w-3.5 h-3.5 text-[#00A8E8]" /> Tambah Activity Follow-Up
                </h3>
                <span className={`px-2 py-0.5 rounded-full border text-[11px] font-bold ${badge.cls}`}>
                  Readiness: {badge.label}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Jenis Aktivitas</label>
                  <select
                    value={activityType}
                    onChange={(e) => setActivityType(e.target.value as typeof activityType)}
                    className="w-full px-2.5 py-2 rounded-xl border bg-white text-xs cursor-pointer"
                  >
                    <option value="Call">Call</option>
                    <option value="WhatsApp">WhatsApp</option>
                    <option value="Visit">Visit</option>
                    <option value="Penawaran">Penawaran</option>
                    <option value="Demo">Demo</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Jadwal FU Berikutnya</label>
                  <input
                    type="date"
                    value={nextFollowupDate}
                    onChange={(e) => setNextFollowupDate(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-xl border bg-white text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Target Bulan Closing</label>
                  <input
                    type="month"
                    value={targetMonth}
                    onChange={(e) => setTargetMonth(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-xl border bg-white text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Catatan Hasil Follow-Up *</label>
                <textarea
                  rows={2}
                  required
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Ringkasan hasil telpon/WA/visit dengan prospek..."
                  className="w-full px-3 py-2 rounded-xl border bg-white text-xs"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Alasan Belum Closing (Blocking Reason)</label>
                <input
                  type="text"
                  value={blockingReason}
                  onChange={(e) => setBlockingReason(e.target.value)}
                  placeholder="Contoh: Menunggu persetujuan direktur / masih bandingkan harga"
                  className="w-full px-3 py-2 rounded-xl border bg-white text-xs"
                />
              </div>

              <div className="rounded-xl bg-white border border-slate-200 p-3 space-y-2">
                <div className="text-[11px] font-bold text-[#0F1C2E]">Checklist Readiness Score (5 x 20 poin)</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {READINESS_CRITERIA.map((c) => (
                    <label key={c.key} className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={checklist[c.key]}
                        onChange={(e) => setChecklist((prev) => ({ ...prev, [c.key]: e.target.checked }))}
                        className="w-4 h-4 accent-[#00A8E8] cursor-pointer"
                      />
                      <span>{c.label}</span>
                    </label>
                  ))}
                </div>
              </div>

              <button
                type="submit"
                disabled={saving}
                className="w-full py-2.5 rounded-xl bg-[#0F1C2E] text-white text-xs font-semibold hover:bg-[#192F4D] disabled:opacity-50 cursor-pointer"
              >
                {saving ? "Menyimpan..." : "Simpan Activity & Update Readiness Score"}
              </button>
            </form>
          )}

          {/* Timeline */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-bold text-[#0F1C2E] flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-[#00A8E8]" /> Timeline Follow-Up ({activities.length})
            </h3>
            {loading ? (
              <div className="p-4 text-xs text-slate-500 text-center">Memuat timeline...</div>
            ) : activities.length === 0 ? (
              <div className="p-5 rounded-xl border border-dashed text-xs text-slate-500 text-center">
                Belum ada riwayat aktivitas untuk prospek ini.
              </div>
            ) : (
              <div className="space-y-2.5">
                {activities.map((a) => {
                  const ab = getReadinessBadge(a.readiness_score);
                  return (
                    <div key={a.id} className="rounded-xl border border-slate-200 p-3.5 bg-white space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0F1C2E]">
                          <CheckCircle2 className="w-3.5 h-3.5 text-[#00A8E8]" />
                          {a.activity_type}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${ab.cls}`}>
                            {ab.label}
                          </span>
                          <span className="text-[10px] text-slate-500 tabular-nums">
                            {String(a.activity_date || "").slice(0, 16).replace("T", " ")}
                          </span>
                        </div>
                      </div>
                      <p className="text-xs text-slate-700 leading-relaxed">{a.notes}</p>
                      {(a.blocking_reason || a.next_followup_date) && (
                        <div className="flex flex-wrap gap-3 pt-1 text-[11px] text-slate-600 border-t border-slate-100">
                          {a.blocking_reason && (
                            <span className="text-rose-700 font-medium">Alasan belum closing: {a.blocking_reason}</span>
                          )}
                          {a.next_followup_date && (
                            <span className="inline-flex items-center gap-1 text-sky-800 font-semibold">
                              <Calendar className="w-3 h-3" /> Next FU: {a.next_followup_date}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
