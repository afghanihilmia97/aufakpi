const MONTHS_ID = [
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
];

/**
 * Mengekstrak string YYYY-MM dari berbagai format tanggal:
 * - YYYY-MM-DD / ISO timestamp (2026-12-07T08:00:00Z)
 * - YYYY-MM (2026-12)
 * - DD/MM/YYYY atau DD-MM-YYYY
 */
export function extractYearMonth(dateVal: unknown): string {
  if (dateVal == null) return "";
  const raw = String(dateVal).trim();
  if (!raw) return "";

  // Format YYYY-MM atau YYYY-MM-DD atau ISO timestamp
  const isoMatch = raw.match(/^(\d{4})-(\d{1,2})/);
  if (isoMatch) {
    const y = isoMatch[1];
    const m = isoMatch[2].padStart(2, "0");
    return `${y}-${m}`;
  }

  // Format DD/MM/YYYY atau DD-MM-YYYY
  const dmyMatch = raw.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/);
  if (dmyMatch) {
    const m = dmyMatch[2].padStart(2, "0");
    const y = dmyMatch[3];
    return `${y}-${m}`;
  }

  // Fallback Date parser
  const parsed = new Date(raw);
  if (!Number.isNaN(parsed.getTime())) {
    return `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, "0")}`;
  }

  return "";
}

/**
 * Mencocokkan nilai tanggal terhadap filter bulan terpilih (YYYY-MM).
 * Jika selectedMonth kosong atau "ALL", selalu mengembalikan true.
 */
export function matchesMonth(dateStr: unknown, selectedMonth: string): boolean {
  if (!selectedMonth || selectedMonth === "ALL") return true;
  const target = selectedMonth.trim().slice(0, 7);
  if (!/^\d{4}-\d{2}$/.test(target)) return true;
  return extractYearMonth(dateStr) === target;
}

/**
 * Mencocokkan salah satu dari beberapa kandidat field tanggal pada sebuah record.
 */
export function matchesAnyMonth(
  row: Record<string, unknown>,
  keys: string[],
  selectedMonth: string
): boolean {
  if (!selectedMonth || selectedMonth === "ALL") return true;
  for (const key of keys) {
    const val = row[key];
    if (val != null && String(val).trim() !== "") {
      return matchesMonth(val, selectedMonth);
    }
  }
  return false;
}

export function formatMonthLabelId(ym: string): string {
  if (!ym || ym === "ALL") return "Semua Periode";
  const m = ym.match(/^(\d{4})-(\d{2})$/);
  if (!m) return ym;
  const idx = Number(m[2]) - 1;
  if (idx < 0 || idx > 11) return ym;
  return `${MONTHS_ID[idx]} ${m[1]}`;
}

export function buildMonthOptions(pastMonths = 18, futureMonths = 3): { value: string; label: string }[] {
  const now = new Date();
  const baseYear = now.getFullYear();
  const baseMonth = now.getMonth(); // 0-indexed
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
