"use client";

import React from "react";
import { TechCrudModule, calculateTenure } from "@/components/teknisi/TechCrudModule";

const POSISI_BADGE: Record<string, string> = {
  "Kepala Teknisi": "bg-[#0F1C2E] text-white border-[#0F1C2E]",
  Support: "bg-purple-100 text-purple-800 border-purple-200",
  Invoice: "bg-amber-100 text-amber-800 border-amber-200",
  Teknisi: "bg-slate-100 text-slate-700 border-slate-200",
};

function getBranchLabel(row: Record<string, unknown>): string {
  const b = row.branch as { name?: string; code?: string } | { name?: string; code?: string }[] | null | undefined;
  if (!b) return "-";
  const obj = Array.isArray(b) ? b[0] : b;
  if (!obj?.name) return "-";
  return obj.code ? `${obj.name} (${obj.code})` : obj.name;
}

export default function DataTeknisiPage() {
  return (
    <TechCrudModule
      moduleSlug="technicians"
      title="Data Teknisi"
      subtitle="Master SDM teknisi lapangan lintas cabang lengkap dengan kategori posisi dan kalkulasi masa kerja otomatis."
      csvFilename="data-teknisi"
      branchFilterMode="branch_id"
      managerOnlyWrite={true}
      enablePositionFilter={true}
      fields={[
        { key: "name", label: "Nama Lengkap Teknisi", type: "text", required: true, placeholder: "Nama teknisi" },
        {
          key: "posisi",
          label: "Posisi / Jabatan",
          type: "select",
          required: true,
          defaultValue: "Teknisi",
          options: [
            { value: "Teknisi", label: "Teknisi" },
            { value: "Kepala Teknisi", label: "Kepala Teknisi" },
            { value: "Support", label: "Support" },
            { value: "Invoice", label: "Invoice" },
          ],
        },
        { key: "branch_id", label: "Penempatan Cabang", type: "branch_id" },
        { key: "join_date", label: "Tanggal Masuk Kerja", type: "date", required: true },
        {
          key: "employment_status",
          label: "Status Kepegawaian",
          type: "select",
          required: true,
          defaultValue: "Tetap",
          options: [
            { value: "Tetap", label: "Tetap" },
            { value: "Kontrak", label: "Kontrak" },
          ],
        },
        { key: "birth_date", label: "Tanggal Lahir", type: "date" },
        { key: "phone", label: "No. HP / WhatsApp", type: "text", placeholder: "0812..." },
        { key: "address", label: "Alamat Domisili", type: "text", colSpan: 2, placeholder: "Alamat teknisi" },
        { key: "is_active", label: "Status Teknisi Aktif", type: "checkbox", defaultValue: true },
      ]}
      columns={[
        { key: "name", label: "Nama Teknisi", className: "font-semibold text-[#0B1F3A]" },
        {
          key: "posisi",
          label: "Posisi",
          csvValue: (r) => String(r.posisi || "Teknisi"),
          render: (r) => {
            const pos = String(r.posisi || "Teknisi");
            const cls = POSISI_BADGE[pos] || POSISI_BADGE.Teknisi;
            return (
              <span
                className={`inline-flex px-2.5 py-0.5 rounded-full border text-[11px] font-bold whitespace-nowrap ${cls}`}
              >
                {pos}
              </span>
            );
          },
        },
        {
          key: "branch_id",
          label: "Cabang",
          csvValue: (r) => getBranchLabel(r),
          render: (r) => getBranchLabel(r),
        },
        { key: "join_date", label: "Tgl Masuk" },
        {
          key: "tenure",
          label: "Masa Kerja",
          csvValue: (r) => calculateTenure(String(r.join_date || "")),
          render: (r) => (
            <span className="px-2 py-0.5 rounded-full bg-sky-50 border border-sky-200 text-sky-900 font-semibold text-[11px]">
              {calculateTenure(String(r.join_date || ""))}
            </span>
          ),
        },
        {
          key: "employment_status",
          label: "Status Pegawai",
          render: (r) => (
            <span
              className={`px-2 py-0.5 rounded-full border text-[11px] font-bold ${
                r.employment_status === "Tetap"
                  ? "bg-emerald-100 text-emerald-900 border-emerald-200"
                  : "bg-amber-100 text-amber-900 border-amber-200"
              }`}
            >
              {String(r.employment_status || "Tetap")}
            </span>
          ),
        },
        { key: "phone", label: "No. HP" },
        { key: "address", label: "Alamat", className: "max-w-[220px] whitespace-normal" },
        {
          key: "is_active",
          label: "Aktif",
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
        const kepala = rows.filter((r) => String(r.posisi || "Teknisi") === "Kepala Teknisi").length;
        const support = rows.filter((r) => String(r.posisi || "Teknisi") === "Support").length;
        const invoice = rows.filter((r) => String(r.posisi || "Teknisi") === "Invoice").length;
        const tetap = rows.filter((r) => r.employment_status === "Tetap").length;
        const kontrak = rows.filter((r) => r.employment_status === "Kontrak").length;
        return [
          { label: "Total Teknisi", value: rows.length, accent: "navy", filterKey: "all", filterValue: "ALL" },
          { label: "Kepala Teknisi", value: kepala, accent: "sky", filterKey: "posisi", filterValue: "Kepala Teknisi" },
          { label: "Support", value: support, accent: "purple", filterKey: "posisi", filterValue: "Support" },
          { label: "Invoice", value: invoice, accent: "amber", filterKey: "posisi", filterValue: "Invoice" },
          { label: "Pegawai Tetap", value: tetap, accent: "emerald", filterKey: "employment_status", filterValue: "Tetap" },
          { label: "Pegawai Kontrak", value: kontrak, accent: "rose", filterKey: "employment_status", filterValue: "Kontrak" },
        ];
      }}
    />
  );
}
