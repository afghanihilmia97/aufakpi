"use client";

import React, { useEffect, useState } from "react";
import { Car, Plus, Download, X } from "lucide-react";
import { PageSizeSelect, TablePaginationBar } from "@/components/ui/TablePagination";
import { useTablePagination } from "@/hooks/useTablePagination";

interface BranchItem { id: string; code: string; name: string; }
interface GaAsset {
  id: string;
  asset_name: string;
  category: "KENDARAAN" | "SEWA_RUKO" | "INVENTARIS" | "LEGALITAS";
  branch_name: string;
  plate_or_code: string | null;
  pic_name: string | null;
  expiry_date: string | null;
  days_left: number | null;
  status: "AKTIF" | "PERAWATAN" | "NONAKTIF";
  notes: string | null;
}

export default function AdministrasiAsetGaPage() {
  const [branches, setBranches] = useState<BranchItem[]>([]);
  const [assets, setAssets] = useState<GaAsset[]>([]);
  const pagination = useTablePagination(assets, 20);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const [form, setForm] = useState({
    asset_name: "",
    category: "KENDARAAN" as GaAsset["category"],
    branch_name: "Jakarta",
    plate_or_code: "",
    pic_name: "",
    expiry_date: "",
    status: "AKTIF" as GaAsset["status"],
    notes: "",
  });

  async function loadAll() {
    setLoading(true);
    try {
      const res = await fetch("/api/administrasi/aset-ga");
      const json = await res.json();
      if (!res.ok) setErrorMsg(json.error || "Gagal memuat aset GA.");
      else {
        setBranches(json.branches || []);
        setAssets(json.assets || []);
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setStatusMsg("");
    setErrorMsg("");
    try {
      const method = editingId ? "PATCH" : "POST";
      const body = editingId ? { id: editingId, ...form } : form;
      const res = await fetch("/api/administrasi/aset-ga", {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (res.ok) {
        setStatusMsg(editingId ? "Data aset GA diperbarui." : "Aset GA baru berhasil ditambahkan.");
        setShowForm(false);
        setEditingId(null);
        loadAll();
      } else setErrorMsg(json.error || "Gagal menyimpan aset.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(a: GaAsset) {
    if (!window.confirm(`Hapus aset "${a.asset_name}"?`)) return;
    const res = await fetch(`/api/administrasi/aset-ga?id=${encodeURIComponent(a.id)}`, { method: "DELETE" });
    if (res.ok) loadAll();
  }

  function handleExportCsv() {
    const headers = ["Nama Aset", "Kategori", "Cabang", "Plat / Kode", "PIC", "Jatuh Tempo", "Status", "Catatan"];
    const lines = [
      headers.join(","),
      ...assets.map((a) =>
        [
          `"${String(a.asset_name).replace(/"/g, '""')}"`,
          a.category,
          a.branch_name,
          a.plate_or_code || "",
          a.pic_name || "",
          a.expiry_date || "",
          a.status,
          `"${String(a.notes || "").replace(/"/g, '""')}"`,
        ].join(",")
      ),
    ];
    const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `aset-ga-aufa-jaya.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#0B1F3A] flex items-center gap-2">
            <Car className="w-6 h-6 text-sky-600" aria-hidden="true" /> Aset &amp; Kendaraan GA (11 Cabang)
          </h1>
          <p className="text-sm text-slate-600">Pantau STNK/KIR kendaraan operasional, masa sewa ruko 11 cabang, inventaris, dan legalitas.</p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={handleExportCsv} disabled={assets.length === 0} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold cursor-pointer">
            <Download className="w-3.5 h-3.5" /> Export CSV
          </button>
          <button
            type="button"
            onClick={() => {
              setEditingId(null);
              setForm({ asset_name: "", category: "KENDARAAN", branch_name: branches[0]?.name || "Jakarta", plate_or_code: "", pic_name: "", expiry_date: "", status: "AKTIF", notes: "" });
              setShowForm(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B1F3A] text-white text-xs font-semibold cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Tambah Aset GA
          </button>
        </div>
      </div>

      {(statusMsg || errorMsg) && (
        <div className="space-y-2">
          {statusMsg && <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-900 flex justify-between"><span>{statusMsg}</span><button type="button" onClick={() => setStatusMsg("")} className="cursor-pointer"><X className="w-3.5 h-3.5" /></button></div>}
          {errorMsg && <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-800 flex justify-between"><span>{errorMsg}</span><button type="button" onClick={() => setErrorMsg("")} className="cursor-pointer"><X className="w-3.5 h-3.5" /></button></div>}
        </div>
      )}

      {showForm && (
        <form onSubmit={handleSubmit} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
          <h2 className="text-sm font-bold text-[#0B1F3A]">{editingId ? "Edit Aset GA" : "Tambah Aset / Kendaraan / Sewa Ruko"}</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <input type="text" required placeholder="Nama Aset (misal: GranMax BlindVan / Sewa Ruko Bekasi) *" value={form.asset_name} onChange={(e) => setForm({ ...form, asset_name: e.target.value })} className="sm:col-span-2 px-3 py-2 rounded-xl border text-xs" />
            <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value as GaAsset["category"] })} className="px-3 py-2 rounded-xl border text-xs bg-white cursor-pointer">
              <option value="KENDARAAN">Kendaraan Operasional</option>
              <option value="SEWA_RUKO">Sewa Ruko / Kantor</option>
              <option value="INVENTARIS">Inventaris Kantor</option>
              <option value="LEGALITAS">Legalitas &amp; Perizinan</option>
            </select>
            <select value={form.branch_name} onChange={(e) => setForm({ ...form, branch_name: e.target.value })} className="px-3 py-2 rounded-xl border text-xs bg-white cursor-pointer">
              <option value="Pusat">Pusat</option>
              {branches.map((b) => <option key={b.id} value={b.name}>{b.name}</option>)}
            </select>
            <input type="text" placeholder="No. Plat / Kode Aset" value={form.plate_or_code} onChange={(e) => setForm({ ...form, plate_or_code: e.target.value })} className="px-3 py-2 rounded-xl border text-xs font-mono" />
            <input type="text" placeholder="PIC Penanggung Jawab" value={form.pic_name} onChange={(e) => setForm({ ...form, pic_name: e.target.value })} className="px-3 py-2 rounded-xl border text-xs" />
            <input type="date" value={form.expiry_date} onChange={(e) => setForm({ ...form, expiry_date: e.target.value })} className="px-3 py-2 rounded-xl border text-xs" />
            <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as GaAsset["status"] })} className="px-3 py-2 rounded-xl border text-xs bg-white cursor-pointer">
              <option value="AKTIF">Aktif</option>
              <option value="PERAWATAN">Perawatan</option>
              <option value="NONAKTIF">Nonaktif</option>
            </select>
            <input type="text" placeholder="Catatan (STNK / KIR / Pemilik Ruko)" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="sm:col-span-2 lg:col-span-4 px-3 py-2 rounded-xl border text-xs" />
          </div>
          <div className="flex gap-2">
            <button type="submit" disabled={saving} className="px-4 py-2 rounded-xl bg-[#0B1F3A] text-white text-xs font-semibold cursor-pointer">Simpan Aset</button>
            <button type="button" onClick={() => setShowForm(false)} className="px-4 py-2 rounded-xl border text-xs cursor-pointer">Batal</button>
          </div>
        </form>
      )}

      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
        <div className="flex justify-end">
          <PageSizeSelect id="adm-aset-pagesize" value={pagination.pageSize} onChange={pagination.setPageSize} />
        </div>
        <div className="overflow-x-auto">
        <table className="w-full text-xs text-left whitespace-nowrap">
          <thead className="bg-[#0B1F3A] text-white">
            <tr>
              <th className="p-2.5">Nama Aset</th>
              <th className="p-2.5">Kategori</th>
              <th className="p-2.5">Cabang</th>
              <th className="p-2.5">Plat / Kode</th>
              <th className="p-2.5">PIC</th>
              <th className="p-2.5">Jatuh Tempo STNK / Sewa</th>
              <th className="p-2.5 text-center">Status</th>
              <th className="p-2.5 text-center">Aksi</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={8} className="p-6 text-center text-slate-500">Memuat aset GA...</td></tr>
            ) : assets.length === 0 ? (
              <tr><td colSpan={8} className="p-6 text-center text-slate-500">Belum ada aset GA terdaftar.</td></tr>
            ) : (
              pagination.paginatedItems.map((a) => {
                const isExpired = a.days_left !== null && a.days_left < 0;
                const isSoon = a.days_left !== null && a.days_left >= 0 && a.days_left <= 30;
                return (
                  <tr key={a.id} className="border-b hover:bg-slate-50/70">
                    <td className="p-2.5 font-semibold text-[#0B1F3A]">{a.asset_name}</td>
                    <td className="p-2.5">{a.category.replace("_", " ")}</td>
                    <td className="p-2.5">{a.branch_name}</td>
                    <td className="p-2.5 font-mono">{a.plate_or_code || "-"}</td>
                    <td className="p-2.5">{a.pic_name || "-"}</td>
                    <td className="p-2.5">
                      {a.expiry_date ? (
                        <div className="flex items-center gap-1.5">
                          <span>{a.expiry_date}</span>
                          {isExpired && <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 text-[10px] font-bold">Lewat {Math.abs(a.days_left!)} hr</span>}
                          {isSoon && <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[10px] font-bold">H-{a.days_left}</span>}
                        </div>
                      ) : "-"}
                    </td>
                    <td className="p-2.5 text-center">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${a.status === "AKTIF" ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-600"}`}>{a.status}</span>
                    </td>
                    <td className="p-2.5 text-center space-x-1">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(a.id);
                          setForm({
                            asset_name: a.asset_name,
                            category: a.category,
                            branch_name: a.branch_name,
                            plate_or_code: a.plate_or_code || "",
                            pic_name: a.pic_name || "",
                            expiry_date: a.expiry_date || "",
                            status: a.status,
                            notes: a.notes || "",
                          });
                          setShowForm(true);
                        }}
                        className="px-2 py-1 rounded bg-sky-50 text-[#0B1F3A] font-semibold cursor-pointer"
                      >
                        Edit
                      </button>
                      <button type="button" onClick={() => handleDelete(a)} className="px-2 py-1 rounded bg-rose-50 text-rose-800 font-semibold cursor-pointer">Hapus</button>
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
    </div>
  );
}
