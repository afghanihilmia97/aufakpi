export const MONTH_OPTIONS = [
  { value: "01", label: "Januari (01)", short: "Januari" },
  { value: "02", label: "Februari (02)", short: "Februari" },
  { value: "03", label: "Maret (03)", short: "Maret" },
  { value: "04", label: "April (04)", short: "April" },
  { value: "05", label: "Mei (05)", short: "Mei" },
  { value: "06", label: "Juni (06)", short: "Juni" },
  { value: "07", label: "Juli (07)", short: "Juli" },
  { value: "08", label: "Agustus (08)", short: "Agustus" },
  { value: "09", label: "September (09)", short: "September" },
  { value: "10", label: "Oktober (10)", short: "Oktober" },
  { value: "11", label: "November (11)", short: "November" },
  { value: "12", label: "Desember (12)", short: "Desember" },
] as const;

const MONTH_NAME_MAP: Record<string, string> = {
  jan: "01", januari: "01", january: "01",
  feb: "02", februari: "02", february: "02",
  mar: "03", maret: "03", march: "03",
  apr: "04", april: "04",
  mei: "05", may: "05",
  jun: "06", juni: "06", june: "06",
  jul: "07", juli: "07", july: "07",
  agu: "08", ags: "08", agustus: "08", aug: "08", august: "08",
  sep: "09", sept: "09", september: "09",
  okt: "10", oktober: "10", oct: "10", october: "10",
  nov: "11", november: "11",
  des: "12", desember: "12", dec: "12", december: "12",
};

/**
 * Mengekstrak { year, month } (YYYY, MM) secara aman dari berbagai format tanggal:
 * - YYYY-MM-DD / ISO timestamp (2026-12-07T08:00:00Z)
 * - YYYY-MM (2026-12)
 * - DD/MM/YYYY atau DD-MM-YYYY
 * - Format teks seperti "Desember 2026" atau "12 Jan 2025"
 */
export function extractYearAndMonth(dateVal: unknown): { year: string; month: string } {
  if (dateVal == null) return { year: "", month: "" };
  const raw = String(dateVal).trim();
  if (!raw) return { year: "", month: "" };

  // YYYY-MM atau YYYY-MM-DD atau ISO
  const isoMatch = raw.match(/^(\d{4})[-\/](\d{1,2})/);
  if (isoMatch) {
    return { year: isoMatch[1], month: isoMatch[2].padStart(2, "0") };
  }

  // DD/MM/YYYY atau DD-MM-YYYY
  const dmyMatch = raw.match(/^(\d{1,2})[-\/](\d{1,2})[-\/](\d{4})/);
  if (dmyMatch) {
    return { year: dmyMatch[3], month: dmyMatch[2].padStart(2, "0") };
  }

  // Teks bulan + tahun, misal "Januari 2026" / "15 Agu 2025"
  const textMatch = raw.toLowerCase().match(/([a-z]{3,9})\s+(\d{4})/);
  if (textMatch && MONTH_NAME_MAP[textMatch[1]]) {
    return { year: textMatch[2], month: MONTH_NAME_MAP[textMatch[1]] };
  }

  // Hanya tahun 4 digit (misal "2025")
  const yearOnly = raw.match(/^(\d{4})$/);
  if (yearOnly) {
    return { year: yearOnly[1], month: "" };
  }

  // Fallback Date parser
  const parsed = new Date(raw);
  if (!Number.isNaN(parsed.getTime())) {
    return {
      year: String(parsed.getFullYear()),
      month: String(parsed.getMonth() + 1).padStart(2, "0"),
    };
  }

  return { year: "", month: "" };
}

export function extractYearMonth(dateVal: unknown): string {
  const { year, month } = extractYearAndMonth(dateVal);
  if (year && month) return `${year}-${month}`;
  return "";
}

/**
 * Mencocokkan nilai tanggal terhadap filter Tahun (YYYY) dan Bulan (MM).
 * Juga menerima selectedMonth dalam format YYYY-MM untuk backward compatibility.
 */
