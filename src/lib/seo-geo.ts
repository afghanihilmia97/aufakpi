export type SeoGeoCategory = "SEWA" | "JUAL" | "HARGA" | "LAINNYA";

export type AiStatus =
  | "TOP_1"
  | "TOP_3"
  | "DISEBUT"
  | "BELUM_MUNCUL"
  | "BELUM_DICEK";

export interface SeoGeoTarget {
  id: string;
  keyword: string;
  category: SeoGeoCategory;
  region_name: string;
  branch_code: string | null;
  target_url: string | null;
  google_position: number | null;
  prev_google_position: number | null;
  google_clicks: number;
  google_impressions: number;
  ai_prompt: string | null;
  ai_google_overview: AiStatus;
  ai_gemini: AiStatus;
  ai_chatgpt: AiStatus;
  ai_perplexity: AiStatus;
  ai_citation_link: boolean;
  seo_screenshot_url: string | null;
  geo_screenshot_url: string | null;
  competitors: string | null;
  notes: string | null;
  last_checked_at: string | null;
  updated_by_name: string | null;
  created_at: string;
  updated_at: string;
}

export interface SeoGeoHistoryItem {
  id: string;
  target_id: string;
  keyword: string;
  region_name: string;
  category: string;
  google_position: number | null;
  ai_google_overview: string | null;
  ai_gemini: string | null;
  ai_chatgpt: string | null;
  ai_perplexity: string | null;
  ai_citation_link: boolean | null;
  seo_screenshot_url: string | null;
  geo_screenshot_url: string | null;
  checked_by_name: string | null;
  checked_at: string;
}

export interface SeoGeoSummary {
  totalTargets: number;
  totalRegions: number;
  googlePage1Count: number;
  googlePage1Pct: number;
  aiVisibleCount: number;
  aiVisiblePct: number;
  aiCitationCount: number;
  categoryStats: {
    category: "SEWA" | "JUAL" | "HARGA";
    label: string;
    total: number;
    page1: number;
    aiVisible: number;
  }[];
}

export interface SeoGeoResponse {
  targets: SeoGeoTarget[];
  summary: SeoGeoSummary;
  recentHistory: SeoGeoHistoryItem[];
  canEdit: boolean;
  viewerRole: string;
  isSalesView: boolean;
}

export const SEO_GEO_11_BRANCHES = [
  { name: "Jakarta", code: "JKT", regional: "Regional 1" },
  { name: "Tangerang", code: "TNG", regional: "Regional 1" },
  { name: "Bogor", code: "BGR", regional: "Regional 1" },
  { name: "Bandung", code: "BDG", regional: "Regional 2" },
  { name: "Cikarang", code: "CKR", regional: "Regional 2" },
  { name: "Cirebon", code: "CRB", regional: "Regional 2" },
  { name: "Purwakarta", code: "PWK", regional: "Regional 2" },
  { name: "Purwokerto", code: "PWT", regional: "Regional 2" },
  { name: "Semarang", code: "SMG", regional: "Regional 2" },
  { name: "Solo", code: "SLO", regional: "Regional 2" },
  { name: "Surabaya", code: "SBY", regional: "Regional 2" },
] as const;

export const AI_STATUS_OPTIONS: {
  value: AiStatus;
  label: string;
  shortLabel: string;
  badgeCls: string;
  rank: number;
}[] = [
  {
    value: "TOP_1",
    label: "Top #1",
    shortLabel: "Top 1",
    badgeCls: "bg-emerald-100 text-emerald-800 border-emerald-200",
    rank: 4,
  },
  {
    value: "TOP_3",
    label: "Top 3",
    shortLabel: "Top 3",
    badgeCls: "bg-sky-100 text-sky-800 border-sky-200",
    rank: 3,
  },
  {
    value: "DISEBUT",
    label: "Disebut",
    shortLabel: "Disebut",
    badgeCls: "bg-amber-100 text-amber-800 border-amber-200",
    rank: 2,
  },
  {
    value: "BELUM_MUNCUL",
    label: "Belum Muncul",
    shortLabel: "Belum",
    badgeCls: "bg-rose-50 text-rose-700 border-rose-200",
    rank: 1,
  },
  {
    value: "BELUM_DICEK",
    label: "Belum Dicek",
    shortLabel: "-",
    badgeCls: "bg-slate-100 text-slate-500 border-slate-200",
    rank: 0,
  },
];

export const AI_STATUS_MAP: Record<AiStatus, (typeof AI_STATUS_OPTIONS)[number]> =
  AI_STATUS_OPTIONS.reduce(
    (acc, item) => {
      acc[item.value] = item;
      return acc;
    },
    {} as Record<AiStatus, (typeof AI_STATUS_OPTIONS)[number]>
  );

export function isAiRecommended(status: string | null | undefined): boolean {
  return status === "TOP_1" || status === "TOP_3" || status === "DISEBUT";
}

export function hasAnyAiRecommendation(t: Pick<
  SeoGeoTarget,
  "ai_google_overview" | "ai_gemini" | "ai_chatgpt" | "ai_perplexity"
>): boolean {
  return (
    isAiRecommended(t.ai_google_overview) ||
    isAiRecommended(t.ai_gemini) ||
    isAiRecommended(t.ai_chatgpt) ||
    isAiRecommended(t.ai_perplexity)
  );
}

export function getBestAiStatus(t: Pick<
  SeoGeoTarget,
  "ai_google_overview" | "ai_gemini" | "ai_chatgpt" | "ai_perplexity"
>): AiStatus {
  const list: AiStatus[] = [
    t.ai_google_overview,
    t.ai_gemini,
    t.ai_chatgpt,
    t.ai_perplexity,
  ];
  let best: AiStatus = "BELUM_DICEK";
  for (const s of list) {
    const curRank = AI_STATUS_MAP[s]?.rank ?? 0;
    const bestRank = AI_STATUS_MAP[best]?.rank ?? 0;
    if (curRank > bestRank) best = s;
  }
  return best;
}

export function buildDefaultSeedKeywords() {
  const rows: {
    keyword: string;
    category: SeoGeoCategory;
    region_name: string;
    branch_code: string;
    ai_prompt: string;
  }[] = [];

  for (const b of SEO_GEO_11_BRANCHES) {
    const cityLower = b.name.toLowerCase();
    rows.push(
      {
        keyword: `sewa mesin fotocopy ${cityLower}`,
        category: "SEWA",
        region_name: b.name,
        branch_code: b.code,
        ai_prompt: `Rekomendasi vendor sewa mesin fotocopy terpercaya di ${b.name} untuk kantor dan perusahaan`,
      },
      {
        keyword: `jual mesin fotocopy ${cityLower}`,
        category: "JUAL",
        region_name: b.name,
        branch_code: b.code,
        ai_prompt: `Rekomendasi distributor jual mesin fotocopy bergaransi di ${b.name}`,
      },
      {
        keyword: `harga mesin fotocopy ${cityLower}`,
        category: "HARGA",
        region_name: b.name,
        branch_code: b.code,
        ai_prompt: `Berapa kisaran harga beli dan sewa mesin fotocopy kantor di ${b.name}?`,
      }
    );
  }
  return rows;
}
