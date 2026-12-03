"use client";

import React from "react";
import { TechCrudModule } from "@/components/teknisi/TechCrudModule";

function parseCounter(val: unknown): number | null {
  if (val === "" || val === null || val === undefined) return null;
  const n = Number(val);
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : null;
}

export default function PergantianPartPage() {
  return (
    <TechCrudModule
      moduleSlug="part-replacements"
      title="Pergantian Part"
      subtitle="Monitoring permintaan dan realisasi penggantian sparepart mesin klien beserta counter & life time part."
      csvFilename="pergantian-part"
      branchFilterMode="branch_name"
      enableRentalMachinePicker={true}
      fields={[
        { key: "client_name", label: "Nama Klien", type: "text", required: true, placeholder: "Nama perusahaan / klien" },
        { key: "machine_type", label: "Tipe Mesin", type: "text", required: true, placeholder: "Tipe mesin" },
        { key: "sn", label: "Serial Number", type: "text", placeholder: "SN mesin" },
        { key: "branch_name", label: "Cabang", type: "branch_name", required: true },
        { key: "part_name", label: "Nama Sparepart", type: "text", required: true, placeholder: "Contoh: Fixing Film, Drum Unit" },
        { key: "qty", label: "Qty", type: "number", required: true, defaultValue: 1 },
        {
          key: "status",
          label: "Status",
          type: "select",
          required: true,
          defaultValue: "Proses",
          colSpan: 2,
          options: [
            { value: "Proses", label: "Proses" },
            { value: "Menunggu Part", label: "Menunggu Part" },
            { value: "Selesai", label: "Selesai" },
          ],
        },
        { key: "counter_awal", label: "Counter Awal", type: "number", placeholder: "0" },
        { key: "counter_akhir", label: "Counter Akhir", type: "number", placeholder: "0" },
        {
          key: "lifetime_part_preview",
          label: "Life Time Part (Otomatis)",
          type: "computed",
          colSpan: 2,
          renderComputed: (form) => {
            const cAwal = parseCounter(form.counter_awal);
            const cAkhir = parseCounter(form.counter_akhir);
            if (cAwal === null || cAkhir === null) {
              return (
                <div className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-500">
                  Isi Counter Awal &amp; Counter Akhir untuk menghitung otomatis
                </div>
              );
            }
            if (cAkhir < cAwal) {
              return (
                <div className="w-full px-3 py-2 rounded-xl border border-amber-300 bg-amber-50 text-xs font-semibold text-amber-800">
                  Perhatian: Counter Akhir lebih kecil dari Counter Awal
                </div>
              );
            }
            const diff = cAkhir - cAwal;
            return (
              <div className="w-full px-3 py-2 rounded-xl border border-emerald-200 bg-emerald-50/70 text-xs font-bold text-emerald-700 tabular-nums">
                {diff.toLocaleString("id-ID")} copy
              </div>
            );
          },
        },
        { key: "damage_desc", label: "Deskripsi Kerusakan", type: "textarea", colSpan: 2, placeholder: "Detail kerusakan sparepart" },
        { key: "file_url", label: "Foto Bukti Part", type: "file" },
        { key: "signature_url", label: "Bukti Tanda Tangan", type: "file" },
      ]}
      columns={[
        { key: "client_name", label: "Klien", className: "font-semibold text-[#0B1F3A]" },
        { key: "machine_type", label: "Tipe Mesin" },
        { key: "sn", label: "SN", className: "font-mono" },
        { key: "part_name", label: "Nama Part", className: "font-semibold" },
        { key: "qty", label: "Qty", className: "text-center font-bold" },
        {
          key: "counter_awal",
          label: "Counter Awal",
          csvValue: (r) => (r.counter_awal != null ? Number(r.counter_awal) : ""),
          render: (r) =>
            r.counter_awal != null ? (
              <span className="tabular-nums">{Number(r.counter_awal).toLocaleString("id-ID")}</span>
            ) : (
              <span className="text-slate-400">-</span>
            ),
        },
        {
          key: "counter_akhir",
          label: "Counter Akhir",
          csvValue: (r) => {
            if (r.counter_akhir == null) return "";
            const end = Number(r.counter_akhir);
            const lt =
              r.lifetime_part != null
                ? Number(r.lifetime_part)
                : r.counter_awal != null && end >= Number(r.counter_awal)
                  ? end - Number(r.counter_awal)
                  : null;
            return lt !== null ? `${end} (Life Time: ${lt} copy)` : end;
          },
          render: (r) => {
            if (r.counter_akhir == null) return <span className="text-slate-400">-</span>;
            const end = Number(r.counter_akhir);
            const lt =
              r.lifetime_part != null
                ? Number(r.lifetime_part)
                : r.counter_awal != null && end >= Number(r.counter_awal)
                  ? end - Number(r.counter_awal)
                  : null;
            return (
              <div>
                <div className="font-semibold text-[#0B1F3A] tabular-nums">{end.toLocaleString("id-ID")}</div>
                {lt !== null && lt >= 0 && (
                  <div className="text-[11px] font-medium text-emerald-700 tabular-nums">
                    Life Time: {lt.toLocaleString("id-ID")} copy
                  </div>
                )}
              </div>
            );
          },
        },
        { key: "branch_name", label: "Cabang" },
        { key: "damage_desc", label: "Kerusakan", className: "max-w-[220px] whitespace-normal" },
        {
          key: "status",
          label: "Status",
          render: (r) => {
            const st = String(r.status || "Proses");
            const cls =
              st === "Selesai"
                ? "bg-emerald-100 text-emerald-900 border-emerald-200"
                : st === "Menunggu Part"
                  ? "bg-amber-100 text-amber-900 border-amber-200"
                  : "bg-sky-100 text-sky-900 border-sky-200";
            return <span className={`px-2 py-0.5 rounded-full border text-[11px] font-bold ${cls}`}>{st}</span>;
          },
        },
        { key: "file_url", label: "Foto" },
        { key: "signature_url", label: "TTD" },
      ]}
      computeSummary={(rows) => {
        const totalQty = rows.reduce((acc, r) => acc + Number(r.qty || 0), 0);
        const done = rows.filter((r) => r.status === "Selesai").length;
        return [
          { label: "Total Penggantian", value: rows.length, accent: "navy" },
          { label: "Total Qty Part", value: totalQty, accent: "sky" },
          { label: "Selesai Terpasang", value: done, accent: "emerald" },
        ];
      }}
    />
  );
}
