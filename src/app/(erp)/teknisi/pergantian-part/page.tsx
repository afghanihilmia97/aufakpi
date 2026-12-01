"use client";

import React from "react";
import { TechCrudModule } from "@/components/teknisi/TechCrudModule";

export default function PergantianPartPage() {
  return (
    <TechCrudModule
      moduleSlug="part-replacements"
      title="Pergantian Part"
      subtitle="Monitoring permintaan dan realisasi penggantian sparepart mesin klien."
      csvFilename="pergantian-part"
      branchFilterMode="branch_name"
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
          options: [
            { value: "Proses", label: "Proses" },
            { value: "Menunggu Part", label: "Menunggu Part" },
            { value: "Selesai", label: "Selesai" },
          ],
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
