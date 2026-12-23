"use client";

import { uploadFileDirectToSupabase } from "@/lib/client-upload";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  MapPin,
  CheckCircle2,
  X,
  Navigation,
  ExternalLink,
  Calendar,
  Clock,
  Briefcase,
  UserCheck,
  AlertTriangle,
  Upload,
  Pencil,
  Trash2,
  Send,
  Link2,
  Image as ImageIcon,
} from "lucide-react";
import { invalidateCache } from "@/lib/client-cache";

type VisitType = "VISIT" | "CANVASING";
type VisitStatus = "TERJADWAL" | "SELESAI" | "BATAL";
type QuickTab = "ALL" | "MANAGER" | "MANDIRI" | "TERJADWAL" | "SELESAI";

const VISIT_OUTCOMES = [
  "Minta Penawaran",
  "Butuh Demo Mesin",
  "Negosiasi",
  "Closing / Deal",
  "Belum Minat",
] as const;

type VisitOutcome = (typeof VISIT_OUTCOMES)[number];

interface VisitItem {
  id: string;
  sales_id: string;
  visit_date: string;
  visit_time: string;
  visit_type: VisitType;
  customer_name: string;
  instansi: string;
  phone?: string | null;
  location: string;
  tujuan_visit?: string | null;
  status: VisitStatus;
  notes?: string | null;
  proof_url?: string | null;
  checkin_lat?: number | null;
  checkin_lng?: number | null;
  checkin_at?: string | null;
  outcome?: VisitOutcome | null;
  follow_up_date?: string | null;
  pipeline_id?: string | null;
  assigned_by_name?: string | null;
  assigned_by_role?: string | null;
  sales?: { id: string; name: string; sales_code: string; regional_id: number } | null;
}

interface SalesOption {
  id: string;
  name: string;
  sales_code: string;
  regional_id: number;
}

interface PipelineOption {
  id: string;
  sales_id: string;
  nama: string;
  instansi: string;
  no_wha: string;
  tanggal_masuk: string;
}

interface ViewerInfo {
  role: string;
  sales_id: string | null;
  full_name: string;
}

function getTodayWib(): string {
  const wib = new Date(Date.now() + 7 * 60 * 60 * 1000);
  return wib.toISOString().slice(0, 10);
}

function formatCheckinTime(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
}

function isManagerTask(v: VisitItem): boolean {
  return v.assigned_by_role === "MANAGER_SALES" || v.assigned_by_role === "ADMIN";
}

