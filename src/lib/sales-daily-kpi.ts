export type SalesDailyKpiCode =
  | "TARGET_ACCOUNT"
  | "ENRICH_ACCOUNT"
  | "PROSPEK_OUTREACH"
  | "FOLLOWUP_ACTIVE"
  | "FOLLOWUP_QUALIFIED"
  | "PRODUCTIVE_VISIT"
  | "NEW_APPOINTMENT";

export interface SalesDailyKpiDefinition {
  order: number;
  code: SalesDailyKpiCode;
  target: number;
  title: string;
  shortTitle: string;
  description: string;
}

export const SALES_DAILY_KPIS: SalesDailyKpiDefinition[] = [
  {
    order: 1,
    code: "TARGET_ACCOUNT",
    target: 15,
    title: "Identifikasi Target Account Baru",
    shortTitle: "Target Account",
    description:
      "Lengkapi database outbound dengan menambahkan listing 15 target account calon customer di wilayah Anda.",
  },
  {
    order: 2,
    code: "ENRICH_ACCOUNT",
    target: 10,
    title: "Enrich & Validasi Data Account",
    shortTitle: "Enrich Account",
    description:
      "Validasi dan lengkapi data 10 account (kontak PIC, nomor HP/WA, email, alamat, dan kebutuhan mesin).",
  },
  {
    order: 3,
    code: "PROSPEK_OUTREACH",
    target: 5,
    title: "Prospek Outreach",
    shortTitle: "Prospek Outreach",
    description:
      "Lakukan outreach aktif (telepon, WhatsApp, email, atau pesan awal) ke 5 calon customer.",
  },
  {
    order: 4,
    code: "FOLLOWUP_ACTIVE",
    target: 5,
    title: "Follow Up Customer Aktif (Sewa)",
    shortTitle: "FU Customer Aktif",
    description:
      "Lakukan follow up ke 5 account customer aktif yang sudah menyewa mesin di PT Aufa Jaya.",
  },
  {
    order: 5,
    code: "FOLLOWUP_QUALIFIED",
    target: 5,
    title: "Follow Up Target Account Berkualitas (Stage >= 50%)",
    shortTitle: "FU Berkualitas",
    description:
      "Lakukan follow up ke 5 prospek berkualitas yang tahapannya sudah >= 50% atau mendekati closing.",
  },
  {
    order: 6,
    code: "PRODUCTIVE_VISIT",
    target: 1,
    title: "Produktif Visit / Meeting",
    shortTitle: "Produktif Visit",
    description:
      "Lakukan minimal 1 kunjungan lapangan (visit) atau meeting produktif dengan klien/calon customer hari ini.",
  },
  {
    order: 7,
    code: "NEW_APPOINTMENT",
    target: 1,
    title: "Appointment Baru Calon Customer",
    shortTitle: "Appointment Baru",
    description:
      "Dapatkan minimal 1 jadwal janji temu (appointment) baru dengan calon customer hari ini.",
  },
];

export const SALES_DAILY_KPI_MAP: Record<SalesDailyKpiCode, SalesDailyKpiDefinition> =
  SALES_DAILY_KPIS.reduce(
    (acc, item) => {
      acc[item.code] = item;
      return acc;
    },
    {} as Record<SalesDailyKpiCode, SalesDailyKpiDefinition>
  );

export function isValidSalesDailyKpiCode(code: string): code is SalesDailyKpiCode {
  return Object.prototype.hasOwnProperty.call(SALES_DAILY_KPI_MAP, code);
}

export function getTodayWibDate(now: Date = new Date()): string {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return formatter.format(now);
}

export function getCurrentWibHour(now: Date = new Date()): number {
  const formatter = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Jakarta",
    hour: "2-digit",
    hour12: false,
  });
  const parsed = Number(formatter.format(now));
  return Number.isFinite(parsed) ? parsed : 0;
}

export function formatWibDateLabel(isoDate: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate;
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 5, 0, 0));
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(dt);
}

export interface DailyKpiProgressItem {
  order: number;
  code: SalesDailyKpiCode;
  title: string;
  shortTitle: string;
  description: string;
  target: number;
  actual: number;
  remaining: number;
  percent: number;
  achieved: boolean;
}

export interface DailyKpiSummary {
  kpis: DailyKpiProgressItem[];
  achievedCount: number;
  totalKpis: number;
  overallPercent: number;
  missingKpis: DailyKpiProgressItem[];
  hasBelowHalf: boolean;
  totalActivities: number;
}

export function computeDailyKpiSummary(
  logs: Array<{ kpi_code: string; quantity?: number | null }>
): DailyKpiSummary {
  const totals = new Map<SalesDailyKpiCode, number>();
  let totalActivities = 0;

  for (const row of logs) {
    const qty = Math.max(0, Number(row.quantity) || 0);
    if (isValidSalesDailyKpiCode(row.kpi_code)) {
      totals.set(row.kpi_code, (totals.get(row.kpi_code) || 0) + qty);
      totalActivities += qty;
    }
  }

  let achievedCount = 0;
  let sumPercent = 0;
  let hasBelowHalf = false;

  const kpis: DailyKpiProgressItem[] = SALES_DAILY_KPIS.map((def) => {
    const actual = totals.get(def.code) || 0;
    const remaining = Math.max(0, def.target - actual);
    const percent = def.target > 0 ? Math.min(100, Math.round((actual / def.target) * 100)) : 100;
    const achieved = actual >= def.target;
    if (achieved) achievedCount += 1;
    if (percent < 50) hasBelowHalf = true;
    sumPercent += percent;
    return {
      order: def.order,
      code: def.code,
      title: def.title,
      shortTitle: def.shortTitle,
      description: def.description,
      target: def.target,
      actual,
      remaining,
      percent,
      achieved,
    };
  });

  const overallPercent =
    SALES_DAILY_KPIS.length > 0 ? Math.round(sumPercent / SALES_DAILY_KPIS.length) : 0;

  return {
    kpis,
    achievedCount,
    totalKpis: SALES_DAILY_KPIS.length,
    overallPercent,
    missingKpis: kpis.filter((k) => !k.achieved),
    hasBelowHalf,
    totalActivities,
  };
}
