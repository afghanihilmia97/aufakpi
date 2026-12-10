"use client";

import React from "react";
import { TechCrudModule } from "@/components/teknisi/TechCrudModule";

export default function LaporanServicePage() {
  return (
    <TechCrudModule
      moduleSlug="service-reports"
      title="Laporan Service (Sewa)"
      subtitle="Rekap berita acara pengerjaan perbaikan mesin oleh teknisi lapangan."
      csvFilename="laporan-service"
      branchFilterMode="branch_name"
      enableSpareParts={true}
      fields={[
        { key: "report_date", label: "Tanggal Service", type: "date", required: true },
        { key: "client_name", label: "Nama Klien", type: "text", required: true, placeholder: "Nama klien / PT" },
        { key: "machine_type", label: "Tipe Mesin", type: "text", placeholder: "Tipe mesin" },
        { key: "sn", label: "Serial Number", type: "text", placeholder: "SN mesin" },
        { key: "counter_awal", label: "Counter Awal", type: "number", defaultValue: 0 },
        { key: "counter_akhir", label: "Counter Akhir", type: "number", defaultValue: 0 },
        { key: "technician_name", label: "Nama Teknisi", type: "text", placeholder: "Teknisi pelaksana" },
        { key: "branch_name", label: "Cabang", type: "branch_name", required: true },
        { key: "issue", label: "Keluhan Awal", type: "textarea", colSpan: 2, placeholder: "Kerusakan yang dilaporkan" },
        { key: "action_taken", label: "Tindakan Perbaikan", type: "textarea", colSpan: 2, placeholder: "Langkah perbaikan yang dilakukan" },
        { key: "file_url", label: "Foto Laporan / SPK", type: "file" },
        { key: "signature_url", label: "Tanda Tangan Klien", type: "file" },
      ]}
      columns={[
        { key: "report_date", label: "Tanggal", className: "font-semibold text-[#0B1F3A]" },
        { key: "client_name", label: "Klien", className: "font-semibold text-[#0B1F3A]" },
        { key: "machine_type", label: "Tipe Mesin" },
        { key: "sn", label: "SN", className: "font-mono" },
        {
          key: "counter_awal",
          label: "Counter Awal",
          className: "text-right font-mono tabular-nums",
          csvValue: (r) => String(Number(r.counter_awal || 0)),
          render: (r) => Number(r.counter_awal || 0).toLocaleString("id-ID"),
        },
        {
          key: "counter_akhir",
          label: "Counter Akhir",
          className: "text-right font-mono tabular-nums",
          csvValue: (r) => String(Number(r.counter_akhir || 0)),
          render: (r) => Number(r.counter_akhir || 0).toLocaleString("id-ID"),
        },
        { key: "technician_name", label: "Teknisi" },
        { key: "branch_name", label: "Cabang" },
        { key: "issue", label: "Keluhan", className: "max-w-[200px] whitespace-normal" },
        { key: "action_taken", label: "Tindakan", className: "max-w-[220px] whitespace-normal" },
        { key: "file_url", label: "Lampiran" },
        { key: "signature_url", label: "TTD" },
      ]}
      computeSummary={(rows) => [
        { label: "Total Laporan Service (Sewa)", value: rows.length, accent: "navy" },
      ]}
    />
  );
}
