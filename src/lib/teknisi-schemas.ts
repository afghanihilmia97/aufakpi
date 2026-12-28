import { z } from "zod";
import { normalizeTimeInputValue } from "@/lib/time-utils";

const optStr = (max = 500) =>
  z.preprocess((v) => (v === "" ? null : v), z.string().trim().max(max).nullable().optional());

const optTime = () =>
  z.preprocess((v) => {
    if (v === undefined) return undefined;
    if (v === "" || v === null) return null;
    const norm = normalizeTimeInputValue(v as string | number | null | undefined);
    return norm || null;
  }, z.string().max(40).nullable().optional());

const optDate = () =>
  z.preprocess(
    (v) => (v === "" ? null : v),
    z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal wajib YYYY-MM-DD").nullable().optional()
  );

const optUuid = () =>
  z.preprocess((v) => (v === "" ? null : v), z.string().uuid().nullable().optional());

const optNum = (min = 0) =>
  z.preprocess(
    (v) => (v === undefined ? undefined : v === "" || v === null ? 0 : typeof v === "string" ? Number(v) : v),
    z.number().min(min).optional()
  );

const optInt = (min = 0) =>
  z.preprocess(
    (v) => {
      if (v === undefined) return undefined;
      if (v === "" || v === null) return 0;
      if (typeof v === "number") return Number.isFinite(v) ? Math.round(v) : 0;
      const cleaned = String(v).replace(/[^\d-]/g, "");
      if (!cleaned || cleaned === "-") return 0;
      const n = Number(cleaned);
      return Number.isFinite(n) ? Math.round(n) : 0;
    },
    z.number().int().min(min).optional()
  );

const optNullableInt = (min = 0) =>
  z.preprocess(
    (v) => {
      if (v === undefined) return undefined;
      if (v === "" || v === null) return null;
      const n = typeof v === "string" ? Number(v.replace(/[^\d.-]/g, "")) : Number(v);
      return Number.isFinite(n) ? Math.round(n) : null;
    },
    z.number().int().min(min).nullable().optional()
  );

export interface TechModuleConfig {
  table: string;
  select: string;
  orderBy: { column: string; ascending: boolean }[];
  hasCreatedBy: boolean;
  branchColumn?: string;
  dateColumns?: string[];
  managerOnlyWrite?: boolean;
  createSchema: z.ZodObject<z.ZodRawShape>;
  updateSchema: z.ZodObject<z.ZodRawShape>;
}

const branchesSchema = z.object({
  code: z.string().trim().min(2, "Kode cabang minimal 2 karakter").max(20).transform((v) => v.toUpperCase()),
  name: z.string().trim().min(2, "Nama cabang wajib diisi").max(120),
  regional: z.enum(["Regional 1", "Regional 2"]).optional().default("Regional 1"),
  address: optStr(500),
  pic: optStr(120),
  is_active: z.boolean().optional().default(true),
});

const techniciansSchema = z.object({
  name: z.string().trim().min(2, "Nama teknisi wajib diisi").max(160),
  posisi: z
    .preprocess(
      (v) => (v === undefined || v === null || v === "" ? "Teknisi" : String(v).trim()),
      z.enum(["Teknisi", "Kepala Teknisi", "Support", "Invoice"])
    )
    .default("Teknisi"),
  join_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal masuk wajib YYYY-MM-DD"),
  employment_status: z.enum(["Tetap", "Kontrak"]).default("Tetap"),
  birth_date: optDate(),
  phone: optStr(40),
  address: optStr(500),
  branch_id: optUuid(),
  is_active: z.boolean().optional().default(true),
});

const rentalMachinesSchema = z.object({
  sn: z.string().trim().min(1, "Serial Number wajib diisi").max(120),
  machine_type: z.string().trim().min(1, "Tipe mesin wajib diisi").max(160),
  category: z.enum(["Sewa BW", "Sewa Color"]).default("Sewa BW"),
  client_pt: z.string().trim().min(1, "Nama Klien / PT wajib diisi").max(500),
  address: optStr(1500),
  branch_name: z.string().trim().min(1, "Cabang wajib dipilih").max(120),
  start_date: optStr(40),
  no_bukti: optStr(120),
  keterangan: optStr(1500),
});

const machineWithdrawalsSchema = z.object({
  sn: z.string().trim().min(1, "Serial Number wajib diisi").max(120),
  machine_type: z.string().trim().min(1, "Tipe mesin wajib diisi").max(160),
  client_pt: z.string().trim().min(1, "Nama Klien / PT wajib diisi").max(500),
  address: optStr(1500),
  branch_name: z.string().trim().min(1, "Cabang wajib dipilih").max(120),
  withdrawal_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal tarik wajib YYYY-MM-DD"),
  reason: optStr(1000),
  teknisi_name: optStr(160),
  teknisi_id: optStr(120),
  kategori_tarik: z.preprocess(
    (v) => {
      if (v === undefined) return undefined;
      if (v === null) return null;
      const s = String(v).trim();
      if (!s || s === "-") return null;
      const lower = s.toLowerCase();
      if (lower === "project") return "Project";
      if (lower === "non-project" || lower === "non project" || lower === "nonproject") return "Non-Project";
      return s;
    },
    z.enum(["Project", "Non-Project"]).nullable().optional()
  ),
});

