"use client";

import { NumericInput } from "@/components/ui/NumericInput";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Plus, RotateCcw, Pencil, Trash2, X, ListChecks } from "lucide-react";
import {
  CHECKLIST_FREQUENCIES,
  CHECKLIST_STATUSES,
  NotifyFn,
  OwnerChecklist,
} from "./types";

const EMPTY = {
  id: "",
  waktu: "Pagi",
  aktivitas: "",
  frekuensi: "Harian",
  status: "Belum",
  catatan: "",
  urutan: 0,
};

export function ChecklistTab({ notify }: { notify: NotifyFn }) {
  const [rows, setRows] = useState<OwnerChecklist[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [freqFilter, setFreqFilter] = useState("ALL");
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(EMPTY);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/owner-assistant?resource=checklists", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal memuat checklist");
      setRows(json.data || []);
    } catch (e) {
      notify(e instanceof Error ? e.message : "Gagal memuat checklist", "error");
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    load();
  }, [load]);

  const filtered = useMemo(() => {
    if (freqFilter === "ALL") return rows;
    return rows.filter((r) => r.frekuensi === freqFilter);
  }, [rows, freqFilter]);

  const progress = useMemo(() => {
    const total = filtered.length;
    const done = filtered.filter((r) => r.status === "Selesai").length;
    const pct = total > 0 ? Math.round((done / total) * 100) : 0;
    return { total, done, pct };
  }, [filtered]);

  const handleStatusChange = async (id: string, status: string) => {
    try {
      const res = await fetch("/api/owner-assistant", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ resource: "checklists", id, status }),
      });
      if (!res.ok) throw new Error("Gagal mengubah status");
      setRows((prev) => prev.map((r) => (r.id === id ? { ...r, status } : r)));
    } catch (e) {
      notify(e instanceof Error ? e.message : "Gagal mengubah status", "error");
    }
  };

  const handleResetDaily = async () => {
    if (!confirm("Reset semua aktivitas berfrekuensi Harian kembali ke status Belum?")) return;
    setResetting(true);
    try {
      const res = await fetch("/api/owner-assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ resource: "checklists", action: "reset_daily" }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal mereset checklist harian");
      notify(json.message || "Checklist harian berhasil direset.");
      await load();
    } catch (e) {
      notify(e instanceof Error ? e.message : "Gagal reset", "error");
    } finally {
      setResetting(false);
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
        body: JSON.stringify({
          resource: "checklists",
          ...form,
          urutan: Number(form.urutan || 0),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal menyimpan aktivitas");
      setModalOpen(false);
      notify(form.id ? "Aktivitas diperbarui." : "Aktivitas rutin ditambahkan.");
      await load();
    } catch (e) {
      notify(e instanceof Error ? e.message : "Gagal menyimpan", "error");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (r: OwnerChecklist) => {
    if (!confirm(`Hapus aktivitas "${r.aktivitas}"?`)) return;
    try {
      const res = await fetch(`/api/owner-assistant?resource=checklists&id=${encodeURIComponent(r.id)}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error("Gagal menghapus");
      notify("Aktivitas dihapus.");
      await load();
    } catch (e) {
      notify(e instanceof Error ? e.message : "Gagal menghapus", "error");
    }
  };

  return (
    <div className="space-y-4">
      {/* Progress Card */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-2">
          <div>
            <h2 className="text-base font-bold text-[#1F4E78]">Checklist Rutin Personal Asisten</h2>
            <p className="text-xs text-slate-500 tabular-nums">
              {progress.done} dari {progress.total} aktivitas selesai ({progress.pct}%)
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={resetting}
              onClick={handleResetDaily}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-amber-300 bg-amber-50 text-xs font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-50 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              {resetting ? "Mereset..." : "Reset Harian"}
            </button>
            <button
              type="button"
              onClick={() => {
                setForm({ ...EMPTY, urutan: rows.length + 1 });
                setModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#1F4E78] text-white text-xs font-semibold hover:bg-[#163a5a] cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Tambah Aktivitas
            </button>
          </div>
        </div>
        <div className="w-full h-3 rounded-full bg-slate-100 overflow-hidden mt-3">
          <div
            className="h-full bg-[#1F4E78] rounded-full transition-all duration-300"
            style={{ width: `${progress.pct}%` }}
          />
        </div>
      </div>

      {/* Filter Frekuensi */}
      <div className="flex flex-wrap items-center gap-1.5">
        {["ALL", ...CHECKLIST_FREQUENCIES].map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setFreqFilter(f)}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold border cursor-pointer ${
              freqFilter === f
                ? "bg-[#1F4E78] text-white border-[#1F4E78]"
                : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
            }`}
          >
            {f === "ALL" ? "Semua Frekuensi" : f}
          </button>
        ))}
      </div>

      {/* List */}
      <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
        {loading ? (
          <div className="p-10 text-center text-xs text-slate-400">Memuat checklist rutin...</div>
        ) : filtered.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500">
            Belum ada aktivitas pada filter frekuensi ini.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filtered.map((r) => {
              const checked = r.status === "Selesai";
              return (
                <div
                  key={r.id}
                  className={`px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                    checked ? "bg-emerald-50/30" : "hover:bg-slate-50/70"
                  }`}
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <input
                      type="checkbox"
                      aria-label={`Tandai selesai ${r.aktivitas}`}
                      checked={checked}
                      onChange={(e) =>
                        handleStatusChange(r.id, e.target.checked ? "Selesai" : "Belum")
                      }
                      className="mt-0.5 w-4 h-4 accent-[#1F4E78] rounded cursor-pointer shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-2 py-0.5 rounded-md bg-[#1F4E78]/10 text-[#1F4E78] text-[11px] font-bold">
                          {r.waktu}
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[11px] font-semibold">
                          {r.frekuensi}
                        </span>
                      </div>
                      <p
                        className={`text-xs font-semibold mt-1 ${
                          checked ? "line-through text-slate-400" : "text-slate-800"
                        }`}
                      >
                        {r.aktivitas}
                      </p>
                      {r.catatan && <p className="text-[11px] text-slate-500 mt-0.5">{r.catatan}</p>}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
                    <select
                      aria-label={`Status ${r.aktivitas}`}
                      value={r.status}
                      onChange={(e) => handleStatusChange(r.id, e.target.value)}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold cursor-pointer"
                    >
                      {CHECKLIST_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => {
                        setForm({
                          id: r.id,
                          waktu: r.waktu,
                          aktivitas: r.aktivitas,
                          frekuensi: r.frekuensi,
                          status: r.status,
                          catatan: r.catatan || "",
                          urutan: r.urutan,
                        });
                        setModalOpen(true);
                      }}
                      aria-label="Edit aktivitas"
                      className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(r)}
                      aria-label="Hapus aktivitas"
                      className="p-1.5 rounded-lg text-slate-600 hover:bg-rose-50 hover:text-rose-700 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-lg">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <ListChecks className="w-4 h-4 text-[#1F4E78]" />
                <h3 className="text-base font-bold text-[#1F4E78]">
                  {form.id ? "Edit Aktivitas Rutin" : "Tambah Aktivitas Rutin"}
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
                  <label className="block font-semibold text-slate-700 mb-1">Waktu *</label>
                  <input
                    type="text"
                    required
                    placeholder="Pagi / Siang / Sore / Akhir Minggu"
                    value={form.waktu}
                    onChange={(e) => setForm({ ...form, waktu: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Frekuensi</label>
                  <select
                    value={form.frekuensi}
                    onChange={(e) => setForm({ ...form, frekuensi: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white cursor-pointer"
                  >
                    {CHECKLIST_FREQUENCIES.map((f) => (
                      <option key={f} value={f}>
                        {f}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Aktivitas *</label>
                <input
                  type="text"
                  required
                  value={form.aktivitas}
                  onChange={(e) => setForm({ ...form, aktivitas: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Status</label>
                  <select
                    value={form.status}
                    onChange={(e) => setForm({ ...form, status: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white cursor-pointer"
                  >
                    {CHECKLIST_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Urutan</label>
                  <NumericInput
                    min={0}
                    value={form.urutan}
                    onValueChange={(v) => setForm({ ...form, urutan: v })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 tabular-nums"
                  />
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
                  {saving ? "Menyimpan..." : "Simpan"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
