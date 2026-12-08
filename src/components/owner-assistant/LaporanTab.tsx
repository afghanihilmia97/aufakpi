"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Sparkles, Save, Copy, Printer, Trash2, FileBarChart2 } from "lucide-react";
import { NotifyFn, OwnerReport } from "./types";

export function LaporanTab({ notify }: { notify: NotifyFn }) {
  const todayIso = new Date().toISOString().slice(0, 10);
  const [subTab, setSubTab] = useState<"Harian" | "Mingguan">("Harian");
  const [history, setHistory] = useState<OwnerReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [pulling, setPulling] = useState(false);
  const [saving, setSaving] = useState(false);

  const [daily, setDaily] = useState({
    tanggal: todayIso,
    tugas_selesai: "",
    tugas_proses: "",
    permasalahan: "",
    agenda_besok: "",
  });

  const [weekly, setWeekly] = useState({
    periode: "",
    pencapaian_utama: "",
    tugas_belum_selesai: "",
    risiko_permasalahan: "",
    prioritas_minggu_depan: "",
  });

  const loadHistory = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/owner-assistant?resource=reports", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal memuat riwayat laporan");
      setHistory(json.data || []);
    } catch (e) {
      notify(e instanceof Error ? e.message : "Gagal memuat riwayat", "error");
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const buildWhatsappSummary = () => {
    if (subTab === "Harian") {
      return [
        `*LAPORAN HARIAN PERSONAL ASISTEN OWNER*`,
        `PT Aufa Jaya Indonesia`,
        `Tanggal: ${daily.tanggal}`,
        ``,
        `*1. Tugas Selesai:*`,
        daily.tugas_selesai || "-",
        ``,
        `*2. Tugas Dalam Proses:*`,
        daily.tugas_proses || "-",
        ``,
        `*3. Permasalahan / Perhatian Owner:*`,
        daily.permasalahan || "-",
        ``,
        `*4. Agenda Besok:*`,
        daily.agenda_besok || "-",
      ].join("\n");
    }
    return [
      `*LAPORAN MINGGUAN PERSONAL ASISTEN OWNER*`,
      `PT Aufa Jaya Indonesia`,
      `Periode: ${weekly.periode || todayIso}`,
      ``,
      `*1. Pencapaian Utama:*`,
      weekly.pencapaian_utama || "-",
      ``,
      `*2. Tugas Belum Selesai:*`,
      weekly.tugas_belum_selesai || "-",
      ``,
      `*3. Risiko / Permasalahan:*`,
      weekly.risiko_permasalahan || "-",
      ``,
      `*4. Prioritas Minggu Depan:*`,
      weekly.prioritas_minggu_depan || "-",
    ].join("\n");
  };

  const handleAutoPull = async () => {
    setPulling(true);
    try {
      const res = await fetch(`/api/owner-assistant?action=auto_pull&jenis=${subTab}`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal menarik data otomatis");
      if (subTab === "Harian") {
        setDaily({
          tanggal: json.tanggal || todayIso,
          tugas_selesai: json.isi?.tugas_selesai || "",
          tugas_proses: json.isi?.tugas_proses || "",
          permasalahan: json.isi?.permasalahan || "",
          agenda_besok: json.isi?.agenda_besok || "",
        });
      } else {
        setWeekly({
          periode: json.periode || "",
          pencapaian_utama: json.isi?.pencapaian_utama || "",
          tugas_belum_selesai: json.isi?.tugas_belum_selesai || "",
          risiko_permasalahan: json.isi?.risiko_permasalahan || "",
          prioritas_minggu_depan: json.isi?.prioritas_minggu_depan || "",
        });
      }
      notify(`Data live berhasil ditarik untuk Laporan ${subTab}.`);
    } catch (e) {
      notify(e instanceof Error ? e.message : "Gagal menarik data", "error");
    } finally {
      setPulling(false);
    }
  };

  const handleSaveArchive = async () => {
    setSaving(true);
    try {
      const ringkasanWa = buildWhatsappSummary();
      const payload =
        subTab === "Harian"
          ? {
              resource: "reports",
              jenis: "Harian",
              tanggal: daily.tanggal,
              periode: null,
              isi: daily,
              ringkasan_wa: ringkasanWa,
            }
          : {
              resource: "reports",
              jenis: "Mingguan",
              tanggal: todayIso,
              periode: weekly.periode || todayIso,
              isi: weekly,
              ringkasan_wa: ringkasanWa,
            };

      const res = await fetch("/api/owner-assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal menyimpan laporan");
      notify(`Laporan ${subTab} disimpan ke riwayat arsip.`);
      await loadHistory();
    } catch (e) {
      notify(e instanceof Error ? e.message : "Gagal menyimpan", "error");
    } finally {
      setSaving(false);
    }
  };

  const handleCopyWa = async (text?: string) => {
    try {
      await navigator.clipboard.writeText(text || buildWhatsappSummary());
      notify("Format WhatsApp berhasil disalin ke clipboard.");
    } catch {
      notify("Gagal menyalin format WhatsApp", "error");
    }
  };

  const handleDeleteReport = async (id: string) => {
    if (!confirm("Hapus riwayat laporan ini?")) return;
    try {
      const res = await fetch(`/api/owner-assistant?resource=reports&id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error("Gagal menghapus");
      notify("Riwayat laporan dihapus.");
      await loadHistory();
    } catch (e) {
      notify(e instanceof Error ? e.message : "Gagal menghapus", "error");
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1">
          {(["Harian", "Mingguan"] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setSubTab(t)}
              className={`px-4 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                subTab === t ? "bg-[#1F4E78] text-white" : "text-slate-600 hover:bg-slate-50"
              }`}
            >
              Laporan {t}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={pulling}
            onClick={handleAutoPull}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-indigo-200 bg-indigo-50 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-50 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            {pulling ? "Menarik Data..." : "Tarik Data Otomatis"}
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleSaveArchive}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#1F4E78] text-white text-xs font-semibold hover:bg-[#163a5a] disabled:opacity-50 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? "Menyimpan..." : "Simpan ke Riwayat Arsip"}
          </button>
          <button
            type="button"
            onClick={() => handleCopyWa()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" /> Salin Format WhatsApp
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" /> Cetak
          </button>
        </div>
      </div>

      {/* Form Laporan */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4 text-xs">
        <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
          <FileBarChart2 className="w-4 h-4 text-[#1F4E78]" />
          <h3 className="text-sm font-bold text-[#1F4E78]">
            Penyusunan Laporan {subTab} Owner
          </h3>
        </div>

        {subTab === "Harian" ? (
          <div className="space-y-3.5">
            <div className="max-w-xs">
              <label className="block font-semibold text-slate-700 mb-1">Tanggal Laporan</label>
              <input
                type="date"
                value={daily.tanggal}
                onChange={(e) => setDaily({ ...daily, tanggal: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300"
              />
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Tugas Selesai</label>
                <textarea
                  rows={5}
                  value={daily.tugas_selesai}
                  onChange={(e) => setDaily({ ...daily, tugas_selesai: e.target.value })}
                  placeholder="Daftar tugas & instruksi yang selesai hari ini..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Tugas Dalam Proses</label>
                <textarea
                  rows={5}
                  value={daily.tugas_proses}
                  onChange={(e) => setDaily({ ...daily, tugas_proses: e.target.value })}
                  placeholder="Progres tugas yang masih berjalan..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Permasalahan / Perhatian Owner</label>
                <textarea
                  rows={4}
                  value={daily.permasalahan}
                  onChange={(e) => setDaily({ ...daily, permasalahan: e.target.value })}
                  placeholder="Hal penting yang butuh arahan atau keputusan Owner..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Agenda Besok</label>
                <textarea
                  rows={4}
                  value={daily.agenda_besok}
                  onChange={(e) => setDaily({ ...daily, agenda_besok: e.target.value })}
                  placeholder="Jadwal & persiapan Owner untuk besok..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-3.5">
            <div className="max-w-md">
              <label className="block font-semibold text-slate-700 mb-1">Periode Minggu</label>
              <input
                type="text"
                placeholder="Contoh: 08 Des 2026 s/d 14 Des 2026"
                value={weekly.periode}
                onChange={(e) => setWeekly({ ...weekly, periode: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300"
              />
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Pencapaian Utama</label>
                <textarea
                  rows={5}
                  value={weekly.pencapaian_utama}
                  onChange={(e) => setWeekly({ ...weekly, pencapaian_utama: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Tugas Belum Selesai</label>
                <textarea
                  rows={5}
                  value={weekly.tugas_belum_selesai}
                  onChange={(e) => setWeekly({ ...weekly, tugas_belum_selesai: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Risiko / Permasalahan</label>
                <textarea
                  rows={4}
                  value={weekly.risiko_permasalahan}
                  onChange={(e) => setWeekly({ ...weekly, risiko_permasalahan: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Prioritas Minggu Depan</label>
                <textarea
                  rows={4}
                  value={weekly.prioritas_minggu_depan}
                  onChange={(e) => setWeekly({ ...weekly, prioritas_minggu_depan: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Riwayat Arsip Laporan */}
      <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-100">
          <h3 className="text-sm font-bold text-[#1F4E78]">Riwayat Arsip Laporan Tersimpan</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
              <tr>
                <th className="px-4 py-3 w-10">No</th>
                <th className="px-4 py-3">Jenis</th>
                <th className="px-4 py-3">Tanggal / Periode</th>
                <th className="px-4 py-3">Ringkasan</th>
                <th className="px-4 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                    Memuat arsip laporan...
                  </td>
                </tr>
              ) : history.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                    Belum ada laporan yang disimpan ke arsip.
                  </td>
                </tr>
              ) : (
                history.map((r, idx) => (
                  <tr key={r.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 text-slate-500 tabular-nums">{idx + 1}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`px-2 py-0.5 rounded-full font-semibold ${
                          r.jenis === "Harian"
                            ? "bg-sky-100 text-sky-800"
                            : "bg-indigo-100 text-indigo-800"
                        }`}
                      >
                        {r.jenis}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-700 tabular-nums whitespace-nowrap">
                      {r.periode || r.tanggal || "-"}
                    </td>
                    <td className="px-4 py-3 text-slate-600 max-w-md truncate">
                      {(r.ringkasan_wa || "").replace(/\n/g, " | ")}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleCopyWa(r.ringkasan_wa || "")}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 font-semibold hover:bg-emerald-100 cursor-pointer"
                        >
                          <Copy className="w-3 h-3" /> Salin WA
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteReport(r.id)}
                          aria-label="Hapus arsip laporan"
                          className="p-1.5 rounded-lg text-slate-500 hover:bg-rose-50 hover:text-rose-700 cursor-pointer"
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
      </div>
    </div>
  );
}