const partReplacementsSchema = z.object({
  client_name: z.string().trim().min(1, "Nama Klien wajib diisi").max(200),
  machine_type: z.string().trim().min(1, "Tipe mesin wajib diisi").max(160),
  sn: optStr(120),
  part_name: z.string().trim().min(1, "Nama sparepart wajib diisi").max(200),
  qty: optInt(1).default(1),
  counter_awal: optNullableInt(0),
  counter_akhir: optNullableInt(0),
  lifetime_part: optNullableInt(0),
  damage_desc: optStr(1000),
  status: z.string().trim().min(1).max(60).default("Proses"),
  branch_name: z.string().trim().min(1, "Cabang wajib dipilih").max(120),
  file_url: optStr(1000),
  signature_url: optStr(1000),
});

const serviceCallsSchema = z.object({
  tanggal: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal wajib format YYYY-MM-DD").optional(),
  client_name: z.string().trim().min(1, "Nama Klien wajib diisi").max(200),
  issue: z.string().trim().min(1, "Keluhan / kerusakan wajib diisi").max(1500),
  machine_type: optStr(160),
  address: optStr(500),
  contact: optStr(100),
  technician_name: optStr(160),
  technician_wa: optStr(40),
  branch_name: optStr(120),
  jam_masuk: optTime(),
  jam_keluar: optTime(),
  status: z.string().trim().min(1).max(60).default("Menunggu antrian"),
  pembayaran_service: optStr(300),
  keterangan: optStr(1500),
  assigned_user_id: optUuid(),
  notify_assigned_user: z.boolean().optional().default(true),
});

const serviceReportsSchema = z.object({
  client_name: z.string().trim().min(1, "Nama Klien wajib diisi").max(200),
  machine_type: optStr(160),
  sn: optStr(120),
  counter_awal: optInt(0).default(0),
  counter_akhir: optInt(0).default(0),
  counter_color_awal: optInt(0).default(0),
  counter_color_akhir: optInt(0).default(0),
  issue: optStr(1500),
  action_taken: optStr(1500),
  technician_name: optStr(160),
  report_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal laporan wajib YYYY-MM-DD"),
  branch_name: optStr(120),
  jam_masuk: optTime(),
  jam_keluar: optTime(),
  file_url: optStr(1000),
  signature_url: optStr(1000),
});

const pmReportsSchema = z.object({
  tanggal: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal PM wajib format YYYY-MM-DD").optional(),
  client_pt: z.string().trim().min(1, "Nama Klien / PT wajib diisi").max(200),
  machine_type: optStr(160),
  sn: optStr(120),
  counter_start: optInt(0).default(0),
  counter_end: optInt(0).default(0),
  counter_color_awal: optInt(0).default(0),
  counter_color_akhir: optInt(0).default(0),
  technician_name: optStr(160),
  time_in: optStr(40),
  time_out: optStr(40),
  branch_name: optStr(120),
  location: optStr(500),
  file_url: optStr(1000),
  signature_url: optStr(1000),
  notes: optStr(1500),
});

// Note: total_amount in tech_overtime_logs is GENERATED ALWAYS AS (duration_hours * rate_per_hour)
const overtimeLogsSchema = z.object({
  overtime_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal lembur wajib YYYY-MM-DD"),
  technician_name: z.string().trim().min(1, "Nama teknisi wajib diisi").max(160),
  branch_name: z.string().trim().min(1, "Cabang wajib dipilih").max(120),
  overtime_hours_label: optStr(80),
  day_type: z.string().trim().min(1).max(60).default("Hari Kerja"),
  duration_hours: optNum(0.25).default(1),
  rate_per_hour: optNum(0).default(0),
  task_notes: optStr(1500),
  status: z.enum(["Pending", "Approved", "Rejected"]).default("Pending"),
});

const operationalClaimsSchema = z.object({
  technician_name: z.string().trim().min(1, "Nama teknisi wajib diisi").max(160),
  branch_name: z.string().trim().min(1, "Cabang wajib dipilih").max(120),
  claim_type: z.string().trim().min(1, "Jenis claim wajib diisi").max(120),
  contact: optStr(80),
  claim_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal claim wajib YYYY-MM-DD"),
  amount: optNum(0).default(0),
  status: z.string().trim().min(1).max(60).default("Pending"),
  file_url: optStr(1000),
});

