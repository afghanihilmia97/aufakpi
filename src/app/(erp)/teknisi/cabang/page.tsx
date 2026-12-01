"use client";

import React from "react";
import { TechCrudModule } from "@/components/teknisi/TechCrudModule";

export default function DataCabangPage() {
  return (
    <TechCrudModule
      moduleSlug="branches"
      title="Data Cabang"
      subtitle="Master daftar cabang operasional Technical Operations beserta PIC dan alamat kantor cabang."
      csvFilename="data-cabang"
      branchFilterMode="none"
      managerOnlyWrite={true}
      fields={[
        { key: "code", label: "Kode Cabang", type: "text", required: true, placeholder: "Contoh: JKT, BDG, SBY" },
        { key: "name", label: "Nama Cabang", type: "text", required: true, placeholder: "Contoh: Jakarta" },
        { key: "pic", label: "PIC Cabang", type: "text", placeholder: "Nama koordinator cabang" },
        { key: "is_active", label: "Cabang Aktif", type: "checkbox", defaultValue: true },
        { key: "address", label: "Alamat Kantor Cabang", type: "textarea", colSpan: 2, placeholder: "Alamat lengkap kantor cabang" },
      ]}
      columns={[
        { key: "code", label: "Kode", className: "font-mono font-bold text-[#0B1F3A]" },
        { key: "name", label: "Nama Cabang", className: "font-semibold text-[#0B1F3A]" },
        { key: "pic", label: "PIC Cabang" },
        { key: "address", label: "Alamat", className: "max-w-[300px] whitespace-normal" },
        {
          key: "is_active",
          label: "Status",
          csvValue: (r) => (r.is_active ? "Aktif" : "Nonaktif"),
          render: (r) => (
            <span
              className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                r.is_active ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-800"
              }`}
            >
              {r.is_active ? "Aktif" : "Nonaktif"}
            </span>
          ),
        },
      ]}
      computeSummary={(rows) => {
        const active = rows.filter((r) => r.is_active).length;
        return [
          { label: "Total Cabang", value: rows.length, accent: "navy" },
          { label: "Cabang Aktif", value: active, accent: "emerald" },
        ];
      }}
    />
  );
}
