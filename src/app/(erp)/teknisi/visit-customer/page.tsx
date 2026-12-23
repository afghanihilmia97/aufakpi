"use client";

import React, { useEffect, useMemo, useState } from "react";
import { uploadFileDirectToSupabase } from "@/lib/client-upload";
import {
  UserCheck,
  Plus,
  Search,
  X,
  Download,
  Image as ImageIcon,
  CheckCircle2,
  AlertTriangle,
} from "lucide-react";
import { YearMonthFilter, formatPeriodSuffix } from "@/components/teknisi/MonthPeriodFilter";
import { PageSizeSelect, TablePaginationBar } from "@/components/ui/TablePagination";
import { useTablePagination } from "@/hooks/useTablePagination";

interface BranchItem {
  id: string;
  code: string;
  name: string;
}

interface RentalMachine {
  id: string;
  sn: string;
  machine_type: string;
  client_pt: string;
  address: string | null;
  branch_name: string;
}

interface CustomerVisit {
  id: string;
  visit_date: string;
  rental_machine_id: string | null;
  client_name: string;
  branch_name: string;
  location: string | null;
  machine_type: string | null;
  sn: string | null;
  pic_name: string | null;
  pic_phone: string | null;
  visitor_name: string;
  visit_purpose: string;
  satisfaction_level: "PUAS" | "CUKUP" | "KELUHAN";
  status: "TERJADWAL" | "SELESAI" | "DIBATALKAN";
  notes: string | null;
  photo_url: string | null;
  created_at: string;
}

const VISIT_PURPOSES = [
  "Cek Kepuasan & Relasi",
  "Audit Kualitas Mesin",
  "Handle Komplain",
  "Evaluasi Kontrak",
  "Lainnya",
];

const SATISFACTION_BADGE: Record<string, { label: string; cls: string }> = {
  PUAS: { label: "Puas", cls: "bg-emerald-100 text-emerald-900 border-emerald-200" },
  CUKUP: { label: "Cukup", cls: "bg-amber-100 text-amber-900 border-amber-200" },
  KELUHAN: { label: "Ada Keluhan", cls: "bg-rose-100 text-rose-800 border-rose-200" },
};

const STATUS_BADGE: Record<string, { label: string; cls: string }> = {
  TERJADWAL: { label: "Terjadwal", cls: "bg-sky-100 text-sky-900 border-sky-200" },
  SELESAI: { label: "Selesai", cls: "bg-emerald-100 text-emerald-900 border-emerald-200" },
  DIBATALKAN: { label: "Dibatalkan", cls: "bg-slate-100 text-slate-600 border-slate-200" },
};

