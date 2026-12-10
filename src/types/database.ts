export type UserRole =
  | "ADMIN"
  | "MANAGER_SALES"
  | "MANAGER_MARKETING"
  | "MARKETING"
  | "SALES"
  | "MANAGER_TEKNISI"
  | "KEPALA_TEKNISI"
  | "TEKNISI"
  | "MANAGER_AR"
  | "STAFF_AR"
  | "MANAGER_FINANCE"
  | "STAFF_FINANCE"
  | "ADMINISTRASI"
  | "TAX"
  | "REGIONAL_1"
  | "REGIONAL_2"
  | "HRD"
  | "OWNER"
  | "SEKRETARIS_OWNER";

export type TransactionCategory =
  | "JUAL_BARU"
  | "JUAL_REKONDISI"
  | "EX_KANTOR"
  | "SEWA_BW"
  | "SEWA_COLOUR"
  | "JUAL_HIGHSPEED";

export interface UserProfile {
  id: string;
  nip: string;
  username: string;
  full_name: string;
  email: string;
  role: UserRole;
  is_active: boolean;
  sales_id?: string | null;
  marketing_id?: string | null;
  is_acoid_manager?: boolean;
}

export interface Regional {
  id: number;
  code: string;
  name: string;
  description?: string;
}

export interface Marketing {
  id: string;
  code: string;
  user_id?: string | null;
  name: string;
  email?: string;
  regional_id: number | null;
  is_active: boolean;
  is_acoid_manager?: boolean;
  lead_sources?: string[] | null;
}

export interface SalesPerson {
  id: string;
  sales_code: string;
  user_id?: string | null;
  name: string;
  username: string;
  regional_id: number;
  regional_name?: string;
  marketing_id: string | null;
  marketing_ids?: string[];
  marketing_name?: string;
  default_monthly_target: number;
  is_active: boolean;
}

export interface PointSetting {
  id: string;
  setting_key: string;
  label: string;
  category: string;
  point_value: number;
  weight_percent: number;
  description?: string;
}

export interface MonthlyTarget {
  id: string;
  sales_id: string;
  year: number;
  month: number;
  target_call_prospek: number;
  target_unit: number;
  target_point: number;
}

export interface DailyActivity {
  id: string;
  sales_id: string;
  activity_date: string;
  call_prospek: number;
  call_non_prospek: number;
  notes?: string;
  created_at: string;
}

export interface SalesTransaction {
  id: string;
  activity_id?: string | null;
  sales_id: string;
  transaction_date: string;
  category: TransactionCategory;
  unit_count: number;
  customer_name?: string | null;
  instansi?: string | null;
  machine_type?: string | null;
  pipeline_id?: string | null;
  notes?: string;
  proof_url?: string | null;
  created_at: string;
}

export interface SalesPipeline {
  id: string;
  sales_id: string;
  tanggal_masuk: string;
  waktu: string;
  nama: string;
  instansi: string;
  no_wha: string;
  sumber_lead: string;
  minat: "Beli" | "Sewa";
  prospektif: "Prospek" | "Non Prospek";
  kualifikasi: "COLD" | "WARM" | "HOT";
  nurturing: "Edukasi" | "Kirim Penawaran" | "Penawaran Final" | "Follow Up" | "Closing";
  pain_poin: string;
  closing_category?: TransactionCategory | null;
  closing_unit?: number;
  proof_url?: string | null;
  database_type?: "INBOUND" | "OUTBOUND" | null;
  acquisition_type?: "ADS" | "ORGANIC" | null;
  lead_source?: string | null;
  account_name?: string | null;
  readiness_score?: number | null;
  target_closing_month?: string | null;
  blocking_reason?: string | null;
  last_activity_at?: string | null;
  next_followup_date?: string | null;
}

export interface SalesPerformanceRow {
  rank: number;
  sales_id: string;
  sales_code: string;
  sales_name: string;
  regional_id: number;
  regional_name: string;
  marketing_id: string | null;
  marketing_name: string;
  call_prospek: number;
  call_non_prospek: number;
  unit: number;
  persentase_unit: number;
  point: number;
  persentase_point: number;
  jual_baru: number;
  jual_rekondisi: number;
  ex_kantor: number;
  persentase_jual: number;
  sewa_bw: number;
  persentase_sewa_bw: number;
  sewa_colour: number;
  jual_highspeed: number;
  target_point: number;
  persentase_pencapaian: number;
  total_transactions: number;
}

export interface MarketingPerformanceRow {
  rank: number;
  marketing_id: string;
  marketing_name: string;
  regional_id: number | null;
  is_acoid_manager?: boolean;
  lead_sources?: string[];
  sales_count: number;
  total_call_prospek: number;
  total_unit: number;
  total_point: number;
  total_penjualan: number;
  avg_call_per_sales: number;
  persentase_pencapaian: number;
  persentase_kontribusi: number;
}
