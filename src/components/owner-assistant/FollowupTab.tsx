"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Plus, Search, Download, Pencil, Trash2, X, FileClock } from "lucide-react";
import { useTablePagination } from "@/hooks/useTablePagination";
import { PageSizeSelect, TablePaginationBar } from "@/components/ui/TablePagination";
import {
  GENERAL_STATUSES,
  InternalUserOption,
  NotifyFn,
  OwnerFollowup,
  exportToExcelAndCsv,
  statusBadgeClass,
} from "./types";

const EMPTY = {
  id: "",
  tugas: "",
  pic: "",
  pic_user_id: "",
  deadline: "",
  status: "Sedang Dikerjakan",
  progres: 0,
  tindak_lanjut: "",
  catatan: "",
};

export function FollowupTab({ notify }: { notify: NotifyFn }) {
  const [rows, setRows] = useState<OwnerFollowup[]>([]);
  const [users, setUsers] = useState<InternalUserOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [search, setSearch] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(EMPTY);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/owner-assistant?resource=followups", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal memuat follow-up");
      setRows(json.data || []);
      setUsers(json.internalUsers || []);
    } catch (e) {
      notify(e instanceof Error ? e.message : "Gagal memuat follow-up", "error");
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
      if (statusFilter !== "ALL" && r.status !== statusFilter) return false;
      if (!q) return true;
      return (
        r.tugas.toLowerCase().includes(q) ||
        String(r.pic || "").toLowerCase().includes(q) ||
        String(r.tindak_lanjut || "").toLowerCase().includes(q)
      );
    });
  }, [rows, statusFilter, search]);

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
          resource: "followups",
          ...form,
          pic_user_id: form.pic_user_id || null,
          progres: Number(form.progres || 0),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal menyimpan follow-up");
      setModalOpen(false);
      notify(form.id ? "Follow-up diperbarui." : "Follow-up baru ditambahkan.");
      await load();
    } catch (e) {
      notify(e instanceof Error ? e.message : "Gagal menyimpan", "error");
    } finally {
      setSaving(false);
    }
  };

  const handleProgressCommit = async (id: string, progres: number) => {
    try {
      const res = await fetch("/api/owner-assistant", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ resource: "followups", id, progres }),
      });
      if (!res.ok) throw new Error("Gagal memperbarui progres");
      notify(
        progres === 100
          ? "Progres mencapai 100%, status otomatis diubah ke Selesai."
          : `Progres diperbarui menjadi ${progres}%.`
      );
      await load();
    } catch (e) {
      notify(e instanceof Error ? e.message : "Gagal memperbarui progres", "error");
    }
  };

  const handleDelete = async (r: OwnerFollowup) => {
    if (!confirm(`Hapus tugas follow-up "${r.tugas}"?`)) return;
    try {
      const res = await fetch(`/api/owner-assistant?resource=followups&id=${encodeURIComponent(r.id)}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error("Gagal menghapus");
      notify("Tugas follow-up dihapus.");
      await load();
    } catch (e) {
      notify(e instanceof Error ? e.message : "Gagal menghapus", "error");
    }
  };

  const handleExport = (fmt: "xlsx" | "csv") => {
    exportToExcelAndCsv(
      `followup-owner-${new Date().toISOString().slice(0, 10)}`,
      filtered.map((r) => ({
        Tugas: r.tugas,
        PIC: r.pic || "-",
        Deadline: r.deadline || "-",
        "Follow-up Terakhir": r.followup_terakhir || "-",
        Status: r.status,
        "Progres (%)": r.progres,
        "Tindak Lanjut": r.tindak_lanjut || "-",
        Catatan: r.catatan || "-",
      })),
      fmt
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-[#1F4E78]">Follow-up Tugas</h2>
          <p className="text-xs text-slate-500">
            Geser slider progres 0 sampai 100%. Saat mencapai 100%, status otomatis menjadi Selesai.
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
              setForm(EMPTY);
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#1F4E78] text-white text-xs font-semibold hover:bg-[#163a5a] cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Tambah Follow-up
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
                placeholder="Cari tugas, PIC, tindak lanjut..."
                className="pl-8 pr-3 py-2 rounded-xl border border-slate-300 text-xs w-56"
              />
            </div>
            <select
              aria-label="Filter Status Follow-up"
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
          <PageSizeSelect value={pagination.pageSize} onChange={pagination.setPageSize} id="oa-fu-size" />
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
              <tr>
                <th className="px-4 py-3 w-10">No</th>
                <th className="px-4 py-3">Tugas & Tindak Lanjut</th>
                <th className="px-4 py-3">PIC</th>
                <th className="px-4 py-3">Deadline</th>
                <th className="px-4 py-3 w-52">Progres (%)</th>
                <th className="px-4 py-3 text-center">Status</th>
                <th className="px-4 py-3">Follow-up Terakhir</th>
                <th className="px-4 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-slate-400">
                    Memuat data follow-up...
                  </td>
                </tr>
              ) : pagination.paginatedItems.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-slate-500">
                    Belum ada follow-up pada filter ini.
                  </td>
                </tr>
              ) : (
                pagination.paginatedItems.map((r, idx) => (
                  <tr key={r.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 text-slate-500 tabular-nums">
                      {pagination.startIndex + idx + 1}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-[#1F4E78]">{r.tugas}</p>
                      {r.tindak_lanjut && (
                        <p className="text-[11px] text-slate-500 mt-0.5">{r.tindak_lanjut}</p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-700 font-medium">{r.pic || "-"}</td>
                    <td className="px-4 py-3 tabular-nums whitespace-nowrap text-slate-700">
                      {r.deadline || "-"}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <input
                          type="range"
                          min={0}
                          max={100}
                          step={5}
                          aria-label={`Progres ${r.tugas}`}
                          value={r.progres}
                          onChange={(e) => {
                            const nextVal = Number(e.target.value);
                            setRows((prev) =>
                              prev.map((item) =>
                                item.id === r.id ? { ...item, progres: nextVal } : item
                              )
                            );
                          }}
                          onMouseUp={(e) =>
                            handleProgressCommit(r.id, Number((e.target as HTMLInputElement).value))
                          }
                          onTouchEnd={(e) =>
                            handleProgressCommit(r.id, Number((e.target as HTMLInputElement).value))
                          }
                          onKeyUp={(e) =>
                            handleProgressCommit(r.id, Number((e.target as HTMLInputElement).value))
                          }
                          className="w-28 accent-[#1F4E78] cursor-pointer"
                        />
                        <span className="font-bold text-[#1F4E78] tabular-nums w-9 text-right">
                          {r.progres}%
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span
                        className={`px-2 py-0.5 rounded-full font-semibold border whitespace-nowrap ${statusBadgeClass(r.status)}`}
                      >
                        {r.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 tabular-nums whitespace-nowrap text-slate-500">
                      {r.followup_terakhir || "-"}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setForm({
                              id: r.id,
                              tugas: r.tugas,
                              pic: r.pic || "",
                              pic_user_id: r.pic_user_id || "",
                              deadline: r.deadline || "",
                              status: r.status,
                              progres: r.progres,
                              tindak_lanjut: r.tindak_lanjut || "",
                              catatan: r.catatan || "",
                            });
                            setModalOpen(true);
                          }}
                          aria-label="Edit follow-up"
                          className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 hover:text-[#1F4E78] cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(r)}
                          aria-label="Hapus follow-up"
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
                <FileClock className="w-4 h-4 text-[#1F4E78]" />
                <h3 className="text-base font-bold text-[#1F4E78]">
                  {form.id ? "Edit Follow-up Tugas" : "Tambah Follow-up Tugas"}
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
                <label className="block font-semibold text-slate-700 mb-1">Tugas *</label>
                <input
                  type="text"
                  required
                  value={form.tugas}
                  onChange={(e) => setForm({ ...form, tugas: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Pilih PIC Internal</label>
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
                    value={form.pic}
                    onChange={(e) => setForm({ ...form, pic: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Deadline</label>
                  <input
                    type="date"
                    value={form.deadline}
                    onChange={(e) => setForm({ ...form, deadline: e.target.value })}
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
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Progres ({form.progres}%)</label>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={form.progres}
                    onChange={(e) => setForm({ ...form, progres: Number(e.target.value) })}
                    className="w-full mt-2 accent-[#1F4E78] cursor-pointer"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Tindak Lanjut</label>
                <textarea
                  rows={2}
                  value={form.tindak_lanjut}
                  onChange={(e) => setForm({ ...form, tindak_lanjut: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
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
                  {saving ? "Menyimpan..." : "Simpan Follow-up"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
