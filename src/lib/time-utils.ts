/**
 * Utility terpusat untuk parsing, normalisasi (HH:mm), dan perhitungan durasi jam kerja.
 * Menangani format jam dengan pemisah ":", ".", spasi, ",", ";", 3-4 digit tanpa pemisah,
 * angka jam saja, serta serial waktu desimal Excel (0 <= n < 1).
 */

export function parseWorkTimeToMinutes(
  raw: string | number | null | undefined
): number | null {
  if (raw === null || raw === undefined || raw === "") return null;

  // Serial waktu desimal dari Excel (0 <= n < 1)
  if (typeof raw === "number") {
    if (!Number.isFinite(raw) || raw < 0) return null;
    if (raw < 1) {
      const totalMins = Math.round(raw * 24 * 60);
      return totalMins >= 0 && totalMins < 24 * 60 ? totalMins : null;
    }
    return parseWorkTimeToMinutes(String(raw));
  }

  let s = String(raw)
    .trim()
    .replace(/\s*(wib|wita|wit)\s*$/i, "")
    .trim();

  if (!s) return null;

  // String serial desimal Excel (misal "0.4180555")
  if (/^0\.\d+$/.test(s)) {
    const n = Number(s);
    if (Number.isFinite(n) && n >= 0 && n < 1) {
      const totalMins = Math.round(n * 24 * 60);
      return totalMins >= 0 && totalMins < 24 * 60 ? totalMins : null;
    }
  }

  // Format dengan pemisah ":", ".", spasi, ",", atau ";" (misal "10 02", "10.20", "10:02", "10,02", "9 5")
  const sepMatch = s.match(/^(\d{1,2})\s*[:.,;\s]\s*(\d{1,2})(?:\s*[:.]\s*\d{1,2})?$/);
  if (sepMatch) {
    const h = Number(sepMatch[1]);
    const m = Number(sepMatch[2]);
    if (h >= 0 && h <= 23 && m >= 0 && m <= 59) {
      return h * 60 + m;
    }
    return null;
  }

  // Format 3 atau 4 digit tanpa pemisah (misal "1002" -> 10:02, "935" -> 09:35)
  const compactMatch = s.match(/^(\d{3,4})$/);
  if (compactMatch) {
    const digits = compactMatch[1];
    const h = Number(digits.slice(0, digits.length - 2));
    const m = Number(digits.slice(-2));
    if (h >= 0 && h <= 23 && m >= 0 && m <= 59) {
      return h * 60 + m;
    }
    return null;
  }

  // Format angka jam saja (misal "10" -> 10:00, "9" -> 09:00)
  const hourOnlyMatch = s.match(/^(\d{1,2})$/);
  if (hourOnlyMatch) {
    const h = Number(hourOnlyMatch[1]);
    if (h >= 0 && h <= 23) {
      return h * 60;
    }
    return null;
  }

  return null;
}

export function formatNormalizedTime(
  raw: string | number | null | undefined
): string {
  const mins = parseWorkTimeToMinutes(raw);
  if (mins === null) return "-";
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function normalizeTimeInputValue(
  raw: string | number | null | undefined
): string {
  const mins = parseWorkTimeToMinutes(raw);
  if (mins === null) return "";
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function calculateDurationLabel(
  startRaw: string | number | null | undefined,
  endRaw: string | number | null | undefined
): { label: string; minutes: number | null; isInvalid?: boolean } {
  const startMin = parseWorkTimeToMinutes(startRaw);
  const endMin = parseWorkTimeToMinutes(endRaw);
  if (startMin === null || endMin === null) {
    return { label: "-", minutes: null };
  }

  let diff = endMin - startMin;
  if (diff < 0) {
    // Hanya izinkan lintas tengah malam jika mulai >= 18:00 dan selesai <= 06:00
    if (startMin >= 18 * 60 && endMin <= 6 * 60) {
      diff += 24 * 60;
    } else {
      return { label: "Jam tidak valid", minutes: null, isInvalid: true };
    }
  }

  if (diff === 0) {
    return { label: "0 menit", minutes: 0 };
  }
  if (diff < 60) {
    return { label: `${diff} menit`, minutes: diff };
  }

  const hrs = Math.floor(diff / 60);
  const rem = diff % 60;
  if (rem === 0) {
    return { label: `${hrs} jam`, minutes: diff };
  }
  return { label: `${hrs} jam ${rem} menit`, minutes: diff };
}

/** Parse string rentang jam (misal "17 30 - 20.30" atau "09:00 s/d 11:30") */
export function parseAndFormatTimeRange(
  rangeRaw: string | null | undefined
): { rangeLabel: string; duration: { label: string; minutes: number | null; isInvalid?: boolean } } {
  const s = String(rangeRaw ?? "").trim();
  if (!s) {
    return { rangeLabel: "-", duration: { label: "-", minutes: null } };
  }
  const parts = s.split(/\s*(?:-|–|—|s\/d)\s*/i);
  if (parts.length === 2) {
    const startFmt = formatNormalizedTime(parts[0]);
    const endFmt = formatNormalizedTime(parts[1]);
    if (startFmt !== "-" && endFmt !== "-") {
      return {
        rangeLabel: `${startFmt} - ${endFmt}`,
        duration: calculateDurationLabel(parts[0], parts[1]),
      };
    }
  }
  return { rangeLabel: s, duration: { label: "-", minutes: null } };
}
