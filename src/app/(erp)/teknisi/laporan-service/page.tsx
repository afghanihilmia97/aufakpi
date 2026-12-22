"use client";

import React, { useState } from "react";
import { History } from "lucide-react";
import { TechCrudModule } from "@/components/teknisi/TechCrudModule";
import { calculateDurationLabel, formatNormalizedTime } from "@/lib/time-utils";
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
        counterPanelConfig={{
          bwStartKey: "counter_awal",
          bwEndKey: "counter_akhir",
          colorStartKey: "counter_color_awal",
          colorEndKey: "counter_color_akhir",
        }}
        fields={[
          { key: "report_date", label: "Tanggal Service", type: "date", required: true },
          { key: "client_name", label: "Nama Klien", type: "text", required: true, placeholder: "Nama klien / PT" },
          { key: "machine_type", label: "Tipe Mesin", type: "text", placeholder: "Tipe mesin" },
          { key: "sn", label: "Serial Number", type: "text", placeholder: "SN mesin" },
          { key: "counter_awal", label: "Counter Awal (BW)", type: "number", defaultValue: 0 },
          { key: "counter_akhir", label: "Counter Akhir (BW)", type: "number", defaultValue: 0 },
          { key: "counter_color_awal", label: "Counter Awal (Warna)", type: "number", defaultValue: 0 },
          { key: "counter_color_akhir", label: "Counter Akhir (Warna)", type: "number", defaultValue: 0 },
          { key: "technician_name", label: "Nama Teknisi", type: "text", placeholder: "Teknisi pelaksana" },
          { key: "branch_name", label: "Cabang", type: "branch_name", required: true },
          { key: "jam_masuk", label: "Jam Masuk", type: "time", placeholder: "09:00" },
          { key: "jam_keluar", label: "Jam Keluar", type: "time", placeholder: "11:30" },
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
            label: "Counter Awal (BW)",
            className: "text-right font-mono tabular-nums",
            numericExport: true,
            csvValue: (r) => Number(r.counter_awal || 0),
            render: (r) => Number(r.counter_awal || 0).toLocaleString("id-ID"),
          },
          {
            key: "counter_akhir",
            label: "Counter Akhir (BW)",
            className: "text-right font-mono tabular-nums",
            numericExport: true,
            csvValue: (r) => Number(r.counter_akhir || 0),
            render: (r) => {
              const start = Number(r.counter_awal || 0);
              const end = Number(r.counter_akhir || 0);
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
            csvValue: (r) => Math.max(0, Number(r.counter_akhir || 0) - Number(r.counter_awal || 0)),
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
              Math.max(0, Number(r.counter_akhir || 0) - Number(r.counter_awal || 0)) +
              Math.max(0, Number(r.counter_color_akhir || 0) - Number(r.counter_color_awal || 0)),
            render: (r) => {
              const total =
                Math.max(0, Number(r.counter_akhir || 0) - Number(r.counter_awal || 0)) +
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
            key: "jam_kerja_display",
            label: "Jam Kerja",
            hideInExport: true,
            render: (r) => {
              const startFmt = formatNormalizedTime(r.jam_masuk as string | number | null);
              const endFmt = formatNormalizedTime(r.jam_keluar as string | number | null);
              if (startFmt === "-" && endFmt === "-") {
                return <span className="text-slate-400">-</span>;
              }
              const label = `${startFmt} - ${endFmt}`;
              const dur = calculateDurationLabel(
                r.jam_masuk as string | number | null,
                r.jam_keluar as string | number | null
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
          {
            key: "jam_masuk",
            label: "Jam Masuk",
            exportOnly: true,
            csvValue: (r) => formatNormalizedTime(r.jam_masuk as string | number | null),
          },
          {
            key: "jam_keluar",
            label: "Jam Keluar",
            exportOnly: true,
            csvValue: (r) => formatNormalizedTime(r.jam_keluar as string | number | null),
          },
          {
            key: "durasi_kerja",
            label: "Durasi",
            exportOnly: true,
            csvValue: (r) =>
              calculateDurationLabel(
                r.jam_masuk as string | number | null,
                r.jam_keluar as string | number | null
              ).label,
          },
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
