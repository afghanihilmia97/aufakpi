"use client";

import React from "react";
import { TechCrudModule, formatRupiah } from "@/components/teknisi/TechCrudModule";
import { parseAndFormatTimeRange } from "@/lib/time-utils";

export default function MonitoringLemburPage() {
  return (
    <TechCrudModule
      moduleSlug="overtime-logs"
      title="Monitoring Lembur"
      subtitle="Pencatatan jam lembur teknisi lengkap dengan kalkulasi payroll otomatis dan persetujuan Manager."
      csvFilename="monitoring-lembur"
      branchFilterMode="branch_name"
      lockTechnicianToSelf
      fields={[
        { key: "overtime_date", label: "Tanggal Lembur", type: "date", required: true },
        { key: "technician_name", label: "Nama Teknisi", type: "text", required: true, placeholder: "Nama teknisi" },
        { key: "branch_name", label: "Cabang", type: "branch_name", required: true },
        {
          key: "day_type",
          label: "Jenis Hari",
          type: "select",
          required: true,
          defaultValue: "Hari Kerja",
          options: [
            { value: "Hari Kerja", label: "Hari Kerja" },
            { value: "Hari Libur / Akhir Pekan", label: "Hari Libur / Akhir Pekan" },
            { value: "Hari Libur Nasional", label: "Hari Libur Nasional" },
          ],
        },
        { key: "overtime_hours_label", label: "Rentang Jam Lembur", type: "text", placeholder: "Contoh: 17:30 - 20:30" },
        { key: "duration_hours", label: "Durasi (Jam)", type: "number", required: true, defaultValue: 1, step: "0.5" },
        { key: "rate_per_hour", label: "Tarif per Jam (Rp)", type: "number", required: true, defaultValue: 25000, step: "1000" },
        {
          key: "status",
          label: "Status Persetujuan",
          type: "select",
          required: true,
          defaultValue: "Pending",
          options: [
            { value: "Pending", label: "Pending" },
            { value: "Approved", label: "Approved" },
            { value: "Rejected", label: "Rejected" },
          ],
        },
        { key: "task_notes", label: "Keterangan Pekerjaan Lembur", type: "textarea", colSpan: 2, placeholder: "Contoh: Instalasi 3 unit mesin sewa di PT XYZ" },
      ]}
      renderFormExtra={(form) => {
        const hours = Number(form.duration_hours || 0);
        const rate = Number(form.rate_per_hour || 0);
        const est = Math.max(0, hours * rate);
        return (
          <div className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-[#0B1F3A]">
              Estimasi Payroll Lembur ({hours} jam x {formatRupiah(rate)}):
            </span>
            <span className="text-sm font-extrabold text-sky-900">{formatRupiah(est)}</span>
          </div>
        );
      }}
      columns={[
        { key: "overtime_date", label: "Tanggal", className: "font-semibold text-[#0B1F3A]" },
        { key: "technician_name", label: "Teknisi", className: "font-semibold text-[#0B1F3A]" },
        { key: "branch_name", label: "Cabang" },
        { key: "day_type", label: "Jenis Hari" },
        {
          key: "overtime_hours_label",
          label: "Jam",
          csvValue: (r) => parseAndFormatTimeRange(String(r.overtime_hours_label || "")).rangeLabel,
          render: (r) => {
            const { rangeLabel, duration } = parseAndFormatTimeRange(String(r.overtime_hours_label || ""));
            return (
              <div>
                <div className="font-semibold text-[#0B1F3A] tabular-nums">{rangeLabel}</div>
                {duration.isInvalid && (
                  <div className="text-[10px] font-medium text-rose-700">{duration.label}</div>
                )}
              </div>
            );
          },
        },
        {
          key: "duration_hours",
          label: "Durasi",
          csvValue: (r) => Number(r.duration_hours || 0),
          render: (r) => <span className="font-semibold">{Number(r.duration_hours || 0)} jam</span>,
        },
        {
          key: "rate_per_hour",
          label: "Tarif / Jam",
          csvValue: (r) => Number(r.rate_per_hour || 0),
          render: (r) => formatRupiah(r.rate_per_hour),
        },
        {
          key: "total_amount",
          label: "Total Payroll",
          csvValue: (r) => Number(r.total_amount ?? Number(r.duration_hours || 0) * Number(r.rate_per_hour || 0)),
          render: (r) => {
            const total = Number(r.total_amount ?? Number(r.duration_hours || 0) * Number(r.rate_per_hour || 0));
            return <span className="font-bold text-[#0B1F3A]">{formatRupiah(total)}</span>;
          },
        },
        { key: "task_notes", label: "Pekerjaan", className: "max-w-[220px] whitespace-normal" },
        {
          key: "status",
          label: "Status",
          render: (r) => {
            const st = String(r.status || "Pending");
            const cls =
              st === "Approved"
                ? "bg-emerald-100 text-emerald-900 border-emerald-200"
                : st === "Rejected"
                  ? "bg-rose-100 text-rose-800 border-rose-200"
                  : "bg-amber-100 text-amber-900 border-amber-200";
            return <span className={`px-2 py-0.5 rounded-full border text-[11px] font-bold ${cls}`}>{st}</span>;
          },
        },
      ]}
      computeSummary={(rows) => {
        let totalHours = 0;
        let totalPayroll = 0;
        let approvedPayroll = 0;
        let pendingCount = 0;
        for (const r of rows) {
          const hrs = Number(r.duration_hours || 0);
          const amt = Number(r.total_amount ?? hrs * Number(r.rate_per_hour || 0));
          totalHours += hrs;
          totalPayroll += amt;
          if (r.status === "Approved") approvedPayroll += amt;
          if (r.status === "Pending") pendingCount++;
        }
        return [
          { label: "Total Jam Lembur", value: `${totalHours} jam`, accent: "navy" },
          { label: "Total Payroll Lembur", value: formatRupiah(totalPayroll), accent: "sky" },
          { label: "Payroll Disetujui", value: formatRupiah(approvedPayroll), accent: "emerald" },
          { label: "Menunggu Approval", value: pendingCount, accent: "amber" },
        ];
      }}
      renderRowActions={(row, { quickPatch, canManage }) =>
        canManage && row.status === "Pending" ? (
          <>
            <button
              type="button"
              onClick={() => quickPatch(String(row.id), { status: "Approved" }, "Lembur disetujui (Approved).")}
              className="px-2 py-1 rounded bg-emerald-50 text-emerald-800 font-semibold hover:bg-emerald-100 cursor-pointer"
            >
              Approve
            </button>
            <button
              type="button"
              onClick={() => quickPatch(String(row.id), { status: "Rejected" }, "Lembur ditolak (Rejected).")}
              className="px-2 py-1 rounded bg-rose-50 text-rose-800 font-semibold hover:bg-rose-100 cursor-pointer"
            >
              Reject
            </button>
          </>
        ) : null
      }
    />
  );
}
