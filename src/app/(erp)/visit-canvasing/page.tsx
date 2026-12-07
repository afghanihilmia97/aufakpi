"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  MapPin,
  CheckCircle2,
  Image as ImageIcon,
  X,
  Navigation,
  ExternalLink,
  Calendar,
  ArrowUpRight,
  Link2,
} from "lucide-react";
import { getCached, setCached, invalidateCache } from "@/lib/client-cache";
import { TablePaginationBar } from "@/components/ui/TablePagination";
import { useTablePagination } from "@/hooks/useTablePagination";

type VisitType = "VISIT" | "CANVASING";
type VisitStatus = "TERJADWAL" | "SELESAI" | "BATAL";
type DateQuickFilter = "ALL" | "TODAY" | "TOMORROW";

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
  status: VisitStatus;
  notes?: string | null;
  proof_url?: string | null;
  checkin_lat?: number | null;
  checkin_lng?: number | null;
  checkin_at?: string | null;
  outcome?: VisitOutcome | null;
  follow_up_date?: string | null;
  pipeline_id?: string | null;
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
  kualifikasi?: string;
}

interface ViewerInfo {
  role: string;
  sales_id: string | null;
  full_name: string;
}

const STATUS_BADGE: Record<VisitStatus, string> = {
  TERJADWAL: "bg-amber-100 text-amber-900 border-amber-200",
  SELESAI: "bg-emerald-100 text-emerald-900 border-emerald-200",
  BATAL: "bg-rose-100 text-rose-800 border-rose-200",
};

const OUTCOME_BADGE: Record<VisitOutcome, string> = {
  "Minta Penawaran": "bg-sky-100 text-sky-900 border-sky-200",
  "Butuh Demo Mesin": "bg-indigo-100 text-indigo-900 border-indigo-200",
  Negosiasi: "bg-amber-100 text-amber-900 border-amber-200",
  "Closing / Deal": "bg-emerald-100 text-emerald-900 border-emerald-200",
  "Belum Minat": "bg-slate-100 text-slate-700 border-slate-300",
};

