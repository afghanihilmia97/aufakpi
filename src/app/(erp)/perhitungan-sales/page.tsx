"use client";

import React, { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, Award, CheckCircle2 } from "lucide-react";
import { NumericInput } from "@/components/ui/NumericInput";
import {
  DEFAULT_RANKING_CRITERIA,
  type RankingCriterionConfig,
} from "@/lib/sales-ranking-utils";

interface PointSetting {
  setting_key: string;
  label: string;
  point_value: number;
  weight_percent: number;
}

export default function PerhitunganSalesPage() {
  const [settings, setSettings] = useState<PointSetting[]>([]);
  const [msg, setMsg] = useState("");

  const [criteria, setCriteria] = useState<RankingCriterionConfig[]>(DEFAULT_RANKING_CRITERIA);
  const [canEditRank, setCanEditRank] = useState(true);
  const [rankMsg, setRankMsg] = useState("");
  const [savingRank, setSavingRank] = useState(false);

  useEffect(() => {
    fetch("/api/settings/points")
      .then((r) => r.json())
      .then((j) => setSettings(j.data || []));
    fetch("/api/sales/ranking-config", { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => {
        if (Array.isArray(j.criteria)) setCriteria(j.criteria);
        if (typeof j.canEdit === "boolean") setCanEditRank(j.canEdit);
      });
  }, []);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/settings/points", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ settings }),
    });
    setMsg(res.ok ? "Nilai point ranking Sales berhasil disimpan & diterapkan." : "Gagal menyimpan.");
  }

  function moveCriterion(index: number, delta: -1 | 1) {
    const target = index + delta;
    if (target < 0 || target >= criteria.length) return;
    const copy = [...criteria];
    const tmp = copy[index];
    copy[index] = copy[target];
    copy[target] = tmp;
    setCriteria(copy.map((c, idx) => ({ ...c, priority: idx + 1 })));
  }

  function toggleCriterion(index: number) {
    setCriteria((prev) =>
      prev.map((c, idx) => (idx === index ? { ...c, enabled: !c.enabled } : c))
    );
  }

  async function handleSaveRankingConfig() {
    setSavingRank(true);
    setRankMsg("");
    try {
      const res = await fetch("/api/sales/ranking-config", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ criteria }),
      });
      const json = await res.json();
      if (res.ok) {
        if (Array.isArray(json.criteria)) setCriteria(json.criteria);
        setRankMsg("Konfigurasi urutan ranking 5 kriteria berhasil disimpan & langsung diterapkan ke Ranking Sales dan Dashboard Manager Sales.");
      } else {
        setRankMsg(json.error || "Gagal menyimpan konfigurasi ranking.");
      }
    } finally {
      setSavingRank(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="bg-[#0B1F3A] text-white rounded-2xl p-5">
        <p className="text-xs text-sky-300 uppercase font-semibold">Perhitungan Ranking Sales</p>
        <h1 className="text-xl font-bold mt-1">Konfigurasi Nilai Point &amp; Urutan Ranking Sales</h1>
      </div>

      {msg && <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm">{msg}</div>}

      <form onSubmit={handleSave} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
        <div>
          <h2 className="text-sm font-bold text-[#0F1C2E]">Nilai Point per Aktivitas &amp; Kategori Closing</h2>
          <p className="text-xs text-slate-500 mt-0.5">Nilai default poin saat data closing tidak mengisi Jumlah Poin secara manual.</p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {settings.map((p, idx) => (
            <div key={p.setting_key} className="p-3 rounded-xl bg-[#F4F8FC] border">
              <label className="block text-xs font-semibold text-slate-600 mb-1">{p.label}</label>
              <NumericInput
                allowDecimal
                min={0}
                value={p.point_value}
                onValueChange={(v) => {
                  const copy = [...settings];
                  copy[idx].point_value = v;
                  setSettings(copy);
                }}
                className="w-full px-2.5 py-1.5 rounded-lg border bg-white text-right font-bold text-sm tabular-nums"
              />
            </div>
          ))}
        </div>
        <button type="submit" className="px-5 py-2.5 rounded-xl bg-[#0B1F3A] text-white text-sm font-semibold hover:bg-[#122C52] cursor-pointer">
          Simpan Rumus &amp; Hitung Ulang
        </button>
      </form>

      {/* Panel Konfigurasi Ranking 5 Kriteria */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            <h2 className="text-base font-bold text-[#0F1C2E] flex items-center gap-2">
              <Award className="w-4 h-4 text-[#00A8E8]" aria-hidden="true" />
              Konfigurasi Ranking Sales (Prioritas 5 Kriteria)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Atur urutan prioritas penentuan ranking sales dari prioritas 1 hingga 5. Digunakan otomatis pada Ranking Sales &amp; Dashboard Manager Sales.
            </p>
          </div>
        </div>

        {rankMsg && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-semibold flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
            <span>{rankMsg}</span>
          </div>
        )}

        <div className="space-y-2">
          {criteria.map((c, idx) => (
            <div
              key={c.key}
              className={`rounded-xl border p-3.5 flex flex-wrap items-center justify-between gap-3 transition ${
                c.enabled ? "bg-[#F5F7FA] border-slate-200" : "bg-slate-50 border-slate-200/60 opacity-60"
              }`}
            >
              <div className="flex items-center gap-3">
                <span className="w-7 h-7 rounded-lg bg-[#0F1C2E] text-white text-xs font-extrabold flex items-center justify-center shrink-0">
                  {idx + 1}
                </span>
                <div>
                  <div className="text-sm font-bold text-[#0F1C2E]">{c.label}</div>
                  <div className="text-[11px] text-slate-500">
                    Arah urut: <strong>{c.direction === "DESC" ? "Terbanyak / Tertinggi dulu (DESC)" : "Paling Sedikit dulu (ASC)"}</strong>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={!canEditRank || idx === 0}
                  onClick={() => moveCriterion(idx, -1)}
                  title="Naikkan prioritas"
                  className="p-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                >
                  <ArrowUp className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  disabled={!canEditRank || idx === criteria.length - 1}
                  onClick={() => moveCriterion(idx, 1)}
                  title="Turunkan prioritas"
                  className="p-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                >
                  <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  disabled={!canEditRank}
                  onClick={() => toggleCriterion(idx)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition cursor-pointer ${
                    c.enabled
                      ? "bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100"
                      : "bg-slate-100 text-slate-500 border-slate-300 hover:bg-slate-200"
                  }`}
                >
                  {c.enabled ? "Aktif" : "Nonaktif"}
                </button>
              </div>
            </div>
          ))}
        </div>

        {canEditRank && (
          <div className="pt-1">
            <button
              type="button"
              disabled={savingRank}
              onClick={handleSaveRankingConfig}
              className="px-5 py-2.5 rounded-xl bg-[#00A8E8] text-white text-sm font-semibold hover:bg-sky-600 disabled:opacity-50 cursor-pointer"
            >
              {savingRank ? "Menyimpan..." : "Simpan Konfigurasi"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
