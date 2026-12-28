"use client";

import React from "react";
import { TechCrudModule } from "@/components/teknisi/TechCrudModule";
import { ServiceCallDetailModal, type ServiceCallRecord } from "@/components/teknisi/ServiceCallDetailModal";
import { calculateDurationLabel, formatNormalizedTime } from "@/lib/time-utils";

export default function ServiceCallPage() {
  return (
    <TechCrudModule
      moduleSlug="service-calls"
      title="Service Call (Copy Service)"
      subtitle="Antrian tiket komplain & penugasan teknisi lapangan lintas cabang."
      csvFilename="service-call"
      branchFilterMode="branch_name"
      enableSpareParts={true}
      enableUserAssignment={true}
      enableStatusFilterAndSort={true}
      enableExcelExport={true}
      fields={[
        { key: "tanggal", label: "Tanggal", type: "date", required: true },
        { key: "client_name", label: "Nama Klien", type: "text", required: true, placeholder: "Nama PT / customer" },
        { key: "machine_type", label: "Tipe Mesin", type: "text", placeholder: "Contoh: Canon iR ADV C5550" },
        { key: "branch_name", label: "Cabang", type: "branch_name", required: true },
        {
          key: "status",
          label: "Status Tiket",
          type: "select",
          required: true,
          defaultValue: "Menunggu antrian",
          options: [
            { value: "Menunggu antrian", label: "Menunggu antrian" },
            { value: "Dalam proses", label: "Dalam proses" },
            { value: "Menunggu part", label: "Menunggu part" },
            { value: "Selesai", label: "Selesai" },
          ],
        },
        { key: "contact", label: "Kontak Klien (WA/Telp)", type: "text", placeholder: "0812..." },
        { key: "technician_name", label: "Teknisi Ditugaskan", type: "text", placeholder: "Nama teknisi" },
        { key: "technician_wa", label: "WA Teknisi", type: "text", placeholder: "0812..." },
        { key: "jam_masuk", label: "Jam Masuk", type: "time", placeholder: "09:00" },
        { key: "jam_keluar", label: "Jam Keluar", type: "time", placeholder: "11:30" },
        { key: "address", label: "Alamat Klien", type: "text", placeholder: "Lokasi pengerjaan" },
        { key: "pembayaran_service", label: "Pembayaran Service", type: "text", placeholder: "Contoh: Rp 150.000 / Lunas / Transfer" },
        { key: "issue", label: "Keluhan / Kerusakan", type: "textarea", required: true, colSpan: 2, placeholder: "Contoh: Paper jam, hasil bergaris, error E000" },
        { key: "keterangan", label: "Keterangan", type: "textarea", colSpan: 2, placeholder: "Keterangan tambahan..." },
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
        { key: "client_name", label: "Klien", className: "font-semibold text-[#0B1F3A]" },
        { key: "machine_type", label: "Tipe Mesin" },
        { key: "issue", label: "Keluhan", className: "max-w-[240px] whitespace-normal" },
        { key: "branch_name", label: "Cabang" },
        { key: "technician_name", label: "Teknisi", className: "font-semibold" },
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
        { key: "contact", label: "Kontak Klien" },
        {
          key: "pembayaran_service",
          label: "Pembayaran Service",
          className: "font-semibold text-emerald-800 whitespace-normal max-w-[180px]",
          render: (r) => (r.pembayaran_service ? String(r.pembayaran_service) : "-"),
        },
        {
          key: "keterangan",
          label: "Keterangan",
          className: "max-w-[220px] whitespace-normal text-slate-600",
          render: (r) => (r.keterangan ? String(r.keterangan) : "-"),
        },
        {
          key: "status",
          label: "Status",
          render: (r) => {
            const st = String(r.status || "Menunggu antrian");
            const cls =
              st === "Selesai"
                ? "bg-emerald-100 text-emerald-900 border-emerald-200"
                : st === "Dalam proses"
                  ? "bg-sky-100 text-sky-900 border-sky-200"
                  : "bg-amber-100 text-amber-900 border-amber-200";
            return <span className={`px-2 py-0.5 rounded-full border text-[11px] font-bold ${cls}`}>{st}</span>;
          },
        },
      ]}
      computeSummary={(rows) => {
        const open = rows.filter((r) => r.status !== "Selesai").length;
        const done = rows.filter((r) => r.status === "Selesai").length;
        return [
          { label: "Total Service Call (Copy Service)", value: rows.length, accent: "navy", statusFilterValue: "ALL" },
          { label: "Aktif / Antrian", value: open, accent: "amber", statusFilterValue: "OPEN" },
          { label: "Selesai", value: done, accent: "emerald", statusFilterValue: "Selesai" },
        ];
      }}
      renderRowActions={(row, { quickPatch }) =>
        row.status !== "Selesai" ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              quickPatch(String(row.id), { status: "Selesai" }, "Tiket Service Call ditandai Selesai.");
            }}
            className="px-2 py-1 rounded bg-emerald-50 text-emerald-800 font-semibold hover:bg-emerald-100 cursor-pointer"
          >
            Selesai
          </button>
        ) : null
      }
      renderRowDetailModal={({
        row,
        allRows,
        hasPeriodFilter,
        canEdit,
        canDelete,
        onClose,
        onSelectRow,
        onEdit,
        onDelete,
        onPreviewImage,
      }) => (
        <ServiceCallDetailModal
          row={row as ServiceCallRecord}
          allRows={allRows as ServiceCallRecord[]}
          hasPeriodFilter={hasPeriodFilter}
          canEdit={canEdit}
          canDelete={canDelete}
          onClose={onClose}
          onSelectRow={(next) => onSelectRow(next)}
          onEdit={(target) => onEdit(target)}
          onDelete={onDelete}
          onPreviewImage={onPreviewImage}
        />
      )}
    />
  );
}