export function matchesYearMonth(
  dateStr: unknown,
  selectedYear: string,
  selectedMonth: string
): boolean {
  let yFilter = (selectedYear || "").trim();
  let mFilter = (selectedMonth || "").trim();

  if (yFilter === "ALL") yFilter = "";
  if (mFilter === "ALL") mFilter = "";

  // Backward compat jika mFilter berisi YYYY-MM
  const ymCombined = mFilter.match(/^(\d{4})-(\d{2})$/);
  if (ymCombined) {
    if (!yFilter) yFilter = ymCombined[1];
    mFilter = ymCombined[2];
  } else if (/^\d{1,2}$/.test(mFilter)) {
    mFilter = mFilter.padStart(2, "0");
  }

  if (!yFilter && !mFilter) return true;

  const { year, month } = extractYearAndMonth(dateStr);
  if (yFilter && year !== yFilter) return false;
  if (mFilter && month !== mFilter) return false;
  return true;
}

export function matchesAnyYearMonth(
  row: Record<string, unknown>,
  keys: string[],
  selectedYear: string,
  selectedMonth: string
): boolean {
  const yClean = !selectedYear || selectedYear === "ALL" ? "" : selectedYear.trim();
  const mClean = !selectedMonth || selectedMonth === "ALL" ? "" : selectedMonth.trim();
  if (!yClean && !mClean) return true;

  for (const key of keys) {
    const val = row[key];
    if (val != null && String(val).trim() !== "") {
      const extracted = extractYearAndMonth(val);
      if (extracted.year || extracted.month) {
        return matchesYearMonth(val, yClean, mClean);
      }
    }
  }
  return false;
}

// Backward-compatible wrappers
export function matchesMonth(dateStr: unknown, selectedMonth: string): boolean {
  return matchesYearMonth(dateStr, "", selectedMonth);
}

export function matchesAnyMonth(
  row: Record<string, unknown>,
  keys: string[],
  selectedMonth: string
): boolean {
  return matchesAnyYearMonth(row, keys, "", selectedMonth);
}

export function formatMonthLabelId(ym: string): string {
  if (!ym || ym === "ALL") return "Semua Periode";
  const m = ym.match(/^(\d{4})-(\d{2})$/);
  if (!m) return ym;
  const found = MONTH_OPTIONS.find((opt) => opt.value === m[2]);
  return found ? `${found.short} ${m[1]}` : ym;
}

export function formatYearMonthLabel(year: string, month: string): string {
  const y = year && year !== "ALL" ? year.trim() : "";
  const m = month && month !== "ALL" ? month.trim().padStart(2, "0") : "";
  const mName = MONTH_OPTIONS.find((o) => o.value === m)?.short || "";
  if (y && mName) return `${mName} ${y}`;
  if (y) return `Tahun ${y}`;
  if (mName) return `Bulan ${mName}`;
  return "Semua Periode";
}

export function formatPeriodSuffix(year: string, month: string): string {
  const y = year && year !== "ALL" ? year.trim() : "";
  const m = month && month !== "ALL" ? month.trim().padStart(2, "0") : "";
  if (y && m) return `${y}-${m}`;
  if (y) return y;
  if (m) return `bulan-${m}`;
  return new Date().toISOString().slice(0, 10);
}

export function buildYearOptions(extraYears: string[] = []): string[] {
  const currentYear = new Date().getFullYear();
  const minYear = Math.min(2020, currentYear - 5);
  const set = new Set<string>();
  for (let y = currentYear + 1; y >= minYear; y--) {
    set.add(String(y));
  }
  for (const ey of extraYears) {
    if (/^\d{4}$/.test(ey)) set.add(ey);
  }
  return Array.from(set).sort((a, b) => Number(b) - Number(a));
}

export function buildMonthOptions(pastMonths = 18, futureMonths = 3): { value: string; label: string }[] {
  const now = new Date();
  const baseYear = now.getFullYear();
  const baseMonth = now.getMonth();
  const list: { value: string; label: string }[] = [];

  for (let offset = futureMonths; offset >= -pastMonths; offset--) {
    const d = new Date(baseYear, baseMonth + offset, 1);
    const value = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    list.push({
      value,
      label: formatMonthLabelId(value),
    });
  }
  return list;
}