function normalizeBranchToken(val: string | null | undefined): string {
  return String(val || "")
    .trim()
    .toLowerCase()
    .replace(/^cabang\s+/i, "")
    .replace(/\(.*?\)/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function matchesSelectedBranch(
  machineBranch: string | null | undefined,
  selectedBranchName: string,
  branches: BranchItem[]
): boolean {
  if (!selectedBranchName.trim()) return false;
  const rawMachine = String(machineBranch || "").trim().toLowerCase();
  const normMachine = normalizeBranchToken(machineBranch);
  const normSelected = normalizeBranchToken(selectedBranchName);
  if (!normMachine || !normSelected) return false;
  if (normMachine === normSelected) return true;

  const branchObj = branches.find(
    (b) =>
      normalizeBranchToken(b.name) === normSelected ||
      b.code.trim().toLowerCase() === normSelected
  );
  if (branchObj) {
    const codeLower = branchObj.code.trim().toLowerCase();
    if (
      rawMachine === codeLower ||
      normMachine === codeLower ||
      rawMachine.includes(`(${codeLower})`)
    ) {
      return true;
    }
  }
  return false;
}

export default function TeknisiVisitCustomerPage() {
  const [visits, setVisits] = useState<CustomerVisit[]>([]);
  const [branches, setBranches] = useState<BranchItem[]>([]);
  const [rentalMachines, setRentalMachines] = useState<RentalMachine[]>([]);
  const [viewer, setViewer] = useState<{ id: string; role: string; full_name: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const [branchFilter, setBranchFilter] = useState("ALL");
  const [yearFilter, setYearFilter] = useState("");
  const [monthFilter, setMonthFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [search, setSearch] = useState("");

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [rentalSearch, setRentalSearch] = useState("");
  const machinesLoadedRef = React.useRef(false);

  const todayIso = new Date().toISOString().slice(0, 10);
  const [form, setForm] = useState({
    visit_date: todayIso,
    rental_machine_id: "",
    client_name: "",
    branch_name: "",
    location: "",
    machine_type: "",
    sn: "",
    pic_name: "",
    pic_phone: "",
    visitor_name: "",
    visit_purpose: "Cek Kepuasan & Relasi",
    satisfaction_level: "PUAS" as "PUAS" | "CUKUP" | "KELUHAN",
    status: "TERJADWAL" as "TERJADWAL" | "SELESAI" | "DIBATALKAN",
    notes: "",
    photo_url: "",
  });

  async function loadAll() {
    setLoading(true);
    setErrorMsg("");
    try {
      const qs = new URLSearchParams();
      if (branchFilter !== "ALL") qs.set("branch", branchFilter);
      if (yearFilter) qs.set("year", yearFilter);
      if (monthFilter) qs.set("month", monthFilter);
      if (statusFilter !== "ALL") qs.set("status", statusFilter);
      if (machinesLoadedRef.current) qs.set("includeMachines", "0");
      const res = await fetch(`/api/teknisi/visit-customer?${qs.toString()}`);
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error || "Gagal memuat data visit customer existing.");
      } else {
        setVisits(json.data || []);
        const br: BranchItem[] = json.branches || [];
        setBranches(br);
        if (Array.isArray(json.rentalMachines)) {
          setRentalMachines(json.rentalMachines);
          machinesLoadedRef.current = true;
        }
        if (json.viewer) {
          setViewer(json.viewer);
          setForm((prev) => ({
            ...prev,
            visitor_name: prev.visitor_name || json.viewer.full_name || "",
            branch_name: br.length === 1 ? br[0].name : prev.branch_name || "",
          }));
        }
      }
    } catch {
      setErrorMsg("Koneksi terganggu saat memuat data visit customer.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [branchFilter, yearFilter, monthFilter, statusFilter]);

  const hasNoBranch = !loading && viewer?.role === "KEPALA_TEKNISI" && branches.length === 0;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return visits;
    return visits.filter((v) =>
      `${v.client_name} ${v.branch_name} ${v.location || ""} ${v.sn || ""} ${v.machine_type || ""} ${v.pic_name || ""} ${v.visitor_name} ${v.notes || ""}`
        .toLowerCase()
        .includes(q)
    );
  }, [visits, search]);

  const kpi = useMemo(() => {
    const total = filtered.length;
    const terjadwal = filtered.filter((v) => v.status === "TERJADWAL").length;
    const selesai = filtered.filter((v) => v.status === "SELESAI").length;
    const keluhan = filtered.filter((v) => v.satisfaction_level === "KELUHAN").length;
    return { total, terjadwal, selesai, keluhan };
  }, [filtered]);

  const pagination = useTablePagination(filtered, 20);

  const branchFilteredMachines = useMemo(() => {
    if (!form.branch_name) return [];
    return rentalMachines.filter((m) =>
      matchesSelectedBranch(m.branch_name, form.branch_name, branches)
    );
  }, [rentalMachines, form.branch_name, branches]);

  const searchedBranchMachines = useMemo(() => {
    const q = rentalSearch.trim().toLowerCase();
    if (!q) return branchFilteredMachines.slice(0, 80);
    return branchFilteredMachines
      .filter((m) =>
        `${m.client_pt} ${m.sn} ${m.machine_type} ${m.branch_name} ${m.address || ""}`
          .toLowerCase()
          .includes(q)
      )
      .slice(0, 80);
  }, [branchFilteredMachines, rentalSearch]);

  function handleBranchChange(nextBranch: string) {
    setRentalSearch("");
    setForm((prev) => ({
      ...prev,
      branch_name: nextBranch,
      rental_machine_id: "",
      client_name: "",
      machine_type: "",
      sn: "",
      location: "",
    }));
  }

  function resetForm() {
    setEditingId(null);
    setRentalSearch("");
    setForm({
      visit_date: todayIso,
      rental_machine_id: "",
      client_name: "",
      branch_name: branches.length === 1 ? branches[0].name : "",
      location: "",
      machine_type: "",
      sn: "",
      pic_name: "",
      pic_phone: "",
      visitor_name: viewer?.full_name || "",
      visit_purpose: "Cek Kepuasan & Relasi",
      satisfaction_level: "PUAS",
      status: "TERJADWAL",
      notes: "",
      photo_url: "",
    });
  }

  async function handleUploadPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setErrorMsg("");
    try {
      const url = await uploadFileDirectToSupabase(file, "transaction-proofs", "visit-customer");
      setForm((p) => ({ ...p, photo_url: url }));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Gagal mengunggah foto dokumentasi.");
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
      const url = editingId ? `/api/teknisi/visit-customer/${editingId}` : "/api/teknisi/visit-customer";
      const method = editingId ? "PATCH" : "POST";
      const payload = {
        ...form,
        rental_machine_id: form.rental_machine_id || null,
        location: form.location || null,
        machine_type: form.machine_type || null,
        sn: form.sn || null,
        pic_name: form.pic_name || null,
        pic_phone: form.pic_phone || null,
        notes: form.notes || null,
        photo_url: form.photo_url || null,
      };
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (res.ok) {
        setStatusMsg(
          editingId
            ? "Data visit customer berhasil diperbarui."
            : form.satisfaction_level === "KELUHAN"
              ? "Visit customer tersimpan & notifikasi keluhan terkirim ke Manager Teknisi."
              : "Data visit customer existing berhasil ditambahkan."
        );
        resetForm();
        setShowForm(false);
        loadAll();
      } else {
        setErrorMsg(json.error || "Gagal menyimpan data visit customer.");
      }
    } catch {
      setErrorMsg("Kesalahan jaringan saat menyimpan data.");
    } finally {
      setSaving(false);
    }
  }

  async function handleQuickComplete(v: CustomerVisit) {
    setStatusMsg("");
    setErrorMsg("");
    const res = await fetch(`/api/teknisi/visit-customer/${v.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "SELESAI" }),
    });
    const json = await res.json().catch(() => ({}));
    if (res.ok) {
      setStatusMsg(`Visit ke ${v.client_name} ditandai Selesai.`);
      loadAll();
    } else {
      setErrorMsg(json.error || "Gagal memperbarui status.");
    }
  }

  async function handleDelete(v: CustomerVisit) {
    if (!window.confirm(`Hapus data visit customer ${v.client_name} tanggal ${v.visit_date}?`)) return;
    const res = await fetch(`/api/teknisi/visit-customer/${v.id}`, { method: "DELETE" });
    const json = await res.json().catch(() => ({}));
    if (res.ok) {
      setStatusMsg("Data visit customer berhasil dihapus.");
      loadAll();
    } else {
      setErrorMsg(json.error || "Gagal menghapus data.");
    }
  }

  function handleExportCsv() {
    const headers = [
      "No",
      "Tanggal",
      "Klien / PT",
      "Tipe Mesin",
      "SN",
      "Cabang",
      "Lokasi",
      "PIC Klien",
      "No WA PIC",
      "Kepala Teknisi",
      "Tujuan Visit",
      "Kepuasan",
      "Status",
      "Catatan",
    ];
    const lines = [
      headers.join(","),
      ...filtered.map((v, idx) =>
        [
          idx + 1,
          v.visit_date,
          `"${String(v.client_name).replace(/"/g, '""')}"`,
          `"${String(v.machine_type || "").replace(/"/g, '""')}"`,
          v.sn || "",
          v.branch_name,
          `"${String(v.location || "").replace(/"/g, '""')}"`,
          `"${String(v.pic_name || "").replace(/"/g, '""')}"`,
          v.pic_phone || "",
          `"${String(v.visitor_name).replace(/"/g, '""')}"`,
          `"${String(v.visit_purpose).replace(/"/g, '""')}"`,
          v.satisfaction_level,
          v.status,
          `"${String(v.notes || "").replace(/"/g, '""')}"`,
        ].join(",")
      ),
    ];
    const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `visit-customer-existing-${formatPeriodSuffix(yearFilter, monthFilter)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#0B1F3A] flex items-center gap-2">
            <UserCheck className="w-6 h-6 text-sky-600" aria-hidden="true" /> Visit Customer Existing
          </h1>
          <p className="text-sm text-slate-600">
            Pencatatan kunjungan relasi &amp; audit kualitas mesin pada pelanggan sewa existing oleh Kepala Teknisi.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-[#0B1F3A] hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" /> Export CSV
          </button>
          <button
            type="button"
            onClick={() => {
              if (showForm && !editingId) setShowForm(false);
              else {
                resetForm();
                setShowForm(true);
              }
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#122C52] cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" /> Tambah Visit Customer
          </button>
        </div>
      </div>

      {hasNoBranch && (
        <div role="alert" className="rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-900 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" aria-hidden="true" />
          <span>Wilayah cabang akun Anda belum diatur. Hubungi Manager Teknisi untuk mengatur cabang di menu Users &amp; Akses.</span>
        </div>
      )}

      {/* 4 Kartu KPI */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <div className="text-xs font-semibold text-slate-600">Total Visit Bulan Ini</div>
          <div className="text-2xl font-extrabold text-[#0B1F3A] mt-0.5">{kpi.total}</div>
        </div>
        <div className="bg-white rounded-2xl border border-sky-200 p-4">
          <div className="text-xs font-semibold text-sky-800">Terjadwal</div>
          <div className="text-2xl font-extrabold text-sky-800 mt-0.5">{kpi.terjadwal}</div>
        </div>
        <div className="bg-white rounded-2xl border border-emerald-200 p-4">
          <div className="text-xs font-semibold text-emerald-800">Selesai</div>
          <div className="text-2xl font-extrabold text-emerald-800 mt-0.5">{kpi.selesai}</div>
        </div>
        <div className="bg-white rounded-2xl border border-rose-200 p-4">
          <div className="text-xs font-semibold text-rose-800">Perlu Atensi / Keluhan</div>
          <div className="text-2xl font-extrabold text-rose-700 mt-0.5">{kpi.keluhan}</div>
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

      {/* Form Tambah / Edit */}
      {showForm && (
        <form onSubmit={handleSubmit} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#0B1F3A]">
              {editingId ? "Edit Visit Customer Existing" : "Tambah Visit Customer Existing"}
            </h2>
            <button type="button" onClick={() => setShowForm(false)} className="p-1 cursor-pointer"><X className="w-4 h-4 text-slate-600" /></button>
          </div>

          {/* Langkah 1: Pilih Cabang -> Langkah 2: Pilih Customer dari Data Mesin Sewa */}
          <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-bold text-[#0F1C2E]">
                Pilih Cabang &amp; Customer dari Data Mesin Sewa (Auto-Fill)
              </div>
              <span className="text-[11px] font-semibold text-indigo-900 bg-white border border-indigo-200 px-2.5 py-0.5 rounded-full">
                {form.branch_name
                  ? `${branchFilteredMachines.length.toLocaleString("id-ID")} unit tersedia di Cabang ${form.branch_name}`
                  : "Pilih cabang terlebih dahulu"}
              </span>
            </div>

            {/* Langkah 1: Pilih Cabang */}
            <div>
              <label htmlFor="vc-branch-select" className="block text-[11px] font-bold text-[#0F1C2E] mb-1">
                Langkah 1: Pilih Cabang *
              </label>
              <select
                id="vc-branch-select"
                required
                value={form.branch_name}
                onChange={(e) => handleBranchChange(e.target.value)}
                disabled={branches.length === 1}
                className="w-full sm:max-w-sm px-3 py-2 rounded-xl border border-indigo-300 text-xs font-semibold bg-white text-[#0F1C2E] cursor-pointer disabled:bg-slate-100 disabled:cursor-not-allowed"
              >
                {branches.length !== 1 && <option value="">-- Pilih Cabang --</option>}
                {branches.map((b) => (
                  <option key={b.id} value={b.name}>
                    {b.name} ({b.code})
                  </option>
                ))}
              </select>
            </div>

            {/* Langkah 2: Cari & Pilih Customer / PT sesuai Cabang */}
            <div className="space-y-1.5">
              <label htmlFor="vc-rental-search" className="block text-[11px] font-bold text-[#0F1C2E]">
                Langkah 2: Cari &amp; Pilih Customer / PT (Database Mesin Sewa Cabang Terpilih)
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  id="vc-rental-search"
                  type="text"
                  disabled={!form.branch_name}
                  value={rentalSearch}
                  onChange={(e) => setRentalSearch(e.target.value)}
                  placeholder={
                    form.branch_name
                      ? `Cari Klien / PT, SN, atau Tipe Mesin di Cabang ${form.branch_name}...`
                      : "-- Pilih Cabang terlebih dahulu --"
                  }
                  className="w-full px-3 py-2 rounded-xl border border-indigo-200 text-xs bg-white disabled:bg-slate-100 disabled:text-slate-400"
                />
                <select
                  aria-label="Pilih customer mesin sewa"
                  disabled={!form.branch_name}
                  value={form.rental_machine_id}
                  onChange={(e) => {
                    const mid = e.target.value;
                    const picked = branchFilteredMachines.find((m) => m.id === mid);
                    if (!picked) {
                      setForm((p) => ({ ...p, rental_machine_id: "" }));
                      return;
                    }
                    setForm((p) => ({
                      ...p,
                      rental_machine_id: picked.id,
                      client_name: picked.client_pt,
                      location: picked.address || p.location,
                      machine_type: picked.machine_type,
                      sn: picked.sn,
                    }));
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-indigo-200 text-xs bg-white cursor-pointer disabled:bg-slate-100 disabled:text-slate-400 disabled:cursor-not-allowed"
                >
                  <option value="">
                    {form.branch_name
                      ? `-- Pilih Customer Cabang ${form.branch_name} (atau isi manual di bawah) --`
                      : "-- Pilih Cabang terlebih dahulu --"}
                  </option>
                  {searchedBranchMachines.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.client_pt} | {m.sn} ({m.machine_type})
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Tanggal Visit *</label>
              <input type="date" required value={form.visit_date} onChange={(e) => setForm({ ...form, visit_date: e.target.value })} className="w-full px-3 py-2 rounded-xl border text-xs" />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Klien / PT *</label>
              <input type="text" required value={form.client_name} onChange={(e) => setForm({ ...form, client_name: e.target.value })} placeholder="Otomatis terisi atau ketik manual" className="w-full px-3 py-2 rounded-xl border text-xs" />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Lokasi / Alamat</label>
              <input type="text" value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} placeholder="Kawasan Industri / Alamat" className="w-full px-3 py-2 rounded-xl border text-xs" />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Tipe Mesin</label>
              <input type="text" value={form.machine_type} onChange={(e) => setForm({ ...form, machine_type: e.target.value })} placeholder="Canon IRA400" className="w-full px-3 py-2 rounded-xl border text-xs" />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Serial Number (SN)</label>
              <input type="text" value={form.sn} onChange={(e) => setForm({ ...form, sn: e.target.value })} className="w-full px-3 py-2 rounded-xl border text-xs font-mono" />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Nama PIC Klien</label>
              <input type="text" value={form.pic_name} onChange={(e) => setForm({ ...form, pic_name: e.target.value })} placeholder="Pak Budi (GA)" className="w-full px-3 py-2 rounded-xl border text-xs" />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">No. WA PIC</label>
              <input type="text" value={form.pic_phone} onChange={(e) => setForm({ ...form, pic_phone: e.target.value })} placeholder="0812..." className="w-full px-3 py-2 rounded-xl border text-xs" />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Nama Kepala Teknisi *</label>
              <input type="text" required value={form.visitor_name} onChange={(e) => setForm({ ...form, visitor_name: e.target.value })} className="w-full px-3 py-2 rounded-xl border text-xs" />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Tujuan Visit</label>
              <select value={form.visit_purpose} onChange={(e) => setForm({ ...form, visit_purpose: e.target.value })} className="w-full px-3 py-2 rounded-xl border text-xs bg-white cursor-pointer">
                {VISIT_PURPOSES.map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Tingkat Kepuasan Klien</label>
              <select value={form.satisfaction_level} onChange={(e) => setForm({ ...form, satisfaction_level: e.target.value as CustomerVisit["satisfaction_level"] })} className="w-full px-3 py-2 rounded-xl border text-xs bg-white cursor-pointer">
                <option value="PUAS">Puas</option>
                <option value="CUKUP">Cukup</option>
                <option value="KELUHAN">Ada Keluhan</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Status</label>
              <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as CustomerVisit["status"] })} className="w-full px-3 py-2 rounded-xl border text-xs bg-white cursor-pointer">
                <option value="TERJADWAL">Terjadwal</option>
                <option value="SELESAI">Selesai</option>
                <option value="DIBATALKAN">Dibatalkan</option>
              </select>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Catatan / Masukan Klien &amp; Tindak Lanjut</label>
              <textarea rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Kondisi mesin, masukan PIC klien, kebutuhan spare part/kontrak..." className="w-full px-3 py-2 rounded-xl border text-xs" />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Foto Dokumentasi (Opsional)</label>
              <div className="flex items-center gap-2 pt-1">
                <input type="file" accept="image/jpeg,image/png,image/webp,.pdf" onChange={handleUploadPhoto} className="text-xs w-full" />
                {uploading && <span className="text-[11px] text-sky-700 shrink-0">Upload...</span>}
                {form.photo_url && (
                  <button type="button" onClick={() => setPreviewUrl(form.photo_url)} className="text-[11px] font-semibold text-emerald-700 underline shrink-0 cursor-pointer">
                    Lihat
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="flex gap-2">
            <button type="submit" disabled={saving || uploading || hasNoBranch} className="px-5 py-2 rounded-xl bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#122C52] disabled:opacity-50 cursor-pointer">
              {saving ? "Menyimpan..." : editingId ? "Simpan Perubahan" : "Simpan Visit Customer"}
            </button>
            <button type="button" onClick={() => setShowForm(false)} className="px-4 py-2 rounded-xl border text-xs cursor-pointer">Batal</button>
          </div>
        </form>
      )}

      {/* Filter & Tabel */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[200px] max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" aria-hidden="true" />
            <input type="text" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Cari nama klien, SN, catatan..." className="w-full pl-9 pr-3 py-2 rounded-xl border text-xs" />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <YearMonthFilter
              idPrefix="visit-customer"
              year={yearFilter}
              month={monthFilter}
              onYearChange={setYearFilter}
              onMonthChange={setMonthFilter}
            />
            <select aria-label="Filter status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="px-3 py-2 rounded-xl border text-xs bg-white font-semibold cursor-pointer">
              <option value="ALL">Semua Status</option>
              <option value="TERJADWAL">Terjadwal</option>
              <option value="SELESAI">Selesai</option>
              <option value="DIBATALKAN">Dibatalkan</option>
            </select>
            <select aria-label="Filter cabang" value={branchFilter} onChange={(e) => setBranchFilter(e.target.value)} className="px-3 py-2 rounded-xl border text-xs bg-white font-semibold cursor-pointer">
              <option value="ALL">Semua Cabang ({branches.length})</option>
              {branches.map((b) => <option key={b.id} value={b.name}>{b.name} ({b.code})</option>)}
            </select>
            <PageSizeSelect id="visit-customer-pagesize" value={pagination.pageSize} onChange={pagination.setPageSize} />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left whitespace-nowrap">
            <thead className="bg-[#0B1F3A] text-white">
              <tr>
                <th className="p-2.5">No</th>
                <th className="p-2.5">Tanggal</th>
                <th className="p-2.5">Klien / PT</th>
                <th className="p-2.5">Cabang &amp; Lokasi</th>
                <th className="p-2.5">PIC Klien</th>
                <th className="p-2.5">Kepala Teknisi</th>
                <th className="p-2.5">Tujuan Visit</th>
                <th className="p-2.5 text-center">Kepuasan</th>
                <th className="p-2.5 text-center">Status</th>
                <th className="p-2.5 text-center">Foto</th>
                <th className="p-2.5 text-center">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={11} className="p-6 text-center text-slate-500">Memuat daftar visit customer...</td></tr>
              ) : filtered.length === 0 ? (
                <tr><td colSpan={11} className="p-6 text-center text-slate-500">Belum ada data visit customer pada filter ini.</td></tr>
              ) : (
                pagination.paginatedItems.map((v, idx) => {
                  const sat = SATISFACTION_BADGE[v.satisfaction_level] || SATISFACTION_BADGE.PUAS;
                  const st = STATUS_BADGE[v.status] || STATUS_BADGE.TERJADWAL;
                  return (
                    <tr key={v.id} className="border-b hover:bg-slate-50/70 align-top">
                      <td className="p-2.5">{pagination.startIndex + idx + 1}</td>
                      <td className="p-2.5 font-semibold text-[#0B1F3A]">{v.visit_date}</td>
                      <td className="p-2.5 whitespace-normal max-w-[220px]">
                        <div className="font-semibold text-[#0B1F3A]">{v.client_name}</div>
                        {(v.machine_type || v.sn) && (
                          <div className="text-[10px] text-slate-500 font-mono">
                            {v.machine_type || ""} {v.sn ? `| SN: ${v.sn}` : ""}
                          </div>
                        )}
                        {v.notes && <div className="text-[10px] text-slate-600 mt-0.5 line-clamp-2">{v.notes}</div>}
                      </td>
                      <td className="p-2.5 whitespace-normal max-w-[180px]">
                        <div className="font-semibold">{v.branch_name}</div>
                        {v.location && <div className="text-[10px] text-slate-500">{v.location}</div>}
                      </td>
                      <td className="p-2.5">
                        <div>{v.pic_name || "-"}</div>
                        {v.pic_phone && <div className="text-[10px] text-slate-500">{v.pic_phone}</div>}
                      </td>
                      <td className="p-2.5 font-semibold">{v.visitor_name}</td>
                      <td className="p-2.5">{v.visit_purpose}</td>
                      <td className="p-2.5 text-center">
                        <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${sat.cls}`}>
                          {sat.label}
                        </span>
                      </td>
                      <td className="p-2.5 text-center">
                        <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${st.cls}`}>
                          {st.label}
                        </span>
                      </td>
                      <td className="p-2.5 text-center">
                        {v.photo_url ? (
                          <button type="button" onClick={() => setPreviewUrl(v.photo_url)} className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 font-semibold hover:bg-emerald-100 cursor-pointer">
                            <ImageIcon className="w-3 h-3" aria-hidden="true" /> Lihat
                          </button>
                        ) : (
                          <span className="text-slate-400">-</span>
                        )}
                      </td>
                      <td className="p-2.5 text-center">
                        <div className="flex items-center justify-center gap-1">
                          {v.status !== "SELESAI" && v.status !== "DIBATALKAN" && (
                            <button
                              type="button"
                              onClick={() => handleQuickComplete(v)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-50 text-emerald-800 font-semibold hover:bg-emerald-100 cursor-pointer"
                            >
                              <CheckCircle2 className="w-3 h-3" aria-hidden="true" /> Selesai
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(v.id);
                              setRentalSearch("");
                              setForm({
                                visit_date: v.visit_date,
                                rental_machine_id: v.rental_machine_id || "",
                                client_name: v.client_name,
                                branch_name: v.branch_name,
                                location: v.location || "",
                                machine_type: v.machine_type || "",
                                sn: v.sn || "",
                                pic_name: v.pic_name || "",
                                pic_phone: v.pic_phone || "",
                                visitor_name: v.visitor_name,
                                visit_purpose: v.visit_purpose,
                                satisfaction_level: v.satisfaction_level,
                                status: v.status,
                                notes: v.notes || "",
                                photo_url: v.photo_url || "",
                              });
                              setShowForm(true);
                              window.scrollTo({ top: 0, behavior: "smooth" });
                            }}
                            className="px-2 py-1 rounded bg-sky-50 text-[#0B1F3A] font-semibold hover:bg-sky-100 cursor-pointer"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(v)}
                            className="px-2 py-1 rounded bg-rose-50 text-rose-800 font-semibold hover:bg-rose-100 cursor-pointer"
                          >
                            Hapus
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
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
            className="px-0 pb-0"
          />
        )}
      </div>

      {/* Modal Preview Foto */}
      {previewUrl && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4" onClick={() => setPreviewUrl(null)}>
          <div className="bg-white rounded-2xl max-w-2xl w-full p-4 space-y-3" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b pb-2">
              <span className="font-bold text-sm text-[#0B1F3A]">Dokumentasi Visit Customer</span>
              <button type="button" onClick={() => setPreviewUrl(null)} className="p-1 cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            {previewUrl.toLowerCase().endsWith(".pdf") ? (
              <iframe src={previewUrl} className="w-full h-[70vh] rounded-xl border" title="Preview PDF" />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={previewUrl} alt="Dokumentasi visit customer" className="max-h-[70vh] mx-auto rounded-xl object-contain" />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