function toLocalDateStr(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function formatCheckinTime(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
}

export default function VisitCanvasingPage() {
  const [items, setItems] = useState<VisitItem[]>([]);
  const [salesList, setSalesList] = useState<SalesOption[]>([]);
  const [pipelineList, setPipelineList] = useState<PipelineOption[]>([]);
  const [viewer, setViewer] = useState<ViewerInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const [filterDate, setFilterDate] = useState<DateQuickFilter>("ALL");
  const [filterStatus, setFilterStatus] = useState<"ALL" | VisitStatus>("ALL");
  const [filterType, setFilterType] = useState<"ALL" | VisitType>("ALL");
  const [filterSalesId, setFilterSalesId] = useState<string>("ALL");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");

  const [editingId, setEditingId] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [checkingInId, setCheckingInId] = useState<string | null>(null);
  const [syncingPipelineId, setSyncingPipelineId] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const todayStr = useMemo(() => toLocalDateStr(new Date()), []);
  const tomorrowStr = useMemo(() => {
    const t = new Date();
    t.setDate(t.getDate() + 1);
    return toLocalDateStr(t);
  }, []);

  const emptyForm = {
    sales_id: "",
    visit_date: todayStr,
    visit_time: "09:00",
    visit_type: "VISIT" as VisitType,
    customer_name: "",
    instansi: "",
    phone: "",
    location: "",
    status: "TERJADWAL" as VisitStatus,
    outcome: "" as "" | VisitOutcome,
    follow_up_date: "",
    pipeline_id: "",
    notes: "",
    proof_url: "",
  };
  const [form, setForm] = useState(emptyForm);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search), 200);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    if (!previewUrl) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setPreviewUrl(null);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [previewUrl]);

  async function loadData(bypass = false) {
    const cacheKey = `visits:${filterSalesId}`;
    setLoadError("");
    if (!bypass) {
      const cached = getCached<{
        data: VisitItem[];
        viewer?: ViewerInfo;
        sales?: SalesOption[];
        pipelines?: PipelineOption[];
      }>(cacheKey);
      if (cached) {
        setItems(cached.data || []);
        if (cached.viewer) setViewer(cached.viewer);
        if (cached.sales) setSalesList(cached.sales);
        if (cached.pipelines) setPipelineList(cached.pipelines);
        setLoading(false);
      } else {
        setLoading(true);
      }
    } else {
      invalidateCache("visits:");
      setLoading(true);
    }

    try {
      const qs = new URLSearchParams();
      if (filterSalesId !== "ALL") qs.set("salesId", filterSalesId);
      const qSuffix = qs.toString() ? `?${qs.toString()}` : "";

      const [vRes, sRes, pRes] = await Promise.all([
        fetch(`/api/visit-canvasing${qSuffix}`),
        fetch("/api/sales"),
        fetch(`/api/pipeline${qSuffix}`),
      ]);

      const [vJson, sJson, pJson] = await Promise.all([
        vRes.json(),
        sRes.json(),
        pRes.json(),
      ]);

      if (!vRes.ok) {
        setLoadError(vJson.error || "Gagal memuat data kunjungan.");
      }

      const loadedSales: SalesOption[] = sJson.data || [];
      const loadedPipelines: PipelineOption[] = pRes.ok ? pJson.data || [] : [];

      setItems(vJson.data || []);
      if (vJson.viewer) setViewer(vJson.viewer);
      setSalesList(loadedSales);
      setPipelineList(loadedPipelines);
      if (!form.sales_id && loadedSales[0]?.id) {
        setForm((prev) => ({ ...prev, sales_id: loadedSales[0].id }));
      }
      setCached(cacheKey, {
        data: vJson.data || [],
        viewer: vJson.viewer,
        sales: loadedSales,
        pipelines: loadedPipelines,
      });
    } catch {
      setLoadError("Koneksi terganggu saat memuat data kunjungan.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterSalesId]);

  const availablePipelines = useMemo(() => {
    if (viewer?.role === "ADMIN" && form.sales_id) {
      const matched = pipelineList.filter((p) => p.sales_id === form.sales_id);
      return matched.length > 0 ? matched : pipelineList;
    }
    return pipelineList;
  }, [pipelineList, viewer?.role, form.sales_id]);

  function handleSelectPipeline(pipelineId: string) {
    if (!pipelineId) {
      setForm((prev) => ({ ...prev, pipeline_id: "" }));
      return;
    }
    const found = pipelineList.find((p) => p.id === pipelineId);
    if (!found) return;
    setForm((prev) => ({
      ...prev,
      pipeline_id: found.id,
      customer_name: found.nama || prev.customer_name,
      instansi: found.instansi || prev.instansi,
      phone: found.no_wha || prev.phone,
      ...(viewer?.role === "ADMIN" && found.sales_id ? { sales_id: found.sales_id } : {}),
    }));
  }

  async function handleProofUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setStatusMsg("");
    setErrorMsg("");
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/upload", { method: "POST", body: fd });
      const json = await res.json();
      if (res.ok && json.url) {
        setForm((prev) => ({ ...prev, proof_url: json.url }));
      } else {
        setErrorMsg(json.error || "Gagal mengunggah foto bukti kunjungan.");
      }
    } catch {
      setErrorMsg("Gagal mengunggah foto bukti kunjungan.");
    } finally {
      setUploading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setStatusMsg("");
    setErrorMsg("");
    try {
      const url = editingId ? `/api/visit-canvasing/${editingId}` : "/api/visit-canvasing";
      const method = editingId ? "PATCH" : "POST";
      const payload = {
        visit_date: form.visit_date,
        visit_time: form.visit_time.slice(0, 5),
        visit_type: form.visit_type,
        customer_name: form.customer_name,
        instansi: form.instansi || "Pribadi",
        phone: form.phone || null,
        location: form.location,
        status: form.status,
        outcome: form.outcome || null,
        follow_up_date: form.follow_up_date || null,
        pipeline_id: form.pipeline_id || null,
        notes: form.notes || null,
        proof_url: form.proof_url || null,
        ...(viewer?.role === "ADMIN" && form.sales_id ? { sales_id: form.sales_id } : {}),
      };
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (res.ok) {
        setStatusMsg(editingId ? "Jadwal kunjungan berhasil diperbarui." : "Jadwal kunjungan berhasil disimpan.");
        setEditingId(null);
        setForm({ ...emptyForm, sales_id: form.sales_id });
        loadData(true);
      } else {
        setErrorMsg(json.error || "Gagal menyimpan jadwal kunjungan.");
      }
    } catch {
      setErrorMsg("Terjadi kesalahan jaringan saat menyimpan jadwal.");
    } finally {
      setSaving(false);
    }
  }

  async function handleCheckInGps(id: string) {
    setStatusMsg("");
    setErrorMsg("");
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setErrorMsg("Browser atau perangkat ini tidak mendukung GPS Geolocation.");
      return;
    }

    setCheckingInId(id);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const res = await fetch(`/api/visit-canvasing/${id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              checkin_lat: pos.coords.latitude,
              checkin_lng: pos.coords.longitude,
              checkin_at: new Date().toISOString(),
              status: "SELESAI",
            }),
          });
          const json = await res.json();
          if (res.ok) {
            setStatusMsg("Check-In GPS berhasil disimpan dan status diubah menjadi SELESAI.");
            loadData(true);
          } else {
            setErrorMsg(json.error || "Gagal menyimpan koordinat Check-In GPS.");
          }
        } catch {
          setErrorMsg("Gagal mengirim data Check-In GPS ke server.");
        } finally {
          setCheckingInId(null);
        }
      },
      (geoErr) => {
        setCheckingInId(null);
        if (geoErr.code === geoErr.PERMISSION_DENIED) {
          setErrorMsg("Izin lokasi ditolak. Aktifkan izin GPS pada browser lalu coba lagi.");
        } else if (geoErr.code === geoErr.POSITION_UNAVAILABLE) {
          setErrorMsg("Lokasi GPS tidak tersedia. Pastikan layanan lokasi perangkat aktif.");
        } else if (geoErr.code === geoErr.TIMEOUT) {
          setErrorMsg("Waktu pencarian sinyal GPS habis. Coba lagi di area terbuka.");
        } else {
          setErrorMsg("Gagal mengambil lokasi GPS.");
        }
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  }

  async function handleMarkDone(id: string) {
    setStatusMsg("");
    setErrorMsg("");
    const res = await fetch(`/api/visit-canvasing/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "SELESAI" }),
    });
    if (res.ok) {
      setStatusMsg("Status kunjungan ditandai SELESAI.");
      loadData(true);
    } else {
      const json = await res.json().catch(() => ({}));
      setErrorMsg(json.error || "Gagal memperbarui status kunjungan.");
    }
  }

  async function handlePushToPipeline(it: VisitItem) {
    setSyncingPipelineId(it.id);
    setStatusMsg("");
    setErrorMsg("");
    try {
      const cleanPhone = (it.phone || "").trim();
      const noWha = cleanPhone.length >= 6 ? cleanPhone : "Belum ada WA";
      const kualifikasi =
        it.outcome === "Closing / Deal" || it.outcome === "Negosiasi"
          ? "HOT"
          : it.outcome === "Minta Penawaran" || it.outcome === "Butuh Demo Mesin"
            ? "WARM"
            : "COLD";
      const nurturing =
        it.outcome === "Minta Penawaran"
          ? "Kirim Penawaran"
          : it.outcome === "Negosiasi"
            ? "Penawaran Final"
            : "Follow Up";
      const painPoin = `[${it.visit_type}] ${it.location}${it.notes ? ` - ${it.notes}` : ""}`.slice(0, 1000);

      const createRes = await fetch("/api/pipeline", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sales_id: it.sales_id,
          tanggal_masuk: it.visit_date,
          waktu: String(it.visit_time || "09:00").slice(0, 5),
          nama: it.customer_name,
          instansi: it.instansi || "Pribadi",
          no_wha: noWha,
          sumber_lead: it.visit_type === "CANVASING" ? "Canvasing Lapangan" : "Visit Prospek",
          minat: "Beli",
          prospektif: it.outcome === "Belum Minat" ? "Non Prospek" : "Prospek",
          kualifikasi,
          nurturing,
          pain_poin: painPoin,
          proof_url: it.proof_url || "",
        }),
      });
      const createJson = await createRes.json();
      if (!createRes.ok || !createJson.data?.id) {
        setErrorMsg(createJson.error || "Gagal memasukkan kunjungan ke Pipeline Sales.");
        return;
      }

      const patchRes = await fetch(`/api/visit-canvasing/${it.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pipeline_id: createJson.data.id }),
      });
      const patchJson = await patchRes.json();
      if (!patchRes.ok) {
        setErrorMsg(patchJson.error || "Pipeline berhasil dibuat, tetapi gagal menautkan ID ke kunjungan.");
        return;
      }

      invalidateCache("pipeline:");
      setStatusMsg(`Prospek "${it.customer_name}" berhasil dimasukkan ke Pipeline Sales.`);
      loadData(true);
    } catch {
      setErrorMsg("Terjadi kesalahan jaringan saat sinkron ke Pipeline Sales.");
    } finally {
      setSyncingPipelineId(null);
    }
  }

  async function handleDelete(id: string) {
    if (!window.confirm("Hapus jadwal kunjungan ini?")) return;
    setStatusMsg("");
    setErrorMsg("");
    const res = await fetch(`/api/visit-canvasing/${id}`, { method: "DELETE" });
    if (res.ok) {
      setStatusMsg("Jadwal kunjungan dihapus.");
      loadData(true);
    } else {
      const json = await res.json().catch(() => ({}));
      setErrorMsg(json.error || "Gagal menghapus jadwal kunjungan.");
    }
  }

  const counts = useMemo(() => {
    let scheduled = 0;
    let done = 0;
    let canvasing = 0;
    let today = 0;
    let tomorrow = 0;
    for (const it of items) {
      if (it.status === "TERJADWAL") scheduled++;
      else if (it.status === "SELESAI") done++;
      if (it.visit_type === "CANVASING") canvasing++;
      if (it.visit_date === todayStr) today++;
      else if (it.visit_date === tomorrowStr) tomorrow++;
    }
    return { total: items.length, scheduled, done, canvasing, today, tomorrow };
  }, [items, todayStr, tomorrowStr]);

  const filtered = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    return items.filter((it) => {
      if (filterDate === "TODAY" && it.visit_date !== todayStr) return false;
      if (filterDate === "TOMORROW" && it.visit_date !== tomorrowStr) return false;
      if (filterStatus !== "ALL" && it.status !== filterStatus) return false;
      if (filterType !== "ALL" && it.visit_type !== filterType) return false;
      if (q) {
        return `${it.customer_name} ${it.instansi} ${it.location} ${it.notes || ""} ${it.outcome || ""} ${it.sales?.name || ""}`
          .toLowerCase()
          .includes(q);
      }
      return true;
    });
  }, [items, filterDate, todayStr, tomorrowStr, filterStatus, filterType, debouncedSearch]);

  const pagination = useTablePagination(filtered, 20);

  const canEdit = viewer?.role === "SALES" || viewer?.role === "ADMIN";
  const isSalesRole = viewer?.role === "SALES";

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#0B1F3A] flex items-center gap-2">
          <MapPin className="w-6 h-6 text-sky-600" aria-hidden="true" /> Visit &amp; Canvasing Sales
        </h1>
        <p className="text-sm text-slate-600">
          Jadwalkan kunjungan prospek &amp; canvasing lapangan harian lengkap dengan Check-In GPS, hasil kunjungan, follow-up, dan sinkron Pipeline Sales.
        </p>
      </div>

      {/* Ringkasan Jadwal */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <div className="text-xs text-slate-600">Total Jadwal</div>
          <div className="text-2xl font-extrabold text-[#0B1F3A] mt-0.5">{counts.total}</div>
        </div>
        <div className="bg-white rounded-2xl border border-amber-200 p-4">
          <div className="text-xs text-amber-800 font-semibold">Terjadwal</div>
          <div className="text-2xl font-extrabold text-amber-800 mt-0.5">{counts.scheduled}</div>
        </div>
        <div className="bg-white rounded-2xl border border-emerald-200 p-4">
          <div className="text-xs text-emerald-800 font-semibold">Selesai Dikunjungi</div>
          <div className="text-2xl font-extrabold text-emerald-800 mt-0.5">{counts.done}</div>
        </div>
        <div className="bg-white rounded-2xl border border-sky-200 p-4">
          <div className="text-xs text-sky-800 font-semibold">Canvasing Lapangan</div>
          <div className="text-2xl font-extrabold text-sky-800 mt-0.5">{counts.canvasing}</div>
        </div>
      </div>

      {/* Banner Notifikasi / Error */}
      {(statusMsg || errorMsg || loadError) && (
        <div className="space-y-2">
          {statusMsg && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-900 flex items-center justify-between gap-2">
              <span>{statusMsg}</span>
              <button
                type="button"
                onClick={() => setStatusMsg("")}
                aria-label="Tutup pesan sukses"
                className="p-1 rounded hover:bg-emerald-100 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          )}
          {(errorMsg || loadError) && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-800 flex items-center justify-between gap-2">
              <span>{errorMsg || loadError}</span>
              <button
                type="button"
                onClick={() => {
                  setErrorMsg("");
                  setLoadError("");
                }}
                aria-label="Tutup pesan error"
                className="p-1 rounded hover:bg-rose-100 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* Form Penjadwalan */}
      {canEdit && (
        <form onSubmit={handleSubmit} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-[#0B1F3A]">
              {editingId ? "Edit Jadwal Kunjungan" : "Jadwalkan Visit / Canvasing Baru"}
            </h2>
            {form.pipeline_id && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-[11px] font-semibold text-emerald-800">
                <Link2 className="w-3 h-3" aria-hidden="true" /> Terhubung ke Pipeline Sales
              </span>
            )}
          </div>

          {/* Tarik dari Pipeline Sales */}
          <div className="rounded-xl border border-sky-200 bg-sky-50/50 p-3">
            <label htmlFor="pipeline-picker" className="block text-[11px] font-semibold text-[#0B1F3A] mb-1">
              Tarik dari Pipeline Sales (Opsional)
            </label>
            <select
              id="pipeline-picker"
              value={form.pipeline_id}
              onChange={(e) => handleSelectPipeline(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white cursor-pointer"
            >
              <option value="">Pilih prospek dari Pipeline untuk isi otomatis PIC, Instansi, dan No. WA...</option>
              {availablePipelines.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nama} ({p.instansi}) {p.no_wha ? `- ${p.no_wha}` : ""} [{p.tanggal_masuk}]
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {!isSalesRole && (
              <div>
                <label htmlFor="visit-sales" className="block text-[11px] font-semibold text-slate-600 mb-1">Sales</label>
                <select
                  id="visit-sales"
                  value={form.sales_id}
                  onChange={(e) => setForm({ ...form, sales_id: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border text-xs bg-white cursor-pointer"
                >
                  {salesList.map((s) => (
                    <option key={s.id} value={s.id}>{s.name} ({s.sales_code})</option>
                  ))}
                </select>
              </div>
            )}
            <div>
              <label htmlFor="visit-date" className="block text-[11px] font-semibold text-slate-600 mb-1">Tanggal Kunjungan</label>
              <input
                id="visit-date"
                type="date"
                required
                value={form.visit_date}
                onChange={(e) => setForm({ ...form, visit_date: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border text-xs bg-white"
              />
            </div>
            <div>
              <label htmlFor="visit-time" className="block text-[11px] font-semibold text-slate-600 mb-1">Jam</label>
              <input
                id="visit-time"
                type="time"
                required
                value={form.visit_time}
                onChange={(e) => setForm({ ...form, visit_time: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border text-xs bg-white"
              />
            </div>
            <div>
              <label htmlFor="visit-type" className="block text-[11px] font-semibold text-slate-600 mb-1">Jenis Aktivitas</label>
              <select
                id="visit-type"
                value={form.visit_type}
                onChange={(e) => setForm({ ...form, visit_type: e.target.value as VisitType })}
                className="w-full px-3 py-2 rounded-xl border text-xs bg-white font-semibold cursor-pointer"
              >
                <option value="VISIT">Visit Prospek</option>
                <option value="CANVASING">Canvasing Lapangan</option>
              </select>
            </div>
            <div>
              <label htmlFor="visit-status" className="block text-[11px] font-semibold text-slate-600 mb-1">Status</label>
              <select
                id="visit-status"
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value as VisitStatus })}
                className="w-full px-3 py-2 rounded-xl border text-xs bg-white font-semibold cursor-pointer"
              >
                <option value="TERJADWAL">Terjadwal</option>
                <option value="SELESAI">Selesai</option>
                <option value="BATAL">Batal</option>
              </select>
            </div>
            <div>
              <label htmlFor="visit-customer" className="block text-[11px] font-semibold text-slate-600 mb-1">Nama PIC / Customer</label>
              <input
                id="visit-customer"
                type="text"
                required
                placeholder="Nama customer / PIC"
                value={form.customer_name}
                onChange={(e) => setForm({ ...form, customer_name: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border text-xs bg-white"
              />
            </div>
            <div>
              <label htmlFor="visit-instansi" className="block text-[11px] font-semibold text-slate-600 mb-1">Instansi / Perusahaan / Toko</label>
              <input
                id="visit-instansi"
                type="text"
                required
                placeholder="Contoh: CV Maju Jaya / Fotocopy Berkah"
                value={form.instansi}
                onChange={(e) => setForm({ ...form, instansi: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border text-xs bg-white"
              />
            </div>
            <div>
              <label htmlFor="visit-phone" className="block text-[11px] font-semibold text-slate-600 mb-1">No. WA / Telp (Opsional)</label>
              <input
                id="visit-phone"
                type="text"
                placeholder="0812..."
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border text-xs bg-white"
              />
            </div>
            <div>
              <label htmlFor="visit-outcome" className="block text-[11px] font-semibold text-slate-600 mb-1">Hasil Kunjungan (Outcome)</label>
              <select
                id="visit-outcome"
                value={form.outcome}
                onChange={(e) => setForm({ ...form, outcome: e.target.value as "" | VisitOutcome })}
                className="w-full px-3 py-2 rounded-xl border text-xs bg-white cursor-pointer"
              >
                <option value="">Pilih hasil kunjungan (opsional)</option>
                {VISIT_OUTCOMES.map((out) => (
                  <option key={out} value={out}>{out}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="visit-followup" className="block text-[11px] font-semibold text-slate-600 mb-1">Tanggal Follow-Up (Opsional)</label>
              <input
                id="visit-followup"
                type="date"
                value={form.follow_up_date}
                onChange={(e) => setForm({ ...form, follow_up_date: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border text-xs bg-white"
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="visit-location" className="block text-[11px] font-semibold text-slate-600 mb-1">Alamat / Lokasi Kunjungan</label>
              <input
                id="visit-location"
                type="text"
                required
                placeholder="Contoh: Jl. Ahmad Yani No. 12, Bekasi"
                value={form.location}
                onChange={(e) => setForm({ ...form, location: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border text-xs bg-white"
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="visit-notes" className="block text-[11px] font-semibold text-slate-600 mb-1">Tujuan / Hasil Kunjungan</label>
              <input
                id="visit-notes"
                type="text"
                placeholder="Demo mesin, antar penawaran, follow-up PO, dll..."
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border text-xs bg-white"
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="visit-proof" className="block text-[11px] font-semibold text-slate-600 mb-1">Foto Bukti Kunjungan (JPG/PNG/WebP/PDF)</label>
              <div className="flex items-center gap-2">
                <input
                  id="visit-proof"
                  type="file"
                  accept="image/jpeg,image/png,image/webp,.pdf"
                  onChange={handleProofUpload}
                  className="text-xs w-full"
                />
                {uploading && <span className="text-[11px] text-sky-700 shrink-0">Mengunggah...</span>}
                {form.proof_url && (
                  <button
                    type="button"
                    onClick={() => setPreviewUrl(form.proof_url)}
                    className="text-[11px] font-semibold text-emerald-700 underline shrink-0 cursor-pointer"
                  >
                    Lihat Foto
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="flex gap-2">
            <button
              type="submit"
              disabled={saving || uploading}
              className="px-5 py-2 rounded-xl bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#122C52] disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
            >
              {saving ? "Menyimpan..." : editingId ? "Simpan Perubahan" : "+ Simpan Jadwal"}
            </button>
            {editingId && (
              <button
                type="button"
                onClick={() => {
                  setEditingId(null);
                  setForm({ ...emptyForm, sales_id: form.sales_id });
                }}
                className="px-4 py-2 rounded-xl border text-xs hover:bg-slate-50 cursor-pointer"
              >
                Batal
              </button>
            )}
          </div>
        </form>
      )}

      {/* Filter & Tabel */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
        {/* Filter Cepat Tanggal */}
        <div className="flex flex-wrap items-center gap-2 pb-3 border-b border-slate-100">
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 mr-1">
            <Calendar className="w-3.5 h-3.5 text-sky-600" aria-hidden="true" /> Jadwal:
          </span>
          {(
            [
              { key: "ALL", label: `Semua Tanggal (${counts.total})` },
              { key: "TODAY", label: `Hari Ini (${counts.today})` },
              { key: "TOMORROW", label: `Besok (${counts.tomorrow})` },
            ] as const
          ).map((d) => (
            <button
              key={d.key}
              type="button"
              onClick={() => setFilterDate(d.key)}
              className={`px-3 py-1.5 rounded-xl border text-xs font-semibold transition cursor-pointer ${
                filterDate === d.key
                  ? "bg-sky-600 text-white border-sky-600"
                  : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
              }`}
            >
              {d.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(["ALL", "TERJADWAL", "SELESAI", "BATAL"] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setFilterStatus(st)}
                className={`px-3 py-1.5 rounded-xl border text-xs font-semibold transition cursor-pointer ${
                  filterStatus === st
                    ? "bg-[#0B1F3A] text-white border-[#0B1F3A]"
                    : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                }`}
              >
                {st === "ALL" ? `Semua (${counts.total})` : st}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter jenis aktivitas"
              value={filterType}
              onChange={(e) => setFilterType(e.target.value as "ALL" | VisitType)}
              className="px-3 py-1.5 rounded-xl border text-xs bg-white cursor-pointer"
            >
              <option value="ALL">Semua Jenis</option>
              <option value="VISIT">Visit Prospek</option>
              <option value="CANVASING">Canvasing</option>
            </select>
            {!isSalesRole && (
              <select
                aria-label="Filter berdasarkan Sales"
                value={filterSalesId}
                onChange={(e) => setFilterSalesId(e.target.value)}
                className="px-3 py-1.5 rounded-xl border text-xs bg-white cursor-pointer"
              >
                <option value="ALL">Semua Sales</option>
                {salesList.map((s) => (
                  <option key={s.id} value={s.id}>{s.name} (R{s.regional_id})</option>
                ))}
              </select>
            )}
            <input
              type="text"
              aria-label="Cari jadwal kunjungan"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari PIC, instansi, lokasi..."
              className="px-3 py-1.5 rounded-xl border text-xs bg-white w-52"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left whitespace-nowrap">
            <thead className="bg-[#0B1F3A] text-white">
              <tr>
                <th className="p-2.5">No</th>
                <th className="p-2.5">Jadwal</th>
                {!isSalesRole && <th className="p-2.5">Sales</th>}
                <th className="p-2.5">Jenis</th>
                <th className="p-2.5">PIC &amp; Instansi</th>
                <th className="p-2.5">Lokasi, GPS &amp; Catatan</th>
                <th className="p-2.5">Outcome &amp; Follow-Up</th>
                <th className="p-2.5">Status &amp; Pipeline</th>
                <th className="p-2.5">Bukti</th>
                {canEdit && <th className="p-2.5 text-center">Aksi</th>}
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={canEdit ? 10 : 9} className="p-6 text-center text-slate-500">Memuat jadwal kunjungan...</td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={canEdit ? 10 : 9} className="p-6 text-center text-slate-500">Belum ada jadwal visit / canvasing sesuai filter.</td>
                </tr>
              ) : pagination.paginatedItems.map((it, idx) => {
                const hasGps = it.checkin_lat != null && it.checkin_lng != null;
                const checkinTimeStr = formatCheckinTime(it.checkin_at);
                return (
                  <tr key={it.id} className="border-b hover:bg-slate-50/70 align-top">
                    <td className="p-2.5">{pagination.startIndex + idx + 1}</td>
                    <td className="p-2.5">
                      <div className="font-semibold text-[#0B1F3A]">{it.visit_date}</div>
                      <div className="text-[11px] text-slate-500">{String(it.visit_time).slice(0, 5)}</div>
                    </td>
                    {!isSalesRole && <td className="p-2.5 font-semibold text-[#0B1F3A]">{it.sales?.name || "-"}</td>}
                    <td className="p-2.5">
                      <span className={`px-2 py-0.5 rounded-full border text-[11px] font-bold ${it.visit_type === "CANVASING" ? "bg-sky-100 text-sky-900 border-sky-200" : "bg-indigo-100 text-indigo-900 border-indigo-200"}`}>
                        {it.visit_type}
                      </span>
                    </td>
                    <td className="p-2.5">
                      <div className="font-semibold text-[#0B1F3A]">{it.customer_name}</div>
                      <div className="text-[11px] text-slate-600">{it.instansi}{it.phone ? ` • ${it.phone}` : ""}</div>
                    </td>
                    <td className="p-2.5 min-w-[220px] max-w-[320px] whitespace-normal break-words">
                      <div className="text-[#0B1F3A]">{it.location}</div>
                      {it.notes && <div className="text-[11px] text-slate-600 mt-0.5">{it.notes}</div>}
                      {hasGps && (
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                          <a
                            href={`https://www.google.com/maps?q=${it.checkin_lat},${it.checkin_lng}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-50 border border-emerald-200 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100 cursor-pointer"
                          >
                            <MapPin className="w-3 h-3" aria-hidden="true" /> Lihat Maps
                            <ExternalLink className="w-3 h-3" aria-hidden="true" />
                          </a>
                          {checkinTimeStr && (
                            <span className="text-[11px] text-slate-600">Check-in {checkinTimeStr}</span>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="p-2.5">
                      <div className="flex flex-col items-start gap-1">
                        {it.outcome ? (
                          <span className={`px-2 py-0.5 rounded-full border text-[11px] font-semibold ${OUTCOME_BADGE[it.outcome] || "bg-slate-100 text-slate-700 border-slate-200"}`}>
                            {it.outcome}
                          </span>
                        ) : (
                          <span className="text-slate-400">-</span>
                        )}
                        {it.follow_up_date && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-[11px] font-semibold text-amber-900">
                            <Calendar className="w-3 h-3" aria-hidden="true" /> FU: {it.follow_up_date}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="p-2.5">
                      <div className="flex flex-col items-start gap-1">
                        <span className={`px-2 py-0.5 rounded-full border text-[11px] font-bold ${STATUS_BADGE[it.status]}`}>
                          {it.status}
                        </span>
                        {it.pipeline_id ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-[11px] font-semibold text-emerald-800">
                            <Link2 className="w-3 h-3" aria-hidden="true" /> Sudah di Pipeline
                          </span>
                        ) : canEdit ? (
                          <button
                            type="button"
                            disabled={syncingPipelineId === it.id}
                            onClick={() => handlePushToPipeline(it)}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-indigo-50 border border-indigo-200 text-[11px] font-semibold text-indigo-800 hover:bg-indigo-100 disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
                          >
                            <ArrowUpRight className="w-3 h-3" aria-hidden="true" />
                            {syncingPipelineId === it.id ? "Menyimpan..." : "+ Masuk Pipeline"}
                          </button>
                        ) : null}
                      </div>
                    </td>
                    <td className="p-2.5">
                      {it.proof_url ? (
                        <button
                          type="button"
                          onClick={() => setPreviewUrl(it.proof_url!)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-50 text-emerald-800 font-semibold hover:bg-emerald-100 cursor-pointer"
                        >
                          <ImageIcon className="w-3.5 h-3.5" aria-hidden="true" /> Lihat
                        </button>
                      ) : <span className="text-slate-400">-</span>}
                    </td>
                    {canEdit && (
                      <td className="p-2.5 text-center">
                        <div className="flex flex-wrap items-center justify-center gap-1">
                          {it.status === "TERJADWAL" && (
                            <>
                              <button
                                type="button"
                                disabled={checkingInId === it.id}
                                onClick={() => handleCheckInGps(it.id)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-sky-600 text-white font-semibold hover:bg-sky-700 disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
                                title="Check-In dengan lokasi GPS perangkat"
                              >
                                <Navigation className="w-3.5 h-3.5" aria-hidden="true" />
                                {checkingInId === it.id ? "GPS..." : "Check-In GPS"}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleMarkDone(it.id)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-50 text-emerald-800 font-semibold hover:bg-emerald-100 cursor-pointer"
                                title="Tandai Selesai"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" /> Selesai
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(it.id);
                              setForm({
                                sales_id: it.sales_id,
                                visit_date: it.visit_date,
                                visit_time: String(it.visit_time).slice(0, 5),
                                visit_type: it.visit_type,
                                customer_name: it.customer_name,
                                instansi: it.instansi,
                                phone: it.phone || "",
                                location: it.location,
                                status: it.status,
                                outcome: (it.outcome || "") as "" | VisitOutcome,
                                follow_up_date: it.follow_up_date || "",
                                pipeline_id: it.pipeline_id || "",
                                notes: it.notes || "",
                                proof_url: it.proof_url || "",
                              });
                              window.scrollTo({ top: 0, behavior: "smooth" });
                            }}
                            className="px-2 py-1 rounded bg-sky-50 text-[#0B1F3A] font-semibold hover:bg-sky-100 cursor-pointer"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(it.id)}
                            className="px-2 py-1 rounded bg-rose-50 text-rose-800 font-semibold hover:bg-rose-100 cursor-pointer"
                          >
                            Hapus
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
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

      {/* Modal Preview Bukti */}
      {previewUrl && (
        <div
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
          onClick={() => setPreviewUrl(null)}
          role="dialog"
          aria-modal="true"
          aria-label="Preview Bukti Kunjungan"
        >
          <div className="bg-white rounded-2xl max-w-2xl w-full p-4 space-y-3" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b pb-2">
              <span className="font-bold text-sm text-[#0B1F3A]">Preview Bukti Kunjungan</span>
              <button
                type="button"
                onClick={() => setPreviewUrl(null)}
                aria-label="Tutup preview"
                className="p-1 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            {previewUrl.toLowerCase().endsWith(".pdf") ? (
              <iframe src={previewUrl} className="w-full h-[70vh] rounded-xl border" title="Preview PDF" />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={previewUrl} alt="Bukti Kunjungan" className="max-h-[70vh] mx-auto rounded-xl object-contain" />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
