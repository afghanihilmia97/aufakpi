"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Plus, Search, Download, Pencil, Trash2, X, CalendarDays } from "lucide-react";
import { useTablePagination } from "@/hooks/useTablePagination";
import { PageSizeSelect, TablePaginationBar } from "@/components/ui/TablePagination";
import {
  GENERAL_STATUSES,
  NotifyFn,
  OwnerAgenda,
  exportToExcelAndCsv,
} from "./types";

const EMPTY = {
  id: "",
  tanggal: new Date().toISOString().slice(0, 10),
  jam: "09:00",
  agenda: "",
  lokasi: "",
  peserta: "",
  persiapan: "",
  status: "Belum Dikerjakan",
  catatan: "",
};

export function AgendaTab({ notify }: { notify: NotifyFn }) {
  const [rows, setRows] = useState<OwnerAgenda[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [timeFilter, setTimeFilter] = useState<"ALL" | "TODAY" | "UPCOMING">("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [search, setSearch] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(EMPTY);

  const todayIso = new Date().toISOString().slice(0, 10);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/owner-assistant?resource=agendas", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal memuat agenda");
      setRows(json.data || []);
    } catch (e) {
      notify(e instanceof Error ? e.message : "Gagal memuat agenda", "error");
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
      const d = String(r.tanggal).slice(0, 10);
      if (timeFilter === "TODAY" && d !== todayIso) return false;
      if (timeFilter === "UPCOMING" && d < todayIso) return false;
      if (statusFilter !== "ALL" && r.status !== statusFilter) return false;
      if (!q) return true;
      return (
        r.agenda.toLowerCase().includes(q) ||
        String(r.lokasi || "").toLowerCase().includes(q) ||
        String(r.peserta || "").toLowerCase().includes(q) ||
        String(r.catatan || "").toLowerCase().includes(q)
      );
    });
  }, [rows, timeFilter, statusFilter, search, todayIso]);

  const pagination = useTablePagination(filtered, 20);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const method = form.id ? "PATCH" : "POST";
      const res = await fetch("/api/owner-assistant", {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ resource: "agendas", ...form }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal menyimpan agenda");
      setModalOpen(false);
      notify(form.id ? "Agenda Owner diperbarui." : "Agenda Owner ditambahkan.");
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
        body: JSON.stringify({ resource: "agendas", id, status }),
      });
      if (!res.ok) throw new Error("Gagal mengubah status");
      notify(`Status agenda diubah ke ${status}.`);
      await load();
    } catch (e) {
      notify(e instanceof Error ? e.message : "Gagal mengubah status", "error");
    }
  };

  const handleDelete = async (r: OwnerAgenda) => {
    if (!confirm(`Hapus agenda "${r.agenda}"?`)) return;
    try {
      const res = await fetch(`/api/owner-assistant?resource=agendas&id=${encodeURIComponent(r.id)}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error("Gagal menghapus agenda");
      notify("Agenda dihapus.");
      await load();
    } catch (e) {
      notify(e instanceof Error ? e.message : "Gagal menghapus", "error");
    }
  };

  const handleExport = (fmt: "xlsx" | "csv") => {
    exportToExcelAndCsv(
      `agenda-owner-${todayIso}`,
      filtered.map((r) => ({
        Tanggal: r.tanggal,
        Jam: r.jam || "-",
        Agenda: r.agenda,
        Lokasi: r.lokasi || "-",
        Peserta: r.peserta || "-",
        Persiapan: r.persiapan || "-",
        Status: r.status,
        Catatan: r.catatan || "-",
      })),
      fmt
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { key: "ALL", label: "Semua" },
            { key: "TODAY", label: "Hari Ini" },
            { key: "UPCOMING", label: "Mendatang" },
          ].map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setTimeFilter(t.key as "ALL" | "TODAY" | "UPCOMING")}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold border cursor-pointer ${
                timeFilter === t.key
                  ? "bg-[#1F4E78] text-white border-[#1F4E78]"
                  : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
              }`}
            >
              {t.label}
            </button>
          ))}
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
              setForm({ ...EMPTY, tanggal: todayIso });
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#1F4E78] text-white text-xs font-semibold hover:bg-[#163a5a] cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Tambah Agenda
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
                placeholder="Cari agenda, lokasi, peserta..."
                className="pl-8 pr-3 py-2 rounded-xl border border-slate-300 text-xs w-56"
              />
            </div>
            <select
              aria-label="Filter Status Agenda"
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
          <PageSizeSelect value={pagination.pageSize} onChange={pagination.setPageSize} id="oa-agenda-size" />
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
              <tr>
                <th className="px-4 py-3 w-10">No</th>
                <th className="px-4 py-3">Tanggal & Jam</th>
                <th className="px-4 py-3">Agenda</th>
                <th className="px-4 py-3">Lokasi & Peserta</th>
                <th className="px-4 py-3">Persiapan</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-slate-400">
                    Memuat agenda Owner...
                  </td>
                </tr>
              ) : pagination.paginatedItems.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                    Belum ada agenda pada filter ini.
                  </td>
                </tr>
              ) : (
                pagination.paginatedItems.map((r, idx) => (
                  <tr key={r.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 text-slate-500 tabular-nums">
                      {pagination.startIndex + idx + 1}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap tabular-nums">
                      <p className="font-semibold text-[#1F4E78]">{r.tanggal}</p>
                      <p className="text-[11px] text-slate-500">{r.jam || "-"}</p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-800">{r.agenda}</p>
                      {r.catatan && <p className="text-[11px] text-slate-500 mt-0.5">{r.catatan}</p>}
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      <p>{r.lokasi || "-"}</p>
                      <p className="text-[11px] text-slate-500">{r.peserta || "-"}</p>
                    </td>
                    <td className="px-4 py-3 text-slate-600 max-w-[180px] truncate" title={r.persiapan || ""}>
                      {r.persiapan || "-"}
                    </td>
                    <td className="px-4 py-3">
                      <select
                        aria-label={`Status ${r.agenda}`}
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
                              tanggal: r.tanggal,
                              jam: r.jam || "",
                              agenda: r.agenda,
                              lokasi: r.lokasi || "",
                              peserta: r.peserta || "",
                              persiapan: r.persiapan || "",
                              status: r.status,
                              catatan: r.catatan || "",
                            });
                            setModalOpen(true);
                          }}
                          aria-label="Edit agenda"
                          className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 hover:text-[#1F4E78] cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(r)}
                          aria-label="Hapus agenda"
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
                <CalendarDays className="w-4 h-4 text-[#1F4E78]" />
                <h3 className="text-base font-bold text-[#1F4E78]">
                  {form.id ? "Edit Agenda Owner" : "Tambah Agenda Owner"}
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
                  <label className="block font-semibold text-slate-700 mb-1">Jam</label>
                  <input
                    type="text"
                    placeholder="Misal: 09:00 - 11:00"
                    value={form.jam}
                    onChange={(e) => setForm({ ...form, jam: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Agenda *</label>
                <input
                  type="text"
                  required
                  value={form.agenda}
                  onChange={(e) => setForm({ ...form, agenda: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Lokasi</label>
                  <input
                    type="text"
                    value={form.lokasi}
                    onChange={(e) => setForm({ ...form, lokasi: e.target.value })}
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
                <label className="block font-semibold text-slate-700 mb-1">Peserta</label>
                <input
                  type="text"
                  value={form.peserta}
                  onChange={(e) => setForm({ ...form, peserta: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Persiapan / Materi</label>
                <textarea
                  rows={2}
                  value={form.persiapan}
                  onChange={(e) => setForm({ ...form, persiapan: e.target.value })}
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
                  {saving ? "Menyimpan..." : "Simpan Agenda"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
