"use client";

import React, { useMemo } from "react";
import type { PageSizeOption } from "@/hooks/useTablePagination";

interface PageSizeSelectProps {
  value: PageSizeOption;
  onChange: (size: PageSizeOption) => void;
  id?: string;
  className?: string;
}

export function PageSizeSelect({
  value,
  onChange,
  id = "table-page-size",
  className = "",
}: PageSizeSelectProps) {
  return (
    <div className={`inline-flex items-center gap-1.5 ${className}`}>
      <label htmlFor={id} className="text-xs font-semibold text-slate-600 whitespace-nowrap">
        Tampilkan:
      </label>
      <select
        id={id}
        aria-label="Jumlah baris per halaman"
        value={String(value)}
        onChange={(e) => {
          const val = e.target.value;
          onChange(val === "ALL" ? "ALL" : Number(val));
        }}
        className="px-2.5 py-2 rounded-xl border border-slate-300 text-xs bg-white font-semibold text-[#0B1F3A] cursor-pointer focus:ring-2 focus:ring-sky-500 focus:outline-none"
      >
        <option value="10">10</option>
        <option value="20">20</option>
        <option value="50">50</option>
        <option value="100">100</option>
        <option value="ALL">Semua</option>
      </select>
    </div>
  );
}

interface TablePaginationBarProps {
  currentPage: number;
  totalPages: number;
  totalItems: number;
  startIndex: number;
  endIndex: number;
  pageSize: PageSizeOption;
  onPageChange: (page: number) => void;
  onPageSizeChange?: (size: PageSizeOption) => void;
  showPageSizeSelect?: boolean;
  className?: string;
}

export function TablePaginationBar({
  currentPage,
  totalPages,
  totalItems,
  startIndex,
  endIndex,
  pageSize,
  onPageChange,
  onPageSizeChange,
  showPageSizeSelect = false,
  className = "",
}: TablePaginationBarProps) {
  const pageNumbers = useMemo(() => {
    if (totalPages <= 7) {
      return Array.from({ length: totalPages }, (_, i) => i + 1);
    }
    const pages: (number | "...")[] = [1];
    const start = Math.max(2, currentPage - 1);
    const end = Math.min(totalPages - 1, currentPage + 1);
    if (start > 2) pages.push("...");
    for (let p = start; p <= end; p++) pages.push(p);
    if (end < totalPages - 1) pages.push("...");
    pages.push(totalPages);
    return pages;
  }, [totalPages, currentPage]);

  if (totalItems === 0) return null;

  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-t border-slate-100 text-xs bg-white ${className}`}
    >
      <div className="flex flex-wrap items-center gap-3">
        <div className="text-slate-600 font-medium">
          Menampilkan{" "}
          <span className="font-bold text-[#0B1F3A] tabular-nums">
            {(startIndex + 1).toLocaleString("id-ID")}–{endIndex.toLocaleString("id-ID")}
          </span>{" "}
          dari{" "}
          <span className="font-bold text-[#0B1F3A] tabular-nums">
            {totalItems.toLocaleString("id-ID")}
          </span>{" "}
          data
        </div>
        {showPageSizeSelect && onPageSizeChange && (
          <PageSizeSelect value={pageSize} onChange={onPageSizeChange} />
        )}
      </div>

      {pageSize !== "ALL" && totalPages > 1 && (
        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            onClick={() => onPageChange(1)}
            disabled={currentPage <= 1}
            aria-label="Halaman pertama"
            className="px-2 py-1.5 rounded-lg border border-slate-200 bg-white text-[#0B1F3A] font-semibold hover:bg-slate-50 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
          >
            «
          </button>
          <button
            type="button"
            onClick={() => onPageChange(Math.max(1, currentPage - 1))}
            disabled={currentPage <= 1}
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-[#0B1F3A] font-semibold hover:bg-slate-50 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
          >
            Sebelumnya
          </button>

          {pageNumbers.map((pn, idx) =>
            pn === "..." ? (
              <span key={`dots-${idx}`} className="px-2 py-1 text-slate-400 select-none">
                ...
              </span>
            ) : (
              <button
                key={pn}
                type="button"
                onClick={() => onPageChange(pn)}
                aria-current={currentPage === pn ? "page" : undefined}
                className={`min-w-[30px] px-2 py-1.5 rounded-lg border font-semibold tabular-nums cursor-pointer transition-colors ${
                  currentPage === pn
                    ? "bg-[#0B1F3A] text-white border-[#0B1F3A]"
                    : "bg-white text-[#0B1F3A] border-slate-200 hover:bg-slate-50"
                }`}
              >
                {pn}
              </button>
            )
          )}

          <button
            type="button"
            onClick={() => onPageChange(Math.min(totalPages, currentPage + 1))}
            disabled={currentPage >= totalPages}
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-[#0B1F3A] font-semibold hover:bg-slate-50 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
          >
            Berikutnya
          </button>
          <button
            type="button"
            onClick={() => onPageChange(totalPages)}
            disabled={currentPage >= totalPages}
            aria-label="Halaman terakhir"
            className="px-2 py-1.5 rounded-lg border border-slate-200 bg-white text-[#0B1F3A] font-semibold hover:bg-slate-50 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
          >
            »
          </button>
        </div>
      )}
    </div>
  );
}
