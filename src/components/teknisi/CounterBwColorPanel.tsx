"use client";

import React from "react";
import { AlertTriangle, Calculator } from "lucide-react";

interface CounterBwColorPanelProps {
  bwStart: number | string | null | undefined;
  bwEnd: number | string | null | undefined;
  colorStart: number | string | null | undefined;
  colorEnd: number | string | null | undefined;
  onChangeBwStart: (val: string) => void;
  onChangeBwEnd: (val: string) => void;
  onChangeColorStart: (val: string) => void;
  onChangeColorEnd: (val: string) => void;
  idPrefix?: string;
}

function toCleanInt(val: number | string | null | undefined): number {
  if (val == null || val === "") return 0;
  if (typeof val === "number") return Number.isFinite(val) ? Math.max(0, Math.round(val)) : 0;
  const cleaned = String(val).replace(/[^\d-]/g, "");
  if (!cleaned || cleaned === "-") return 0;
  const n = Number(cleaned);
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : 0;
}

export function CounterBwColorPanel({
  bwStart,
  bwEnd,
  colorStart,
  colorEnd,
  onChangeBwStart,
  onChangeBwEnd,
  onChangeColorStart,
  onChangeColorEnd,
  idPrefix = "counter",
}: CounterBwColorPanelProps) {
  const bwStartNum = toCleanInt(bwStart);
  const bwEndNum = toCleanInt(bwEnd);
  const colorStartNum = toCleanInt(colorStart);
  const colorEndNum = toCleanInt(colorEnd);

  const bwUsage = Math.max(0, bwEndNum - bwStartNum);
  const colorUsage = Math.max(0, colorEndNum - colorStartNum);
  const totalUsage = bwUsage + colorUsage;

  const bwInvalid = bwEndNum > 0 && bwEndNum < bwStartNum;
  const colorInvalid = colorEndNum > 0 && colorEndNum < colorStartNum;

  return (
    <div className="rounded-2xl border border-slate-200 bg-[#F5F7FA] p-4 space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-xs font-bold text-[#0F1C2E] flex items-center gap-1.5">
          <Calculator className="w-4 h-4 text-[#00A8E8]" aria-hidden="true" />
          Perhitungan Counter Mesin (BW &amp; Warna)
        </h3>
        <span className="inline-flex items-center px-3 py-1 rounded-full bg-[#0F1C2E] text-white text-xs font-bold tabular-nums">
          Total Pemakaian: +{totalUsage.toLocaleString("id-ID")} copy
        </span>
      </div>

      {/* Baris 1: Hitam Putih (BW) */}
      <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-2">
        <div className="text-[11px] font-bold text-[#0F1C2E]">
          Baris 1: Hitam Putih (BW)
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-end">
          <div>
            <label
              htmlFor={`${idPrefix}-bw-start`}
              className="block text-[11px] font-semibold text-slate-600 mb-1"
            >
              Counter Awal (BW)
            </label>
            <input
              id={`${idPrefix}-bw-start`}
              type="number"
              min={0}
              value={bwStart ?? 0}
              onChange={(e) => onChangeBwStart(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-[#00A8E8]/30 focus:border-[#00A8E8]"
            />
          </div>
          <div>
            <label
              htmlFor={`${idPrefix}-bw-end`}
              className="block text-[11px] font-semibold text-slate-600 mb-1"
            >
              Counter Akhir (BW)
            </label>
            <input
              id={`${idPrefix}-bw-end`}
              type="number"
              min={0}
              value={bwEnd ?? 0}
              onChange={(e) => onChangeBwEnd(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-[#00A8E8]/30 focus:border-[#00A8E8]"
            />
          </div>
          <div>
            <div className="block text-[11px] font-semibold text-emerald-800 mb-1">
              Pemakaian BW (Otomatis)
            </div>
            <div className="px-3 py-2 rounded-xl border border-emerald-200 bg-emerald-50 text-xs font-extrabold text-emerald-900 font-mono tabular-nums">
              +{bwUsage.toLocaleString("id-ID")} copy
            </div>
          </div>
        </div>
        {bwInvalid && (
          <p className="text-[11px] font-semibold text-rose-700 flex items-center gap-1">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            Counter Akhir (BW) lebih kecil dari Counter Awal (BW). Periksa kembali angka counter.
          </p>
        )}
      </div>

      {/* Baris 2: Warna (Color / Opsional) */}
      <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-2">
        <div className="text-[11px] font-bold text-[#0F1C2E]">
          Baris 2: Warna (Color / Opsional, isi 0 jika mesin BW)
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-end">
          <div>
            <label
              htmlFor={`${idPrefix}-color-start`}
              className="block text-[11px] font-semibold text-slate-600 mb-1"
            >
              Counter Awal (Warna)
            </label>
            <input
              id={`${idPrefix}-color-start`}
              type="number"
              min={0}
              value={colorStart ?? 0}
              onChange={(e) => onChangeColorStart(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-[#00A8E8]/30 focus:border-[#00A8E8]"
            />
          </div>
          <div>
            <label
              htmlFor={`${idPrefix}-color-end`}
              className="block text-[11px] font-semibold text-slate-600 mb-1"
            >
              Counter Akhir (Warna)
            </label>
            <input
              id={`${idPrefix}-color-end`}
              type="number"
              min={0}
              value={colorEnd ?? 0}
              onChange={(e) => onChangeColorEnd(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-[#00A8E8]/30 focus:border-[#00A8E8]"
            />
          </div>
          <div>
            <div className="block text-[11px] font-semibold text-indigo-800 mb-1">
              Pemakaian Warna (Otomatis)
            </div>
            <div className="px-3 py-2 rounded-xl border border-indigo-200 bg-indigo-50 text-xs font-extrabold text-indigo-900 font-mono tabular-nums">
              +{colorUsage.toLocaleString("id-ID")} copy
            </div>
          </div>
        </div>
        {colorInvalid && (
          <p className="text-[11px] font-semibold text-rose-700 flex items-center gap-1">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            Counter Akhir (Warna) lebih kecil dari Counter Awal (Warna). Periksa kembali angka counter.
          </p>
        )}
      </div>
    </div>
  );
}
