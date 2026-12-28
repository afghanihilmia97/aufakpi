"use client";

import React, { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Building2, Calendar, Check, Copy, Download, FileText, Hash, MapPin, Pencil, Plus, Printer, Search, Trash2, X, Image as ImageIcon, Upload, FileSpreadsheet, ArrowUpDown, ArrowUp, ArrowDown } from "lucide-react";
import { TechImportModal } from "@/components/teknisi/TechImportModal";
import { PageSizeSelect, TablePaginationBar } from "@/components/ui/TablePagination";
import { useTablePagination } from "@/hooks/useTablePagination";
import {
  YearMonthFilter,
  extractYearAndMonth,
  formatPeriodSuffix,
  matchesAnyYearMonth,
} from "@/components/teknisi/MonthPeriodFilter";
import { invalidateCache } from "@/lib/client-cache";
import { normalizeTimeInputValue } from "@/lib/time-utils";
import { uploadFileDirectToSupabase } from "@/lib/client-upload";
import { CounterBwColorPanel } from "@/components/teknisi/CounterBwColorPanel";
import type { RentalDuplicateMatch } from "@/lib/rental-duplicate-check";

const MODULE_DATE_KEYS: Record<string, string[]> = {
  "rental-machines": ["start_date", "created_at"],
  "machine-withdrawals": ["withdrawal_date", "created_at"],
  "part-replacements": ["created_at"],
  "service-calls": ["tanggal", "created_at"],
  "service-reports": ["report_date", "created_at"],
  "pm-reports": ["tanggal", "created_at"],
  "overtime-logs": ["overtime_date", "created_at"],
  "operational-claims": ["claim_date", "created_at"],
};

export interface BranchOption {
  id: string;
  code: string;
  name: string;
  is_active: boolean;
}

export type FieldType =
  | "text"
  | "textarea"
  | "date"
  | "time"
  | "number"
  | "select"
  | "branch_name"
  | "branch_id"
  | "technician_picker"
  | "checkbox"
  | "file"
  | "computed";

export interface CrudField {
  key: string;
  label: string;
  type: FieldType;
  required?: boolean;
  placeholder?: string;
  options?: { value: string; label: string }[];
  defaultValue?: string | number | boolean;
  colSpan?: 1 | 2 | 3;
  step?: string;
  renderComputed?: (form: Record<string, unknown>) => React.ReactNode;
}

export interface CrudColumn<T = Record<string, unknown>> {
  key: string;
  label: string;
  csvValue?: (row: T) => string | number;
  render?: (row: T) => React.ReactNode;
  className?: string;
  exportOnly?: boolean;
  hideInExport?: boolean;
  numericExport?: boolean;
}

export interface SummaryCard {
  label: string;
  value: string | number;
  accent?: "navy" | "sky" | "emerald" | "amber" | "rose" | "purple" | "indigo";
  statusFilterValue?: string;
  filterKey?: "all" | "posisi" | "employment_status" | "kategori_tarik";
  filterValue?: string;
}

export interface AssignableAccount {
  id: string;
  nip: string;
  full_name: string;
  role: "KEPALA_TEKNISI" | "TEKNISI";
  phone?: string | null;
  branch?: { id: string; code: string; name: string } | null;
  branches?: { id: string; code: string; name: string }[];
}

export interface RentalMachineOption {
  id: string;
  sn: string;
  machine_type: string;
  client_pt: string;
  address?: string | null;
  branch_name: string;
}

export interface MasterTechnicianOption {
  id: string;
  name: string;
  is_active?: boolean;
  branch?: { id: string; code?: string; name: string } | null;
}

export interface TechCrudProps<T extends Record<string, unknown> = Record<string, unknown>> {
  moduleSlug: string;
  title: string;
  subtitle: string;
  csvFilename: string;
  fields: CrudField[];
  columns: CrudColumn<T>[];
  branchFilterMode?: "branch_name" | "branch_id" | "none";
  managerOnlyWrite?: boolean;
  enableSpareParts?: boolean;
  enableUserAssignment?: boolean;
  enableRentalMachinePicker?: boolean;
  enableAutoDeleteRental?: boolean;
  enableTechnicianFilter?: boolean;
  enablePositionFilter?: boolean;
  enableWithdrawalCategoryFilter?: boolean;
  lockTechnicianToSelf?: boolean;
  enablePagination?: boolean;
  enableExcelExport?: boolean;
  enablePdfExport?: boolean;
  enableStatusFilterAndSort?: boolean;
  enableRowDetailModal?: boolean;
  renderRowDetailModal?: (params: {
    row: T;
    allRows: T[];
    hasPeriodFilter: boolean;
    canEdit: boolean;
    canDelete: boolean;
    onClose: () => void;
    onSelectRow: (nextRow: T) => void;
    onEdit: (target: T) => void;
    onDelete: (id: string, meta?: { label?: string }) => Promise<boolean>;
    onPreviewImage: (url: string) => void;
  }) => React.ReactNode;
  counterPanelConfig?: {
    bwStartKey: string;
    bwEndKey: string;
    colorStartKey?: string;
    colorEndKey?: string;
  };
  refreshTrigger?: number;
  defaultPageSize?: number | "ALL";
  computeSummary?: (rows: T[]) => SummaryCard[];
  renderFormExtra?: (form: Record<string, unknown>) => React.ReactNode;
  renderRowActions?: (row: T, helpers: { quickPatch: (id: string, patch: Record<string, unknown>, msg?: string) => Promise<void>; canManage: boolean }) => React.ReactNode;
}

export function formatRupiah(value: unknown): string {
  const num = Number(value || 0);
  if (Number.isNaN(num)) return "Rp 0";
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(num);
}

export function calculateTenure(joinDateStr?: string | null): string {
  if (!joinDateStr) return "-";
  const join = new Date(joinDateStr);
  if (Number.isNaN(join.getTime())) return "-";
  const now = new Date();
  let months = (now.getFullYear() - join.getFullYear()) * 12 + (now.getMonth() - join.getMonth());
  if (now.getDate() < join.getDate()) months -= 1;
  if (months < 0) return "Belum mulai";
  const years = Math.floor(months / 12);
  const remMonths = months % 12;
  if (years === 0) return `${remMonths} bln`;
  if (remMonths === 0) return `${years} thn`;
  return `${years} thn ${remMonths} bln`;
}

const CARD_ACCENT: Record<string, string> = {
  navy: "border-slate-200 text-[#0B1F3A]",
  sky: "border-sky-200 text-sky-800",
  emerald: "border-emerald-200 text-emerald-800",
  amber: "border-amber-200 text-amber-800",
  rose: "border-rose-200 text-rose-800",
  purple: "border-purple-200 text-purple-800",
  indigo: "border-indigo-200 text-indigo-800",
};

