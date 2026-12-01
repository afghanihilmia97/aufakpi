"use client";

import React from "react";
import { TechCrudModule, calculateTenure } from "@/components/teknisi/TechCrudModule";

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
      subtitle="Master SDM teknisi lapangan lintas cabang lengkap dengan kalkulasi masa kerja otomatis."
      csvFilename="data-teknisi"
      branchFilterMode="branch_id"
      managerOnlyWrite={true}
      fields={[
        { key: "name", label: "Nama Lengkap Teknisi", type: "text", required: true, placeholder: "Nama teknisi" },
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
        const active = rows.filter((r) => r.is_active).length;
        const tetap = rows.filter((r) => r.employment_status === "Tetap").length;
        const kontrak = rows.filter((r) => r.employment_status === "Kontrak").length;
        return [
          { label: "Total Teknisi", value: rows.length, accent: "navy" },
          { label: "Teknisi Aktif", value: active, accent: "emerald" },
          { label: "Pegawai Tetap", value: tetap, accent: "sky" },
          { label: "Pegawai Kontrak", value: kontrak, accent: "amber" },
        ];
      }}
    />
  );
}
