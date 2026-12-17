import { createClient } from "@supabase/supabase-js";
import type { TechBranchScope } from "@/lib/tech-branch-scope";

export const VISIT_CODES = ["PM", "CR", "PB", "FU", "LL"] as const;
export type VisitCode = (typeof VISIT_CODES)[number];

export const INDONESIAN_MONTHS = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
] as const;

export interface VisitCellData {
  code: VisitCode;
  source: "PM" | "SERVICE" | "MANUAL";
  hasAuto: boolean;
  notes?: string | null;
}

export interface VisitRecapRow {
  rental_machine_id: string;
  client_pt: string;
  sn: string;
  machine_type: string;
  branch_name: string;
  days: Record<number, VisitCellData>;
  autoDays: Record<number, "PM" | "CR">;
  visitCount: number;
  isUnvisited: boolean;
}

export interface VisitRecapMetrics {
  jumlahPM: number;
  jumlahCR: number;
  jumlahPB: number;
  jumlahFU: number;
  jumlahLL: number;
  totalMesin: number;
  belumDikunjungi: number;
  sudahDikunjungi: number;
  persentaseKunjungan: number;
  persentaseBelumDikunjungi: number;
  persentasePanggilanPerHari: number;
}

export interface VisitRecapDataset {
  branches: string[];
  selectedBranch: string;
  year: number;
  month: number;
  daysInMonth: number;
  workingDays: number;
  rows: VisitRecapRow[];
  metrics: VisitRecapMetrics;
}

export function getMonthName(month: number): string {
  return INDONESIAN_MONTHS[Math.max(0, Math.min(11, month - 1))] || "Januari";
}

export function getDaysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate();
}

export function normalizeSn(sn: unknown): string {
  return String(sn ?? "")
    .trim()
    .toUpperCase()
    .replace(/\s+/g, "");
}

export function isValidVisitCode(v: unknown): v is VisitCode {
  return typeof v === "string" && (VISIT_CODES as readonly string[]).includes(v);
}

export function computeVisitRecapMetrics(
  rows: VisitRecapRow[],
  workingDays: number
): VisitRecapMetrics {
  let jumlahPM = 0;
  let jumlahCR = 0;
  let jumlahPB = 0;
  let jumlahFU = 0;
  let jumlahLL = 0;
  let belumDikunjungi = 0;
  let sudahDikunjungi = 0;

  for (const row of rows) {
    const entries = Object.values(row.days);
    if (entries.length === 0) {
      belumDikunjungi += 1;
    } else {
      sudahDikunjungi += 1;
    }
    for (const cell of entries) {
      if (cell.code === "PM") jumlahPM += 1;
      else if (cell.code === "CR") jumlahCR += 1;
      else if (cell.code === "PB") jumlahPB += 1;
      else if (cell.code === "FU") jumlahFU += 1;
      else if (cell.code === "LL") jumlahLL += 1;
    }
  }

  const totalMesin = rows.length;
  const safeWorkingDays = Math.max(1, workingDays || 27);
  const persentaseKunjungan = totalMesin > 0 ? (sudahDikunjungi / totalMesin) * 100 : 0;
  const persentaseBelumDikunjungi = totalMesin > 0 ? (belumDikunjungi / totalMesin) * 100 : 0;
  const persentasePanggilanPerHari =
    totalMesin > 0 ? (jumlahCR / (totalMesin * safeWorkingDays)) * 100 : 0;

  return {
    jumlahPM,
    jumlahCR,
    jumlahPB,
    jumlahFU,
    jumlahLL,
    totalMesin,
    belumDikunjungi,
    sudahDikunjungi,
    persentaseKunjungan,
    persentaseBelumDikunjungi,
    persentasePanggilanPerHari,
  };
}

export function getAdminSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );
}

async function fetchPaged(
  buildQuery: (
    from: number,
    to: number
  ) => PromiseLike<{ data: unknown[] | null; error: { message?: string } | null }>,
  maxRows = 10000
): Promise<Record<string, unknown>[]> {
  const out: Record<string, unknown>[] = [];
  for (let from = 0; from < maxRows; from += 1000) {
    const { data, error } = await buildQuery(from, from + 999);
    if (error || !data || data.length === 0) break;
    out.push(...(data as Record<string, unknown>[]));
    if (data.length < 1000) break;
  }
  return out;
}