export default function ScheduleTugasVisitPage() {
  const [items, setItems] = useState<VisitItem[]>([]);
  const [salesList, setSalesList] = useState<SalesOption[]>([]);
  const [pipelineList, setPipelineList] = useState<PipelineOption[]>([]);
  const [viewer, setViewer] = useState<ViewerInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [statusMsg, setStatusMsg] = useState("");

  const [quickTab, setQuickTab] = useState<QuickTab>("ALL");
  const [filterSalesId, setFilterSalesId] = useState("ALL");
  const [search, setSearch] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const todayStr = useMemo(() => getTodayWib(), []);

  const emptyForm = useMemo(
    () => ({
      sales_id: "",
      visit_date: todayStr,
      visit_time: "09:00",
      visit_type: "VISIT" as VisitType,
      customer_name: "",
      instansi: "",
      phone: "",
      location: "",
      tujuan_visit: "",
      pipeline_id: "",
      notes: "",
    }),
    [todayStr]
  );
  const [form, setForm] = useState(emptyForm);

  // Modal Check-In GPS & Selesaikan Visit
  const [checkinTarget, setCheckinTarget] = useState<VisitItem | null>(null);
  const [checkinGps, setCheckinGps] = useState<{ lat: number; lng: number } | null>(null);
  const [checkinGpsStatus, setCheckinGpsStatus] = useState<"idle" | "loading" | "ok" | "denied">("idle");
  const [checkinOutcome, setCheckinOutcome] = useState<"" | VisitOutcome>("Minta Penawaran");
  const [checkinNotes, setCheckinNotes] = useState("");
  const [checkinFollowUp, setCheckinFollowUp] = useState("");
  const [checkinProofUrl, setCheckinProofUrl] = useState("");
  const [uploadingProof, setUploadingProof] = useState(false);
  const [completing, setCompleting] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg("");
    try {
      const qs = new URLSearchParams();
      if (filterSalesId !== "ALL") qs.set("salesId", filterSalesId);
      const qSuffix = qs.toString() ? `?${qs.toString()}` : "";

      const [vRes, sRes, pRes] = await Promise.all([
        fetch(`/api/visit-canvasing${qSuffix}`, { cache: "no-store" }),
        fetch("/api/sales", { cache: "no-store" }),
        fetch(`/api/pipeline${qSuffix}`, { cache: "no-store" }),
      ]);
      const [vJson, sJson, pJson] = await Promise.all([vRes.json(), sRes.json(), pRes.json()]);
      if (!vRes.ok) throw new Error(vJson.error || "Gagal memuat jadwal visit.");

      const loadedSales: SalesOption[] = sJson.data || [];
      setItems(vJson.data || []);
      if (vJson.viewer) setViewer(vJson.viewer);
      setSalesList(loadedSales);
      setPipelineList(pRes.ok ? pJson.data || [] : []);
      if (!form.sales_id && loadedSales[0]?.id) {
        setForm((prev) => ({ ...prev, sales_id: loadedSales[0].id }));
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Terjadi kesalahan memuat data.");
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterSalesId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const isManagerOrAdmin = viewer?.role === "MANAGER_SALES" || viewer?.role === "ADMIN";
  const canCreateOrEdit = viewer?.role === "SALES" || isManagerOrAdmin;

  const availablePipelines = useMemo(() => {
    if (isManagerOrAdmin && form.sales_id) {
      const matched = pipelineList.filter((p) => p.sales_id === form.sales_id);
      return matched.length > 0 ? matched : pipelineList;
    }
    return pipelineList;
  }, [pipelineList, isManagerOrAdmin, form.sales_id]);

  function handleSelectPipeline(pid: string) {
    const p = pipelineList.find((x) => x.id === pid);
    if (!p) {
      setForm((prev) => ({ ...prev, pipeline_id: "" }));
      return;
    }
    setForm((prev) => ({
      ...prev,
      pipeline_id: p.id,
      customer_name: p.nama || prev.customer_name,
      instansi: p.instansi || prev.instansi,
      phone: p.no_wha || prev.phone,
    }));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setErrorMsg("");
    setStatusMsg("");
    try {
      const url = editingId ? `/api/visit-canvasing/${editingId}` : "/api/visit-canvasing";
      const method = editingId ? "PATCH" : "POST";
      const bodyPayload = {
        ...form,
        instansi: form.instansi.trim() || "Pribadi",
        sales_id: isManagerOrAdmin ? form.sales_id : undefined,
      };
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(bodyPayload),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal menyimpan jadwal visit.");

      invalidateCache("visits:");
      setEditingId(null);
      setForm({ ...emptyForm, sales_id: form.sales_id });
      setStatusMsg(
        editingId
          ? "Jadwal visit berhasil diperbarui."
          : isManagerOrAdmin
            ? "Tugas visit berhasil dibuat & notifikasi lonceng telah dikirim ke Sales terkait."
            : "Jadwal visit mandiri berhasil disimpan."
      );
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Gagal menyimpan jadwal.");
    } finally {
      setSaving(false);
    }
  }

  function startEdit(v: VisitItem) {
    setEditingId(v.id);
    setForm({
      sales_id: v.sales_id,
      visit_date: v.visit_date,
      visit_time: (v.visit_time || "09:00").slice(0, 5),
      visit_type: v.visit_type,
      customer_name: v.customer_name,
      instansi: v.instansi,
      phone: v.phone || "",
      location: v.location,
      tujuan_visit: v.tujuan_visit || "",
      pipeline_id: v.pipeline_id || "",
      notes: v.notes || "",
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function handleCancelVisit(v: VisitItem) {
    if (!window.confirm(`Batalkan jadwal visit ke "${v.customer_name}" (${v.instansi})?`)) return;
    setErrorMsg("");
    try {
      const res = await fetch(`/api/visit-canvasing/${v.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "BATAL" }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal membatalkan jadwal.");
      setStatusMsg(`Jadwal visit ke ${v.customer_name} dibatalkan.`);
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Gagal membatalkan.");
    }
  }

  async function handleDelete(v: VisitItem) {
    if (!window.confirm(`Hapus permanen jadwal visit "${v.customer_name}"?`)) return;
    setErrorMsg("");
    try {
      const res = await fetch(`/api/visit-canvasing/${v.id}`, { method: "DELETE" });
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        throw new Error(json.error || "Gagal menghapus jadwal.");
      }
      setStatusMsg("Jadwal visit berhasil dihapus.");
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Gagal menghapus.");
    }
  }

  function openCheckinModal(v: VisitItem) {
    setCheckinTarget(v);
    setCheckinOutcome(v.outcome || "Minta Penawaran");
    setCheckinNotes(v.notes || "");
    setCheckinFollowUp(v.follow_up_date || "");
    setCheckinProofUrl(v.proof_url || "");
    setCheckinGps(null);

    if (typeof navigator !== "undefined" && navigator.geolocation) {
      setCheckinGpsStatus("loading");
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          setCheckinGps({ lat: pos.coords.latitude, lng: pos.coords.longitude });
          setCheckinGpsStatus("ok");
        },
        () => {
          setCheckinGps(null);
          setCheckinGpsStatus("denied");
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 }
      );
    } else {
      setCheckinGpsStatus("denied");
    }
  }

  async function handleProofUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingProof(true);
    try {
      const url = await uploadFileDirectToSupabase(file, "transaction-proofs", "visit-canvasing");
      setCheckinProofUrl(url);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Gagal mengunggah foto bukti visit.");
    } finally {
      setUploadingProof(false);
    }
  }

  async function handleConfirmCheckin(e: React.FormEvent) {
    e.preventDefault();
    if (!checkinTarget) return;
    setCompleting(true);
    setErrorMsg("");
    setStatusMsg("");
    try {
      const res = await fetch(`/api/visit-canvasing/${checkinTarget.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: "SELESAI",
          checkin_at: new Date().toISOString(),
          checkin_lat: checkinGps?.lat ?? null,
          checkin_lng: checkinGps?.lng ?? null,
          outcome: checkinOutcome || null,
          notes: checkinNotes.trim() || null,
          follow_up_date: checkinFollowUp || null,
          proof_url: checkinProofUrl || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal menyelesaikan visit.");

      setCheckinTarget(null);
      setStatusMsg(
        checkinTarget.pipeline_id
          ? `Visit ke ${checkinTarget.customer_name} selesai & otomatis tercatat ke Riwayat Activity Pipeline.`
          : `Visit ke ${checkinTarget.customer_name} berhasil diselesaikan.`
      );
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Gagal menyelesaikan visit.");
    } finally {
      setCompleting(false);
    }
  }

  const tabCounts = useMemo(() => {
    const manager = items.filter((v) => isManagerTask(v)).length;
    const mandiri = items.length - manager;
    const terjadwal = items.filter((v) => v.status === "TERJADWAL").length;
    const selesai = items.filter((v) => v.status === "SELESAI").length;
    return { all: items.length, manager, mandiri, terjadwal, selesai };
  }, [items]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((v) => {
      if (quickTab === "MANAGER" && !isManagerTask(v)) return false;
      if (quickTab === "MANDIRI" && isManagerTask(v)) return false;
      if (quickTab === "TERJADWAL" && v.status !== "TERJADWAL") return false;
      if (quickTab === "SELESAI" && v.status !== "SELESAI") return false;
      if (q) {
        const match =
          (v.customer_name || "").toLowerCase().includes(q) ||
          (v.instansi || "").toLowerCase().includes(q) ||
          (v.location || "").toLowerCase().includes(q) ||
          (v.tujuan_visit || "").toLowerCase().includes(q) ||
          (v.notes || "").toLowerCase().includes(q) ||
          (v.sales?.name || "").toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [items, quickTab, search]);

  // Pengelompokan rapi: Hari Ini & Terlewat, Mendatang, Riwayat / Selesai
  const grouped = useMemo(() => {
    const todayAndOverdue: VisitItem[] = [];
    const upcoming: VisitItem[] = [];
    const history: VisitItem[] = [];

    for (const v of filtered) {
      if (v.status === "SELESAI" || v.status === "BATAL") {
        history.push(v);
      } else if (v.visit_date <= todayStr) {
        todayAndOverdue.push(v);
      } else {
        upcoming.push(v);
      }
    }

    todayAndOverdue.sort((a, b) => `${a.visit_date} ${a.visit_time}`.localeCompare(`${b.visit_date} ${b.visit_time}`));
    upcoming.sort((a, b) => `${a.visit_date} ${a.visit_time}`.localeCompare(`${b.visit_date} ${b.visit_time}`));
    history.sort((a, b) => `${b.visit_date} ${b.visit_time}`.localeCompare(`${a.visit_date} ${a.visit_time}`));

    return { todayAndOverdue, upcoming, history };
  }, [filtered, todayStr]);

  function renderVisitCard(v: VisitItem) {
    const overdue = v.status === "TERJADWAL" && v.visit_date < todayStr;
    const fromManager = isManagerTask(v);

    return (
      <div
        key={v.id}
        className={`rounded-2xl border p-4 bg-white shadow-sm transition space-y-3 ${
          overdue
            ? "border-rose-300 bg-rose-50/30"
            : fromManager
              ? "border-sky-200"
              : "border-slate-200"
        }`}
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="space-y-1 min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              {overdue ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-rose-100 text-rose-800 border border-rose-200">
                  <AlertTriangle className="w-3 h-3" />
                  TERLEWAT / OVERDUE
                </span>
              ) : v.status === "TERJADWAL" ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-sky-100 text-sky-900 border border-sky-200">
                  <Calendar className="w-3 h-3" />
                  TERJADWAL
                </span>
              ) : v.status === "SELESAI" ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                  <CheckCircle2 className="w-3 h-3" />
                  SELESAI
                </span>
              ) : (
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-600 border border-slate-200">
                  DIBATALKAN
                </span>
              )}

              {fromManager ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#0F1C2E] text-white">
                  <Briefcase className="w-3 h-3 text-[#00A8E8]" />
                  Tugas Manager{v.assigned_by_name ? ` (${v.assigned_by_name})` : ""}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-700">
                  <UserCheck className="w-3 h-3" />
                  Jadwal Mandiri
                </span>
              )}

              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-100">
                {v.visit_type}
              </span>

              {v.pipeline_id && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                  <Link2 className="w-3 h-3" /> Terhubung Pipeline
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-baseline gap-2 pt-0.5">
              <h3 className="text-sm font-bold text-[#0F1C2E]">{v.customer_name}</h3>
              <span className="text-xs font-semibold text-slate-500">• {v.instansi}</span>
              {v.sales?.name && (
                <span className="text-xs font-bold text-[#00A8E8]">Sales: {v.sales.name}</span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1 font-semibold text-[#0F1C2E]">
                <Calendar className="w-3.5 h-3.5 text-slate-400" />
                {v.visit_date}
              </span>
              <span className="inline-flex items-center gap-1 font-mono">
                <Clock className="w-3.5 h-3.5 text-slate-400" />
                {(v.visit_time || "09:00").slice(0, 5)} WIB
              </span>
              <span className="inline-flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                {v.location}
              </span>
            </div>

            {v.tujuan_visit && (
              <p className="text-xs text-slate-700">
                <strong className="text-[#0F1C2E]">Tujuan:</strong> {v.tujuan_visit}
              </p>
            )}

            {v.status === "SELESAI" && (
              <div className="mt-2 p-2.5 rounded-xl bg-emerald-50/70 border border-emerald-200 text-xs space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  {v.outcome && (
                    <span className="px-2 py-0.5 rounded-md bg-emerald-700 text-white text-[11px] font-bold">
                      Hasil: {v.outcome}
                    </span>
                  )}
                  {v.checkin_at && (
                    <span className="text-emerald-900 font-semibold">
                      Check-In: {formatCheckinTime(v.checkin_at)} WIB
                    </span>
                  )}
                  {v.checkin_lat !== null && v.checkin_lat !== undefined && v.checkin_lng !== null && v.checkin_lng !== undefined && (
                    <a
                      href={`https://maps.google.com/?q=${v.checkin_lat},${v.checkin_lng}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-[#0284C7] font-bold hover:underline"
                    >
                      <Navigation className="w-3 h-3" /> Titik GPS <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                  {v.proof_url && (
                    <button
                      type="button"
                      onClick={() => setPreviewUrl(v.proof_url!)}
                      className="inline-flex items-center gap-1 text-[#0F1C2E] font-bold hover:underline cursor-pointer"
                    >
                      <ImageIcon className="w-3 h-3" /> Lihat Foto
                    </button>
                  )}
                </div>
                {v.notes && <p className="text-slate-700">{v.notes}</p>}
                {v.follow_up_date && (
                  <p className="text-[11px] font-semibold text-sky-800">
                    Jadwal Follow-Up Berikutnya: {v.follow_up_date}
                  </p>
                )}
              </div>
            )}

            {v.status !== "SELESAI" && v.notes && (
              <p className="text-xs text-slate-500">Catatan: {v.notes}</p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            {v.status === "TERJADWAL" && canCreateOrEdit && (
              <button
                type="button"
                onClick={() => openCheckinModal(v)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm cursor-pointer"
              >
                <Navigation className="w-3.5 h-3.5" />
                Check-In GPS &amp; Selesaikan Visit
              </button>
            )}
            {canCreateOrEdit && (
              <>
                <button
                  type="button"
                  onClick={() => startEdit(v)}
                  title="Edit / Reschedule"
                  className="p-2 rounded-xl border border-slate-200 text-slate-600 hover:text-[#00A8E8] hover:bg-sky-50 cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
                {v.status === "TERJADWAL" && (
                  <button
                    type="button"
                    onClick={() => handleCancelVisit(v)}
                    className="px-2.5 py-2 rounded-xl border border-amber-200 bg-amber-50 text-amber-800 text-xs font-semibold hover:bg-amber-100 cursor-pointer"
                  >
                    Batal
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleDelete(v)}
                  title="Hapus"
                  className="p-2 rounded-xl border border-rose-200 text-rose-600 hover:bg-rose-50 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#0F1C2E]">Schedule Tugas Visit &amp; Canvasing</h1>
          <p className="text-sm text-slate-500">
            {isManagerOrAdmin
              ? "Buat penugasan visit ke tim Sales (otomatis kirim notifikasi lonceng) & pantau realisasi Check-In GPS."
              : "Kelola jadwal visit mandiri maupun tugas visit dari Manager Sales lengkap dengan Check-In GPS."}
          </p>
        </div>
      </div>

      {errorMsg && (
        <div className="bg-rose-50 border border-rose-200 text-rose-800 px-4 py-3 rounded-xl text-xs font-semibold">
          {errorMsg}
        </div>
      )}
      {statusMsg && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 px-4 py-3 rounded-xl text-xs font-semibold">
          {statusMsg}
        </div>
      )}

      {/* Form Buat Jadwal Mandiri / Penugasan Manager */}
      {canCreateOrEdit && (
        <form onSubmit={handleSubmit} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-[#0F1C2E] flex items-center gap-2">
              {isManagerOrAdmin ? (
                <Briefcase className="w-4 h-4 text-[#00A8E8]" />
              ) : (
                <Calendar className="w-4 h-4 text-[#00A8E8]" />
              )}
              {editingId
                ? "Edit / Reschedule Jadwal Visit"
                : isManagerOrAdmin
                  ? "Buat Penugasan Visit ke Sales (Kirim Notifikasi)"
                  : "Buat Jadwal Visit Mandiri"}
            </h2>
            {editingId && (
              <button
                type="button"
                onClick={() => {
                  setEditingId(null);
                  setForm({ ...emptyForm, sales_id: form.sales_id });
                }}
                className="text-xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                Batal Edit
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {isManagerOrAdmin && (
              <div>
                <label className="block text-[11px] font-bold text-[#0F1C2E] mb-1">
                  Tugaskan ke Sales <span className="text-rose-600">*</span>
                </label>
                <select
                  required
                  value={form.sales_id}
                  onChange={(e) => setForm({ ...form, sales_id: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white font-semibold"
                >
                  <option value="">-- Pilih Sales --</option>
                  {salesList.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.sales_code})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-[11px] font-bold text-[#0F1C2E] mb-1">
                Tanggal Rencana Visit <span className="text-rose-600">*</span>
              </label>
              <input
                type="date"
                required
                value={form.visit_date}
                onChange={(e) => setForm({ ...form, visit_date: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-[#0F1C2E] mb-1">
                Jam Rencana <span className="text-rose-600">*</span>
              </label>
              <input
                type="time"
                required
                value={form.visit_time}
                onChange={(e) => setForm({ ...form, visit_time: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-[#0F1C2E] mb-1">Jenis Aktivitas</label>
              <select
                value={form.visit_type}
                onChange={(e) => setForm({ ...form, visit_type: e.target.value as VisitType })}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white"
              >
                <option value="VISIT">Visit Klien</option>
                <option value="CANVASING">Canvasing Lapangan</option>
              </select>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-[11px] font-bold text-[#0F1C2E] mb-1">
                Hubungkan ke Leads Pipeline (Opsional)
              </label>
              <select
                value={form.pipeline_id}
                onChange={(e) => handleSelectPipeline(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white"
              >
                <option value="">-- Tanpa tautan leads / ketik manual --</option>
                {availablePipelines.slice(0, 150).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nama} — {p.instansi} ({p.tanggal_masuk})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-[#0F1C2E] mb-1">
                Nama Klien / PIC <span className="text-rose-600">*</span>
              </label>
              <input
                type="text"
                required
                placeholder="Nama PIC / Klien"
                value={form.customer_name}
                onChange={(e) => setForm({ ...form, customer_name: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-[#0F1C2E] mb-1">
                Instansi / PT <span className="text-rose-600">*</span>
              </label>
              <input
                type="text"
                required
                placeholder="Nama PT / Instansi"
                value={form.instansi}
                onChange={(e) => setForm({ ...form, instansi: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-[#0F1C2E] mb-1">No. HP / WhatsApp</label>
              <input
                type="text"
                placeholder="08..."
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-[11px] font-bold text-[#0F1C2E] mb-1">
                Alamat / Lokasi Visit <span className="text-rose-600">*</span>
              </label>
              <input
                type="text"
                required
                placeholder="Alamat lengkap / area kunjungan"
                value={form.location}
                onChange={(e) => setForm({ ...form, location: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-[#0F1C2E] mb-1">Tujuan Visit</label>
              <input
                type="text"
                placeholder="Demo mesin / Negosiasi / Follow-up"
                value={form.tujuan_visit}
                onChange={(e) => setForm({ ...form, tujuan_visit: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-4">
              <label className="block text-[11px] font-bold text-[#0F1C2E] mb-1">Catatan Tambahan (Opsional)</label>
              <input
                type="text"
                placeholder="Instruksi khusus atau catatan persiapan visit..."
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#0F1C2E] hover:bg-[#173252] disabled:opacity-50 text-white text-xs font-bold shadow-sm cursor-pointer"
            >
              <Send className="w-3.5 h-3.5 text-[#00A8E8]" />
              {saving
                ? "Menyimpan..."
                : editingId
                  ? "Simpan Perubahan Jadwal"
                  : isManagerOrAdmin
                    ? "Tugaskan Visit & Kirim Notifikasi"
                    : "Simpan Jadwal Visit"}
            </button>
          </div>
        </form>
      )}

      {/* Filter Tab Cepat & Search */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 shadow-sm">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: "ALL", label: `Semua Jadwal (${tabCounts.all})` },
              { id: "MANAGER", label: `Tugas dari Manager (${tabCounts.manager})` },
              { id: "MANDIRI", label: `Jadwal Mandiri (${tabCounts.mandiri})` },
              { id: "TERJADWAL", label: `Terjadwal (${tabCounts.terjadwal})` },
              { id: "SELESAI", label: `Selesai (${tabCounts.selesai})` },
            ] as { id: QuickTab; label: string }[]
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setQuickTab(t.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                quickTab === t.id
                  ? "bg-[#0F1C2E] text-white border-[#0F1C2E]"
                  : "bg-[#F5F7FA] text-slate-700 border-slate-200 hover:bg-slate-100"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari klien, instansi, lokasi, tujuan visit, atau nama sales..."
            className="flex-1 min-w-[220px] px-3.5 py-2 rounded-xl border border-slate-200 text-xs bg-white"
          />
          {isManagerOrAdmin && (
            <select
              value={filterSalesId}
              onChange={(e) => setFilterSalesId(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white font-semibold"
            >
              <option value="ALL">Semua Sales</option>
              {salesList.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {/* Daftar Jadwal Terkelompok */}
      {loading ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-xs text-slate-400">
          Memuat jadwal visit...
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-400">
          Belum ada jadwal tugas visit yang sesuai filter.
        </div>
      ) : (
        <div className="space-y-6">
          {grouped.todayAndOverdue.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-sm font-bold text-[#0F1C2E] uppercase tracking-wide flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-rose-500" />
                Hari Ini &amp; Terlewat ({grouped.todayAndOverdue.length})
              </h2>
              <div className="space-y-2.5">{grouped.todayAndOverdue.map(renderVisitCard)}</div>
            </section>
          )}

          {grouped.upcoming.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-sm font-bold text-[#0F1C2E] uppercase tracking-wide flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-[#00A8E8]" />
                Jadwal Mendatang ({grouped.upcoming.length})
              </h2>
              <div className="space-y-2.5">{grouped.upcoming.map(renderVisitCard)}</div>
            </section>
          )}

          {grouped.history.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-sm font-bold text-[#0F1C2E] uppercase tracking-wide flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                Riwayat &amp; Selesai ({grouped.history.length})
              </h2>
              <div className="space-y-2.5">{grouped.history.map(renderVisitCard)}</div>
            </section>
          )}
        </div>
      )}

      {/* Modal Check-In GPS & Selesaikan Visit */}
      {checkinTarget && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full shadow-2xl overflow-hidden">
            <div className="px-5 py-4 bg-[#0F1C2E] text-white flex items-center justify-between">
              <div>
                <h3 className="font-bold text-sm">Check-In GPS &amp; Selesaikan Visit</h3>
                <p className="text-[11px] text-slate-300">
                  {checkinTarget.customer_name} • {checkinTarget.instansi}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCheckinTarget(null)}
                className="p-1 rounded-lg hover:bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmCheckin} className="p-5 space-y-4">
              <div className="p-3 rounded-xl bg-[#F5F7FA] border border-slate-200 flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-[#0F1C2E] flex items-center gap-1.5">
                  <Navigation className="w-4 h-4 text-[#00A8E8]" />
                  Status Lokasi GPS
                </span>
                {checkinGpsStatus === "ok" && checkinGps ? (
                  <span className="text-emerald-700 font-bold">
                    Aktif ({checkinGps.lat.toFixed(5)}, {checkinGps.lng.toFixed(5)})
                  </span>
                ) : checkinGpsStatus === "loading" ? (
                  <span className="text-slate-500 animate-pulse">Mendeteksi GPS...</span>
                ) : (
                  <span className="text-amber-700 font-semibold">GPS tidak aktif (tetap dapat disimpan)</span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#0F1C2E] mb-1">Hasil / Outcome Visit</label>
                  <select
                    value={checkinOutcome}
                    onChange={(e) => setCheckinOutcome(e.target.value as VisitOutcome)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white"
                  >
                    {VISIT_OUTCOMES.map((o) => (
                      <option key={o} value={o}>
                        {o}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#0F1C2E] mb-1">
                    Jadwal Follow-Up Berikutnya (Opsional)
                  </label>
                  <input
                    type="date"
                    value={checkinFollowUp}
                    onChange={(e) => setCheckinFollowUp(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#0F1C2E] mb-1">
                  Hasil Visit &amp; Catatan <span className="text-rose-600">*</span>
                </label>
                <textarea
                  required
                  rows={3}
                  value={checkinNotes}
                  onChange={(e) => setCheckinNotes(e.target.value)}
                  placeholder="Tuliskan ringkasan hasil pertemuan, kebutuhan klien, dan langkah selanjutnya..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#0F1C2E] mb-1">
                  Upload Foto Bukti Visit (Opsional)
                </label>
                <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  {uploadingProof ? "Mengunggah..." : checkinProofUrl ? "Ganti Foto Bukti" : "Pilih Foto Bukti"}
                  <input type="file" accept="image/*" onChange={handleProofUpload} className="hidden" />
                </label>
                {checkinProofUrl && (
                  <span className="ml-2 text-xs text-emerald-700 font-semibold">Foto terunggah ✓</span>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCheckinTarget(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={completing || uploadingProof}
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold"
                >
                  {completing ? "Menyimpan..." : "Simpan & Selesaikan Visit"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Preview Foto */}
      {previewUrl && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
          onClick={() => setPreviewUrl(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-xl w-full overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
              <span className="font-bold text-sm text-[#0F1C2E]">Foto Bukti Visit</span>
              <button
                type="button"
                onClick={() => setPreviewUrl(null)}
                className="p-1 rounded-lg hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-3 bg-slate-950 flex justify-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={previewUrl} alt="Bukti Visit" className="max-h-[75vh] rounded-lg object-contain" />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
