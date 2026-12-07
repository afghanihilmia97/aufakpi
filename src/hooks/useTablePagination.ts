"use client";

import { useEffect, useMemo, useState } from "react";

export type PageSizeOption = number | "ALL";

export interface TablePaginationState<T> {
  pageSize: PageSizeOption;
  setPageSize: (size: PageSizeOption) => void;
  currentPage: number;
  setCurrentPage: (page: number) => void;
  totalItems: number;
  totalPages: number;
  startIndex: number;
  endIndex: number;
  paginatedItems: T[];
}

export function useTablePagination<T>(
  items: T[],
  defaultPageSize: PageSizeOption = 20
): TablePaginationState<T> {
  const [pageSize, setPageSize] = useState<PageSizeOption>(defaultPageSize);
  const [currentPage, setCurrentPage] = useState<number>(1);

  const firstItem = items[0] as Record<string, unknown> | undefined;
  const lastItem = items[items.length - 1] as Record<string, unknown> | undefined;
  const listSignature = `${items.length}:${String(firstItem?.id ?? firstItem?.sn ?? "")}:${String(
    lastItem?.id ?? lastItem?.sn ?? ""
  )}`;

  // Otomatis reset ke halaman 1 ketika hasil filter/pencarian atau pageSize berubah
  useEffect(() => {
    setCurrentPage(1);
  }, [listSignature, pageSize]);

  const totalItems = items.length;
  const totalPages = useMemo(() => {
    if (pageSize === "ALL" || pageSize <= 0) return 1;
    return Math.max(1, Math.ceil(totalItems / pageSize));
  }, [pageSize, totalItems]);

  const safePage = Math.min(Math.max(1, currentPage), totalPages);
  const startIndex = pageSize === "ALL" ? 0 : (safePage - 1) * pageSize;

  const paginatedItems = useMemo(() => {
    if (pageSize === "ALL") return items;
    return items.slice(startIndex, startIndex + pageSize);
  }, [items, pageSize, startIndex]);

  const endIndex = Math.min(startIndex + paginatedItems.length, totalItems);

  return {
    pageSize,
    setPageSize,
    currentPage: safePage,
    setCurrentPage,
    totalItems,
    totalPages,
    startIndex,
    endIndex,
    paginatedItems,
  };
}
