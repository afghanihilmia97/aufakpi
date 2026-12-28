"use client";

import React from "react";
import { TechCrudModule } from "@/components/teknisi/TechCrudModule";

export default function MesinSewaPage() {
  return (
    <TechCrudModule
      moduleSlug="rental-machines"
      title="Mesin Sewa"
      subtitle="Data armada mesin fotocopy sewa aktif (BW & Color) di seluruh cabang."
      csvFilename="mesin-sewa"
      branchFilterMode="branch_name"
      enablePagination={true}
      enableRowDetailModal={true}
      defaultPageSize={20}
      fields={[
        { key: "sn", label: "Serial Number (SN)", type: "text", required: true, placeholder: "Contoh: RFG123456" },
        { key: "machine_type", label: "Tipe Mesin", type: "text", required: true, placeholder: "Contoh: Canon iR ADV 4545" },
        {
          key: "category",
          label: "Kategori",
          type: "select",
          required: true,
          defaultValue: "Sewa BW",
          options: [
            { value: "Sewa BW", label: "Sewa BW" },
            { value: "Sewa Color", label: "Sewa Color" },
          ],
        },
        { key: "branch_name", label: "Cabang", type: "branch_name", required: true },
        { key: "client_pt", label: "Nama Klien / PT", type: "text", required: true, placeholder: "Contoh: PT Maju Bersama" },
        { key: "start_date", label: "Tanggal Mulai Sewa", type: "date" },
        { key: "no_bukti", label: "No Bukti (Opsional)", type: "text", placeholder: "Contoh: AJI-2026-001 (Header Kartu Pelanggan)" },
        { key: "address", label: "Alamat Pemasangan", type: "text", placeholder: "Alamat lengkap lokasi mesin" },
        { key: "keterangan", label: "Keterangan", type: "textarea", colSpan: 2, placeholder: "Keterangan tambahan unit sewa..." },
      ]}
      columns={[
        { key: "sn", label: "Serial Number", className: "font-mono font-bold text-[#0B1F3A]" },
        { key: "machine_type", label: "Tipe Mesin", className: "font-semibold" },
        {
          key: "category",
          label: "Kategori",
          render: (r) => (
            <span
              className={`px-2 py-0.5 rounded-full border text-[11px] font-bold ${
                r.category === "Sewa Color"
                  ? "bg-sky-100 text-sky-900 border-sky-200"
                  : "bg-slate-100 text-[#0B1F3A] border-slate-300"
              }`}
            >
              {String(r.category || "Sewa BW")}
            </span>
          ),
        },
        { key: "client_pt", label: "Klien / PT", className: "font-semibold text-[#0B1F3A]" },
        { key: "branch_name", label: "Cabang" },
        { key: "start_date", label: "Mulai Sewa" },
        { key: "address", label: "Alamat", className: "max-w-[240px] whitespace-normal" },
        {
          key: "keterangan",
          label: "Keterangan",
          className: "max-w-[220px] whitespace-normal text-slate-600",
          render: (r) => (r.keterangan ? String(r.keterangan) : "-"),
        },
      ]}
      computeSummary={(rows) => {
        const bw = rows.filter((r) => r.category !== "Sewa Color").length;
        const color = rows.filter((r) => r.category === "Sewa Color").length;
        return [
          { label: "Total Unit Sewa", value: rows.length, accent: "navy" },
          { label: "Sewa BW", value: bw, accent: "emerald" },
          { label: "Sewa Color", value: color, accent: "sky" },
        ];
      }}
    />
  );
}
