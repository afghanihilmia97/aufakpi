"use client";

import React from "react";
import { TechCrudModule } from "@/components/teknisi/TechCrudModule";

function parseTimePartToMinutes(val: unknown): number | null {
  const s = String(val ?? "")
    .trim()
    .replace(/\s*(wib|wita|wit)$/i, "")
    .trim();
  const m = s.match(/^(\d{1,2})(?:[:.](\d{2}))?$/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = m[2] ? Number(m[2]) : 0;
  if (h < 0 || h > 23 || min < 0 || min > 59) return null;
  return h * 60 + min;
}

function computeDurationMinutes(row: Record<string, unknown>, displayStr: string): number | null {
  const stored = Number(row.durasi_menit || 0);
  if (stored > 0 && Number.isFinite(stored)) return Math.round(stored);

  const startMin = parseTimePartToMinutes(row.jam_mulai ?? row.time_in);
  const endMin = parseTimePartToMinutes(row.jam_selesai ?? row.time_out);
  if (startMin !== null && endMin !== null) {
    let diff = endMin - startMin;
    if (diff < 0) diff += 24 * 60;
    if (diff > 0) return diff;
  }

  const m = displayStr.match(/(\d{1,2})(?:[:.](\d{2}))?\s*(?:-|–|—|s\/d)\s*(\d{1,2})(?:[:.](\d{2}))?/i);
  if (m) {
    const sh = Number(m[1]);
    const sm = m[2] ? Number(m[2]) : 0;
    const eh = Number(m[3]);
    const em = m[4] ? Number(m[4]) : 0;
    if (sh <= 23 && sm <= 59 && eh <= 23 && em <= 59) {
      const sTotal = sh * 60 + sm;
      let eTotal = eh * 60 + em;
      if (eTotal < sTotal) eTotal += 24 * 60;
      const diff = eTotal - sTotal;
      if (diff > 0) return diff;
    }
  }

  return null;
}

function formatDurationId(minutes: number): string {
  if (minutes < 60) return `${minutes} menit`;
  const hrs = Math.floor(minutes / 60);
  const rem = minutes % 60;
  if (rem === 0) return `${hrs} jam`;
  return `${hrs} jam ${rem} menit`;
}

export default function LaporanPmPage() {
  return (
    <TechCrudModule
      moduleSlug="pm-reports"
      title="Laporan PM (Preventive Maintenance)"
      subtitle="Catatan perawatan berkala mesin sewa lengkap dengan counter awal, counter akhir, dan jam kunjungan."
      csvFilename="laporan-pm"
      branchFilterMode="branch_name"
      enableSpareParts={true}
      fields={[
        { key: "tanggal", label: "Tanggal PM", type: "date", required: true },
        { key: "client_pt", label: "Klien / PT", type: "text", required: true, placeholder: "Nama perusahaan / instansi" },
        { key: "machine_type", label: "Tipe Mesin", type: "text", placeholder: "Tipe mesin" },
        { key: "sn", label: "Serial Number", type: "text", placeholder: "SN mesin" },
        { key: "branch_name", label: "Cabang", type: "branch_name", required: true },
        { key: "counter_start", label: "Counter Awal", type: "number", defaultValue: 0 },
        { key: "counter_end", label: "Counter Akhir", type: "number", defaultValue: 0 },
        { key: "technician_name", label: "Nama Teknisi", type: "text", placeholder: "Teknisi pelaksana PM" },
        { key: "time_in", label: "Jam Masuk", type: "text", placeholder: "Contoh: 09:00" },
        { key: "time_out", label: "Jam Keluar", type: "text", placeholder: "Contoh: 11:30" },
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
          label: "Counter Awal",
          csvValue: (r) => Number(r.counter_start || 0),
          render: (r) => Number(r.counter_start || 0).toLocaleString("id-ID"),
        },
        {
          key: "counter_end",
          label: "Counter Akhir",
          csvValue: (r) => Number(r.counter_end || 0),
          render: (r) => {
            const start = Number(r.counter_start || 0);
            const end = Number(r.counter_end || 0);
            const diff = Math.max(0, end - start);
            return (
              <div>
                <div className="font-semibold text-[#0B1F3A]">{end.toLocaleString("id-ID")}</div>
                {diff > 0 && <div className="text-[11px] text-emerald-700">+{diff.toLocaleString("id-ID")} copy</div>}
              </div>
            );
          },
        },
        { key: "technician_name", label: "Teknisi" },
        {
          key: "time_in",
          label: "Jam Kerja",
          csvValue: (r) => {
            const label = `${r.time_in || "-"} - ${r.time_out || "-"}`;
            const mins = computeDurationMinutes(r, label);
            return mins ? `${label} (${formatDurationId(mins)})` : label;
          },
          render: (r) => {
            const label = `${r.time_in || "-"} - ${r.time_out || "-"}`;
            const mins = computeDurationMinutes(r, label);
            const durasiText = mins ? formatDurationId(mins) : "";
            return (
              <div>
                <div className="font-semibold text-[#0B1F3A]">{label}</div>
                {durasiText && <div className="text-[11px] font-medium text-emerald-700">{durasiText}</div>}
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