export const TECH_MODULES: Record<string, TechModuleConfig> = {
  branches: {
    table: "tech_branches",
    select: "id, code, name, regional, address, pic, is_active",
    orderBy: [{ column: "name", ascending: true }],
    hasCreatedBy: false,
    managerOnlyWrite: true,
    createSchema: branchesSchema,
    updateSchema: branchesSchema.partial(),
  },
  technicians: {
    table: "tech_technicians",
    select: "id, name, posisi, join_date, employment_status, birth_date, phone, address, branch_id, is_active, created_at, branch:branch_id(id, code, name)",
    orderBy: [{ column: "name", ascending: true }],
    hasCreatedBy: false,
    managerOnlyWrite: true,
    createSchema: techniciansSchema,
    updateSchema: techniciansSchema.partial(),
  },
  "rental-machines": {
    table: "tech_rental_machines",
    select: "id, sn, machine_type, category, client_pt, address, branch_name, start_date, no_bukti, keterangan, created_at",
    orderBy: [{ column: "created_at", ascending: false }],
    hasCreatedBy: true,
    branchColumn: "branch_name",
    dateColumns: ["start_date", "created_at"],
    createSchema: rentalMachinesSchema,
    updateSchema: rentalMachinesSchema.partial(),
  },
  "machine-withdrawals": {
    table: "tech_machine_withdrawals",
    select: "id, sn, machine_type, client_pt, address, branch_name, withdrawal_date, reason, teknisi_name, teknisi_id, kategori_tarik, created_at",
    orderBy: [
      { column: "withdrawal_date", ascending: false },
      { column: "created_at", ascending: false },
    ],
    hasCreatedBy: true,
    branchColumn: "branch_name",
    dateColumns: ["withdrawal_date", "created_at"],
    createSchema: machineWithdrawalsSchema,
    updateSchema: machineWithdrawalsSchema.partial(),
  },
  "part-replacements": {
    table: "tech_part_replacements",
    select: "id, client_name, machine_type, sn, part_name, qty, counter_awal, counter_akhir, lifetime_part, damage_desc, status, branch_name, file_url, signature_url, created_at",
    orderBy: [{ column: "created_at", ascending: false }],
    hasCreatedBy: true,
    branchColumn: "branch_name",
    dateColumns: ["created_at"],
    createSchema: partReplacementsSchema,
    updateSchema: partReplacementsSchema.partial(),
  },
  "service-calls": {
    table: "tech_service_calls",
    select: "id, tanggal, client_name, issue, machine_type, address, contact, technician_name, technician_wa, branch_name, jam_masuk, jam_keluar, status, pembayaran_service, keterangan, assigned_user_id, notify_assigned_user, created_at",
    orderBy: [
      { column: "tanggal", ascending: false },
      { column: "created_at", ascending: false },
    ],
    hasCreatedBy: true,
    branchColumn: "branch_name",
    dateColumns: ["tanggal", "created_at"],
    createSchema: serviceCallsSchema,
    updateSchema: serviceCallsSchema.partial(),
  },
  "service-reports": {
    table: "tech_service_reports",
    select: "id, report_date, client_name, machine_type, sn, counter_awal, counter_akhir, counter_color_awal, counter_color_akhir, jam_masuk, jam_keluar, issue, action_taken, technician_name, branch_name, file_url, signature_url, created_at",
    orderBy: [
      { column: "report_date", ascending: false },
      { column: "created_at", ascending: false },
    ],
    hasCreatedBy: true,
    branchColumn: "branch_name",
    dateColumns: ["report_date", "created_at"],
    createSchema: serviceReportsSchema,
    updateSchema: serviceReportsSchema.partial(),
  },
  "pm-reports": {
    table: "tech_pm_reports",
    select: "id, tanggal, client_pt, machine_type, sn, counter_start, counter_end, counter_color_awal, counter_color_akhir, technician_name, time_in, time_out, branch_name, location, notes, file_url, signature_url, created_at",
    orderBy: [
      { column: "tanggal", ascending: false },
      { column: "created_at", ascending: false },
    ],
    hasCreatedBy: true,
    branchColumn: "branch_name",
    dateColumns: ["tanggal", "created_at"],
    createSchema: pmReportsSchema,
    updateSchema: pmReportsSchema.partial(),
  },
  "overtime-logs": {
    table: "tech_overtime_logs",
    select: "id, overtime_date, technician_name, branch_name, overtime_hours_label, day_type, duration_hours, rate_per_hour, total_amount, task_notes, status, created_by, created_at",
    orderBy: [
      { column: "overtime_date", ascending: false },
      { column: "created_at", ascending: false },
    ],
    hasCreatedBy: true,
    branchColumn: "branch_name",
    dateColumns: ["overtime_date", "created_at"],
    createSchema: overtimeLogsSchema,
    updateSchema: overtimeLogsSchema.partial(),
  },
  "operational-claims": {
    table: "tech_operational_claims",
    select: "id, technician_name, branch_name, claim_type, contact, claim_date, amount, status, file_url, created_by, created_at",
    orderBy: [
      { column: "claim_date", ascending: false },
      { column: "created_at", ascending: false },
    ],
    hasCreatedBy: true,
    branchColumn: "branch_name",
    dateColumns: ["claim_date", "created_at"],
    createSchema: operationalClaimsSchema,
    updateSchema: operationalClaimsSchema.partial(),
  },
};
