"use client";

import React, { useState } from "react";
import { History } from "lucide-react";
import { TechCrudModule } from "@/components/teknisi/TechCrudModule";
import {
  ClientServiceHistoryModal,
  type ClientHistoryTarget,
} from "@/components/teknisi/ClientServiceHistoryModal";

export default function LaporanServicePage() {
  const [selectedClient, setSelectedClient] = useState<ClientHistoryTarget | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);

  return (
    <>
      <TechCrudModule
        moduleSlug="service-reports"
        title="Laporan Service (Sewa)"
        subtitle="Rekap berita acara pengerjaan perbaikan mesin oleh teknisi lapangan. Klik nama klien untuk melihat histori service lengkap."
        csvFilename="laporan-service"
        branchFilterMode="branch_name"
        enableSpareParts={true}
        enableExcelExport={true}
        refreshTrigger={refreshTick}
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
          {
            key: "client_name",
            label: "Klien",
            csvValue: (r) => String(r.client_name || ""),
            render: (r) => {
              const name = String(r.client_name || "").trim();
              if (!name) return "-";
              return (
                <button
                  type="button"
                  title="Lihat histori service klien"
                  onClick={() =>
                    setSelectedClient({
                      clientName: name,
                      defaultSn: r.sn ? String(r.sn) : undefined,
                      defaultMachineType: r.machine_type ? String(r.machine_type) : undefined,
                      defaultBranch: r.branch_name ? String(r.branch_name) : undefined,
                    })
                  }
                  className="inline-flex items-center gap-1.5 font-bold text-[#0F1C2E] hover:text-[#00A8E8] hover:underline focus:outline-none focus:ring-2 focus:ring-[#00A8E8]/40 rounded text-left cursor-pointer group"
                >
                  <span>{name}</span>
                  <History
                    className="w-3.5 h-3.5 text-slate-400 group-hover:text-[#00A8E8] shrink-0 transition"
                    aria-hidden="true"
                  />
                </button>
              );
            },
          },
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

      <ClientServiceHistoryModal
        target={selectedClient}
        onClose={() => setSelectedClient(null)}
        onDataChanged={() => setRefreshTick((n) => n + 1)}
      />
    </>
  );
}
