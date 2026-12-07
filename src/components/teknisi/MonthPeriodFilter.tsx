"use client";

import React, { useMemo } from "react";
import { Calendar, X } from "lucide-react";
import {
  buildMonthOptions,
  formatMonthLabelId,
  matchesMonth,
  matchesAnyMonth,
  extractYearMonth,
} from "@/lib/month-filter";

export { matchesMonth, matchesAnyMonth, extractYearMonth, formatMonthLabelId };

interface MonthPeriodFilterProps {
  value: string;
  onChange: (next: string) => void;
  id?: string;
  label?: string;
  allowAll?: boolean;
  allLabel?: string;
  className?: string;
}

export function MonthPeriodFilter({
  value,
  onChange,
  id = "month-period-filter",
  label,
  allowAll = true,
  allLabel = "Semua Periode",
  className = "",
}: MonthPeriodFilterProps) {
  const options = useMemo(() => {
    const base = buildMonthOptions(18, 3);
    if (value && value !== "ALL" && !base.some((o) => o.value === value)) {
      return [{ value, label: formatMonthLabelId(value) }, ...base];
    }
    return base;
  }, [value]);

  const normalizedVal = value === "ALL" ? "" : value;

  return (
    <div className={`inline-flex items-center gap-1.5 ${className}`}>
      <Calendar className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />
      {label && (
        <label htmlFor={id} className="text-xs font-semibold text-slate-600 whitespace-nowrap">
          {label}
        </label>
      )}
      <select
        id={id}
        aria-label={label || "Filter Periode Bulan"}
        value={normalizedVal}
        onChange={(e) => onChange(e.target.value)}
        className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-[#0B1F3A] cursor-pointer focus:ring-2 focus:ring-sky-500 focus:outline-none"
      >
        {allowAll && <option value="">{allLabel}</option>}
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
      {allowAll && normalizedVal && (
        <button
          type="button"
          onClick={() => onChange("")}
          title="Tampilkan semua periode"
          aria-label="Reset ke semua periode"
          className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[11px] font-semibold text-slate-600 cursor-pointer"
        >
          <X className="w-3 h-3" aria-hidden="true" />
          Semua
        </button>
      )}
    </div>
  );
}
