"use client";

import React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Download, Map as MapIcon, RefreshCw } from "lucide-react";
import { YearMonthFilter } from "@/components/teknisi/MonthPeriodFilter";

export interface RegionalHeaderProps {
  title: string;
  subtitle: string;
  activeRegional: "Regional 1" | "Regional 2";
  canSwitch: boolean;
  onSwitchRegional: (target: "Regional 1" | "Regional 2") => void;
  year: string;
  month: string;
  onYearChange: (y: string) => void;
  onMonthChange: (m: string) => void;
  availableYears?: string[];
  onRefresh: () => void;
  onExportCsv?: () => void;
  loading?: boolean;
  canExport?: boolean;
}

const SUB_TABS = [
  { href: "/regional", label: "Ringkasan" },
  { href: "/regional/keuangan", label: "Keuangan & Omset" },
  { href: "/regional/sales-marketing", label: "Sales & Marketing" },
  { href: "/regional/armada", label: "Armada & Teknisi" },
  { href: "/regional/cabang-karyawan", label: "Cabang & Karyawan" },
];

export function RegionalHeader({
  title,
  subtitle,
  activeRegional,
  canSwitch,
  onSwitchRegional,
  year,
  month,
  onYearChange,
  onMonthChange,
  availableYears = [],
  onRefresh,
  onExportCsv,
  loading = false,
  canExport = false,
}: RegionalHeaderProps) {
  const pathname = usePathname();
  const router = useRouter();
  const regQuery = activeRegional === "Regional 2" ? "?reg=2" : "?reg=1";

  function handleSwitch(target: "Regional 1" | "Regional 2") {
    onSwitchRegional(target);
    const q = target === "Regional 2" ? "?reg=2" : "?reg=1";
    router.replace(`${pathname}${q}`);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-sky-700 uppercase tracking-wider">
            <MapIcon className="w-4 h-4" aria-hidden="true" />
            Executive Regional Overview
          </div>
          <h1 className="text-2xl font-bold text-[#0B1F3A] mt-0.5">{title}</h1>
          <p className="text-sm text-slate-500">{subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {canSwitch ? (
            <div
              role="tablist"
              aria-label="Pilih Regional"
              className="inline-flex rounded-xl bg-slate-200/80 p-1"
            >
              {(["Regional 1", "Regional 2"] as const).map((reg) => (
                <button
                  key={reg}
                  type="button"
                  role="tab"
                  aria-selected={activeRegional === reg}
                  onClick={() => handleSwitch(reg)}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    activeRegional === reg
                      ? "bg-[#0B1F3A] text-white shadow-sm"
                      : "text-slate-700 hover:text-[#0B1F3A]"
                  }`}
                >
                  {reg}
                </button>
              ))}
            </div>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0B1F3A] text-white text-xs font-bold shadow-sm">
              <MapIcon className="w-3.5 h-3.5 text-sky-300" aria-hidden="true" />
              {activeRegional}
            </span>
          )}

          <YearMonthFilter
            idPrefix="regional-filter"
            year={year}
            month={month}
            onYearChange={onYearChange}
            onMonthChange={onMonthChange}
            extraYears={availableYears}
          />

          {onExportCsv && (
            <button
              type="button"
              onClick={onExportCsv}
              disabled={!canExport}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-[#0B1F3A] cursor-pointer disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              Export CSV
            </button>
          )}

          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0B1F3A] hover:bg-[#122C52] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
            Refresh
          </button>
        </div>
      </div>

      {/* Quick Sub-Menu Strip agar pindah antar 5 menu tetap mempertahankan ?reg=1|2 untuk ADMIN */}
      <div className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-3">
        {SUB_TABS.map((t) => {
          const active = pathname === t.href;
          return (
            <Link
              key={t.href}
              href={canSwitch ? `${t.href}${regQuery}` : t.href}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
                active
                  ? "bg-[#0B1F3A] text-white shadow-sm"
                  : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-[#0B1F3A]"
              }`}
            >
              {t.label}
            </Link>
          );
        })}
      </div>
    </div>
  );
}

export function formatRupiahRegional(n: number) {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(n || 0);
}

