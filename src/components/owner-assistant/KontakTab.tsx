"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Plus,
  Search,
  Pencil,
  Trash2,
  X,
  Contact,
  Copy,
  LayoutGrid,
  Table2,
  Phone,
  Mail,
} from "lucide-react";
import { useTablePagination } from "@/hooks/useTablePagination";
import { PageSizeSelect, TablePaginationBar } from "@/components/ui/TablePagination";
import { NotifyFn, OwnerContact, PRIORITIES, priorityBadgeClass } from "./types";

const EMPTY = {
  id: "",
  nama: "",
  jabatan: "",
  perusahaan: "",
  nomor_hp: "",
  email: "",
  kategori: "VIP / Relasi",
  prioritas: "Tinggi",
  catatan: "",
};

const CATEGORIES = ["VIP / Relasi", "Klien Utama", "Vendor / Principal", "Perbankan / Legal", "Internal", "Lainnya"];

export function KontakTab({ notify }: { notify: NotifyFn }) {
  const [rows, setRows] = useState<OwnerContact[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [viewMode, setViewMode] = useState<"CARD" | "TABLE">("CARD");
  const [catFilter, setCatFilter] = useState("ALL");
  const [prioFilter, setPrioFilter] = useState("ALL");
  const [search, setSearch] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(EMPTY);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/owner-assistant?resource=contacts", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal memuat kontak");
      setRows(json.data || []);
    } catch (e) {
      notify(e instanceof Error ? e.message : "Gagal memuat kontak", "error");
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    load();
  }, [load]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (catFilter !== "ALL" && String(r.kategori || "") !== catFilter) return false;
      if (prioFilter !== "ALL" && r.prioritas !== prioFilter) return false;
      if (!q) return true;
      return (
        r.nama.toLowerCase().includes(q) ||
        String(r.perusahaan || "").toLowerCase().includes(q) ||
        String(r.jabatan || "").toLowerCase().includes(q) ||
        String(r.nomor_hp || "").toLowerCase().includes(q) ||
        String(r.email || "").toLowerCase().includes(q)
      );
    });
  }, [rows, catFilter, prioFilter, search]);

  const pagination = useTablePagination(filtered, 20);

  const copyText = async (text: string, label: string) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      notify(`${label} berhasil disalin: ${text}`);
    } catch {
      notify("Gagal menyalin ke clipboard", "error");
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const method = form.id ? "PATCH" : "POST";
      const res = await fetch("/api/owner-assistant", {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ resource: "contacts", ...form }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal menyimpan kontak");
      setModalOpen(false);
      notify(form.id ? "Kontak diperbarui." : "Kontak penting ditambahkan.");
      await load();
    } catch (e) {
      notify(e instanceof Error ? e.message : "Gagal menyimpan", "error");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (r: OwnerContact) => {
    if (!confirm(`Hapus kontak "${r.nama}"?`)) return;
    try {
      const res = await fetch(`/api/owner-assistant?resource=contacts&id=${encodeURIComponent(r.id)}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error("Gagal menghapus");
      notify("Kontak dihapus.");
      await load();
    } catch (e) {
      notify(e instanceof Error ? e.message : "Gagal menghapus", "error");
    }
  };

  const openEdit = (r: OwnerContact) => {
    setForm({
      id: r.id,
      nama: r.nama,
      jabatan: r.jabatan || "",
      perusahaan: r.perusahaan || "",
      nomor_hp: r.nomor_hp || "",
      email: r.email || "",
      kategori: r.kategori || "VIP / Relasi",
      prioritas: r.prioritas,
      catatan: r.catatan || "",
    });
    setModalOpen(true);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-[#1F4E78]">Kontak Penting Owner</h2>
          <p className="text-xs text-slate-500">
            Direktori relasi VIP, perbankan, principal, dan klien utama dengan tombol salin cepat.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-xl border border-slate-200 bg-white p-0.5">
            <button
              type="button"
              onClick={() => setViewMode("CARD")}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                viewMode === "CARD" ? "bg-[#1F4E78] text-white" : "text-slate-600 hover:bg-slate-50"
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" /> Kartu
            </button>
            <button
              type="button"
              onClick={() => setViewMode("TABLE")}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                viewMode === "TABLE" ? "bg-[#1F4E78] text-white" : "text-slate-600 hover:bg-slate-50"
              }`}
            >
              <Table2 className="w-3.5 h-3.5" /> Tabel
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setForm(EMPTY);
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#1F4E78] text-white text-xs font-semibold hover:bg-[#163a5a] cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Tambah Kontak
          </button>
        </div>
      </div>

      {/* Filter bar */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama, perusahaan, HP, email..."
              className="pl-8 pr-3 py-2 rounded-xl border border-slate-300 text-xs w-56"
            />
          </div>
          <select
            aria-label="Filter Kategori"
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value)}
            className="px-2.5 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold cursor-pointer"
          >
            <option value="ALL">Semua Kategori</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter Prioritas"
            value={prioFilter}
            onChange={(e) => setPrioFilter(e.target.value)}
            className="px-2.5 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold cursor-pointer"
          >
            <option value="ALL">Semua Prioritas</option>
            {PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </div>
        <PageSizeSelect value={pagination.pageSize} onChange={pagination.setPageSize} id="oa-contact-size" />
      </div>

      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-xs text-slate-400">
          Memuat direktori kontak...
        </div>
      ) : pagination.paginatedItems.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-xs text-slate-500">
          Belum ada kontak pada filter ini.
        </div>
      ) : viewMode === "CARD" ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {pagination.paginatedItems.map((r) => (
              <div
                key={r.id}
                className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm flex flex-col justify-between gap-3"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="text-sm font-bold text-[#1F4E78] truncate">{r.nama}</h3>
                      <p className="text-xs text-slate-500 truncate">
                        {r.jabatan || "-"} {r.perusahaan ? `/ ${r.perusahaan}` : ""}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${priorityBadgeClass(r.prioritas)}`}
                    >
                      {r.prioritas}
                    </span>
                  </div>

                  {r.kategori && (
                    <span className="inline-block mt-2 px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[11px] font-medium">
                      {r.kategori}
                    </span>
                  )}

                  <div className="mt-3 space-y-1.5 text-xs">
                    {r.nomor_hp && (
                      <div className="flex items-center justify-between gap-2 bg-slate-50 rounded-lg px-2.5 py-1.5">
                        <span className="inline-flex items-center gap-1.5 text-slate-700 tabular-nums truncate">
                          <Phone className="w-3.5 h-3.5 text-[#1F4E78] shrink-0" />
                          {r.nomor_hp}
                        </span>
                        <button
                          type="button"
                          onClick={() => copyText(r.nomor_hp || "", "Nomor HP")}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1F4E78] hover:underline shrink-0 cursor-pointer"
                        >
                          <Copy className="w-3 h-3" /> Salin
                        </button>
                      </div>
                    )}
                    {r.email && (
                      <div className="flex items-center justify-between gap-2 bg-slate-50 rounded-lg px-2.5 py-1.5">
                        <span className="inline-flex items-center gap-1.5 text-slate-700 truncate">
                          <Mail className="w-3.5 h-3.5 text-[#1F4E78] shrink-0" />
                          {r.email}
                        </span>
                        <button
                          type="button"
                          onClick={() => copyText(r.email || "", "Email")}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1F4E78] hover:underline shrink-0 cursor-pointer"
                        >
                          <Copy className="w-3 h-3" /> Salin
                        </button>
                      </div>
                    )}
                  </div>

                  {r.catatan && <p className="text-[11px] text-slate-500 mt-2">{r.catatan}</p>}
                </div>

                <div className="flex items-center justify-end gap-1 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => openEdit(r)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
                  >
                    <Pencil className="w-3 h-3" /> Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(r)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold text-rose-600 hover:bg-rose-50 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" /> Hapus
                  </button>
                </div>
              </div>
            ))}
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
            <TablePaginationBar
              currentPage={pagination.currentPage}
              totalPages={pagination.totalPages}
              totalItems={pagination.totalItems}
              startIndex={pagination.startIndex}
              endIndex={pagination.endIndex}
              pageSize={pagination.pageSize}
              onPageChange={pagination.setCurrentPage}
            />
          </div>
        </div>
      ) : (
        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3 w-10">No</th>
                  <th className="px-4 py-3">Nama & Jabatan</th>
                  <th className="px-4 py-3">Perusahaan</th>
                  <th className="px-4 py-3">Nomor HP</th>
                  <th className="px-4 py-3">Email</th>
                  <th className="px-4 py-3">Kategori</th>
                  <th className="px-4 py-3 text-center">Prioritas</th>
                  <th className="px-4 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pagination.paginatedItems.map((r, idx) => (
                  <tr key={r.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 text-slate-500 tabular-nums">
                      {pagination.startIndex + idx + 1}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-[#1F4E78]">{r.nama}</p>
                      <p className="text-[11px] text-slate-500">{r.jabatan || "-"}</p>
                    </td>
                    <td className="px-4 py-3 text-slate-700">{r.perusahaan || "-"}</td>
                    <td className="px-4 py-3 tabular-nums whitespace-nowrap">
                      {r.nomor_hp ? (
                        <button
                          type="button"
                          onClick={() => copyText(r.nomor_hp || "", "Nomor HP")}
                          className="inline-flex items-center gap-1 text-[#1F4E78] hover:underline cursor-pointer"
                        >
                          {r.nomor_hp} <Copy className="w-3 h-3" />
                        </button>
                      ) : (
                        "-"
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {r.email ? (
                        <button
                          type="button"
                          onClick={() => copyText(r.email || "", "Email")}
                          className="inline-flex items-center gap-1 text-[#1F4E78] hover:underline cursor-pointer"
                        >
                          {r.email} <Copy className="w-3 h-3" />
                        </button>
                      ) : (
                        "-"
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-600">{r.kategori || "-"}</td>
                    <td className="px-4 py-3 text-center">
                      <span
                        className={`px-2 py-0.5 rounded-full font-semibold border ${priorityBadgeClass(r.prioritas)}`}
                      >
                        {r.prioritas}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEdit(r)}
                          aria-label="Edit kontak"
                          className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(r)}
                          aria-label="Hapus kontak"
                          className="p-1.5 rounded-lg text-slate-600 hover:bg-rose-50 hover:text-rose-700 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <TablePaginationBar
            currentPage={pagination.currentPage}
            totalPages={pagination.totalPages}
            totalItems={pagination.totalItems}
            startIndex={pagination.startIndex}
            endIndex={pagination.endIndex}
            pageSize={pagination.pageSize}
            onPageChange={pagination.setCurrentPage}
          />
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-xl">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <Contact className="w-4 h-4 text-[#1F4E78]" />
                <h3 className="text-base font-bold text-[#1F4E78]">
                  {form.id ? "Edit Kontak Penting" : "Tambah Kontak Penting"}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Tutup"
                className="p-1 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSave} className="p-5 space-y-3.5 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Nama *</label>
                  <input
                    type="text"
                    required
                    value={form.nama}
                    onChange={(e) => setForm({ ...form, nama: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Jabatan</label>
                  <input
                    type="text"
                    value={form.jabatan}
                    onChange={(e) => setForm({ ...form, jabatan: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Perusahaan / Instansi</label>
                <input
                  type="text"
                  value={form.perusahaan}
                  onChange={(e) => setForm({ ...form, perusahaan: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Nomor HP / WA</label>
                  <input
                    type="text"
                    value={form.nomor_hp}
                    onChange={(e) => setForm({ ...form, nomor_hp: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Email</label>
                  <input
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Kategori</label>
                  <select
                    value={form.kategori}
                    onChange={(e) => setForm({ ...form, kategori: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white cursor-pointer"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Prioritas</label>
                  <select
                    value={form.prioritas}
                    onChange={(e) => setForm({ ...form, prioritas: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white cursor-pointer"
                  >
                    {PRIORITIES.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Catatan</label>
                <textarea
                  rows={2}
                  value={form.catatan}
                  onChange={(e) => setForm({ ...form, catatan: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 font-semibold text-slate-700 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-xl bg-[#1F4E78] text-white font-semibold hover:bg-[#163a5a] disabled:opacity-50 cursor-pointer"
                >
                  {saving ? "Menyimpan..." : "Simpan Kontak"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
