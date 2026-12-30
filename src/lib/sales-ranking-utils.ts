export type RankingCriterionKey =
  | "total_unit"
  | "total_poin"
  | "call_prospek"
  | "total_sewa"
  | "total_jual";

export interface RankingCriterionConfig {
  key: RankingCriterionKey;
  label: string;
  direction: "ASC" | "DESC";
  enabled: boolean;
  priority: number;
}

export const DEFAULT_RANKING_CRITERIA: RankingCriterionConfig[] = [
  {
    key: "total_unit",
    label: "Unit Terbanyak",
    direction: "DESC",
    enabled: true,
    priority: 1,
  },
  {
    key: "total_poin",
    label: "Point Terbanyak",
    direction: "DESC",
    enabled: true,
    priority: 2,
  },
  {
    key: "call_prospek",
    label: "Jumlah Call Prospek Paling Sedikit",
    direction: "ASC",
    enabled: true,
    priority: 3,
  },
  {
    key: "total_sewa",
    label: "Total Sewa Terbanyak",
    direction: "DESC",
    enabled: true,
    priority: 4,
  },
  {
    key: "total_jual",
    label: "Total Jual Terbanyak",
    direction: "DESC",
    enabled: true,
    priority: 5,
  },
];

export interface RankableSalesRow {
  sales_id: string;
  sales_name: string;
  total_unit: number;
  total_poin: number;
  call_prospek: number;
  total_sewa: number;
  total_jual: number;
}

export function normalizeRankingCriteria(raw: unknown): RankingCriterionConfig[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return DEFAULT_RANKING_CRITERIA.map((c) => ({ ...c }));
  }
  const byKey = new Map<string, RankingCriterionConfig>();
  for (const def of DEFAULT_RANKING_CRITERIA) {
    byKey.set(def.key, { ...def });
  }
  const result: RankingCriterionConfig[] = [];
  const seen = new Set<string>();

  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Partial<RankingCriterionConfig>;
    if (!obj.key || !byKey.has(obj.key) || seen.has(obj.key)) continue;
    const base = byKey.get(obj.key)!;
    seen.add(obj.key);
    result.push({
      key: base.key,
      label: typeof obj.label === "string" && obj.label.trim() ? obj.label.trim() : base.label,
      direction: obj.direction === "ASC" || obj.direction === "DESC" ? obj.direction : base.direction,
      enabled: typeof obj.enabled === "boolean" ? obj.enabled : base.enabled,
      priority: result.length + 1,
    });
  }

  for (const def of DEFAULT_RANKING_CRITERIA) {
    if (!seen.has(def.key)) {
      result.push({ ...def, priority: result.length + 1 });
    }
  }

  return result;
}

export function sortSalesByRankingConfig<T extends RankableSalesRow>(
  rows: T[],
  criteria: RankingCriterionConfig[]
): T[] {
  const active = normalizeRankingCriteria(criteria).filter((c) => c.enabled);
  return [...rows].sort((a, b) => {
    for (const c of active) {
      const av = Number(a[c.key] ?? 0);
      const bv = Number(b[c.key] ?? 0);
      if (av !== bv) {
        return c.direction === "ASC" ? av - bv : bv - av;
      }
    }
    return a.sales_name.localeCompare(b.sales_name, "id");
  });
}

export function formatIndoDecimal(val: number): string {
  const num = Number(val || 0);
  if (!Number.isFinite(num)) return "0";
  if (Number.isInteger(num)) return String(num);
  return num.toLocaleString("id-ID", { minimumFractionDigits: 1, maximumFractionDigits: 2 });
}
