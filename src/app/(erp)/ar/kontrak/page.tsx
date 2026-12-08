"use client";

import { NumericInput } from "@/components/ui/NumericInput";

import React, { useEffect, useMemo, useState } from "react";
import { FileSignature, Plus, Search, X, Calculator, CheckCircle2, AlertTriangle } from "lucide-react";
import { formatRupiahAr } from "@/lib/ar-helpers";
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
  branch_name: string;
}

interface ArContract {
  id: string;
  rental_machine_id: string | null;
  client_name: string;
  branch_name: string;
  machine_type: string | null;
  sn: string | null;
  contract_type: "SEWA" | "BELI" | "PART";
  monthly_fee: number;
  free_copy: number;
  over_copy_rate: number;
  top_days: number;
  pic_finance_name: string | null;
  pic_finance_phone: string | null;
  npwp: string | null;
  status: "AKTIF" | "NONAKTIF" | "SELESAI";
}

interface PmBillingRow {
  pm_report_id: string;
  pm_date: string;
  contract_id: string;
  client_name: string;
  branch_name: string;
  machine_type: string | null;
  sn: string | null;
  technician_name: string;
  counter_start: number;
  counter_end: number;
  usage_copy: number;
  free_copy: number;
  over_copy: number;
  over_copy_rate: number;
  monthly_fee: number;
  over_copy_charge: number;
  subtotal: number;
  ppn_amount: number;
  total_amount: number;
  top_days: number;
  already_invoiced: boolean;
}

