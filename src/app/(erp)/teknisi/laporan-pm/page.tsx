"use client";

import React from "react";
import { TechCrudModule } from "@/components/teknisi/TechCrudModule";
import { calculateDurationLabel, formatNormalizedTime } from "@/lib/time-utils";

export default function LaporanPmPage() {
  return (
    <TechCrudModule
      moduleSlug="pm-reports"
      title="Laporan PM (Preventive Maintenance)"
      subtitle="Catatan perawatan berkala mesin sewa lengkap dengan counter BW & Warna, pemakaian otomatis, dan jam kunjungan."
      csvFilename="laporan-pm"
      branchFilterMode="branch_name"
      enableSpareParts={true}
      enableExcelExport={true}
      counterPanelConfig={{
        bwStartKey: "counter_start",
        bwEndKey: "counter_end",
        colorStartKey: "counter_color_awal",
        colorEndKey: "counter_color_akhir",
      }}
      fields={[
        { key: "tanggal", label: "Tanggal PM", type: "date", required: true },
        { key: "client_pt", label: "Klien / PT", type: "text", required: true, placeholder: "Nama perusahaan / instansi" },
        { key: "machine_type", label: "Tipe Mesin", type: "text", placeholder: "Tipe mesin" },
        { key: "sn", label: "Serial Number", type: "text", placeholder: "SN mesin" },
        { key: "branch_name", label: "Cabang", type: "branch_name", required: true },
        { key: "counter_start", label: "Counter Awal (BW)", type: "number", defaultValue: 0 },
        { key: "counter_end", label: "Counter Akhir (BW)", type: "number", defaultValue: 0 },
        { key: "counter_color_awal", label: "Counter Awal (Warna)", type: "number", defaultValue: 0 },
        { key: "counter_color_akhir", label: "Counter Akhir (Warna)", type: "number", defaultValue: 0 },
        { key: "technician_name", label: "Nama Teknisi", type: "text", placeholder: "Teknisi pelaksana PM" },
        { key: "time_in", label: "Jam Masuk", type: "time", placeholder: "09:00" },
        { key: "time_out", label: "Jam Keluar", type: "time", placeholder: "11:30" },
        { key: "location", label: "Lokasi Klien", type: "text", colSpan: 2, placeholder: "Alamat / gedung lokasi mesin" },
        { key: "file_url", label: "Foto Laporan PM", type: "file" },
        { key: "signature_url", label: "Tanda Tangan Klien", type: "file" },
        {
          key: "notes",
          label: "Note / Catatan",
          type: "textarea",
          colSpan: 3,
          placeholder: "Catatan hasil PM, kondisi mesin, atau rekomendasi...",
        },
      ]}
      columns={[
        {
          key: "tanggal",
          label: "Tanggal",
          className: "font-semibold text-[#0B1F3A] whitespace-nowrap tabular-nums",
          render: (r) => {
            const raw = String(r.tanggal || (r.created_at ? String(r.created_at).slice(0, 10) : "")).trim();
            return raw || "-";
          },
        },
        { key: "client_pt", label: "Klien / PT", className: "font-semibold text-[#0B1F3A]" },
        { key: "machine_type", label: "Tipe Mesin" },
        { key: "sn", label: "SN", className: "font-mono" },
        {
          key: "counter_start",
          label: "Counter Awal (BW)",
          className: "text-right font-mono tabular-nums",
          numericExport: true,
          csvValue: (r) => Number(r.counter_start || 0),
          render: (r) => Number(r.counter_start || 0).toLocaleString("id-ID"),
        },
        {
          key: "counter_end",
          label: "Counter Akhir (BW)",
          className: "text-right font-mono tabular-nums",
          numericExport: true,
          csvValue: (r) => Number(r.counter_end || 0),
          render: (r) => {
            const start = Number(r.counter_start || 0);
            const end = Number(r.counter_end || 0);
            const diff = Math.max(0, end - start);
            return (
              <div>
                <div className="font-semibold text-[#0B1F3A]">{end.toLocaleString("id-ID")}</div>
                {diff > 0 && (
                  <div className="text-[11px] text-emerald-700 font-semibold">
                    +{diff.toLocaleString("id-ID")} copy
                  </div>
                )}
              </div>
            );
          },
        },
        {
          key: "counter_color_awal",
          label: "Counter Awal (Warna)",
          className: "text-right font-mono tabular-nums",
          numericExport: true,
          csvValue: (r) => Number(r.counter_color_awal || 0),
          render: (r) => {
            const cStart = Number(r.counter_color_awal || 0);
            const cEnd = Number(r.counter_color_akhir || 0);
            if (cStart === 0 && cEnd === 0) return <span className="text-slate-400">-</span>;
            return cStart.toLocaleString("id-ID");
          },
        },
        {
          key: "counter_color_akhir",
          label: "Counter Akhir (Warna)",
          className: "text-right font-mono tabular-nums",
          numericExport: true,
          csvValue: (r) => Number(r.counter_color_akhir || 0),
          render: (r) => {
            const cStart = Number(r.counter_color_awal || 0);
            const cEnd = Number(r.counter_color_akhir || 0);
            if (cStart === 0 && cEnd === 0) return <span className="text-slate-400">-</span>;
            const cDiff = Math.max(0, cEnd - cStart);
            return (
              <div>
                <div className="font-semibold text-[#0B1F3A]">{cEnd.toLocaleString("id-ID")}</div>
                {cDiff > 0 && (
                  <div className="text-[11px] text-indigo-700 font-semibold">
                    +{cDiff.toLocaleString("id-ID")} copy
                  </div>
                )}
              </div>
            );
          },
        },
        {
          key: "bw_usage",
          label: "Pemakaian BW",
          exportOnly: true,
          numericExport: true,
          csvValue: (r) => Math.max(0, Number(r.counter_end || 0) - Number(r.counter_start || 0)),
        },
        {
          key: "color_usage",
          label: "Pemakaian Warna",
          exportOnly: true,
          numericExport: true,
          csvValue: (r) => Math.max(0, Number(r.counter_color_akhir || 0) - Number(r.counter_color_awal || 0)),
        },
        {
          key: "total_usage",
          label: "Total Pemakaian",
          className: "text-right font-mono tabular-nums",
          numericExport: true,
          csvValue: (r) =>
            Math.max(0, Number(r.counter_end || 0) - Number(r.counter_start || 0)) +
            Math.max(0, Number(r.counter_color_akhir || 0) - Number(r.counter_color_awal || 0)),
          render: (r) => {
            const total =
              Math.max(0, Number(r.counter_end || 0) - Number(r.counter_start || 0)) +
              Math.max(0, Number(r.counter_color_akhir || 0) - Number(r.counter_color_awal || 0));
            return total > 0 ? (
              <span className="font-bold text-[#0F1C2E]">+{total.toLocaleString("id-ID")}</span>
            ) : (
              <span className="text-slate-400">-</span>
            );
          },
        },
        { key: "technician_name", label: "Teknisi" },
        {
          key: "time_in",
          label: "Jam Kerja",
          csvValue: (r) => {
            const startFmt = formatNormalizedTime(r.time_in as string | number | null);
            const endFmt = formatNormalizedTime(r.time_out as string | number | null);
            const label = `${startFmt} - ${endFmt}`;
            const dur = calculateDurationLabel(
              r.time_in as string | number | null,
              r.time_out as string | number | null
            );
            return dur.label !== "-" ? `${label} (${dur.label})` : label;
          },
          render: (r) => {
            const startFmt = formatNormalizedTime(r.time_in as string | number | null);
            const endFmt = formatNormalizedTime(r.time_out as string | number | null);
            const label = `${startFmt} - ${endFmt}`;
            const dur = calculateDurationLabel(
              r.time_in as string | number | null,
              r.time_out as string | number | null
            );
            return (
              <div>
                <div className="font-semibold text-[#0B1F3A] tabular-nums">{label}</div>
                {dur.label !== "-" && (
                  <div
                    className={`text-[11px] font-medium ${
                      dur.isInvalid ? "text-rose-700" : "text-emerald-700"
                    }`}
                  >
                    {dur.label}
                  </div>
                )}
              </div>
            );
          },
        },
        { key: "branch_name", label: "Cabang" },
        { key: "location", label: "Lokasi", className: "max-w-[200px] whitespace-normal" },
        { key: "notes", label: "Note", className: "max-w-[220px] whitespace-normal" },
        { key: "file_url", label: "Foto" },
        { key: "signature_url", label: "TTD" },
      ]}
      computeSummary={(rows) => [
        { label: "Total Laporan PM", value: rows.length, accent: "emerald" },
      ]}
    />
  );
}
