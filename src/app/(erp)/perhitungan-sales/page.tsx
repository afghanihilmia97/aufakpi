"use client";

import { NumericInput } from "@/components/ui/NumericInput";

import React, { useEffect, useState } from "react";

interface PointSetting {
  setting_key: string;
  label: string;
  point_value: number;
  weight_percent: number;
}

export default function PerhitunganSalesPage() {
  const [settings, setSettings] = useState<PointSetting[]>([]);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    fetch("/api/settings/points").then((r) => r.json()).then((j) => setSettings(j.data || []));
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

  return (
    <div className="space-y-5">
      <div className="bg-[#0B1F3A] text-white rounded-2xl p-5">
        <p className="text-xs text-sky-300 uppercase font-semibold">Perhitungan Ranking Sales</p>
        <h1 className="text-xl font-bold mt-1">Konfigurasi Nilai Point Aktivitas &amp; Transaksi Sales</h1>
      </div>
      {msg && <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm">{msg}</div>}
      <form onSubmit={handleSave} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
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
        <button type="submit" className="px-5 py-2.5 rounded-xl bg-[#0B1F3A] text-white text-sm font-semibold">Simpan Rumus &amp; Hitung Ulang</button>
      </form>
    </div>
  );
}