function toCsvCell(val: unknown): string {
  const str = val == null ? "" : String(val);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function TechCrudModule<T extends Record<string, unknown> = Record<string, unknown>>({
  moduleSlug,
  title,
  subtitle,
  csvFilename,
  fields,
  columns,
  branchFilterMode = "branch_name",
  managerOnlyWrite = false,
  enableSpareParts = false,
  enableUserAssignment = false,
  enableRentalMachinePicker = false,
  enableAutoDeleteRental = false,
  enableTechnicianFilter = false,
  enablePositionFilter = false,
  enableWithdrawalCategoryFilter = false,
  lockTechnicianToSelf = false,
  enablePagination = true,
  enableExcelExport = false,
  enablePdfExport = false,
  enableStatusFilterAndSort = false,
  enableRowDetailModal = false,
  renderRowDetailModal,
  counterPanelConfig,
  refreshTrigger = 0,
  defaultPageSize = 20,
  computeSummary,
  renderFormExtra,
  renderRowActions,
}: TechCrudProps<T>) {
  const [rows, setRows] = useState<T[]>([]);
  const [branches, setBranches] = useState<BranchOption[]>([]);
  const [assignableUsers, setAssignableUsers] = useState<AssignableAccount[]>([]);
  const [rentalMachines, setRentalMachines] = useState<RentalMachineOption[]>([]);
  const [masterTechnicians, setMasterTechnicians] = useState<MasterTechnicianOption[]>([]);
  const [technicianFilter, setTechnicianFilter] = useState("ALL");
  const [techFilterOpen, setTechFilterOpen] = useState(false);
  const [techFilterSearch, setTechFilterSearch] = useState("");
  const [techPickerOpenKey, setTechPickerOpenKey] = useState<string | null>(null);
  const [techPickerSearch, setTechPickerSearch] = useState("");
  const [rentalSearch, setRentalSearch] = useState("");
  const [selectedRentalId, setSelectedRentalId] = useState("");
  const [autoDeleteRental, setAutoDeleteRental] = useState(true);
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const [viewerRole, setViewerRole] = useState<string>("");
  const [viewerName, setViewerName] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");
  const [statusMsg, setStatusMsg] = useState("");

  const [branchFilter, setBranchFilter] = useState("ALL");
  const [positionFilter, setPositionFilter] = useState("ALL");
  const [employmentFilter, setEmploymentFilter] = useState("ALL");
  const [withdrawalCategoryFilter, setWithdrawalCategoryFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [statusSort, setStatusSort] = useState<"latest" | "open_first" | "done_first">("latest");
  const [yearFilter, setYearFilter] = useState("");
  const [monthFilter, setMonthFilter] = useState("");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const moduleDateKeys = MODULE_DATE_KEYS[moduleSlug] || null;

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploadingKey, setUploadingKey] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [detailRow, setDetailRow] = useState<T | null>(null);
  const [copiedSn, setCopiedSn] = useState(false);
  const [confirmDeleteDetail, setConfirmDeleteDetail] = useState(false);
  const [deletingDetail, setDeletingDetail] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [spareParts, setSpareParts] = useState<{ part_name: string; qty: string; notes: string }[]>([]);
  const refsLoadedRef = React.useRef(false);

  // Real-time duplicate validation khusus Mesin Sewa (SN = hard block, No. Bukti = soft confirm)
  const isRentalMachines = moduleSlug === "rental-machines";
  const [duplicateSn, setDuplicateSn] = useState<RentalDuplicateMatch | null>(null);
  const [duplicateNoBukti, setDuplicateNoBukti] = useState<RentalDuplicateMatch[]>([]);
  const [totalNoBuktiMatches, setTotalNoBuktiMatches] = useState(0);
  const [noBuktiConfirmOpen, setNoBuktiConfirmOpen] = useState(false);
  const [noBuktiConfirmMatches, setNoBuktiConfirmMatches] = useState<RentalDuplicateMatch[]>([]);
  const [noBuktiConfirmTotal, setNoBuktiConfirmTotal] = useState(0);

  const buildEmptyForm = (branchList: BranchOption[], selfTechName?: string) => {
    const obj: Record<string, unknown> = {};
    const today = new Date().toISOString().slice(0, 10);
    for (const f of fields) {
      if (f.type === "computed") continue;
      if (f.key === "technician_name" && selfTechName) {
        obj[f.key] = selfTechName;
      } else if (f.defaultValue !== undefined) {
        obj[f.key] = f.defaultValue;
      } else if (f.type === "date") {
        obj[f.key] = f.required ? today : "";
      } else if (f.type === "checkbox") {
        obj[f.key] = true;
      } else if (f.type === "number") {
        obj[f.key] = f.required ? 0 : "";
      } else if (f.type === "branch_name") {
        obj[f.key] = branchList[0]?.name || "";
      } else if (f.type === "branch_id") {
        obj[f.key] = branchList[0]?.id || "";
      } else if (f.type === "select" && f.options?.[0]) {
        obj[f.key] = f.options[0].value;
      } else {
        obj[f.key] = "";
      }
    }
    if (enableUserAssignment) {
      obj.assigned_user_id = "";
      obj.notify_assigned_user = true;
    }
    if (fields.some((f) => f.type === "technician_picker")) {
      obj.teknisi_id = "";
    }
    return obj;
  };

  const [form, setForm] = useState<Record<string, unknown>>(() => buildEmptyForm([]));

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search), 200);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    if (!isRentalMachines || !showForm) {
      setDuplicateSn(null);
      setDuplicateNoBukti([]);
      setTotalNoBuktiMatches(0);
      return;
    }

    const snVal = String(form.sn ?? "").trim();
    const nbVal = String(form.no_bukti ?? "").trim();
    if (!snVal && !nbVal) {
      setDuplicateSn(null);
      setDuplicateNoBukti([]);
      setTotalNoBuktiMatches(0);
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const qs = new URLSearchParams();
        if (snVal) qs.set("sn", snVal);
        if (nbVal) qs.set("no_bukti", nbVal);
        if (editingId) qs.set("exclude_id", editingId);

        const res = await fetch(`/api/teknisi/mesin-sewa/check-duplicate?${qs.toString()}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        if (!res.ok) return;
        const json = await res.json();
        setDuplicateSn(json.duplicateSn || null);
        setDuplicateNoBukti(Array.isArray(json.duplicateNoBukti) ? json.duplicateNoBukti : []);
        setTotalNoBuktiMatches(Number(json.totalNoBuktiMatches || 0));
      } catch {
        // Ignore aborted or transient errors
      }
    }, 400);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [isRentalMachines, showForm, form.sn, form.no_bukti, editingId]);

  useEffect(() => {
    if (!previewUrl) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPreviewUrl(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [previewUrl]);

  useEffect(() => {
    if (!enableRowDetailModal || !detailRow) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (confirmDeleteDetail) {
          setConfirmDeleteDetail(false);
        } else {
          setDetailRow(null);
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [enableRowDetailModal, detailRow, confirmDeleteDetail]);

  async function loadAll() {
    setLoading(true);
    setErrorMsg("");
    try {
      const qs = new URLSearchParams();
      if (branchFilter !== "ALL") {
        if (branchFilterMode === "branch_name") qs.set("branch", branchFilter);
        if (branchFilterMode === "branch_id") qs.set("branchId", branchFilter);
      }
      if (yearFilter && moduleDateKeys) {
        qs.set("year", yearFilter);
      }
      if (monthFilter && moduleDateKeys) {
        qs.set("month", monthFilter);
      }
      const queryStr = qs.toString() ? `?${qs.toString()}` : "";

      const shouldFetchRefs = !refsLoadedRef.current;
      const needsMasterTechnicians =
        enableTechnicianFilter || fields.some((f) => f.type === "technician_picker");

      const [dataRes, branchRes, assignRes, rentalRes, techMasterRes] = await Promise.all([
        fetch(`/api/teknisi/${moduleSlug}${queryStr}`),
        shouldFetchRefs ? fetch("/api/teknisi/branches") : Promise.resolve(null),
        shouldFetchRefs && enableUserAssignment ? fetch("/api/teknisi/users?assignable=1") : Promise.resolve(null),
        shouldFetchRefs && enableRentalMachinePicker ? fetch("/api/teknisi/rental-machines") : Promise.resolve(null),
        shouldFetchRefs && needsMasterTechnicians ? fetch("/api/teknisi/technicians") : Promise.resolve(null),
      ]);

      const dataJson = await dataRes.json();
      const branchJson = branchRes ? await branchRes.json() : null;
      if (assignRes && assignRes.ok) {
        const assignJson = await assignRes.json();
        setAssignableUsers(assignJson.data || []);
      }
      if (rentalRes && rentalRes.ok) {
        const rentalJson = await rentalRes.json();
        setRentalMachines((rentalJson.data || []) as RentalMachineOption[]);
      }
      if (techMasterRes && techMasterRes.ok) {
        const techJson = await techMasterRes.json();
        const activeTechs = ((techJson.data || []) as MasterTechnicianOption[]).filter(
          (t) => t.is_active !== false
        );
        setMasterTechnicians(activeTechs);
      }

      if (!dataRes.ok) {
        setErrorMsg(dataJson.error || "Gagal memuat data.");
      }

      const loadedBranches: BranchOption[] =
        branchRes && branchRes.ok && branchJson ? branchJson.data || [] : branches;
      if (branchRes && branchRes.ok && branchJson) {
        setBranches(loadedBranches);
      }
      if (shouldFetchRefs) {
        refsLoadedRef.current = true;
      }
      setRows((dataJson.data || []) as T[]);
      const resolvedRole = dataJson.viewer?.role || branchJson?.viewer?.role || "";
      const resolvedName = dataJson.viewer?.full_name || branchJson?.viewer?.full_name || "";
      if (resolvedRole) setViewerRole(resolvedRole);
      if (resolvedName) setViewerName(resolvedName);

      setForm((prev) => {
        const next = { ...prev };
        for (const f of fields) {
          if (f.key === "technician_name" && lockTechnicianToSelf && resolvedRole === "TEKNISI" && resolvedName) {
            next[f.key] = resolvedName;
          }
          if (f.type === "branch_name") {
            if (loadedBranches.length === 1) {
              next[f.key] = loadedBranches[0].name;
            } else if (!next[f.key] && loadedBranches[0]?.name) {
              next[f.key] = loadedBranches[0].name;
            }
          }
          if (f.type === "branch_id") {
            if (loadedBranches.length === 1) {
              next[f.key] = loadedBranches[0].id;
            } else if (!next[f.key] && loadedBranches[0]?.id) {
              next[f.key] = loadedBranches[0].id;
            }
          }
        }
        return next;
      });
    } catch {
      setErrorMsg("Koneksi bermasalah saat memuat data.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moduleSlug, branchFilter, yearFilter, monthFilter, refreshTrigger]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const sp = new URLSearchParams(window.location.search);
    const h = sp.get("highlight");
    if (h) setHighlightId(h);
  }, []);

  const sortedAssignableUsers = useMemo(() => {
    if (!enableUserAssignment) return [];
    const selectedBranch = String(form.branch_name || "").trim().toLowerCase();
    return [...assignableUsers].sort((a, b) => {
      const aBranches = (a.branches || (a.branch ? [a.branch] : [])).map((x) => (x?.name || "").toLowerCase());
      const bBranches = (b.branches || (b.branch ? [b.branch] : [])).map((x) => (x?.name || "").toLowerCase());
      const aMatch = selectedBranch && aBranches.includes(selectedBranch) ? 1 : 0;
      const bMatch = selectedBranch && bBranches.includes(selectedBranch) ? 1 : 0;
      if (bMatch !== aMatch) return bMatch - aMatch;
      return (a.full_name || "").localeCompare(b.full_name || "");
    });
  }, [assignableUsers, enableUserAssignment, form.branch_name]);

  const canManage = viewerRole === "ADMIN" || viewerRole === "MANAGER_TEKNISI";
  const isTechLead = canManage || viewerRole === "KEPALA_TEKNISI";
  const canWrite = managerOnlyWrite
    ? moduleSlug === "technicians"
      ? isTechLead
      : canManage
    : isTechLead || viewerRole === "TEKNISI";
  const hasNoAssignedBranch =
    !loading && (viewerRole === "TEKNISI" || viewerRole === "KEPALA_TEKNISI") && branches.length === 0;
  const hasBranchField = useMemo(
    () => fields.some((f) => f.type === "branch_name" || f.type === "branch_id"),
    [fields]
  );
  const isTechnicianLocked = Boolean(lockTechnicianToSelf && viewerRole === "TEKNISI");

  const detectedYears = useMemo(() => {
    if (!moduleDateKeys) return [];
    const yrs = new Set<string>();
    for (const row of rows) {
      for (const k of moduleDateKeys) {
        const { year } = extractYearAndMonth(row[k]);
        if (year) {
          yrs.add(year);
          break;
        }
      }
    }
    return Array.from(yrs);
  }, [rows, moduleDateKeys]);

  const extraStatusOptions = useMemo(() => {
    if (!enableStatusFilterAndSort) return [];
    const standardLower = new Set(["menunggu antrian", "selesai"]);
    const map = new Map<string, string>();
    for (const row of rows) {
      const raw = String(row.status ?? "").trim();
      if (!raw) continue;
      const lower = raw.toLowerCase();
      if (standardLower.has(lower)) continue;
      if (!map.has(lower)) map.set(lower, raw);
    }
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b, "id-ID"));
  }, [rows, enableStatusFilterAndSort]);

  const baseFiltered = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    return rows.filter((row) => {
      if ((yearFilter || monthFilter) && moduleDateKeys && !matchesAnyYearMonth(row, moduleDateKeys, yearFilter, monthFilter)) {
        return false;
      }
      if (!q) return true;
      const text = columns
        .map((c) => (c.csvValue ? String(c.csvValue(row) ?? "") : String(row[c.key] ?? "")))
        .join(" ")
        .toLowerCase();
      return text.includes(q);
    });
  }, [rows, debouncedSearch, columns, yearFilter, monthFilter, moduleDateKeys]);

  const filtered = useMemo(() => {
    let list = baseFiltered;
    if (enableTechnicianFilter && technicianFilter !== "ALL") {
      if (technicianFilter === "UNASSIGNED") {
        list = list.filter((row) => !String(row.teknisi_name ?? "").trim());
      } else {
        const targetLower = technicianFilter.trim().toLowerCase();
        list = list.filter((row) => {
          const rName = String(row.teknisi_name ?? "").trim().toLowerCase();
          const rId = String(row.teknisi_id ?? "").trim().toLowerCase();
          return rName === targetLower || rId === targetLower;
        });
      }
    }
    if (enableWithdrawalCategoryFilter && withdrawalCategoryFilter !== "ALL") {
      if (withdrawalCategoryFilter === "UNSET") {
        list = list.filter((row) => !String(row.kategori_tarik ?? "").trim());
      } else {
        const targetCat = withdrawalCategoryFilter.trim().toLowerCase();
        list = list.filter(
          (row) => String(row.kategori_tarik ?? "").trim().toLowerCase() === targetCat
        );
      }
    }
    if (enablePositionFilter) {
      if (positionFilter !== "ALL") {
        const targetPos = positionFilter.trim().toLowerCase();
        list = list.filter(
          (row) => String(row.posisi ?? "Teknisi").trim().toLowerCase() === targetPos
        );
      }
      if (employmentFilter !== "ALL") {
        const targetEmp = employmentFilter.trim().toLowerCase();
        list = list.filter(
          (row) => String(row.employment_status ?? "").trim().toLowerCase() === targetEmp
        );
      }
    }
    if (enableStatusFilterAndSort && statusFilter !== "ALL") {
      if (statusFilter === "OPEN") {
        list = list.filter((row) => String(row.status ?? "").trim().toLowerCase() !== "selesai");
      } else {
        const target = statusFilter.trim().toLowerCase();
        list = list.filter((row) => String(row.status ?? "").trim().toLowerCase() === target);
      }
    }

    if (enableStatusFilterAndSort && statusSort !== "latest") {
      const getRank = (row: T) => {
        const st = String(row.status ?? "").trim().toLowerCase();
        const isDone = st === "selesai";
        if (statusSort === "open_first") {
          if (st === "menunggu antrian") return 0;
          if (!isDone) return 1;
          return 2;
        }
        // done_first
        if (isDone) return 0;
        if (st === "menunggu antrian") return 1;
        return 2;
      };
      const getDateKey = (row: T) =>
        String(row.tanggal || row.report_date || (row.created_at ? String(row.created_at).slice(0, 10) : "") || "");
      list = [...list].sort((a, b) => {
        const rankDiff = getRank(a) - getRank(b);
        if (rankDiff !== 0) return rankDiff;
        const dateCmp = getDateKey(b).localeCompare(getDateKey(a));
        if (dateCmp !== 0) return dateCmp;
        return String(b.created_at || "").localeCompare(String(a.created_at || ""));
      });
    }

    return list;
  }, [baseFiltered, enableTechnicianFilter, technicianFilter, enableWithdrawalCategoryFilter, withdrawalCategoryFilter, enablePositionFilter, positionFilter, employmentFilter, enableStatusFilterAndSort, statusFilter, statusSort]);

  const visibleColumns = useMemo(
    () => columns.filter((c) => !c.exportOnly),
    [columns]
  );

  const summaryCards = useMemo(() => {
    return computeSummary
      ? computeSummary(
          enableStatusFilterAndSort || enablePositionFilter || enableWithdrawalCategoryFilter
            ? baseFiltered
            : filtered
        )
      : [];
  }, [
    computeSummary,
    enableStatusFilterAndSort,
    enablePositionFilter,
    enableWithdrawalCategoryFilter,
    baseFiltered,
    filtered,
  ]);

  const pagination = useTablePagination(filtered, enablePagination ? defaultPageSize : "ALL");
  const displayRows = enablePagination ? pagination.paginatedItems : filtered;
  const startIndex = enablePagination ? pagination.startIndex : 0;

  useEffect(() => {
    if (enableStatusFilterAndSort || enablePositionFilter || enableWithdrawalCategoryFilter || enableTechnicianFilter) {
      pagination.setCurrentPage(1);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFilter, statusSort, positionFilter, employmentFilter, withdrawalCategoryFilter, technicianFilter]);

  async function handleFileUpload(fieldKey: string, e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingKey(fieldKey);
    setErrorMsg("");
    try {
      const isSignature = fieldKey === "signature_url" && file.type === "image/png";
      const publicUrl = await uploadFileDirectToSupabase(
        file,
        "transaction-proofs",
        moduleSlug,
        {
          maxWidth: isSignature ? 800 : 1280,
          quality: 0.72,
          preserveTransparency: isSignature,
        }
      );
      setForm((prev) => ({ ...prev, [fieldKey]: publicUrl }));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Gagal mengunggah file.");
    } finally {
      setUploadingKey(null);
    }
  }

  async function submitForm(confirmDuplicateNoBukti = false) {
    if (isRentalMachines && duplicateSn) {
      setErrorMsg(
        `Serial Number ${duplicateSn.sn} sudah terdaftar di ${duplicateSn.client_pt} (Cabang ${duplicateSn.branch_name}).`
      );
      return;
    }

    const nbTrimmed = String(form.no_bukti ?? "").trim();
    if (
      isRentalMachines &&
      !confirmDuplicateNoBukti &&
      nbTrimmed &&
      duplicateNoBukti.length > 0
    ) {
      setNoBuktiConfirmMatches(duplicateNoBukti);
      setNoBuktiConfirmTotal(totalNoBuktiMatches || duplicateNoBukti.length);
      setNoBuktiConfirmOpen(true);
      return;
    }

    setSaving(true);
    setErrorMsg("");
    setStatusMsg("");
    try {
      const payload: Record<string, unknown> = {};
      for (const f of fields) {
        if (f.type === "computed") continue;
        const val = form[f.key];
        if (f.type === "number") {
          if (f.key === "qty") {
            payload[f.key] = Math.max(1, parseInt(String(val ?? ""), 10) || 1);
          } else {
            payload[f.key] = val === "" || val == null ? (f.required ? 0 : null) : Number(val);
          }
        } else if (f.type === "checkbox") {
          payload[f.key] = Boolean(val);
        } else if (f.type === "time") {
          const norm = normalizeTimeInputValue(val as string | number | null | undefined);
          payload[f.key] = norm || null;
        } else {
          payload[f.key] = val === "" ? null : val;
        }
      }
      if (enableUserAssignment) {
        payload.assigned_user_id = form.assigned_user_id ? String(form.assigned_user_id) : null;
        payload.notify_assigned_user = Boolean(form.notify_assigned_user ?? true);
      }
      if (fields.some((f) => f.type === "technician_picker")) {
        payload.teknisi_id = form.teknisi_id ? String(form.teknisi_id).trim() : null;
      }
      if (enableAutoDeleteRental && !editingId) {
        payload.auto_delete_rental = autoDeleteRental;
        if (selectedRentalId) payload.rental_machine_id = selectedRentalId;
      }
      if (isRentalMachines && confirmDuplicateNoBukti) {
        payload.confirm_duplicate_no_bukti = true;
      }

      const method = editingId ? "PATCH" : "POST";
      const body = editingId ? { id: editingId, ...payload } : payload;

      const res = await fetch(`/api/teknisi/${moduleSlug}`, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (res.status === 409 && isRentalMachines) {
        if (json.code === "DUPLICATE_NO_BUKTI") {
          const matches = Array.isArray(json.matches) ? (json.matches as RentalDuplicateMatch[]) : [];
          setDuplicateNoBukti(matches);
          setTotalNoBuktiMatches(Number(json.totalNoBuktiMatches || matches.length));
          setNoBuktiConfirmMatches(matches);
          setNoBuktiConfirmTotal(Number(json.totalNoBuktiMatches || matches.length));
          setNoBuktiConfirmOpen(true);
          return;
        }
        if (json.code === "DUPLICATE_SN" && json.duplicateSn) {
          setDuplicateSn(json.duplicateSn as RentalDuplicateMatch);
          setErrorMsg(json.error || "Serial Number sudah terdaftar.");
          return;
        }
      }
      if (res.ok) {
        const validParts = enableSpareParts
          ? spareParts.filter((sp) => sp.part_name.trim().length > 0)
          : [];
        let savedPartsCount = 0;
        if (validParts.length > 0) {
          const clientVal = String(form.client_name || form.client_pt || "Klien").trim() || "Klien";
          const machineVal = String(form.machine_type || "Mesin Fotocopy").trim() || "Mesin Fotocopy";
          const snVal = form.sn ? String(form.sn).trim() : null;
          const branchVal = String(form.branch_name || branches[0]?.name || "Jakarta").trim() || "Jakarta";

          const partResults = await Promise.all(
            validParts.map((sp) =>
              fetch("/api/teknisi/part-replacements", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  client_name: clientVal,
                  machine_type: machineVal,
                  sn: snVal,
                  part_name: sp.part_name.trim(),
                  qty: Math.max(1, parseInt(String(sp.qty || ""), 10) || 1),
                  damage_desc: sp.notes.trim() || null,
                  status: "Selesai",
                  branch_name: branchVal,
                }),
              })
            )
          );
          savedPartsCount = partResults.filter((r) => r.ok).length;
          if (savedPartsCount < validParts.length) {
            setErrorMsg(`Sebagian item spare part gagal disimpan (${savedPartsCount}/${validParts.length} berhasil).`);
          }
        }

        let baseMsg = editingId ? "Data berhasil diperbarui." : "Data baru berhasil ditambahkan.";
        if (enableAutoDeleteRental && !editingId) {
          invalidateCache("dashboard:");
          if (json.deleted_from_rental) {
            baseMsg = `Data penarikan tersimpan & unit SN ${json.deleted_sn || payload.sn || ""} otomatis dihapus dari Data Mesin Sewa.`;
          } else if (autoDeleteRental) {
            baseMsg = "Data penarikan tersimpan (SN tidak ditemukan di Data Mesin Sewa).";
          }
        }
        setStatusMsg(
          savedPartsCount > 0
            ? `${baseMsg} ${savedPartsCount} item pergantian spare part tercatat.`
            : baseMsg
        );
        setEditingId(null);
        setSelectedRentalId("");
        setRentalSearch("");
        setAutoDeleteRental(true);
        setDuplicateSn(null);
        setDuplicateNoBukti([]);
        setTotalNoBuktiMatches(0);
        setNoBuktiConfirmOpen(false);
        setForm(buildEmptyForm(branches, isTechnicianLocked ? viewerName : undefined));
        setSpareParts([]);
        setShowForm(false);
        loadAll();
      } else {
        setErrorMsg(json.error || "Gagal menyimpan data.");
      }
    } catch {
      setErrorMsg("Kesalahan jaringan saat menyimpan data.");
    } finally {
      setSaving(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    await submitForm(false);
  }

  async function quickPatch(id: string, patch: Record<string, unknown>, successText = "Status diperbarui.") {
    setErrorMsg("");
    setStatusMsg("");
    const res = await fetch(`/api/teknisi/${moduleSlug}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, ...patch }),
    });
    const json = await res.json().catch(() => ({}));
    if (res.ok) {
      setStatusMsg(successText);
      loadAll();
    } else {
      setErrorMsg(json.error || "Gagal memperbarui data.");
    }
  }

  async function handleDelete(id: string) {
    if (!window.confirm("Yakin ingin menghapus data ini?")) return;
    setErrorMsg("");
    setStatusMsg("");
    const res = await fetch(`/api/teknisi/${moduleSlug}?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    const json = await res.json().catch(() => ({}));
    if (res.ok) {
      setStatusMsg("Data berhasil dihapus.");
      loadAll();
    } else {
      setErrorMsg(json.error || "Gagal menghapus data.");
    }
  }

  async function handleConfirmDeleteFromDetail() {
    if (!detailRow) return;
    const id = String(detailRow.id || "");
    if (!id) return;
    setDeletingDetail(true);
    setErrorMsg("");
    setStatusMsg("");
    try {
      const res = await fetch(`/api/teknisi/${moduleSlug}?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok) {
        const snLabel = String(detailRow.sn || "").trim();
        const clientLabel = String(detailRow.client_pt || detailRow.client_name || "").trim();
        setDetailRow(null);
        setConfirmDeleteDetail(false);
        setStatusMsg(
          snLabel
            ? `Unit SN ${snLabel}${clientLabel ? ` (${clientLabel})` : ""} berhasil dihapus.`
            : "Data berhasil dihapus."
        );
        loadAll();
      } else {
        setErrorMsg(json.error || "Gagal menghapus data.");
      }
    } catch {
      setErrorMsg("Kesalahan jaringan saat menghapus data.");
    } finally {
      setDeletingDetail(false);
    }
  }

  async function handleDeleteDirect(id: string, meta?: { label?: string }): Promise<boolean> {
    setErrorMsg("");
    setStatusMsg("");
    try {
      const res = await fetch(`/api/teknisi/${moduleSlug}?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok) {
        setStatusMsg(meta?.label ? `${meta.label} berhasil dihapus.` : "Data berhasil dihapus.");
        loadAll();
        return true;
      }
      setErrorMsg(json.error || "Gagal menghapus data.");
      return false;
    } catch {
      setErrorMsg("Kesalahan jaringan saat menghapus data.");
      return false;
    }
  }

  async function handleCopySn(snValue: string) {
    if (!snValue) return;
    try {
      await navigator.clipboard.writeText(snValue);
      setCopiedSn(true);
      setTimeout(() => setCopiedSn(false), 2000);
    } catch {
      // Clipboard fallback ignored
    }
  }

  function handleEdit(row: T) {
    const next: Record<string, unknown> = {};
    for (const f of fields) {
      if (f.type === "computed") continue;
      const val = row[f.key];
      if (f.type === "checkbox") next[f.key] = Boolean(val);
      else if (f.type === "number") next[f.key] = val ?? (f.required ? 0 : "");
      else if (f.type === "date") {
        const rawDate = val ? String(val).slice(0, 10) : row.created_at ? String(row.created_at).slice(0, 10) : "";
        next[f.key] = rawDate;
      } else if (f.type === "time") {
        next[f.key] = normalizeTimeInputValue(val as string | number | null | undefined);
      } else next[f.key] = val ?? "";
    }
    if (enableUserAssignment) {
      next.assigned_user_id = row.assigned_user_id ? String(row.assigned_user_id) : "";
      next.notify_assigned_user = row.notify_assigned_user === false ? false : true;
    }
    if (fields.some((f) => f.type === "technician_picker")) {
      next.teknisi_id = row.teknisi_id ? String(row.teknisi_id) : "";
    }
    if (isTechnicianLocked && viewerName) {
      next.technician_name = viewerName;
    }
    setEditingId(String(row.id));
    setForm(next);
    setShowForm(true);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function handleExportCsv() {
    const exportCols = columns.filter((c) => !c.hideInExport);
    const headers = ["No", ...exportCols.map((c) => c.label)];
    const lines = [
      headers.map(toCsvCell).join(","),
      ...filtered.map((row, idx) =>
        [
          idx + 1,
          ...exportCols.map((c) => (c.csvValue ? c.csvValue(row) : row[c.key] ?? "")),
        ]
          .map(toCsvCell)
          .join(",")
      ),
    ];
    const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    const periodSuffix = formatPeriodSuffix(yearFilter, monthFilter);
    a.download = `${csvFilename}-${periodSuffix}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleExportExcel() {
    if (filtered.length === 0) return;
    try {
      const ExcelJS = (await import("exceljs")).default;
      const wb = new ExcelJS.Workbook();
      wb.creator = "PT Aufa Jaya Indonesia";
      wb.created = new Date();
      const ws = wb.addWorksheet(title.slice(0, 31) || "Data");

      const exportCols = columns.filter(
        (c) => !c.hideInExport && c.key !== "file_url" && c.key !== "signature_url"
      );
      const headers = ["No", ...exportCols.map((c) => c.label)];
      const numericKeys = new Set([
        "counter_awal",
        "counter_akhir",
        "counter_start",
        "counter_end",
        "counter_color_awal",
        "counter_color_akhir",
        "qty",
        "lifetime_part",
        "duration_hours",
        "rate_per_hour",
        "total_amount",
        "amount",
      ]);

      const hRow = ws.addRow(headers);
      hRow.height = 22;
      hRow.eachCell((cell) => {
        cell.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FFFFFFFF" } };
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F1C2E" } };
        cell.alignment = { horizontal: "center", vertical: "middle" };
        cell.border = {
          top: { style: "thin", color: { argb: "FFCBD5E1" } },
          bottom: { style: "thin", color: { argb: "FFCBD5E1" } },
          left: { style: "thin", color: { argb: "FFCBD5E1" } },
          right: { style: "thin", color: { argb: "FFCBD5E1" } },
        };
      });

      filtered.forEach((row, idx) => {
        const vals = [
          idx + 1,
          ...exportCols.map((c) => {
            if (c.numericExport || numericKeys.has(c.key)) {
              const raw = c.csvValue ? c.csvValue(row) : row[c.key];
              const n = Number(raw ?? 0);
              return Number.isFinite(n) ? n : 0;
            }
            return c.csvValue ? c.csvValue(row) : row[c.key] ?? "";
          }),
        ];
        const dRow = ws.addRow(vals);
        dRow.eachCell((cell, colNum) => {
          cell.font = { name: "Calibri", size: 9.5, color: { argb: "FF0F1C2E" } };
          cell.border = {
            top: { style: "thin", color: { argb: "FFE2E8F0" } },
            bottom: { style: "thin", color: { argb: "FFE2E8F0" } },
            left: { style: "thin", color: { argb: "FFE2E8F0" } },
            right: { style: "thin", color: { argb: "FFE2E8F0" } },
          };
          if (idx % 2 === 1) {
            cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF8FAFC" } };
          }
          const colMeta = colNum >= 2 ? exportCols[colNum - 2] : null;
          if (colNum === 1) {
            cell.alignment = { horizontal: "center", vertical: "top" };
          } else if (colMeta && (colMeta.numericExport || numericKeys.has(colMeta.key))) {
            cell.numFmt = "#,##0";
            cell.alignment = { horizontal: "right", vertical: "top" };
          } else {
            cell.alignment = { horizontal: "left", vertical: "top", wrapText: true };
          }
        });
      });

      ws.columns.forEach((col, i) => {
        let maxLen = i === 0 ? 6 : 14;
        col.eachCell?.({ includeEmpty: false }, (cell) => {
          const len = String(cell.value ?? "").length;
          if (len + 2 > maxLen) maxLen = Math.min(42, len + 2);
        });
        col.width = maxLen;
      });

      const out = await wb.xlsx.writeBuffer();
      const blob = new Blob([out], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      const periodSuffix = formatPeriodSuffix(yearFilter, monthFilter);
      a.download = `${csvFilename}-${periodSuffix}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      setErrorMsg("Gagal mengekspor data ke Excel.");
    }
  }

  async function handleExportPdf() {
    if (filtered.length === 0) return;
    try {
      const { jsPDF } = await import("jspdf");
      const autoTable = (await import("jspdf-autotable")).default;
      const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
      const exportCols = columns.filter(
        (c) => !c.hideInExport && c.key !== "file_url" && c.key !== "signature_url"
      );

      doc.setFillColor(15, 28, 46);
      doc.rect(0, 0, doc.internal.pageSize.getWidth(), 54, "F");
      doc.setTextColor(255, 255, 255);
      doc.setFontSize(13);
      doc.setFont("helvetica", "bold");
      doc.text(`PT AUFA JAYA INDONESIA - ${title.toUpperCase()}`, 28, 26);
      doc.setFontSize(9);
      doc.setFont("helvetica", "normal");
      const periodSuffix = formatPeriodSuffix(yearFilter, monthFilter);
      doc.text(
        `Total Data: ${filtered.length} | Periode: ${periodSuffix} | Dicetak: ${new Date().toLocaleDateString("id-ID")}`,
        28,
        42
      );

      const head = [["No", ...exportCols.map((c) => c.label)]];
      const body = filtered.map((row, idx) => [
        String(idx + 1),
        ...exportCols.map((c) => {
          const val = c.csvValue ? c.csvValue(row) : row[c.key];
          return val == null || val === "" ? "-" : String(val);
        }),
      ]);

      autoTable(doc, {
        startY: 66,
        head,
        body,
        theme: "grid",
        styles: { fontSize: 7.5, cellPadding: 4, textColor: [15, 28, 46] },
        headStyles: { fillColor: [15, 28, 46], textColor: [255, 255, 255], fontStyle: "bold" },
        alternateRowStyles: { fillColor: [248, 250, 252] },
        margin: { left: 24, right: 24 },
      });

      doc.save(`${csvFilename}-${periodSuffix}.pdf`);
    } catch {
      setErrorMsg("Gagal mengekspor data ke PDF.");
    }
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#0B1F3A]">{title}</h1>
          <p className="text-sm text-slate-600">{subtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {enableExcelExport && (
            <button
              type="button"
              onClick={handleExportExcel}
              disabled={filtered.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" /> Export Excel (.xlsx)
            </button>
          )}
          {enablePdfExport && (
            <button
              type="button"
              onClick={handleExportPdf}
              disabled={filtered.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-700 text-white text-xs font-semibold hover:bg-rose-800 disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
            >
              <FileText className="w-3.5 h-3.5" aria-hidden="true" /> Export PDF
            </button>
          )}
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-[#0B1F3A] hover:bg-slate-50 disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" /> Export CSV
          </button>
          {canWrite && (
            <button
              type="button"
              onClick={() => setImportOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-emerald-300 bg-emerald-50 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" aria-hidden="true" /> Import Excel/CSV
            </button>
          )}
          {canWrite && (
            <button
              type="button"
              onClick={() => {
                if (showForm && !editingId) {
                  setShowForm(false);
                } else {
                  setEditingId(null);
                  setForm(buildEmptyForm(branches, isTechnicianLocked ? viewerName : undefined));
                  setShowForm(true);
                }
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#122C52] cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              {showForm && !editingId ? "Tutup Form" : "Tambah Data"}
            </button>
          )}
        </div>
      </div>

      {/* Peringatan Wilayah Cabang Belum Diatur */}
      {hasNoAssignedBranch && (
        <div
          role="alert"
          className="rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3.5 text-xs font-semibold text-amber-900 flex items-start gap-2.5"
        >
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            Wilayah cabang akun Anda belum diatur. Hubungi Manager Teknisi untuk mengatur cabang di menu Users &amp; Akses.
          </span>
        </div>
      )}

      {/* Summary Cards */}
      {summaryCards.length > 0 && (
        <div
          className={
            summaryCards.length === 6
              ? "grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3"
              : summaryCards.length === 5
                ? "grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3"
                : summaryCards.length === 3 && enableWithdrawalCategoryFilter
                  ? "grid grid-cols-1 sm:grid-cols-3 gap-3"
                  : "grid grid-cols-2 lg:grid-cols-4 gap-3"
          }
        >
          {summaryCards.map((card) => {
            const isStatusClickable = enableStatusFilterAndSort && card.statusFilterValue !== undefined;
            const isPositionCardClickable = enablePositionFilter && card.filterKey !== undefined;
            const isWithdrawalCardClickable = enableWithdrawalCategoryFilter && card.filterKey !== undefined;
            const isClickable = isStatusClickable || isPositionCardClickable || isWithdrawalCardClickable;

            const isSelected = isStatusClickable
              ? statusFilter === card.statusFilterValue
              : isPositionCardClickable
                ? card.filterKey === "all"
                  ? positionFilter === "ALL" && employmentFilter === "ALL"
                  : card.filterKey === "posisi"
                    ? positionFilter === card.filterValue
                    : card.filterKey === "employment_status"
                      ? employmentFilter === card.filterValue
                      : false
                : isWithdrawalCardClickable
                  ? card.filterKey === "all"
                    ? withdrawalCategoryFilter === "ALL"
                    : card.filterKey === "kategori_tarik"
                      ? withdrawalCategoryFilter === card.filterValue
                      : false
                  : false;

            const handleCardClick = () => {
              if (isStatusClickable) {
                setStatusFilter(card.statusFilterValue!);
                return;
              }
              if (isPositionCardClickable) {
                if (card.filterKey === "all") {
                  setPositionFilter("ALL");
                  setEmploymentFilter("ALL");
                } else if (card.filterKey === "posisi") {
                  const next = positionFilter === card.filterValue ? "ALL" : (card.filterValue || "ALL");
                  setPositionFilter(next);
                  setEmploymentFilter("ALL");
                } else if (card.filterKey === "employment_status") {
                  const next = employmentFilter === card.filterValue ? "ALL" : (card.filterValue || "ALL");
                  setEmploymentFilter(next);
                  setPositionFilter("ALL");
                }
                return;
              }
              if (isWithdrawalCardClickable) {
                if (card.filterKey === "all") {
                  setWithdrawalCategoryFilter("ALL");
                } else if (card.filterKey === "kategori_tarik") {
                  const next = withdrawalCategoryFilter === card.filterValue ? "ALL" : (card.filterValue || "ALL");
                  setWithdrawalCategoryFilter(next);
                }
              }
            };

            if (isClickable) {
              return (
                <button
                  key={card.label}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={handleCardClick}
                  className={`text-left bg-white rounded-2xl border p-4 transition hover:bg-slate-50 hover:border-[#00A8E8]/60 focus:outline-none focus:ring-2 focus:ring-[#00A8E8] cursor-pointer ${
                    CARD_ACCENT[card.accent || "navy"]
                  } ${isSelected ? "ring-2 ring-[#00A8E8] border-[#00A8E8] bg-sky-50/30" : ""}`}
                >
                  <div className="text-xs font-semibold opacity-80">{card.label}</div>
                  <div className="text-xl font-extrabold mt-0.5 tabular-nums">{card.value}</div>
                </button>
              );
            }
            return (
              <div
                key={card.label}
                className={`bg-white rounded-2xl border p-4 ${CARD_ACCENT[card.accent || "navy"]}`}
              >
                <div className="text-xs font-semibold opacity-80">{card.label}</div>
                <div className="text-xl font-extrabold mt-0.5">{card.value}</div>
              </div>
            );
          })}
        </div>
      )}

      {/* Feedback Banner */}
      {(statusMsg || errorMsg) && (
        <div className="space-y-2">
          {statusMsg && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-900 flex items-center justify-between gap-2">
              <span>{statusMsg}</span>
              <button type="button" onClick={() => setStatusMsg("")} aria-label="Tutup notifikasi" className="p-1 cursor-pointer">
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          )}
          {errorMsg && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-800 flex items-center justify-between gap-2">
              <span>{errorMsg}</span>
              <button type="button" onClick={() => setErrorMsg("")} aria-label="Tutup error" className="p-1 cursor-pointer">
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* Form Tambah / Edit */}
      {showForm && canWrite && (
        <form onSubmit={handleSubmit} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#0B1F3A]">
              {editingId ? "Edit Data" : "Tambah Data Baru"}
            </h2>
            <button
              type="button"
              onClick={() => {
                setShowForm(false);
                setEditingId(null);
              }}
              aria-label="Tutup form"
              className="p-1 rounded-lg hover:bg-slate-100 cursor-pointer"
            >
              <X className="w-4 h-4 text-slate-600" aria-hidden="true" />
            </button>
          </div>

          {enableRentalMachinePicker && (
            <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-3.5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label htmlFor="tech-rental-search" className="text-[11px] font-bold text-[#0B1F3A]">
                  Pilih Unit dari Data Mesin Sewa (Opsional, Auto-Fill)
                </label>
                <span className="text-[11px] text-slate-500">
                  {rentalMachines.length.toLocaleString("id-ID")} unit tersedia
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  id="tech-rental-search"
                  type="text"
                  value={rentalSearch}
                  onChange={(e) => setRentalSearch(e.target.value)}
                  placeholder="Cari SN, Klien / PT, Tipe Mesin, Cabang..."
                  className="w-full px-3 py-2 rounded-xl border border-indigo-200 text-xs bg-white"
                />
                <select
                  aria-label="Pilih unit mesin sewa"
                  value={selectedRentalId}
                  onChange={(e) => {
                    const mid = e.target.value;
                    setSelectedRentalId(mid);
                    const picked = rentalMachines.find((m) => m.id === mid);
                    if (!picked) return;
                    const fieldKeys = new Set(fields.map((f) => f.key));
                    setForm((prev) => ({
                      ...prev,
                      ...(fieldKeys.has("sn") ? { sn: picked.sn } : {}),
                      ...(fieldKeys.has("machine_type") ? { machine_type: picked.machine_type } : {}),
                      ...(fieldKeys.has("branch_name") ? { branch_name: picked.branch_name } : {}),
                      ...(fieldKeys.has("client_name") ? { client_name: picked.client_pt } : {}),
                      ...(fieldKeys.has("client_pt") ? { client_pt: picked.client_pt } : {}),
                      ...(fieldKeys.has("address") && picked.address ? { address: picked.address } : {}),
                    }));
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-indigo-200 text-xs bg-white cursor-pointer"
                >
                  <option value="">-- Pilih Unit Mesin Sewa (atau isi manual) --</option>
                  {rentalMachines
                    .filter((m) => {
                      const q = rentalSearch.trim().toLowerCase();
                      if (!q) return true;
                      return `${m.sn} ${m.client_pt} ${m.machine_type} ${m.branch_name}`.toLowerCase().includes(q);
                    })
                    .slice(0, 60)
                    .map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.sn} | {m.client_pt} ({m.machine_type} - {m.branch_name})
                      </option>
                    ))}
                </select>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {fields
              .filter((f) => {
                if (!counterPanelConfig) return true;
                const skip = new Set([
                  counterPanelConfig.bwStartKey,
                  counterPanelConfig.bwEndKey,
                  counterPanelConfig.colorStartKey || "counter_color_awal",
                  counterPanelConfig.colorEndKey || "counter_color_akhir",
                ]);
                return !skip.has(f.key);
              })
              .map((f) => {
              const spanClass =
                f.colSpan === 3
                  ? "sm:col-span-2 lg:col-span-3"
                  : f.colSpan === 2
                    ? "sm:col-span-2"
                    : "";
              const id = `tech-field-${f.key}`;
              return (
                <div key={f.key} className={spanClass}>
                  {f.type !== "checkbox" && (
                    <label htmlFor={id} className="block text-[11px] font-semibold text-slate-600 mb-1">
                      {f.label} {f.required && <span className="text-rose-600">*</span>}
                    </label>
                  )}

                  {f.type === "computed" ? (
                    f.renderComputed ? f.renderComputed(form) : null
                  ) : f.type === "textarea" ? (
                    <textarea
                      id={id}
                      rows={2}
                      required={f.required}
                      placeholder={f.placeholder}
                      value={String(form[f.key] ?? "")}
                      onChange={(e) => setForm({ ...form, [f.key]: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border text-xs bg-white"
                    />
                  ) : f.type === "select" ? (
                    f.key === "status" && isTechnicianLocked ? (
                      <div>
                        <input
                          id={id}
                          type="text"
                          readOnly
                          value={String(form[f.key] ?? "Pending")}
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs bg-slate-100 text-slate-600 font-semibold cursor-not-allowed"
                        />
                        <p className="mt-1 text-[10px] text-slate-500">Status persetujuan diatur oleh Manager.</p>
                      </div>
                    ) : (
                      <select
                        id={id}
                        required={f.required}
                        value={String(form[f.key] ?? "")}
                        onChange={(e) => setForm({ ...form, [f.key]: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border text-xs bg-white cursor-pointer"
                      >
                        {(f.options || []).map((opt) => (
                          <option key={opt.value} value={opt.value}>{opt.label}</option>
                        ))}
                      </select>
                    )
                  ) : f.type === "branch_name" ? (
                    <select
                      id={id}
                      required={f.required}
                      value={String(form[f.key] ?? "")}
                      onChange={(e) => setForm({ ...form, [f.key]: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border text-xs bg-white cursor-pointer"
                    >
                      <option value="">Pilih Cabang</option>
                      {branches.map((b) => (
                        <option key={b.id} value={b.name}>{b.name} ({b.code})</option>
                      ))}
                    </select>
                  ) : f.type === "technician_picker" ? (
                    (() => {
                      const currentVal = String(form[f.key] ?? "");
                      const selectedBranchLower = String(form.branch_name ?? "").trim().toLowerCase();
                      const q = techPickerSearch.trim().toLowerCase();
                      const sortedTechs = [...masterTechnicians]
                        .filter((t) => {
                          if (!q) return true;
                          const bName = String(t.branch?.name || "").toLowerCase();
                          return t.name.toLowerCase().includes(q) || bName.includes(q);
                        })
                        .sort((a, b) => {
                          const aMatch =
                            selectedBranchLower &&
                            String(a.branch?.name || "").trim().toLowerCase() === selectedBranchLower
                              ? 1
                              : 0;
                          const bMatch =
                            selectedBranchLower &&
                            String(b.branch?.name || "").trim().toLowerCase() === selectedBranchLower
                              ? 1
                              : 0;
                          if (bMatch !== aMatch) return bMatch - aMatch;
                          return a.name.localeCompare(b.name, "id");
                        });
                      const isOpen = techPickerOpenKey === f.key;
                      return (
                        <div className="relative">
                          <div className="relative flex items-center">
                            <input
                              id={id}
                              type="text"
                              required={f.required}
                              placeholder={f.placeholder || "Cari & pilih teknisi..."}
                              value={isOpen ? techPickerSearch : currentVal}
                              onFocus={() => {
                                setTechPickerOpenKey(f.key);
                                setTechPickerSearch(currentVal);
                              }}
                              onChange={(e) => {
                                const v = e.target.value;
                                setTechPickerOpenKey(f.key);
                                setTechPickerSearch(v);
                                setForm((prev) => ({
                                  ...prev,
                                  [f.key]: v,
                                  teknisi_id: "",
                                }));
                              }}
                              className="w-full px-3 py-2 pr-7 rounded-xl border text-xs bg-white"
                            />
                            {currentVal && (
                              <button
                                type="button"
                                aria-label="Kosongkan teknisi"
                                onClick={() => {
                                  setForm((prev) => ({ ...prev, [f.key]: "", teknisi_id: "" }));
                                  setTechPickerSearch("");
                                  setTechPickerOpenKey(null);
                                }}
                                className="absolute right-2 p-0.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                              >
                                <X className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            )}
                          </div>
                          {isOpen && (
                            <div className="absolute left-0 right-0 mt-1 z-30 rounded-xl border border-slate-200 bg-white shadow-xl max-h-52 overflow-y-auto divide-y divide-slate-100">
                              <div className="px-2.5 py-1.5 bg-slate-50 flex items-center justify-between text-[10px] text-slate-500 font-semibold sticky top-0">
                                <span>
                                  {selectedBranchLower
                                    ? `Prioritas Cabang ${String(form.branch_name)}`
                                    : "Daftar Teknisi Aktif"}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => setTechPickerOpenKey(null)}
                                  className="text-slate-500 hover:text-[#0F1C2E] cursor-pointer"
                                >
                                  Tutup
                                </button>
                              </div>
                              {sortedTechs.length === 0 ? (
                                <div className="px-3 py-2.5 text-[11px] text-slate-400">
                                  Tidak ada teknisi cocok. Anda tetap bisa mengetik nama manual.
                                </div>
                              ) : (
                                sortedTechs.map((t) => {
                                  const bName = t.branch?.name || "Pusat";
                                  const isSameBranch =
                                    selectedBranchLower &&
                                    bName.trim().toLowerCase() === selectedBranchLower;
                                  return (
                                    <button
                                      key={t.id}
                                      type="button"
                                      onMouseDown={(e) => {
                                        e.preventDefault();
                                        setForm((prev) => ({
                                          ...prev,
                                          [f.key]: t.name,
                                          teknisi_id: t.id,
                                        }));
                                        setTechPickerSearch(t.name);
                                        setTechPickerOpenKey(null);
                                      }}
                                      className="w-full px-3 py-2 text-left text-xs hover:bg-sky-50 flex items-center justify-between gap-2 cursor-pointer"
                                    >
                                      <span className="font-semibold text-[#0F1C2E] truncate">
                                        {t.name}
                                      </span>
                                      <span
                                        className={`px-1.5 py-0.5 rounded text-[10px] font-semibold shrink-0 ${
                                          isSameBranch
                                            ? "bg-sky-100 text-sky-800"
                                            : "bg-slate-100 text-slate-600"
                                        }`}
                                      >
                                        {bName}
                                      </span>
                                    </button>
                                  );
                                })
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })()
                  ) : f.type === "branch_id" ? (
                    <select
                      id={id}
                      required={f.required}
                      value={String(form[f.key] ?? "")}
                      onChange={(e) => setForm({ ...form, [f.key]: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border text-xs bg-white cursor-pointer"
                    >
                      <option value="">Pilih Cabang</option>
                      {branches.map((b) => (
                        <option key={b.id} value={b.id}>{b.name} ({b.code})</option>
                      ))}
                    </select>
                  ) : f.type === "checkbox" ? (
                    <label htmlFor={id} className="flex items-center gap-2 pt-5 text-xs font-semibold text-[#0B1F3A] cursor-pointer">
                      <input
                        id={id}
                        type="checkbox"
                        checked={Boolean(form[f.key])}
                        onChange={(e) => setForm({ ...form, [f.key]: e.target.checked })}
                        className="w-4 h-4 rounded cursor-pointer"
                      />
                      <span>{f.label}</span>
                    </label>
                  ) : f.type === "file" ? (
                    <div className="flex items-center gap-2">
                      <input
                        id={id}
                        type="file"
                        accept="image/jpeg,image/png,image/webp,.pdf"
                        onChange={(e) => handleFileUpload(f.key, e)}
                        className="text-xs w-full"
                      />
                      {uploadingKey === f.key && <span className="text-[11px] text-sky-700 shrink-0">Upload...</span>}
                      {Boolean(form[f.key]) && (
                        <button
                          type="button"
                          onClick={() => setPreviewUrl(String(form[f.key]))}
                          className="text-[11px] font-semibold text-emerald-700 underline shrink-0 cursor-pointer"
                        >
                          Lihat
                        </button>
                      )}
                    </div>
                  ) : f.key === "technician_name" && isTechnicianLocked ? (
                    <div>
                      <input
                        id={id}
                        type="text"
                        required={f.required}
                        readOnly
                        value={viewerName || String(form[f.key] ?? "")}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs bg-slate-100 text-slate-700 font-semibold cursor-not-allowed"
                      />
                      <p className="mt-1 text-[10px] text-slate-500">Terkunci otomatis sesuai akun Anda.</p>
                    </div>
                  ) : f.key === "qty" && f.type === "number" ? (
                    <div className="flex items-center rounded-xl border border-slate-200 bg-white overflow-hidden focus-within:ring-2 focus-within:ring-[#0B1F3A]/20 focus-within:border-[#0B1F3A]">
                      <button
                        type="button"
                        aria-label="Kurangi Qty"
                        onClick={() => {
                          const cur = parseInt(String(form[f.key] ?? ""), 10) || 1;
                          setForm((prev) => ({ ...prev, [f.key]: String(Math.max(1, cur - 1)) }));
                        }}
                        className="w-9 h-[34px] shrink-0 flex items-center justify-center bg-slate-50 hover:bg-slate-100 active:bg-slate-200 text-slate-700 font-bold text-sm border-r border-slate-200 cursor-pointer select-none"
                      >
                        −
                      </button>
                      <input
                        id={id}
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        placeholder="1"
                        value={String(form[f.key] ?? "")}
                        onChange={(e) => {
                          const v = e.target.value;
                          if (/^\d*$/.test(v)) {
                            setForm({ ...form, [f.key]: v });
                          }
                        }}
                        onBlur={() => {
                          const normalized = Math.max(1, parseInt(String(form[f.key] ?? ""), 10) || 1);
                          setForm((prev) => ({ ...prev, [f.key]: String(normalized) }));
                        }}
                        className="w-full min-w-0 px-2 py-2 text-center text-xs font-semibold tabular-nums bg-white outline-none"
                      />
                      <button
                        type="button"
                        aria-label="Tambah Qty"
                        onClick={() => {
                          const cur = parseInt(String(form[f.key] ?? ""), 10) || 0;
                          setForm((prev) => ({ ...prev, [f.key]: String(Math.max(1, cur + 1)) }));
                        }}
                        className="w-9 h-[34px] shrink-0 flex items-center justify-center bg-slate-50 hover:bg-slate-100 active:bg-slate-200 text-slate-700 font-bold text-sm border-l border-slate-200 cursor-pointer select-none"
                      >
                        +
                      </button>
                    </div>
                  ) : (
                    <div>
                      <input
                        id={id}
                        type={f.type}
                        step={f.step}
                        required={f.required}
                        placeholder={f.placeholder}
                        value={String(form[f.key] ?? "")}
                        onChange={(e) => setForm({ ...form, [f.key]: e.target.value })}
                        className={`w-full px-3 py-2 rounded-xl border text-xs bg-white ${
                          isRentalMachines && f.key === "sn" && duplicateSn
                            ? "border-rose-500 ring-1 ring-rose-500/30 bg-rose-50/30"
                            : isRentalMachines && f.key === "no_bukti" && duplicateNoBukti.length > 0
                              ? "border-amber-400 bg-amber-50/30"
                              : ""
                        }`}
                      />
                      {isRentalMachines && f.key === "sn" && duplicateSn && (
                        <p className="mt-1.5 text-[11px] font-semibold text-rose-600 flex items-start gap-1">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                          <span>
                            SN ini sudah terdaftar pada {duplicateSn.client_pt} - Cabang {duplicateSn.branch_name}
                          </span>
                        </p>
                      )}
                      {isRentalMachines && f.key === "no_bukti" && duplicateNoBukti.length > 0 && (
                        <div className="mt-1.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-800 px-2.5 py-2 text-[11px] leading-snug flex items-start gap-1.5">
                          <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" aria-hidden="true" />
                          <span>
                            Perhatian: No. Bukti <strong>{String(form.no_bukti ?? "").trim()}</strong> sudah dipakai pada{" "}
                            <strong>{totalNoBuktiMatches || duplicateNoBukti.length}</strong> unit (contoh:{" "}
                            {duplicateNoBukti[0].client_pt} - SN {duplicateNoBukti[0].sn}, Cabang{" "}
                            {duplicateNoBukti[0].branch_name}). Pastikan ini memang 1 invoice untuk beberapa unit.
                          </span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {counterPanelConfig && (
            <CounterBwColorPanel
              idPrefix={`tech-${moduleSlug}`}
              bwStart={form[counterPanelConfig.bwStartKey] as string | number | null}
              bwEnd={form[counterPanelConfig.bwEndKey] as string | number | null}
              colorStart={
                form[counterPanelConfig.colorStartKey || "counter_color_awal"] as
                  | string
                  | number
                  | null
              }
              colorEnd={
                form[counterPanelConfig.colorEndKey || "counter_color_akhir"] as
                  | string
                  | number
                  | null
              }
              onChangeBwStart={(v) =>
                setForm((prev) => ({ ...prev, [counterPanelConfig.bwStartKey]: v }))
              }
              onChangeBwEnd={(v) =>
                setForm((prev) => ({ ...prev, [counterPanelConfig.bwEndKey]: v }))
              }
              onChangeColorStart={(v) =>
                setForm((prev) => ({
                  ...prev,
                  [counterPanelConfig.colorStartKey || "counter_color_awal"]: v,
                }))
              }
              onChangeColorEnd={(v) =>
                setForm((prev) => ({
                  ...prev,
                  [counterPanelConfig.colorEndKey || "counter_color_akhir"]: v,
                }))
              }
            />
          )}

          {renderFormExtra && renderFormExtra(form)}

          {enableAutoDeleteRental && !editingId && (
            <div className="rounded-xl border border-rose-200 bg-rose-50/60 p-3.5">
              <label className="flex items-start gap-2.5 text-xs font-semibold text-[#0B1F3A] cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoDeleteRental}
                  onChange={(e) => setAutoDeleteRental(e.target.checked)}
                  className="mt-0.5 w-4 h-4 accent-rose-600 cursor-pointer"
                />
                <span>
                  Otomatis hapus unit ini dari Data Mesin Sewa saat disimpan
                  <span className="block text-[11px] font-normal text-slate-600">
                    Unit akan dihapus dari daftar Mesin Sewa aktif (histori Service Call, Laporan Service, PM &amp; Pergantian Part tetap aman).
                  </span>
                </span>
              </label>
            </div>
          )}

          {enableUserAssignment && (
            <div className="rounded-xl border border-sky-200 bg-sky-50/60 p-3.5 grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
              <div>
                <label htmlFor="tech-assign-user" className="block text-[11px] font-bold text-[#0B1F3A] mb-1">
                  Assign ke Akun (Teknisi / Kepala Teknisi)
                </label>
                <select
                  id="tech-assign-user"
                  value={String(form.assigned_user_id ?? "")}
                  onChange={(e) => {
                    const uid = e.target.value;
                    const picked = assignableUsers.find((u) => u.id === uid);
                    setForm((prev) => ({
                      ...prev,
                      assigned_user_id: uid,
                      notify_assigned_user: uid ? true : prev.notify_assigned_user,
                      ...(picked ? { technician_name: picked.full_name } : {}),
                      ...(picked?.phone && !prev.technician_wa ? { technician_wa: picked.phone } : {}),
                    }));
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-sky-200 text-xs bg-white cursor-pointer"
                >
                  <option value="">-- Tidak ditugaskan ke akun spesifik --</option>
                  {sortedAssignableUsers.map((u) => {
                    const bNames = (u.branches || (u.branch ? [u.branch] : [])).map((b) => b.name).join(", ");
                    const roleLabel = u.role === "KEPALA_TEKNISI" ? "Kepala Teknisi" : "Teknisi";
                    return (
                      <option key={u.id} value={u.id}>
                        {u.full_name} ({roleLabel}{bNames ? ` - ${bNames}` : ""})
                      </option>
                    );
                  })}
                </select>
              </div>
              <label className="flex items-start gap-2.5 pt-1 sm:pt-4 text-xs font-semibold text-[#0B1F3A] cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(form.notify_assigned_user ?? true)}
                  onChange={(e) => setForm((prev) => ({ ...prev, notify_assigned_user: e.target.checked }))}
                  className="mt-0.5 w-4 h-4 accent-sky-600 cursor-pointer"
                />
                <span>
                  Kirim Pemberitahuan ke Akun yang Dipilih
                  <span className="block text-[11px] font-normal text-slate-500">
                    Notifikasi real-time langsung muncul di lonceng header akun tujuan.
                  </span>
                </span>
              </label>
            </div>
          )}

          {enableSpareParts && (
            <div className="rounded-xl border border-teal-200 bg-teal-50/40 p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-bold text-[#0B1F3A]">Pergantian Spare Part (Opsional)</h3>
                  <p className="text-[11px] text-slate-600">
                    Catat spare part yang diganti pada kunjungan ini agar otomatis masuk ke rekap &amp; Dashboard Manager.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSpareParts((prev) => [...prev, { part_name: "", qty: "1", notes: "" }])}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-teal-700 text-white text-[11px] font-semibold hover:bg-teal-800 cursor-pointer"
                >
                  <Plus className="w-3 h-3" aria-hidden="true" /> Tambah Item Part
                </button>
              </div>

              {spareParts.length > 0 && (
                <div className="space-y-2">
                  {spareParts.map((sp, idx) => (
                    <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end bg-white p-2.5 rounded-xl border border-teal-200/80">
                      <div className="sm:col-span-4">
                        <label htmlFor={`sp-name-${idx}`} className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Nama Spare Part
                        </label>
                        <input
                          id={`sp-name-${idx}`}
                          type="text"
                          required
                          placeholder="Contoh: Drum Unit, Fixing Film"
                          value={sp.part_name}
                          onChange={(e) =>
                            setSpareParts((prev) =>
                              prev.map((row, i) => (i === idx ? { ...row, part_name: e.target.value } : row))
                            )
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg border text-xs bg-white"
                        />
                      </div>
                      <div className="sm:col-span-3">
                        <label htmlFor={`sp-qty-${idx}`} className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Qty
                        </label>
                        <div className="flex items-center rounded-lg border border-slate-200 bg-white overflow-hidden focus-within:ring-2 focus-within:ring-teal-600/20 focus-within:border-teal-600">
                          <button
                            type="button"
                            aria-label="Kurangi Qty spare part"
                            onClick={() =>
                              setSpareParts((prev) =>
                                prev.map((row, i) => {
                                  if (i !== idx) return row;
                                  const cur = parseInt(row.qty, 10) || 1;
                                  return { ...row, qty: String(Math.max(1, cur - 1)) };
                                })
                              )
                            }
                            className="w-9 h-[30px] sm:w-8 shrink-0 flex items-center justify-center bg-slate-50 hover:bg-slate-100 active:bg-slate-200 text-slate-700 font-bold text-sm border-r border-slate-200 cursor-pointer select-none"
                          >
                            −
                          </button>
                          <input
                            id={`sp-qty-${idx}`}
                            type="text"
                            inputMode="numeric"
                            pattern="[0-9]*"
                            placeholder="1"
                            value={sp.qty}
                            onChange={(e) => {
                              const v = e.target.value;
                              if (/^\d*$/.test(v)) {
                                setSpareParts((prev) =>
                                  prev.map((row, i) => (i === idx ? { ...row, qty: v } : row))
                                );
                              }
                            }}
                            onBlur={() =>
                              setSpareParts((prev) =>
                                prev.map((row, i) => {
                                  if (i !== idx) return row;
                                  const normalized = Math.max(1, parseInt(row.qty, 10) || 1);
                                  return { ...row, qty: String(normalized) };
                                })
                              )
                            }
                            className="w-full min-w-0 px-2 py-1.5 text-center text-xs font-semibold tabular-nums bg-white outline-none"
                          />
                          <button
                            type="button"
                            aria-label="Tambah Qty spare part"
                            onClick={() =>
                              setSpareParts((prev) =>
                                prev.map((row, i) => {
                                  if (i !== idx) return row;
                                  const cur = parseInt(row.qty, 10) || 0;
                                  return { ...row, qty: String(Math.max(1, cur + 1)) };
                                })
                              )
                            }
                            className="w-9 h-[30px] sm:w-8 shrink-0 flex items-center justify-center bg-slate-50 hover:bg-slate-100 active:bg-slate-200 text-slate-700 font-bold text-sm border-l border-slate-200 cursor-pointer select-none"
                          >
                            +
                          </button>
                        </div>
                      </div>
                      <div className="sm:col-span-4">
                        <label htmlFor={`sp-notes-${idx}`} className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Catatan (Opsional)
                        </label>
                        <input
                          id={`sp-notes-${idx}`}
                          type="text"
                          placeholder="Keterangan kerusakan / part"
                          value={sp.notes}
                          onChange={(e) =>
                            setSpareParts((prev) =>
                              prev.map((row, i) => (i === idx ? { ...row, notes: e.target.value } : row))
                            )
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg border text-xs bg-white"
                        />
                      </div>
                      <div className="sm:col-span-1 flex justify-end">
                        <button
                          type="button"
                          aria-label="Hapus item spare part"
                          onClick={() => setSpareParts((prev) => prev.filter((_, i) => i !== idx))}
                          className="p-1.5 rounded-lg bg-rose-50 text-rose-700 hover:bg-rose-100 cursor-pointer"
                        >
                          <X className="w-4 h-4" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {hasNoAssignedBranch && hasBranchField && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs font-semibold text-amber-900 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                Wilayah cabang akun Anda belum diatur. Hubungi Manager Teknisi untuk mengatur cabang di menu Users &amp; Akses.
              </span>
            </div>
          )}

          <div className="flex gap-2">
            <button
              type="submit"
              disabled={
                saving ||
                uploadingKey !== null ||
                (hasNoAssignedBranch && hasBranchField) ||
                (isRentalMachines && Boolean(duplicateSn))
              }
              className="px-5 py-2 rounded-xl bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#122C52] disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
            >
              {saving ? "Menyimpan..." : editingId ? "Simpan Perubahan" : "Simpan Data"}
            </button>
            <button
              type="button"
              onClick={() => {
                setShowForm(false);
                setEditingId(null);
              }}
              className="px-4 py-2 rounded-xl border text-xs hover:bg-slate-50 cursor-pointer"
            >
              Batal
            </button>
          </div>
        </form>
      )}

      {/* Filter & Table */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[220px] max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" aria-hidden="true" />
            <input
              type="text"
              aria-label="Cari data"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari data di tabel..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border text-xs bg-white"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {moduleDateKeys && (
              <YearMonthFilter
                idPrefix={`period-${moduleSlug}`}
                year={yearFilter}
                month={monthFilter}
                onYearChange={setYearFilter}
                onMonthChange={setMonthFilter}
                extraYears={detectedYears}
              />
            )}
            {branchFilterMode !== "none" && (
              <select
                aria-label="Filter Cabang"
                value={branchFilter}
                onChange={(e) => setBranchFilter(e.target.value)}
                className="px-3 py-2 rounded-xl border text-xs bg-white font-semibold cursor-pointer"
              >
                <option value="ALL">Semua Cabang ({branches.length})</option>
                {branches.map((b) => (
                  <option
                    key={b.id}
                    value={branchFilterMode === "branch_id" ? b.id : b.name}
                  >
                    {b.name} ({b.code})
                  </option>
                ))}
              </select>
            )}
            {enablePositionFilter && (
              <select
                aria-label="Filter Posisi"
                value={positionFilter}
                onChange={(e) => {
                  setPositionFilter(e.target.value);
                  if (e.target.value !== "ALL") setEmploymentFilter("ALL");
                }}
                className="px-3 py-2 rounded-xl border text-xs bg-white font-semibold cursor-pointer"
              >
                <option value="ALL">Semua Posisi</option>
                <option value="Teknisi">Teknisi</option>
                <option value="Kepala Teknisi">Kepala Teknisi</option>
                <option value="Support">Support</option>
                <option value="Invoice">Invoice</option>
              </select>
            )}
            {enableWithdrawalCategoryFilter && (
              <select
                aria-label="Filter Kategori Tarik Mesin"
                value={withdrawalCategoryFilter}
                onChange={(e) => setWithdrawalCategoryFilter(e.target.value)}
                className="px-3 py-2 rounded-xl border text-xs bg-white font-semibold cursor-pointer"
              >
                <option value="ALL">Semua Kategori</option>
                <option value="Project">Project</option>
                <option value="Non-Project">Non-Project</option>
                <option value="UNSET">Belum Diisi</option>
              </select>
            )}
            {enableTechnicianFilter && (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setTechFilterOpen((o) => !o)}
                  className="px-3 py-2 rounded-xl border text-xs bg-white font-semibold cursor-pointer inline-flex items-center gap-1.5 text-[#0F1C2E] hover:bg-slate-50"
                >
                  <span>
                    {technicianFilter === "ALL"
                      ? "Semua Teknisi"
                      : technicianFilter === "UNASSIGNED"
                        ? "Belum Diisi (-)"
                        : technicianFilter}
                  </span>
                  {technicianFilter !== "ALL" && (
                    <span
                      onClick={(e) => {
                        e.stopPropagation();
                        setTechnicianFilter("ALL");
                        setTechFilterSearch("");
                      }}
                      className="text-slate-400 hover:text-rose-600"
                    >
                      x
                    </span>
                  )}
                </button>
                {techFilterOpen && (
                  <div className="absolute right-0 mt-1 w-64 z-30 rounded-xl border border-slate-200 bg-white shadow-xl overflow-hidden">
                    <div className="p-2 border-b border-slate-100 bg-slate-50">
                      <input
                        type="text"
                        value={techFilterSearch}
                        onChange={(e) => setTechFilterSearch(e.target.value)}
                        placeholder="Cari nama teknisi..."
                        autoFocus
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs bg-white"
                      />
                    </div>
                    <div className="max-h-56 overflow-y-auto divide-y divide-slate-100">
                      <button
                        type="button"
                        onClick={() => {
                          setTechnicianFilter("ALL");
                          setTechFilterOpen(false);
                        }}
                        className={`w-full px-3 py-2 text-left text-xs hover:bg-sky-50 cursor-pointer ${
                          technicianFilter === "ALL" ? "font-bold text-[#00A8E8] bg-sky-50/50" : "text-slate-700"
                        }`}
                      >
                        Semua Teknisi
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setTechnicianFilter("UNASSIGNED");
                          setTechFilterOpen(false);
                        }}
                        className={`w-full px-3 py-2 text-left text-xs hover:bg-sky-50 cursor-pointer ${
                          technicianFilter === "UNASSIGNED"
                            ? "font-bold text-[#00A8E8] bg-sky-50/50"
                            : "text-slate-700"
                        }`}
                      >
                        Belum Diisi (-)
                      </button>
                      {(() => {
                        const nameSet = new Map<string, string>();
                        for (const t of masterTechnicians) {
                          nameSet.set(t.name.trim().toLowerCase(), t.name.trim());
                        }
                        for (const r of rows) {
                          const rn = String(r.teknisi_name ?? "").trim();
                          if (rn && !nameSet.has(rn.toLowerCase())) {
                            nameSet.set(rn.toLowerCase(), rn);
                          }
                        }
                        const q = techFilterSearch.trim().toLowerCase();
                        return Array.from(nameSet.values())
                          .filter((n) => !q || n.toLowerCase().includes(q))
                          .sort((a, b) => a.localeCompare(b, "id"))
                          .map((techName) => (
                            <button
                              key={techName}
                              type="button"
                              onClick={() => {
                                setTechnicianFilter(techName);
                                setTechFilterOpen(false);
                              }}
                              className={`w-full px-3 py-2 text-left text-xs hover:bg-sky-50 cursor-pointer ${
                                technicianFilter === techName
                                  ? "font-bold text-[#00A8E8] bg-sky-50/50"
                                  : "text-[#0F1C2E]"
                              }`}
                            >
                              {techName}
                            </button>
                          ));
                      })()}
                    </div>
                  </div>
                )}
              </div>
            )}
            {enableStatusFilterAndSort && (
              <>
                <select
                  aria-label="Filter Status"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="px-3 py-2 rounded-xl border text-xs bg-white font-semibold cursor-pointer"
                >
                  <option value="ALL">Semua Status</option>
                  <option value="OPEN">Aktif / Antrian</option>
                  <option value="Menunggu antrian">Menunggu antrian</option>
                  <option value="Selesai">Selesai</option>
                  {extraStatusOptions.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Urutkan Status"
                  value={statusSort}
                  onChange={(e) => setStatusSort(e.target.value as "latest" | "open_first" | "done_first")}
                  className="px-3 py-2 rounded-xl border text-xs bg-white font-semibold cursor-pointer"
                >
                  <option value="latest">Urut: Terbaru</option>
                  <option value="open_first">Urut: Antrian / Aktif Dulu</option>
                  <option value="done_first">Urut: Selesai Dulu</option>
                </select>
              </>
            )}
            {enablePagination && (
              <PageSizeSelect
                id={`pagesize-${moduleSlug}`}
                value={pagination.pageSize}
                onChange={pagination.setPageSize}
              />
            )}
            <span className="text-xs text-slate-600 font-semibold">
              {filtered.length.toLocaleString("id-ID")} data
            </span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left whitespace-nowrap">
            <thead className="bg-[#0B1F3A] text-white">
              <tr>
                <th className="p-2.5">No</th>
                {visibleColumns.map((c) => (
                  <th key={c.key} className="p-2.5">
                    {enableStatusFilterAndSort && c.key === "status" ? (
                      <button
                        type="button"
                        onClick={() =>
                          setStatusSort((prev) =>
                            prev === "latest"
                              ? "open_first"
                              : prev === "open_first"
                                ? "done_first"
                                : "latest"
                          )
                        }
                        title="Klik untuk urutkan berdasarkan Status"
                        className="inline-flex items-center gap-1 font-bold text-white hover:text-[#00A8E8] focus:outline-none focus:underline cursor-pointer"
                      >
                        <span>{c.label}</span>
                        {statusSort === "open_first" ? (
                          <ArrowUp className="w-3.5 h-3.5 text-[#00A8E8]" aria-hidden="true" />
                        ) : statusSort === "done_first" ? (
                          <ArrowDown className="w-3.5 h-3.5 text-[#00A8E8]" aria-hidden="true" />
                        ) : (
                          <ArrowUpDown className="w-3.5 h-3.5 opacity-75" aria-hidden="true" />
                        )}
                      </button>
                    ) : (
                      c.label
                    )}
                  </th>
                ))}
                {(canWrite || canManage) && <th className="p-2.5 text-center">Aksi</th>}
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={visibleColumns.length + 2} className="p-6 text-center text-slate-500">
                    Memuat data...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={visibleColumns.length + 2} className="p-6 text-center text-slate-500">
                    Belum ada data yang sesuai filter.
                  </td>
                </tr>
              ) : (
                displayRows.map((row, idx) => (
                  <tr
                    key={String(row.id)}
                    onClick={
                      enableRowDetailModal || renderRowDetailModal
                        ? () => {
                            setConfirmDeleteDetail(false);
                            setCopiedSn(false);
                            setDetailRow(row);
                          }
                        : undefined
                    }
                    className={`border-b align-top transition-colors ${
                      highlightId && String(row.id) === highlightId
                        ? "bg-amber-50 ring-1 ring-inset ring-amber-400"
                        : enableRowDetailModal || renderRowDetailModal
                          ? "cursor-pointer hover:bg-sky-50/70"
                          : "hover:bg-slate-50/70"
                    }`}
                  >
                    <td className="p-2.5">{startIndex + idx + 1}</td>
                    {visibleColumns.map((c) => (
                      <td key={c.key} className={`p-2.5 ${c.className || ""}`}>
                        {c.render ? (
                          c.render(row)
                        ) : c.key === "file_url" || c.key === "signature_url" ? (
                          row[c.key] ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setPreviewUrl(String(row[c.key]));
                              }}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 font-semibold hover:bg-emerald-100 cursor-pointer"
                            >
                              <ImageIcon className="w-3 h-3" aria-hidden="true" /> Lihat
                            </button>
                          ) : (
                            <span className="text-slate-400">-</span>
                          )
                        ) : (
                          String(row[c.key] ?? "-")
                        )}
                      </td>
                    ))}
                    {(canWrite || canManage) && (
                      <td
                        className="p-2.5 text-center"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="flex flex-wrap items-center justify-center gap-1">
                          {renderRowActions && renderRowActions(row, { quickPatch, canManage })}
                          {canWrite && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleEdit(row);
                              }}
                              className="px-2 py-1 rounded bg-sky-50 text-[#0B1F3A] font-semibold hover:bg-sky-100 cursor-pointer"
                            >
                              Edit
                            </button>
                          )}
                          {canManage && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDelete(String(row.id));
                              }}
                              className="px-2 py-1 rounded bg-rose-50 text-rose-800 font-semibold hover:bg-rose-100 cursor-pointer"
                            >
                              Hapus
                            </button>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Bar Pagination */}
        {enablePagination && !loading && (
          <TablePaginationBar
            currentPage={pagination.currentPage}
            totalPages={pagination.totalPages}
            totalItems={pagination.totalItems}
            startIndex={pagination.startIndex}
            endIndex={pagination.endIndex}
            pageSize={pagination.pageSize}
            onPageChange={pagination.setCurrentPage}
            className="px-0 pb-0"
          />
        )}
      </div>

      {/* Modal Import Excel / CSV */}
      <TechImportModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        moduleSlug={moduleSlug}
        title={title}
        fields={fields.filter((f) => f.type !== "computed")}
        branches={branches}
        onImported={(msg) => {
          setStatusMsg(msg);
          loadAll();
        }}
      />

      {/* Modal Konfirmasi Duplikat No. Bukti (Mesin Sewa) */}
      {isRentalMachines && noBuktiConfirmOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setNoBuktiConfirmOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Konfirmasi No. Bukti Sudah Terdaftar"
        >
          <div
            className="bg-white rounded-2xl max-w-xl w-full shadow-2xl border border-amber-200 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-[#0F1C2E] text-white px-5 py-4 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0" aria-hidden="true" />
                <h3 className="text-sm font-bold">No. Bukti / Invoice Sudah Terdaftar</h3>
              </div>
              <button
                type="button"
                onClick={() => setNoBuktiConfirmOpen(false)}
                className="p-1 rounded-lg hover:bg-white/10 text-slate-300 cursor-pointer"
                aria-label="Tutup modal konfirmasi"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <p className="text-xs text-slate-700 leading-relaxed">
                No. Bukti <strong className="text-[#0F1C2E]">{String(form.no_bukti ?? "").trim()}</strong> sudah digunakan pada{" "}
                <strong>{noBuktiConfirmTotal}</strong> unit mesin sewa berikut. Pastikan Anda memang ingin mendaftarkan unit tambahan dalam invoice / kontrak yang sama:
              </p>

              <div className="rounded-xl border border-slate-200 overflow-hidden">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-100 text-[#0F1C2E] font-semibold">
                    <tr>
                      <th className="px-3 py-2">Nama PT / Klien</th>
                      <th className="px-3 py-2">Tipe Mesin</th>
                      <th className="px-3 py-2">SN</th>
                      <th className="px-3 py-2">Cabang</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {noBuktiConfirmMatches.map((m) => (
                      <tr key={m.id} className="bg-white">
                        <td className="px-3 py-2 font-medium text-[#0F1C2E]">{m.client_pt}</td>
                        <td className="px-3 py-2 text-slate-700">{m.machine_type}</td>
                        <td className="px-3 py-2 font-mono font-semibold text-[#0F1C2E]">{m.sn}</td>
                        <td className="px-3 py-2 text-slate-600">{m.branch_name}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {noBuktiConfirmTotal > noBuktiConfirmMatches.length && (
                  <div className="px-3 py-1.5 bg-slate-50 text-[11px] text-slate-500 border-t border-slate-100">
                    Menampilkan {noBuktiConfirmMatches.length} dari {noBuktiConfirmTotal} unit yang memakai No. Bukti ini.
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setNoBuktiConfirmOpen(false);
                    setTimeout(() => {
                      const el = document.getElementById(`tech-${moduleSlug}-no_bukti`);
                      if (el) el.focus();
                    }, 50);
                  }}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Batal / Perbaiki No. Bukti
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => {
                    setNoBuktiConfirmOpen(false);
                    void submitForm(true);
                  }}
                  className="px-4 py-2 rounded-xl bg-[#0F1C2E] text-white text-xs font-semibold hover:bg-[#1a2d47] disabled:opacity-50 cursor-pointer"
                >
                  Ya, Tetap Simpan (Multi-Unit)
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Custom Row Detail Modal (mis. Service Call 2-Tab Detail & Histori Klien) */}
      {renderRowDetailModal &&
        detailRow &&
        renderRowDetailModal({
          row: detailRow,
          allRows: rows,
          hasPeriodFilter: Boolean(yearFilter || monthFilter),
          canEdit: canWrite,
          canDelete: canManage,
          onClose: () => setDetailRow(null),
          onSelectRow: (nextRow) => setDetailRow(nextRow),
          onEdit: (target) => handleEdit(target),
          onDelete: handleDeleteDirect,
          onPreviewImage: (url) => setPreviewUrl(url),
        })}

      {/* Modal Detail Mesin Sewa */}
      {enableRowDetailModal && detailRow && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => {
            setConfirmDeleteDetail(false);
            setDetailRow(null);
          }}
          role="dialog"
          aria-modal="true"
          aria-label="Detail Mesin Sewa"
        >
          <div
            className="bg-white rounded-2xl max-w-2xl w-full shadow-2xl border border-slate-200 overflow-hidden max-h-[90vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header Modal */}
            <div className="bg-[#0F1C2E] text-white px-5 py-4 flex items-start justify-between gap-3">
              <div className="space-y-1.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 font-mono text-base font-extrabold tracking-wide text-white">
                    <Printer className="w-4 h-4 text-[#00A8E8] shrink-0" aria-hidden="true" />
                    {String(detailRow.sn || "-")}
                  </span>
                  {Boolean(detailRow.sn) && (
                    <button
                      type="button"
                      onClick={() => handleCopySn(String(detailRow.sn || ""))}
                      title="Salin Serial Number"
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] font-semibold text-sky-200 transition cursor-pointer"
                    >
                      {copiedSn ? (
                        <>
                          <Check className="w-3 h-3 text-emerald-400" aria-hidden="true" />
                          <span className="text-emerald-300">Tersalin</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" aria-hidden="true" />
                          <span>Copy SN</span>
                        </>
                      )}
                    </button>
                  )}
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                      detailRow.category === "Sewa Color"
                        ? "bg-[#00A8E8]/20 text-sky-200 border-[#00A8E8]/50"
                        : "bg-white/15 text-slate-100 border-white/25"
                    }`}
                  >
                    {String(detailRow.category || "Sewa BW")}
                  </span>
                </div>
                <p className="text-xs text-slate-300 font-medium truncate">
                  {String(detailRow.machine_type || "Tipe mesin tidak tercatat")}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setConfirmDeleteDetail(false);
                  setDetailRow(null);
                }}
                aria-label="Tutup detail mesin"
                className="p-1.5 rounded-lg hover:bg-white/10 text-slate-300 hover:text-white cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            {/* Isi Detail */}
            <div className="p-5 space-y-4 overflow-y-auto bg-[#F5F7FA]/60">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="bg-white rounded-xl border border-slate-200 p-3.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 mb-1">
                    <Building2 className="w-3.5 h-3.5 text-[#00A8E8]" aria-hidden="true" />
                    <span>Klien / PT</span>
                  </div>
                  <div className="text-sm font-bold text-[#0F1C2E] break-words">
                    {String(detailRow.client_pt || "-")}
                  </div>
                </div>

                <div className="bg-white rounded-xl border border-slate-200 p-3.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 mb-1">
                    <MapPin className="w-3.5 h-3.5 text-[#00A8E8]" aria-hidden="true" />
                    <span>Cabang</span>
                  </div>
                  <div className="text-sm font-bold text-[#0F1C2E]">
                    {String(detailRow.branch_name || "-")}
                  </div>
                </div>

                <div className="bg-white rounded-xl border border-slate-200 p-3.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 mb-1">
                    <Calendar className="w-3.5 h-3.5 text-[#00A8E8]" aria-hidden="true" />
                    <span>Tanggal Mulai Sewa</span>
                  </div>
                  <div className="text-sm font-semibold text-[#0F1C2E]">
                    {detailRow.start_date ? String(detailRow.start_date) : "-"}
                  </div>
                </div>

                <div className="bg-white rounded-xl border border-slate-200 p-3.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 mb-1">
                    <Hash className="w-3.5 h-3.5 text-[#00A8E8]" aria-hidden="true" />
                    <span>No. Bukti / Invoice</span>
                  </div>
                  <div className="text-sm font-semibold font-mono text-[#0F1C2E] break-all">
                    {detailRow.no_bukti ? String(detailRow.no_bukti) : "-"}
                  </div>
                </div>
              </div>

              <div className="bg-white rounded-xl border border-slate-200 p-3.5">
                <div className="text-[11px] font-semibold text-slate-500 mb-1">Alamat Lengkap Pemasangan</div>
                <div className="text-xs text-slate-700 leading-relaxed whitespace-pre-wrap break-words">
                  {detailRow.address ? String(detailRow.address) : "-"}
                </div>
              </div>

              <div className="bg-white rounded-xl border border-slate-200 p-3.5">
                <div className="text-[11px] font-semibold text-slate-500 mb-1">Keterangan</div>
                <div className="text-xs text-slate-700 leading-relaxed whitespace-pre-wrap break-words">
                  {detailRow.keterangan ? String(detailRow.keterangan) : "-"}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] text-slate-500">
                <span>
                  Terdaftar:{" "}
                  <strong className="text-slate-700">
                    {detailRow.created_at
                      ? new Date(String(detailRow.created_at)).toLocaleString("id-ID", {
                          day: "2-digit",
                          month: "short",
                          year: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                        })
                      : "-"}
                  </strong>
                </span>
                <span className="font-mono text-[10px] text-slate-400">
                  ID: {String(detailRow.id || "-")}
                </span>
              </div>

              {/* Konfirmasi Hapus Inline */}
              {confirmDeleteDetail && canManage && (
                <div className="rounded-xl border border-rose-300 bg-rose-50 p-3.5 space-y-2.5">
                  <div className="flex items-start gap-2 text-xs text-rose-900">
                    <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" aria-hidden="true" />
                    <div>
                      <p className="font-bold">Konfirmasi Hapus Unit Mesin Sewa</p>
                      <p className="mt-0.5 text-rose-800">
                        Yakin ingin menghapus unit SN{" "}
                        <strong className="font-mono">{String(detailRow.sn || "-")}</strong> milik{" "}
                        <strong>{String(detailRow.client_pt || "-")}</strong> (Cabang{" "}
                        {String(detailRow.branch_name || "-")})? Tindakan ini tidak dapat dibatalkan.
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      disabled={deletingDetail}
                      onClick={() => setConfirmDeleteDetail(false)}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      Batal
                    </button>
                    <button
                      type="button"
                      disabled={deletingDetail}
                      onClick={handleConfirmDeleteFromDetail}
                      className="px-3.5 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
                    >
                      {deletingDetail ? "Menghapus..." : "Ya, Hapus Unit"}
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Footer Aksi */}
            <div className="px-5 py-3.5 bg-white border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div>
                {canManage && !confirmDeleteDetail && (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteDetail(true)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-rose-200 bg-rose-50 text-rose-700 text-xs font-semibold hover:bg-rose-100 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" /> Hapus
                  </button>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setConfirmDeleteDetail(false);
                    setDetailRow(null);
                  }}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Tutup
                </button>
                {(isRentalMachines ? isTechLead : canWrite) && (
                  <button
                    type="button"
                    onClick={() => {
                      const target = detailRow;
                      setConfirmDeleteDetail(false);
                      setDetailRow(null);
                      handleEdit(target);
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0F1C2E] text-white text-xs font-semibold hover:bg-[#1a2d47] cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" aria-hidden="true" /> Edit Unit
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Preview File */}
      {previewUrl && (
        <div
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
          onClick={() => setPreviewUrl(null)}
          role="dialog"
          aria-modal="true"
          aria-label="Preview Lampiran"
        >
          <div className="bg-white rounded-2xl max-w-2xl w-full p-4 space-y-3" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b pb-2">
              <span className="font-bold text-sm text-[#0B1F3A]">Preview Lampiran</span>
              <button
                type="button"
                onClick={() => setPreviewUrl(null)}
                aria-label="Tutup preview"
                className="p-1 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            {previewUrl.toLowerCase().endsWith(".pdf") ? (
              <iframe src={previewUrl} className="w-full h-[70vh] rounded-xl border" title="Preview PDF" />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={previewUrl} alt="Lampiran" className="max-h-[70vh] mx-auto rounded-xl object-contain" />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