function parseDateDayInPeriod(dateStr: unknown, year: number, month: number, daysInMonth: number): number | null {
  const s = String(dateStr ?? "").trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const y = Number(s.slice(0, 4));
  const m = Number(s.slice(5, 7));
  const d = Number(s.slice(8, 10));
  if (y !== year || m !== month || d < 1 || d > daysInMonth) return null;
  return d;
}

export async function loadVisitRecapDataset(params: {
  scope: TechBranchScope;
  requestedBranch?: string;
  year: number;
  month: number;
}): Promise<{ dataset?: VisitRecapDataset; forbidden?: boolean }> {
  const { scope, requestedBranch, year, month } = params;
  const admin = getAdminSupabase();

  // Muat daftar cabang aktif
  const { data: branchRows } = await admin
    .from("tech_branches")
    .select("name, is_active")
    .eq("is_active", true)
    .order("name", { ascending: true });

  const allActiveBranches = (branchRows || [])
    .map((b) => String(b.name || "").trim())
    .filter(Boolean);

  const allowedBranches = scope.unrestricted
    ? allActiveBranches
    : scope.allowedBranchNames.filter(Boolean);

  if (allowedBranches.length === 0) {
    const daysInMonth = getDaysInMonth(year, month);
    return {
      dataset: {
        branches: [],
        selectedBranch: "",
        year,
        month,
        daysInMonth,
        workingDays: 27,
        rows: [],
        metrics: computeVisitRecapMetrics([], 27),
      },
    };
  }

  let selectedBranch = allowedBranches.includes("Jakarta") ? "Jakarta" : allowedBranches[0];
  if (requestedBranch && requestedBranch.trim()) {
    const matched = allowedBranches.find(
      (b) => b.toLowerCase() === requestedBranch.trim().toLowerCase()
    );
    if (!matched) {
      return { forbidden: true };
    }
    selectedBranch = matched;
  }

  const daysInMonth = getDaysInMonth(year, month);
  const ymPrefix = `${year}-${String(month).padStart(2, "0")}`;
  const monthStart = `${ymPrefix}-01`;
  const monthEnd = `${ymPrefix}-${String(daysInMonth).padStart(2, "0")}`;

  // Ambil mesin sewa aktif cabang terpilih, laporan PM, laporan Service, entri manual, dan setting hari kerja secara paralel
  const [machinesRaw, pmRaw, srvRaw, manualRaw, settingRes] = await Promise.all([
    fetchPaged((from, to) =>
      admin
        .from("tech_rental_machines")
        .select("id, sn, machine_type, client_pt, branch_name")
        .ilike("branch_name", selectedBranch)
        .order("client_pt", { ascending: true })
        .order("sn", { ascending: true })
        .range(from, to)
    ),
    fetchPaged((from, to) =>
      admin
        .from("tech_pm_reports")
        .select("*")
        .or(
          `and(tanggal.gte.${monthStart},tanggal.lte.${monthEnd}),and(tanggal.is.null,created_at.gte.${monthStart}T00:00:00Z,created_at.lte.${monthEnd}T23:59:59Z)`
        )
        .range(from, to)
    ),
    fetchPaged((from, to) =>
      admin
        .from("tech_service_reports")
        .select("*")
        .gte("report_date", monthStart)
        .lte("report_date", monthEnd)
        .range(from, to)
    ),
    fetchPaged((from, to) =>
      admin
        .from("tech_visit_recap_entries")
        .select("*")
        .ilike("cabang", selectedBranch)
        .eq("period_year", year)
        .eq("period_month", month)
        .range(from, to)
    ),
    admin
      .from("tech_visit_recap_settings")
      .select("working_days")
      .ilike("cabang", selectedBranch)
      .eq("period_year", year)
      .eq("period_month", month)
      .maybeSingle(),
  ]);

  const workingDays =
    settingRes.data?.working_days != null && Number(settingRes.data.working_days) > 0
      ? Number(settingRes.data.working_days)
      : 27;

  // Susun baris mesin sewa terurut alfabetis Konsumen (lalu SN)
  const rows: VisitRecapRow[] = machinesRaw
    .map((m) => ({
      rental_machine_id: String(m.id || ""),
      client_pt: String(m.client_pt || "").trim(),
      sn: String(m.sn || "").trim(),
      machine_type: String(m.machine_type || "").trim(),
      branch_name: String(m.branch_name || selectedBranch).trim(),
      days: {} as Record<number, VisitCellData>,
      autoDays: {} as Record<number, "PM" | "CR">,
      visitCount: 0,
      isUnvisited: true,
    }))
    .sort((a, b) => {
      const c = a.client_pt.localeCompare(b.client_pt, "id-ID", { sensitivity: "base" });
      if (c !== 0) return c;
      return a.sn.localeCompare(b.sn, "id-ID", { sensitivity: "base" });
    });

  const rowById = new Map<string, VisitRecapRow>();
  const rowsByNormSn = new Map<string, VisitRecapRow[]>();
  for (const r of rows) {
    rowById.set(r.rental_machine_id, r);
    const nSn = normalizeSn(r.sn);
    if (nSn) {
      const list = rowsByNormSn.get(nSn) || [];
      list.push(r);
      rowsByNormSn.set(nSn, list);
    }
  }

  function findTargetRows(recMachineId: unknown, recSn: unknown): VisitRecapRow[] {
    const out = new Set<VisitRecapRow>();
    const idStr = String(recMachineId ?? "").trim();
    if (idStr && rowById.has(idStr)) {
      out.add(rowById.get(idStr)!);
    }
    const nSn = normalizeSn(recSn);
    if (nSn && rowsByNormSn.has(nSn)) {
      for (const r of rowsByNormSn.get(nSn)!) out.add(r);
    }
    return Array.from(out);
  }

  // 1. Otomatis isi "PM" dari tech_pm_reports
  for (const pm of pmRaw) {
    const day =
      parseDateDayInPeriod(pm.tanggal, year, month, daysInMonth) ??
      parseDateDayInPeriod(pm.created_at, year, month, daysInMonth);
    if (!day) continue;
    const targets = findTargetRows(pm.rental_machine_id, pm.sn);
    for (const row of targets) {
      row.autoDays[day] = "PM";
      row.days[day] = { code: "PM", source: "PM", hasAuto: true };
    }
  }

  // 2. Otomatis isi "CR" dari tech_service_reports
  for (const sr of srvRaw) {
    const day =
      parseDateDayInPeriod(sr.report_date, year, month, daysInMonth) ??
      parseDateDayInPeriod(sr.created_at, year, month, daysInMonth);
    if (!day) continue;
    const targets = findTargetRows(sr.rental_machine_id, sr.sn);
    for (const row of targets) {
      row.autoDays[day] = "CR";
      row.days[day] = { code: "CR", source: "SERVICE", hasAuto: true };
    }
  }

  // 3. Gabungkan entri/override manual dari tech_visit_recap_entries
  for (const entry of manualRaw) {
    const mId = String(entry.rental_machine_id || "").trim();
    const day = Number(entry.visit_day || 0);
    if (!mId || day < 1 || day > daysInMonth) continue;
    const row = rowById.get(mId);
    if (!row) continue;

    const codeRaw = String(entry.visit_code ?? "").trim().toUpperCase();
    const hasAuto = Boolean(row.autoDays[day]);

    if (codeRaw === "") {
      // Explicit clear override dari Manager/Kepala Teknisi
      delete row.days[day];
    } else if (isValidVisitCode(codeRaw)) {
      row.days[day] = {
        code: codeRaw,
        source: "MANUAL",
        hasAuto,
        notes: entry.notes ? String(entry.notes) : null,
      };
    }
  }

  for (const row of rows) {
    row.visitCount = Object.keys(row.days).length;
    row.isUnvisited = row.visitCount === 0;
  }

  const metrics = computeVisitRecapMetrics(rows, workingDays);

  return {
    dataset: {
      branches: allowedBranches,
      selectedBranch,
      year,
      month,
      daysInMonth,
      workingDays,
      rows,
      metrics,
    },
  };
}
