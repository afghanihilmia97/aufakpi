export const REQUEST_CATEGORIES = [
  "Web Accessibility",
  "Web Speed",
  "Mobile Responsive",
  "Desktop Display",
  "Pencarian Google",
  "Contact Info",
  "Product Info",
  "Product Pricing",
  "Product Image",
  "Banner / Flyer",
  "Product Catalog",
  "Broken Link",
  "Content",
  "Other",
] as const;

export type RequestCategory = (typeof REQUEST_CATEGORIES)[number];

export type RequestPriority = "Critical" | "High" | "Medium" | "Low";

export type RequestStatus =
  | "Open"
  | "Checking"
  | "On Progress"
  | "Waiting for Sales"
  | "Completed"
  | "Rejected";

export const PRIORITY_META: Record<
  RequestPriority,
  { label: RequestPriority; badgeCls: string; description: string }
> = {
  Critical: {
    label: "Critical",
    badgeCls: "bg-rose-100 text-rose-800 border-rose-300",
    description: "Website tidak bisa diakses atau fungsi utama terganggu",
  },
  High: {
    label: "High",
    badgeCls: "bg-orange-100 text-orange-800 border-orange-300",
    description: "Masalah yang berdampak langsung terhadap calon customer",
  },
  Medium: {
    label: "Medium",
    badgeCls: "bg-amber-100 text-amber-800 border-amber-300",
    description: "Informasi produk atau konten perlu diperbarui",
  },
  Low: {
    label: "Low",
    badgeCls: "bg-slate-100 text-slate-700 border-slate-300",
    description: "Perbaikan minor atau estetika",
  },
};

export const REQUEST_PRIORITIES: RequestPriority[] = [
  "Critical",
  "High",
  "Medium",
  "Low",
];

export const STATUS_META: Record<
  RequestStatus,
  { label: RequestStatus; badgeCls: string; description: string }
> = {
  Open: {
    label: "Open",
    badgeCls: "bg-blue-100 text-blue-800 border-blue-200",
    description: "Request baru masuk",
  },
  Checking: {
    label: "Checking",
    badgeCls: "bg-purple-100 text-purple-800 border-purple-200",
    description: "Sedang diperiksa Marketing",
  },
  "On Progress": {
    label: "On Progress",
    badgeCls: "bg-cyan-100 text-cyan-800 border-cyan-200",
    description: "Sedang dikerjakan",
  },
  "Waiting for Sales": {
    label: "Waiting for Sales",
    badgeCls: "bg-amber-100 text-amber-800 border-amber-200",
    description: "Menunggu konfirmasi/informasi Sales",
  },
  Completed: {
    label: "Completed",
    badgeCls: "bg-emerald-100 text-emerald-800 border-emerald-200",
    description: "Sudah diselesaikan",
  },
  Rejected: {
    label: "Rejected",
    badgeCls: "bg-rose-100 text-rose-800 border-rose-200",
    description: "Tidak dapat dilakukan, disertai alasan",
  },
};

export const REQUEST_STATUSES: RequestStatus[] = [
  "Open",
  "Checking",
  "On Progress",
  "Waiting for Sales",
  "Completed",
  "Rejected",
];

export interface MarketingRequestItem {
  id: string;
  request_date: string;
  pic_sales_id: string | null;
  pic_sales_name: string;
  website_url: string;
  category: string;
  detail_request: string;
  priority: RequestPriority;
  evidence_link: string | null;
  evidence_screenshot_url: string | null;
  status: RequestStatus;
  pic_marketing_id: string | null;
  pic_marketing_name: string | null;
  target_date: string | null;
  completed_date: string | null;
  marketing_action_result: string | null;
  sales_verification: string | null;
  sales_verified_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface MarketingRequestsResponse {
  requests: MarketingRequestItem[];
  viewer: {
    id: string;
    full_name: string;
    role: string;
    isMarketing: boolean;
    isSales: boolean;
  };
}

export function getTodayWibDate(): string {
  const now = new Date(Date.now() + 7 * 60 * 60 * 1000);
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, "0");
  const d = String(now.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function normalizeCategory(raw: string | null | undefined): RequestCategory {
  const s = String(raw || "").trim().toLowerCase();
  const hit = REQUEST_CATEGORIES.find((c) => c.toLowerCase() === s);
  return hit || "Other";
}

export function normalizePriority(raw: string | null | undefined): RequestPriority {
  const s = String(raw || "").trim().toLowerCase();
  if (s === "critical") return "Critical";
  if (s === "high") return "High";
  if (s === "low") return "Low";
  return "Medium";
}

export function normalizeStatus(raw: string | null | undefined): RequestStatus {
  const s = String(raw || "").trim().toLowerCase();
  const hit = REQUEST_STATUSES.find((st) => st.toLowerCase() === s);
  return hit || "Open";
}
