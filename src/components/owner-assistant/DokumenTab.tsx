"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Plus, Search, Pencil, Trash2, X, FolderArchive, Copy } from "lucide-react";
import { useTablePagination } from "@/hooks/useTablePagination";
import { PageSizeSelect, TablePaginationBar } from "@/components/ui/TablePagination";
import { GENERAL_STATUSES, NotifyFn, OwnerDocument } from "./types";

const DOC_CATEGORIES = ["Legal & Kontrak", "Keuangan & Pajak", "Notulen Meeting", "Surat Keputusan", "Proposal", "Lainnya"];

const EMPTY = {
  id: "",
  nama_dokumen: "",
  kategori: "Legal & Kontrak",
  tanggal: new Date().toISOString().slice(0, 10),
  lokasi_file: "",
  status: "Sedang Dikerjakan",
  keterangan: "",
};

export function DokumenTab({ notify }: { notify: NotifyFn }) {
  const [rows, setRows] = useState<OwnerDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [catFilter, setCatFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [search, setSearch] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(EMPTY);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/owner-assistant?resource=documents", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal memuat dokumen");
      setRows(json.data || []);
    } catch (e) {
      notify(e instanceof Error ? e.message : "Gagal memuat dokumen", "error");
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
      if (statusFilter !== "ALL" && r.status !== statusFilter) return false;
      if (!q) return true;
      return (
        r.nama_dokumen.toLowerCase().includes(q) ||
        String(r.lokasi_file || "").toLowerCase().includes(q) ||
        String(r.keterangan || "").toLowerCase().includes(q)
      );
    });
  }, [rows, catFilter, statusFilter, search]);

  const pagination = useTablePagination(filtered, 20);

  const copyLocation = async (loc: string) => {
    try {
      await navigator.clipboard.writeText(loc);
      notify("Lokasi file/folder berhasil disalin.");
    } catch {
      notify("Gagal menyalin lokasi file", "error");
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
        body: JSON.stringify({ resource: "documents", ...form }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal menyimpan dokumen");
      setModalOpen(false);
      notify(form.id ? "Dokumen diperbarui." : "Dokumen ditambahkan ke arsip.");
      await load();
    } catch (e) {
      notify(e instanceof Error ? e.message : "Gagal menyimpan", "error");
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (id: string, status: string) => {
    try {
      const res = await fetch("/api/owner-assistant", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ resource: "documents", id, status }),
      });
      if (!res.ok) throw new Error("Gagal mengubah status");
      notify(`Status dokumen diubah ke ${status}.`);
      await load();
    } catch (e) {
      notify(e instanceof Error ? e.message : "Gagal mengubah status", "error");
    }
  };

  const handleDelete = async (r: OwnerDocument) => {
    if (!confirm(`Hapus arsip dokumen "${r.nama_dokumen}"?`)) return;
    try {
      const res = await fetch(`/api/owner-assistant?resource=documents&id=${encodeURIComponent(r.id)}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error("Gagal menghapus");
      notify("Dokumen dihapus.");
      await load();
    } catch (e) {
      notify(e instanceof Error ? e.message : "Gagal menghapus", "error");
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-[#1F4E78]">Dokumen & Arsip Owner</h2>
          <p className="text-xs text-slate-500">
            Indeks dokumen penting, lokasi folder/Drive, dan status penandatanganan atau pengarsipan.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setForm({ ...EMPTY, tanggal: new Date().toISOString().slice(0, 10) });
            setModalOpen(true);
          }}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#1F4E78] text-white text-xs font-semibold hover:bg-[#163a5a] cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" /> Tambah Dokumen
        </button>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari dokumen, lokasi, keterangan..."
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
              {DOC_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter Status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-2.5 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold cursor-pointer"
            >
              <option value="ALL">Semua Status</option>
              {GENERAL_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          <PageSizeSelect value={pagination.pageSize} onChange={pagination.setPageSize} id="oa-doc-size" />
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
              <tr>
                <th className="px-4 py-3 w-10">No</th>
                <th className="px-4 py-3">Tanggal</th>
                <th className="px-4 py-3">Nama Dokumen</th>
                <th className="px-4 py-3">Kategori</th>
                <th className="px-4 py-3">Lokasi File / Folder</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-slate-400">
                    Memuat dokumen...
                  </td>
                </tr>
              ) : pagination.paginatedItems.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                    Belum ada dokumen pada filter ini.
                  </td>
                </tr>
              ) : (
                pagination.paginatedItems.map((r, idx) => (
                  <tr key={r.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 text-slate-500 tabular-nums">
                      {pagination.startIndex + idx + 1}
                    </td>
                    <td className="px-4 py-3 tabular-nums whitespace-nowrap text-slate-600">
                      {r.tanggal || "-"}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-[#1F4E78]">{r.nama_dokumen}</p>
                      {r.keterangan && <p className="text-[11px] text-slate-500 mt-0.5">{r.keterangan}</p>}
                    </td>
                    <td className="px-4 py-3 text-slate-600">{r.kategori || "-"}</td>
                    <td className="px-4 py-3 max-w-[240px]">
                      {r.lokasi_file ? (
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-slate-700 font-mono text-[11px]" title={r.lokasi_file}>
                            {r.lokasi_file}
                          </span>
                          <button
                            type="button"
                            onClick={() => copyLocation(r.lokasi_file || "")}
                            aria-label="Salin lokasi file"
                            className="p-1 rounded-md text-[#1F4E78] hover:bg-slate-100 shrink-0 cursor-pointer"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <span className="text-slate-400">-</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <select
                        aria-label={`Status ${r.nama_dokumen}`}
                        value={r.status}
                        onChange={(e) => handleStatusChange(r.id, e.target.value)}
                        className="px-2 py-1 rounded-lg border border-slate-300 bg-white text-xs font-semibold cursor-pointer"
                      >
                        {GENERAL_STATUSES.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setForm({
                              id: r.id,
                              nama_dokumen: r.nama_dokumen,
                              kategori: r.kategori || "Legal & Kontrak",
                              tanggal: r.tanggal || "",
                              lokasi_file: r.lokasi_file || "",
                              status: r.status,
                              keterangan: r.keterangan || "",
                            });
                            setModalOpen(true);
                          }}
                          aria-label="Edit dokumen"
                          className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(r)}
                          aria-label="Hapus dokumen"
                          className="p-1.5 rounded-lg text-slate-600 hover:bg-rose-50 hover:text-rose-700 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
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

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-xl">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <FolderArchive className="w-4 h-4 text-[#1F4E78]" />
                <h3 className="text-base font-bold text-[#1F4E78]">
                  {form.id ? "Edit Dokumen & Arsip" : "Tambah Dokumen & Arsip"}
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
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Nama Dokumen *</label>
                <input
                  type="text"
                  required
                  value={form.nama_dokumen}
                  onChange={(e) => setForm({ ...form, nama_dokumen: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Kategori</label>
                  <select
                    value={form.kategori}
                    onChange={(e) => setForm({ ...form, kategori: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white cursor-pointer"
                  >
                    {DOC_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Tanggal</label>
                  <input
                    type="date"
                    value={form.tanggal}
                    onChange={(e) => setForm({ ...form, tanggal: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Status</label>
                  <select
                    value={form.status}
                    onChange={(e) => setForm({ ...form, status: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white cursor-pointer"
                  >
                    {GENERAL_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Lokasi File / Link Drive / Lemari</label>
                <input
                  type="text"
                  placeholder="Contoh: Google Drive / Owner / Kontrak 2026 atau Map Biru Rak 2"
                  value={form.lokasi_file}
                  onChange={(e) => setForm({ ...form, lokasi_file: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Keterangan</label>
                <textarea
                  rows={2}
                  value={form.keterangan}
                  onChange={(e) => setForm({ ...form, keterangan: e.target.value })}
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
                  {saving ? "Menyimpan..." : "Simpan Dokumen"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