function getCurrentYm() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function addDaysIso(baseIso: string, days: number) {
  const d = new Date(`${baseIso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export default function ArKontrakPage() {
  const [tab, setTab] = useState<"CONTRACTS" | "PM_BILLING">("CONTRACTS");
  const [branches, setBranches] = useState<BranchItem[]>([]);
  const [contracts, setContracts] = useState<ArContract[]>([]);
  const [rentalMachines, setRentalMachines] = useState<RentalMachine[]>([]);
  const [pmRows, setPmRows] = useState<PmBillingRow[]>([]);
  const [viewerRole, setViewerRole] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [creatingPmId, setCreatingPmId] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  const [branchFilter, setBranchFilter] = useState("ALL");
  const [search, setSearch] = useState("");
  const [pmMonth, setPmMonth] = useState(getCurrentYm);

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [rentalSearch, setRentalSearch] = useState("");
  const [form, setForm] = useState({
    rental_machine_id: "",
    client_name: "",
    branch_name: "",
    machine_type: "",
    sn: "",
    contract_type: "SEWA" as "SEWA" | "BELI" | "PART",
    monthly_fee: 0,
    free_copy: 0,
    over_copy_rate: 0,
    top_days: 30,
    pic_finance_name: "",
    pic_finance_phone: "",
    npwp: "",
    status: "AKTIF" as "AKTIF" | "NONAKTIF" | "SELESAI",
  });

  async function loadAll() {
    setLoading(true);
    setErrorMsg("");
    try {
      const qs = new URLSearchParams();
      if (branchFilter !== "ALL") qs.set("branch", branchFilter);
      if (pmMonth) qs.set("pmMonth", pmMonth);
      const res = await fetch(`/api/ar/contracts?${qs.toString()}`);
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error || "Gagal memuat data kontrak AR.");
      } else {
        const br: BranchItem[] = json.branches || [];
        setBranches(br);
        setContracts(json.contracts || []);
        setRentalMachines(json.rentalMachines || []);
        setPmRows(json.pmBillingRows || []);
        if (json.viewer?.role) setViewerRole(json.viewer.role);
        if (br.length === 1) {
          setForm((prev) => ({ ...prev, branch_name: br[0].name }));
        }
      }
    } catch {
      setErrorMsg("Koneksi terganggu saat memuat data kontrak.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [branchFilter, pmMonth]);

  const canDelete = viewerRole === "ADMIN" || viewerRole === "MANAGER_AR";
  const hasNoBranch = !loading && viewerRole === "STAFF_AR" && branches.length === 0;

  const filteredContracts = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return contracts;
    return contracts.filter((c) =>
      `${c.client_name} ${c.branch_name} ${c.machine_type || ""} ${c.sn || ""} ${c.pic_finance_name || ""}`
        .toLowerCase()
        .includes(q)
    );
  }, [contracts, search]);

  const pagination = useTablePagination(filteredContracts, 20);

  function resetForm() {
    setEditingId(null);
    setRentalSearch("");
    setForm({
      rental_machine_id: "",
      client_name: "",
      branch_name: branches.length === 1 ? branches[0].name : branches[0]?.name || "",
      machine_type: "",
      sn: "",
      contract_type: "SEWA",
      monthly_fee: 0,
      free_copy: 0,
      over_copy_rate: 0,
      top_days: 30,
      pic_finance_name: "",
      pic_finance_phone: "",
      npwp: "",
      status: "AKTIF",
    });
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setStatusMsg("");
    setErrorMsg("");
    try {
      const method = editingId ? "PATCH" : "POST";
      const body = editingId ? { id: editingId, ...form } : form;
      const res = await fetch("/api/ar/contracts", {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (res.ok) {
        setStatusMsg(editingId ? "Kontrak berhasil diperbarui." : "Kontrak AR baru berhasil ditambahkan.");
        resetForm();
        setShowForm(false);
        loadAll();
      } else {
        setErrorMsg(json.error || "Gagal menyimpan kontrak.");
      }
    } catch {
      setErrorMsg("Kesalahan jaringan saat menyimpan kontrak.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(c: ArContract) {
    if (!window.confirm(`Hapus kontrak ${c.client_name} (${c.sn || c.contract_type})?`)) return;
    const res = await fetch(`/api/ar/contracts?id=${encodeURIComponent(c.id)}`, { method: "DELETE" });
    const json = await res.json().catch(() => ({}));
    if (res.ok) {
      setStatusMsg("Kontrak berhasil dihapus.");
      loadAll();
    } else {
      setErrorMsg(json.error || "Gagal menghapus kontrak.");
    }
  }

  async function handleCreateInvoiceFromPm(row: PmBillingRow) {
    setCreatingPmId(row.pm_report_id);
    setStatusMsg("");
    setErrorMsg("");
    try {
      const todayIso = new Date().toISOString().slice(0, 10);
      const dueDate = addDaysIso(todayIso, row.top_days || 30);
      const notes = `Billing PM ${pmMonth}: Counter ${Number(row.counter_start || 0).toLocaleString("id-ID")} -> ${Number(row.counter_end || 0).toLocaleString("id-ID")} (${Number(row.usage_copy || 0).toLocaleString("id-ID")} copy, Free ${Number(row.free_copy || 0).toLocaleString("id-ID")}, Over-Copy ${Number(row.over_copy || 0).toLocaleString("id-ID")} x ${formatRupiahAr(row.over_copy_rate)})`;
      const res = await fetch("/api/ar/invoices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contract_id: row.contract_id,
          pm_report_id: row.pm_report_id,
          client_name: row.client_name,
          branch_name: row.branch_name,
          category: "SEWA",
          billing_period: pmMonth,
          issue_date: todayIso,
          due_date: dueDate,
          subtotal: row.subtotal,
          include_ppn: true,
          ppn_amount: row.ppn_amount,
          status: "TERKIRIM",
          notes,
        }),
      });
      const json = await res.json();
      if (res.ok) {
        setStatusMsg(`Invoice ${json.data?.invoice_number || ""} untuk ${row.client_name} berhasil dibuat!`);
        loadAll();
      } else {
        setErrorMsg(json.error || "Gagal membuat invoice dari PM.");
      }
    } catch {
      setErrorMsg("Kesalahan jaringan saat membuat invoice.");
    } finally {
      setCreatingPmId(null);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#0B1F3A] flex items-center gap-2">
            <FileSignature className="w-6 h-6 text-sky-600" aria-hidden="true" /> Kontrak &amp; Billing Counter
          </h1>
          <p className="text-sm text-slate-600">
            Kelola kontrak sewa/beli klien dan hitung tagihan over-copy otomatis dari Laporan PM teknisi.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setTab("CONTRACTS")}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
              tab === "CONTRACTS" ? "bg-[#0B1F3A] text-white" : "bg-white border border-slate-300 text-slate-700"
            }`}
          >
            Kontrak Klien ({contracts.length})
          </button>
          <button
            type="button"
            onClick={() => setTab("PM_BILLING")}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
              tab === "PM_BILLING" ? "bg-sky-600 text-white" : "bg-white border border-slate-300 text-slate-700"
            }`}
          >
            <Calculator className="w-3.5 h-3.5" aria-hidden="true" /> Billing Counter PM ({pmRows.length})
          </button>
          {tab === "CONTRACTS" && (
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
              <Plus className="w-3.5 h-3.5" aria-hidden="true" /> Tambah Kontrak
            </button>
          )}
        </div>
      </div>

      {hasNoBranch && (
        <div role="alert" className="rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-900 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" aria-hidden="true" />
          <span>Wilayah cabang akun Staff AR Anda belum diatur. Hubungi Manager AR untuk mengatur cabang di menu Users &amp; Akses AR.</span>
        </div>
      )}

      {(statusMsg || errorMsg) && (
        <div className="space-y-2">
          {statusMsg && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-900 flex items-center justify-between">
              <span>{statusMsg}</span>
              <button type="button" onClick={() => setStatusMsg("")} aria-label="Tutup" className="cursor-pointer"><X className="w-3.5 h-3.5" /></button>
            </div>
          )}
          {errorMsg && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-800 flex items-center justify-between">
              <span>{errorMsg}</span>
              <button type="button" onClick={() => setErrorMsg("")} aria-label="Tutup" className="cursor-pointer"><X className="w-3.5 h-3.5" /></button>
            </div>
          )}
        </div>
      )}

      {/* TAB 1: KONTRAK KLIEN */}
      {tab === "CONTRACTS" && (
        <>
          {showForm && (
            <form onSubmit={handleSubmit} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-[#0B1F3A]">
                  {editingId ? "Edit Kontrak AR" : "Tambah Kontrak Klien AR"}
                </h2>
                <button type="button" onClick={() => setShowForm(false)} aria-label="Tutup form" className="p-1 cursor-pointer">
                  <X className="w-4 h-4 text-slate-600" />
                </button>
              </div>

              {/* Shortcut Ambil dari Mesin Sewa */}
              <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-3.5 space-y-2">
                <label htmlFor="ar-rental-search" className="block text-[11px] font-bold text-[#0B1F3A]">
                  Ambil dari Mesin Sewa (Opsional, Auto-Fill)
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    id="ar-rental-search"
                    type="text"
                    value={rentalSearch}
                    onChange={(e) => setRentalSearch(e.target.value)}
                    placeholder="Cari SN, Nama Klien / PT, Tipe Mesin..."
                    className="w-full px-3 py-2 rounded-xl border border-indigo-200 text-xs bg-white"
                  />
                  <select
                    aria-label="Pilih unit mesin sewa"
                    value={form.rental_machine_id}
                    onChange={(e) => {
                      const mid = e.target.value;
                      const picked = rentalMachines.find((m) => m.id === mid);
                      if (!picked) {
                        setForm((p) => ({ ...p, rental_machine_id: "" }));
                        return;
                      }
                      setForm((p) => ({
                        ...p,
                        rental_machine_id: picked.id,
                        client_name: picked.client_pt,
                        branch_name: picked.branch_name,
                        machine_type: picked.machine_type,
                        sn: picked.sn,
                      }));
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-indigo-200 text-xs bg-white cursor-pointer"
                  >
                    <option value="">-- Pilih Unit Mesin Sewa (atau isi manual) --</option>
                    {rentalMachines
                      .filter((m) => {
                        const q = rentalSearch.trim().toLowerCase();
                        if (!q) return true;
                        return `${m.sn} ${m.client_pt} ${m.machine_type} ${m.branch_name}`.toLowerCase().includes(q);
                      })
                      .slice(0, 60)
                      .map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.sn} | {m.client_pt} ({m.machine_type} - {m.branch_name})
                        </option>
                      ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Nama Klien / PT *</label>
                  <input type="text" required value={form.client_name} onChange={(e) => setForm({ ...form, client_name: e.target.value })} className="w-full px-3 py-2 rounded-xl border text-xs" />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Cabang *</label>
                  <select required value={form.branch_name} onChange={(e) => setForm({ ...form, branch_name: e.target.value })} className="w-full px-3 py-2 rounded-xl border text-xs bg-white cursor-pointer">
                    <option value="">Pilih Cabang</option>
                    {branches.map((b) => <option key={b.id} value={b.name}>{b.name} ({b.code})</option>)}
                  </select>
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
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Jenis Kontrak</label>
                  <select value={form.contract_type} onChange={(e) => setForm({ ...form, contract_type: e.target.value as "SEWA" | "BELI" | "PART" })} className="w-full px-3 py-2 rounded-xl border text-xs bg-white cursor-pointer">
                    <option value="SEWA">SEWA</option>
                    <option value="BELI">BELI</option>
                    <option value="PART">PART</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Biaya Sewa / Bulan (Rp)</label>
                  <NumericInput min={0} value={form.monthly_fee} onValueChange={(v) => setForm({ ...form, monthly_fee: v })} className="w-full px-3 py-2 rounded-xl border text-xs tabular-nums" />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Free Copy / Bulan</label>
                  <NumericInput min={0} value={form.free_copy} onValueChange={(v) => setForm({ ...form, free_copy: v })} className="w-full px-3 py-2 rounded-xl border text-xs tabular-nums" />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Tarif Over-Copy (Rp/copy)</label>
                  <NumericInput min={0} value={form.over_copy_rate} onValueChange={(v) => setForm({ ...form, over_copy_rate: v })} className="w-full px-3 py-2 rounded-xl border text-xs tabular-nums" />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Term of Payment (Hari)</label>
                  <NumericInput min={0} value={form.top_days} onValueChange={(v) => setForm({ ...form, top_days: v })} className="w-full px-3 py-2 rounded-xl border text-xs tabular-nums" />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">PIC Finance Klien</label>
                  <input type="text" value={form.pic_finance_name} onChange={(e) => setForm({ ...form, pic_finance_name: e.target.value })} placeholder="Ibu Ani" className="w-full px-3 py-2 rounded-xl border text-xs" />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">No. WA Finance Klien</label>
                  <input type="text" value={form.pic_finance_phone} onChange={(e) => setForm({ ...form, pic_finance_phone: e.target.value })} placeholder="0812..." className="w-full px-3 py-2 rounded-xl border text-xs" />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">NPWP &amp; Status</label>
                  <div className="flex gap-1.5">
                    <input type="text" value={form.npwp} onChange={(e) => setForm({ ...form, npwp: e.target.value })} placeholder="NPWP" className="flex-1 px-2.5 py-2 rounded-xl border text-xs" />
                    <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as "AKTIF" | "NONAKTIF" | "SELESAI" })} className="px-2 py-2 rounded-xl border text-xs bg-white cursor-pointer">
                      <option value="AKTIF">AKTIF</option>
                      <option value="NONAKTIF">NONAKTIF</option>
                      <option value="SELESAI">SELESAI</option>
                    </select>
                  </div>
                </div>
              </div>

              <div className="flex gap-2">
                <button type="submit" disabled={saving || hasNoBranch} className="px-5 py-2 rounded-xl bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#122C52] disabled:opacity-50 cursor-pointer">
                  {saving ? "Menyimpan..." : editingId ? "Simpan Perubahan" : "Simpan Kontrak"}
                </button>
                <button type="button" onClick={() => setShowForm(false)} className="px-4 py-2 rounded-xl border text-xs cursor-pointer">Batal</button>
              </div>
            </form>
          )}

          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="relative flex-1 min-w-[200px] max-w-md">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" aria-hidden="true" />
                <input type="text" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Cari klien, SN, tipe mesin, PIC..." className="w-full pl-9 pr-3 py-2 rounded-xl border text-xs" />
              </div>
              <div className="flex flex-wrap items-center gap-2">
              <select aria-label="Filter cabang" value={branchFilter} onChange={(e) => setBranchFilter(e.target.value)} className="px-3 py-2 rounded-xl border text-xs bg-white font-semibold cursor-pointer">
                <option value="ALL">Semua Cabang ({branches.length})</option>
                {branches.map((b) => <option key={b.id} value={b.name}>{b.name} ({b.code})</option>)}
              </select>
              <PageSizeSelect id="ar-kontrak-pagesize" value={pagination.pageSize} onChange={pagination.setPageSize} />
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left whitespace-nowrap">
                <thead className="bg-[#0B1F3A] text-white">
                  <tr>
                    <th className="p-2.5">Klien / PT</th>
                    <th className="p-2.5">Cabang</th>
                    <th className="p-2.5">Mesin &amp; SN</th>
                    <th className="p-2.5 text-right">Sewa / Bln</th>
                    <th className="p-2.5 text-right">Free / Over-Copy</th>
                    <th className="p-2.5">PIC Finance</th>
                    <th className="p-2.5 text-center">TOP</th>
                    <th className="p-2.5 text-center">Status</th>
                    <th className="p-2.5 text-center">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <tr><td colSpan={9} className="p-6 text-center text-slate-500">Memuat data kontrak...</td></tr>
                  ) : filteredContracts.length === 0 ? (
                    <tr><td colSpan={9} className="p-6 text-center text-slate-500">Belum ada kontrak AR terdaftar.</td></tr>
                  ) : (
                    pagination.paginatedItems.map((c) => (
                      <tr key={c.id} className="border-b hover:bg-slate-50/70">
                        <td className="p-2.5 font-semibold text-[#0B1F3A]">
                          {c.client_name}
                          <div className="text-[10px] text-slate-500 font-normal">{c.contract_type}</div>
                        </td>
                        <td className="p-2.5">{c.branch_name}</td>
                        <td className="p-2.5">
                          <div>{c.machine_type || "-"}</div>
                          <div className="text-[10px] font-mono text-slate-500">{c.sn || "-"}</div>
                        </td>
                        <td className="p-2.5 text-right font-bold text-[#0B1F3A]">{formatRupiahAr(c.monthly_fee)}</td>
                        <td className="p-2.5 text-right">
                          <div>{Number(c.free_copy || 0).toLocaleString("id-ID")} copy</div>
                          <div className="text-[10px] text-emerald-700 font-semibold">
                            +{formatRupiahAr(c.over_copy_rate)}/copy
                          </div>
                        </td>
                        <td className="p-2.5">
                          <div>{c.pic_finance_name || "-"}</div>
                          <div className="text-[10px] text-slate-500">{c.pic_finance_phone || ""}</div>
                        </td>
                        <td className="p-2.5 text-center">{c.top_days} hr</td>
                        <td className="p-2.5 text-center">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${c.status === "AKTIF" ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-600"}`}>
                            {c.status}
                          </span>
                        </td>
                        <td className="p-2.5 text-center space-x-1">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(c.id);
                              setForm({
                                rental_machine_id: c.rental_machine_id || "",
                                client_name: c.client_name,
                                branch_name: c.branch_name,
                                machine_type: c.machine_type || "",
                                sn: c.sn || "",
                                contract_type: c.contract_type,
                                monthly_fee: c.monthly_fee,
                                free_copy: c.free_copy,
                                over_copy_rate: c.over_copy_rate,
                                top_days: c.top_days,
                                pic_finance_name: c.pic_finance_name || "",
                                pic_finance_phone: c.pic_finance_phone || "",
                                npwp: c.npwp || "",
                                status: c.status,
                              });
                              setShowForm(true);
                              window.scrollTo({ top: 0, behavior: "smooth" });
                            }}
                            className="px-2 py-1 rounded bg-sky-50 text-[#0B1F3A] font-semibold hover:bg-sky-100 cursor-pointer"
                          >
                            Edit
                          </button>
                          {canDelete && (
                            <button type="button" onClick={() => handleDelete(c)} className="px-2 py-1 rounded bg-rose-50 text-rose-800 font-semibold hover:bg-rose-100 cursor-pointer">
                              Hapus
                            </button>
                          )}
                        </td>
                      </tr>
                    ))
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
        </>
      )}

      {/* TAB 2: BILLING COUNTER DARI LAPORAN PM */}
      {tab === "PM_BILLING" && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-[#0B1F3A]">Billing Counter dari Laporan PM Teknisi</h2>
              <p className="text-xs text-slate-500">
                Menghitung otomatis Over-Copy = MAX(0, Selisih - Free Copy) x Tarif, ditambah Sewa Bulanan &amp; PPN 11%.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <input type="month" aria-label="Pilih bulan PM" value={pmMonth} onChange={(e) => setPmMonth(e.target.value)} className="px-3 py-2 rounded-xl border text-xs font-semibold bg-white cursor-pointer" />
              <select aria-label="Filter cabang PM" value={branchFilter} onChange={(e) => setBranchFilter(e.target.value)} className="px-3 py-2 rounded-xl border text-xs bg-white font-semibold cursor-pointer">
                <option value="ALL">Semua Cabang ({branches.length})</option>
                {branches.map((b) => <option key={b.id} value={b.name}>{b.name} ({b.code})</option>)}
              </select>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left whitespace-nowrap">
              <thead className="bg-[#0B1F3A] text-white">
                <tr>
                  <th className="p-2.5">Klien &amp; SN</th>
                  <th className="p-2.5">Cabang</th>
                  <th className="p-2.5 text-right">Counter Awal</th>
                  <th className="p-2.5 text-right">Counter Akhir</th>
                  <th className="p-2.5 text-right">Over-Copy</th>
                  <th className="p-2.5 text-right">Subtotal</th>
                  <th className="p-2.5 text-right">PPN 11%</th>
                  <th className="p-2.5 text-right">Total Tagihan</th>
                  <th className="p-2.5 text-center">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={9} className="p-6 text-center text-slate-500">Memuat data Laporan PM...</td></tr>
                ) : pmRows.length === 0 ? (
                  <tr><td colSpan={9} className="p-6 text-center text-slate-500">Tidak ada Laporan PM yang cocok dengan kontrak aktif pada bulan {pmMonth}.</td></tr>
                ) : (
                  pmRows.map((r) => (
                    <tr key={r.pm_report_id} className="border-b hover:bg-slate-50/70">
                      <td className="p-2.5">
                        <div className="font-semibold text-[#0B1F3A]">{r.client_name}</div>
                        <div className="text-[10px] font-mono text-slate-500">{r.sn || "-"} | {r.pm_date}</div>
                      </td>
                      <td className="p-2.5">{r.branch_name}</td>
                      <td className="p-2.5 text-right">{Number(r.counter_start || 0).toLocaleString("id-ID")}</td>
                      <td className="p-2.5 text-right">
                        <div className="font-semibold">{Number(r.counter_end || 0).toLocaleString("id-ID")}</div>
                        <div className="text-[10px] font-semibold text-emerald-700">+{Number(r.usage_copy || 0).toLocaleString("id-ID")} copy</div>
                      </td>
                      <td className="p-2.5 text-right">
                        <div>{Number(r.over_copy || 0).toLocaleString("id-ID")} copy</div>
                        <div className="text-[10px] text-slate-500">{formatRupiahAr(r.over_copy_charge)}</div>
                      </td>
                      <td className="p-2.5 text-right font-semibold">{formatRupiahAr(r.subtotal)}</td>
                      <td className="p-2.5 text-right text-slate-600">{formatRupiahAr(r.ppn_amount)}</td>
                      <td className="p-2.5 text-right font-extrabold text-[#0B1F3A]">{formatRupiahAr(r.total_amount)}</td>
                      <td className="p-2.5 text-center">
                        {r.already_invoiced ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-bold">
                            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" /> Sudah Ditagih
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={creatingPmId === r.pm_report_id}
                            onClick={() => handleCreateInvoiceFromPm(r)}
                            className="px-3 py-1.5 rounded-lg bg-sky-600 text-white text-[11px] font-semibold hover:bg-sky-700 disabled:opacity-50 cursor-pointer"
                          >
                            {creatingPmId === r.pm_report_id ? "Membuat..." : "Buat Invoice"}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
