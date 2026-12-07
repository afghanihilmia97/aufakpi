"use client";

import React from "react";
import { TechCrudModule, formatRupiah } from "@/components/teknisi/TechCrudModule";

export default function ClaimOperasionalPage() {
  return (
    <TechCrudModule
      moduleSlug="operational-claims"
      title="Claim Operasional"
      subtitle="Pengajuan & persetujuan reimbursement BBM, tol, parkir, akomodasi, dan operasional lapangan teknisi."
      csvFilename="claim-operasional"
      branchFilterMode="branch_name"
      lockTechnicianToSelf
      fields={[
        { key: "claim_date", label: "Tanggal Claim", type: "date", required: true },
        { key: "technician_name", label: "Nama Teknisi", type: "text", required: true, placeholder: "Nama teknisi" },
        { key: "branch_name", label: "Cabang", type: "branch_name", required: true },
        {
          key: "claim_type",
          label: "Jenis Claim",
          type: "select",
          required: true,
          defaultValue: "BBM / Transport",
          options: [
            { value: "BBM / Transport", label: "BBM / Transport" },
            { value: "Tol & Parkir", label: "Tol & Parkir" },
            { value: "Makan / Dinas Luar", label: "Makan / Dinas Luar" },
            { value: "Pembelian Tools / Material", label: "Pembelian Tools / Material" },
            { value: "Lainnya", label: "Lainnya" },
          ],
        },
        { key: "amount", label: "Nominal Claim (Rp)", type: "number", required: true, defaultValue: 0, step: "1000" },
        { key: "contact", label: "No. WA / Rekening", type: "text", placeholder: "0812... / No. Rek" },
        {
          key: "status",
          label: "Status",
          type: "select",
          required: true,
          defaultValue: "Pending",
          options: [
            { value: "Pending", label: "Pending" },
            { value: "Approved", label: "Approved" },
            { value: "Paid", label: "Paid" },
            { value: "Rejected", label: "Rejected" },
          ],
        },
        { key: "file_url", label: "Foto Nota / Struk", type: "file" },
      ]}
      columns={[
        { key: "claim_date", label: "Tanggal", className: "font-semibold text-[#0B1F3A]" },
        { key: "technician_name", label: "Teknisi", className: "font-semibold text-[#0B1F3A]" },
        { key: "branch_name", label: "Cabang" },
        { key: "claim_type", label: "Jenis Claim" },
        {
          key: "amount",
          label: "Nominal",
          csvValue: (r) => Number(r.amount || 0),
          render: (r) => <span className="font-bold text-[#0B1F3A]">{formatRupiah(r.amount)}</span>,
        },
        { key: "contact", label: "Kontak" },
        {
          key: "status",
          label: "Status",
          render: (r) => {
            const st = String(r.status || "Pending");
            const cls =
              st === "Approved" || st === "Paid"
                ? "bg-emerald-100 text-emerald-900 border-emerald-200"
                : st === "Rejected"
                  ? "bg-rose-100 text-rose-800 border-rose-200"
                  : "bg-amber-100 text-amber-900 border-amber-200";
            return <span className={`px-2 py-0.5 rounded-full border text-[11px] font-bold ${cls}`}>{st}</span>;
          },
        },
        { key: "file_url", label: "Nota" },
      ]}
      computeSummary={(rows) => {
        const total = rows.reduce((acc, r) => acc + Number(r.amount || 0), 0);
        const approved = rows
          .filter((r) => r.status === "Approved" || r.status === "Paid")
          .reduce((acc, r) => acc + Number(r.amount || 0), 0);
        const pending = rows.filter((r) => r.status === "Pending").length;
        return [
          { label: "Total Pengajuan", value: rows.length, accent: "navy" },
          { label: "Total Nominal Claim", value: formatRupiah(total), accent: "sky" },
          { label: "Disetujui / Dibayar", value: formatRupiah(approved), accent: "emerald" },
          { label: "Menunggu Approval", value: pending, accent: "amber" },
        ];
      }}
      renderRowActions={(row, { quickPatch, canManage }) =>
        canManage && row.status === "Pending" ? (
          <>
            <button
              type="button"
              onClick={() => quickPatch(String(row.id), { status: "Approved" }, "Claim operasional disetujui.")}
              className="px-2 py-1 rounded bg-emerald-50 text-emerald-800 font-semibold hover:bg-emerald-100 cursor-pointer"
            >
              Approve
            </button>
            <button
              type="button"
              onClick={() => quickPatch(String(row.id), { status: "Rejected" }, "Claim operasional ditolak.")}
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
