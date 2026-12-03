"use client";

import React from "react";
import { TechCrudModule } from "@/components/teknisi/TechCrudModule";

export default function TarikMesinPage() {
  return (
    <TechCrudModule
      moduleSlug="machine-withdrawals"
      title="Tarik Mesin"
      subtitle="Pencatatan penarikan unit mesin sewa beserta tanggal dan alasan penarikan."
      csvFilename="tarik-mesin"
      branchFilterMode="branch_name"
      enableRentalMachinePicker={true}
      enableAutoDeleteRental={true}
      fields={[
        { key: "withdrawal_date", label: "Tanggal Tarik", type: "date", required: true },
        { key: "sn", label: "Serial Number (SN)", type: "text", required: true, placeholder: "SN mesin ditarik" },
        { key: "machine_type", label: "Tipe Mesin", type: "text", required: true, placeholder: "Contoh: Canon iR 3245" },
        { key: "branch_name", label: "Cabang", type: "branch_name", required: true },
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
        { key: "address", label: "Alamat", className: "max-w-[220px] whitespace-normal" },
        { key: "reason", label: "Alasan", className: "max-w-[240px] whitespace-normal" },
      ]}
      computeSummary={(rows) => [
        { label: "Total Unit Ditarik", value: rows.length, accent: "rose" },
      ]}
    />
  );
}
