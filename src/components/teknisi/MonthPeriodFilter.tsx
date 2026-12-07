"use client";

import React, { useMemo } from "react";
import { Calendar, X } from "lucide-react";
import {
  MONTH_OPTIONS,
  buildYearOptions,
  extractYearAndMonth,
  extractYearMonth,
  formatMonthLabelId,
  formatPeriodSuffix,
  formatYearMonthLabel,
  matchesAnyMonth,
  matchesAnyYearMonth,
  matchesMonth,
  matchesYearMonth,
} from "@/lib/month-filter";

export {
  MONTH_OPTIONS,
  extractYearAndMonth,
  extractYearMonth,
  formatMonthLabelId,
  formatPeriodSuffix,
  formatYearMonthLabel,
  matchesAnyMonth,
  matchesAnyYearMonth,
  matchesMonth,
  matchesYearMonth,
};

interface YearMonthFilterProps {
  year: string;
  month: string;
  onYearChange: (year: string) => void;
  onMonthChange: (month: string) => void;
  idPrefix?: string;
  label?: string;
  extraYears?: string[];
  className?: string;
}

export function YearMonthFilter({
  year,
  month,
  onYearChange,
  onMonthChange,
  idPrefix = "period",
  label,
  extraYears = [],
  className = "",
}: YearMonthFilterProps) {
  const yearOptions = useMemo(() => {
    const extras = [...extraYears];
    if (year && year !== "ALL") extras.push(year);
    return buildYearOptions(extras);
  }, [extraYears, year]);

  const normYear = year === "ALL" ? "" : year;
  const normMonth = month === "ALL" ? "" : month;
  const hasFilter = Boolean(normYear || normMonth);

  return (
    <div className={`inline-flex flex-wrap items-center gap-1.5 ${className}`}>
      <Calendar className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />
      {label && (
        <span className="text-xs font-semibold text-slate-600 whitespace-nowrap">{label}</span>
      )}
      <select
        id={`${idPrefix}-year`}
        aria-label="Filter Tahun"
        value={normYear}
        onChange={(e) => onYearChange(e.target.value)}
        className="px-2.5 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-[#0B1F3A] cursor-pointer focus:ring-2 focus:ring-sky-500 focus:outline-none"
      >
        <option value="">Semua Tahun</option>
        {yearOptions.map((y) => (
          <option key={y} value={y}>
            {y}
          </option>
        ))}
      </select>

      <select
        id={`${idPrefix}-month`}
        aria-label="Filter Bulan"
        value={normMonth}
        onChange={(e) => onMonthChange(e.target.value)}
        className="px-2.5 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-[#0B1F3A] cursor-pointer focus:ring-2 focus:ring-sky-500 focus:outline-none"
      >
        <option value="">Semua Bulan</option>
        {MONTH_OPTIONS.map((m) => (
          <option key={m.value} value={m.value}>
            {m.label}
          </option>
        ))}
      </select>

      {hasFilter && (
        <button
          type="button"
          onClick={() => {
            onYearChange("");
            onMonthChange("");
          }}
          title="Reset filter periode"
          aria-label="Reset filter periode ke semua tahun dan bulan"
          className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[11px] font-semibold text-slate-600 cursor-pointer"
        >
          <X className="w-3 h-3" aria-hidden="true" />
          Semua
        </button>
      )}
    </div>
  );
}

// Alias backward-compatible
export const MonthPeriodFilter = YearMonthFilter;
