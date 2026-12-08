"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Plus, Search, Download, Pencil, Trash2, X, ClipboardCheck } from "lucide-react";
import { useTablePagination } from "@/hooks/useTablePagination";
import { PageSizeSelect, TablePaginationBar } from "@/components/ui/TablePagination";
import {
  GENERAL_STATUSES,
  InternalUserOption,
  NotifyFn,
  OwnerInstruction,
  PRIORITIES,
  exportToExcelAndCsv,
  priorityBadgeClass,
} from "./types";

const EMPTY = {
  id: "",
  tanggal: new Date().toISOString().slice(0, 10),
  instruksi: "",
  pic: "",
  pic_user_id: "",
  deadline: "",
  prioritas: "Tinggi",
  status: "Belum Dikerjakan",
  catatan: "",
};

export function InstruksiTab({ notify }: { notify: NotifyFn }) {
  const [rows, setRows] = useState<OwnerInstruction[]>([]);
  const [users, setUsers] = useState<InternalUserOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [prioFilter, setPrioFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [search, setSearch] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(EMPTY);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/owner-assistant?resource=instructions", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal memuat instruksi");
      setRows(json.data || []);
      setUsers(json.internalUsers || []);
    } catch (e) {
      notify(e instanceof Error ? e.message : "Gagal memuat instruksi", "error");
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
      if (prioFilter !== "ALL" && r.prioritas !== prioFilter) return false;
      if (statusFilter !== "ALL" && r.status !== statusFilter) return false;
      if (!q) return true;
      return (
        r.instruksi.toLowerCase().includes(q) ||
        String(r.pic || "").toLowerCase().includes(q) ||
        String(r.catatan || "").toLowerCase().includes(q)
      );
    });
  }, [rows, prioFilter, statusFilter, search]);

  const pagination = useTablePagination(filtered, 20);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const method = form.id ? "PATCH" : "POST";
      const res = await fetch("/api/owner-assistant", {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          resource: "instructions",
          ...form,
          pic_user_id: form.pic_user_id || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal menyimpan instruksi");
      setModalOpen(false);
      notify(form.id ? "Instruksi diperbarui." : "Instruksi Owner ditambahkan.");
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
        body: JSON.stringify({ resource: "instructions", id, status }),
      });
      if (!res.ok) throw new Error("Gagal mengubah status");
      notify(`Status instruksi diubah ke ${status} (update terakhir otomatis diperbarui).`);
      await load();
    } catch (e) {
      notify(e instanceof Error ? e.message : "Gagal mengubah status", "error");
    }
  };

  const handleDelete = async (r: OwnerInstruction) => {
    if (!confirm(`Hapus instruksi "${r.instruksi}"?`)) return;
    try {
      const res = await fetch(`/api/owner-assistant?resource=instructions&id=${encodeURIComponent(r.id)}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error("Gagal menghapus instruksi");
      notify("Instruksi dihapus.");
      await load();
    } catch (e) {
      notify(e instanceof Error ? e.message : "Gagal menghapus", "error");
    }
  };

  const handleExport = (fmt: "xlsx" | "csv") => {
    exportToExcelAndCsv(
      `instruksi-owner-${new Date().toISOString().slice(0, 10)}`,
      filtered.map((r) => ({
        Tanggal: r.tanggal,
        Instruksi: r.instruksi,
        PIC: r.pic || "-",
        Deadline: r.deadline || "-",
        Prioritas: r.prioritas,
        Status: r.status,
        "Update Terakhir": r.update_terakhir || "-",
        Catatan: r.catatan || "-",
      })),
      fmt
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-[#1F4E78]">Daftar Instruksi Owner</h2>
          <p className="text-xs text-slate-500">
            Pilih PIC dari user internal atau ketik manual. Perubahan status otomatis memperbarui tanggal update terakhir.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => handleExport("csv")}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> CSV
          </button>
          <button
            type="button"
            onClick={() => handleExport("xlsx")}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> Excel
          </button>
          <button
            type="button"
            onClick={() => {
              setForm({ ...EMPTY, tanggal: new Date().toISOString().slice(0, 10) });
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#1F4E78] text-white text-xs font-semibold hover:bg-[#163a5a] cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Tambah Instruksi
          </button>
        </div>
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
                placeholder="Cari instruksi, PIC, catatan..."
                className="pl-8 pr-3 py-2 rounded-xl border border-slate-300 text-xs w-56"
              />
            </div>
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
          <PageSizeSelect value={pagination.pageSize} onChange={pagination.setPageSize} id="oa-ins-size" />
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
              <tr>
                <th className="px-4 py-3 w-10">No</th>
                <th className="px-4 py-3">Tanggal</th>
                <th className="px-4 py-3">Instruksi</th>
                <th className="px-4 py-3">PIC</th>
                <th className="px-4 py-3">Deadline</th>
                <th className="px-4 py-3 text-center">Prioritas</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Update Terakhir</th>
                <th className="px-4 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={9} className="px-4 py-10 text-center text-slate-400">
                    Memuat instruksi...
                  </td>
                </tr>
              ) : pagination.paginatedItems.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-10 text-center text-slate-500">
                    Belum ada instruksi pada filter ini.
                  </td>
                </tr>
              ) : (
                pagination.paginatedItems.map((r, idx) => (
                  <tr key={r.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 text-slate-500 tabular-nums">
                      {pagination.startIndex + idx + 1}
                    </td>
                    <td className="px-4 py-3 tabular-nums whitespace-nowrap text-slate-600">
                      {r.tanggal}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-[#1F4E78]">{r.instruksi}</p>
                      {r.catatan && <p className="text-[11px] text-slate-500 mt-0.5">{r.catatan}</p>}
                    </td>
                    <td className="px-4 py-3 text-slate-700 font-medium">{r.pic || "-"}</td>
                    <td className="px-4 py-3 tabular-nums whitespace-nowrap text-slate-700">
                      {r.deadline || "-"}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span
                        className={`px-2 py-0.5 rounded-full font-semibold border ${priorityBadgeClass(r.prioritas)}`}
                      >
                        {r.prioritas}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <select
                        aria-label={`Ubah status ${r.instruksi}`}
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
                    <td className="px-4 py-3 tabular-nums whitespace-nowrap text-slate-500">
                      {r.update_terakhir || "-"}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setForm({
                              id: r.id,
                              tanggal: r.tanggal,
                              instruksi: r.instruksi,
                              pic: r.pic || "",
                              pic_user_id: r.pic_user_id || "",
                              deadline: r.deadline || "",
                              prioritas: r.prioritas,
                              status: r.status,
                              catatan: r.catatan || "",
                            });
                            setModalOpen(true);
                          }}
                          aria-label="Edit instruksi"
                          className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 hover:text-[#1F4E78] cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(r)}
                          aria-label="Hapus instruksi"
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
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <ClipboardCheck className="w-4 h-4 text-[#1F4E78]" />
                <h3 className="text-base font-bold text-[#1F4E78]">
                  {form.id ? "Edit Instruksi Owner" : "Tambah Instruksi Owner"}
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
                  <label className="block font-semibold text-slate-700 mb-1">Tanggal *</label>
                  <input
                    type="date"
                    required
                    value={form.tanggal}
                    onChange={(e) => setForm({ ...form, tanggal: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Deadline</label>
                  <input
                    type="date"
                    value={form.deadline}
                    onChange={(e) => setForm({ ...form, deadline: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Instruksi *</label>
                <textarea
                  rows={2}
                  required
                  value={form.instruksi}
                  onChange={(e) => setForm({ ...form, instruksi: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Pilih PIC Internal (Opsional)</label>
                  <select
                    value={form.pic_user_id}
                    onChange={(e) => {
                      const uid = e.target.value;
                      const found = users.find((u) => u.id === uid);
                      setForm({
                        ...form,
                        pic_user_id: uid,
                        pic: found ? found.full_name : form.pic,
                      });
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white cursor-pointer"
                  >
                    <option value="">-- Ketik Manual / Pilih User --</option>
                    {users.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.full_name} ({u.role})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Nama PIC</label>
                  <input
                    type="text"
                    placeholder="Nama PIC atau ketik manual"
                    value={form.pic}
                    onChange={(e) => setForm({ ...form, pic: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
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
                  {saving ? "Menyimpan..." : "Simpan Instruksi"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
