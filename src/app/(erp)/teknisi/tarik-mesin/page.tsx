"use client";

import React from "react";
import { TechCrudModule } from "@/components/teknisi/TechCrudModule";

export default function TarikMesinPage() {
  return (
    <TechCrudModule
      moduleSlug="machine-withdrawals"
      title="Tarik Mesin"
      subtitle="Pencatatan penarikan unit mesin sewa beserta tanggal, teknisi pelaksana, dan alasan penarikan."
      csvFilename="tarik-mesin"
      branchFilterMode="branch_name"
      enableRentalMachinePicker={true}
      enableAutoDeleteRental={true}
      enableTechnicianFilter={true}
      enableExcelExport={true}
      fields={[
        { key: "withdrawal_date", label: "Tanggal Tarik", type: "date", required: true },
        { key: "sn", label: "Serial Number (SN)", type: "text", required: true, placeholder: "SN mesin ditarik" },
        { key: "machine_type", label: "Tipe Mesin", type: "text", required: true, placeholder: "Contoh: Canon iR 3245" },
        { key: "branch_name", label: "Cabang", type: "branch_name", required: true },
        { key: "teknisi_name", label: "Nama Teknisi", type: "technician_picker", placeholder: "Cari & pilih teknisi..." },
        { key: "client_pt", label: "Klien / PT", type: "text", required: true, placeholder: "Nama klien / instansi" },
        { key: "address", label: "Alamat Klien", type: "text", colSpan: 2, placeholder: "Alamat penarikan unit" },
        { key: "reason", label: "Alasan Penarikan", type: "textarea", colSpan: 2, placeholder: "Kontrak selesai, upgrade unit, tunggakan, dll." },
      ]}
      columns={[
        { key: "withdrawal_date", label: "Tanggal Tarik", className: "font-semibold text-[#0B1F3A]" },
        { key: "sn", label: "Serial Number", className: "font-mono font-bold" },
        { key: "machine_type", label: "Tipe Mesin" },
        { key: "client_pt", label: "Klien / PT", className: "font-semibold text-[#0B1F3A]" },
        { key: "branch_name", label: "Cabang" },
        {
          key: "teknisi_name",
          label: "Nama Teknisi",
          csvValue: (r) => (r.teknisi_name ? String(r.teknisi_name) : ""),
          render: (r) =>
            r.teknisi_name ? (
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-sky-50 text-[#0F1C2E] border border-sky-200 text-[11px] font-semibold whitespace-nowrap">
                {String(r.teknisi_name)}
              </span>
            ) : (
              <span className="text-slate-400">-</span>
            ),
        },
        { key: "address", label: "Alamat", className: "max-w-[220px] whitespace-normal" },
        { key: "reason", label: "Alasan", className: "max-w-[240px] whitespace-normal" },
      ]}
      computeSummary={(rows) => {
        const withTech = rows.filter((r) => Boolean(String(r.teknisi_name || "").trim())).length;
        return [
          { label: "Total Unit Ditarik", value: rows.length, accent: "rose" },
          { label: "Tercatat Teknisi", value: withTech, accent: "sky" },
          { label: "Belum Diisi Teknisi", value: rows.length - withTech, accent: "amber" },
        ];
      }}
    />
  );
}
