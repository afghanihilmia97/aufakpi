"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  Megaphone,
  Sparkles,
  ClipboardPlus,
  Printer,
  Share2,
  MapPin,
  BookUser,
  MessageSquare,
  Users,
  Briefcase,
  Trophy,
  Award,
  FileSpreadsheet,
  Database,
  Settings,
  LogOut,
  Menu,
  X,
  Wrench,
  Truck,
  Cog,
  PhoneCall,
  ClipboardCheck,
  FileCheck2,
  BadgeDollarSign,
  Clock,
  HardHat,
  Receipt,
  Building2,
  UserCog,
  KeyRound,
  ChevronDown,
  ChevronRight,
  FileSignature,
  FileText,
  Wallet,
  AlertOctagon,
  Globe,
  BarChart3,
  CalendarCheck,
  UserCheck,
  Landmark,
  CreditCard,
  HandCoins,
  FileBarChart2,
  Send,
  FolderArchive,
  Car,
  Percent,
  FileOutput,
  FileInput,
  FileCheck,
  Archive,
  Map as MapIcon,
  UsersRound,
  Fingerprint,
  CalendarOff,
  FileBadge2,
  Banknote,
  Star,
  Crown,
  ListChecks,
  Contact,
  FileClock,
  Navigation,
  Radio,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { invalidateCache } from "@/lib/client-cache";
import { NotificationBell } from "@/components/layout/NotificationBell";
import { AnnouncementBar } from "@/components/layout/AnnouncementBar";
import type { UserProfile } from "@/types/database";

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  roles: string[];
  badgeKey?: "ar_bad_debt" | "hrd_pending_leaves";
  liveDot?: boolean;
}

interface NavGroup {
  id: string;
  title: string;
  items: NavItem[];
}

const SALES_MKT_GROUPS: NavGroup[] = [
  {
    id: "sales-utama",
    title: "Utama",
    items: [
      { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard, roles: ["ADMIN", "MANAGER_SALES", "MANAGER_MARKETING", "MARKETING", "SALES"] },
      { href: "/pengumuman", label: "Pengumuman", icon: Megaphone, roles: ["ADMIN", "MANAGER_MARKETING", "MARKETING", "MANAGER_SALES", "SALES"] },
    ],
  },
  {
    id: "admin-regional",
    title: "Regional 1 & 2",
    items: [
      { href: "/regional?reg=1", label: "Dashboard Regional 1", icon: MapIcon, roles: ["ADMIN"] },
      { href: "/regional?reg=2", label: "Dashboard Regional 2", icon: MapIcon, roles: ["ADMIN"] },
      { href: "/regional/keuangan", label: "Keuangan & Omset", icon: Wallet, roles: ["ADMIN"] },
      { href: "/regional/sales-marketing", label: "Sales & Marketing", icon: BarChart3, roles: ["ADMIN"] },
      { href: "/regional/armada", label: "Armada & Teknisi", icon: Wrench, roles: ["ADMIN"] },
      { href: "/regional/cabang-karyawan", label: "Cabang & Karyawan", icon: Building2, roles: ["ADMIN"] },
    ],
  },
  {
    id: "sales-core",
    title: "Sales",
    items: [
      { href: "/pipeline", label: "Data Leads & Pipeline", icon: ClipboardPlus, roles: ["ADMIN", "MANAGER_SALES", "MANAGER_MARKETING", "MARKETING", "SALES"] },
      { href: "/asisten-sales", label: "Asisten Sales", icon: Sparkles, roles: ["ADMIN", "MANAGER_SALES", "SALES"] },
      { href: "/marketing/seo-geo", label: "SEO & GEO Monitor", icon: Globe, roles: ["SALES", "MANAGER_SALES"] },
      { href: "/marketing/requests", label: "Request Marketing", icon: ListChecks, roles: ["SALES", "MANAGER_SALES"] },
      { href: "/marketing/google-ads", label: "Info Iklan Google Ads", icon: BarChart3, roles: ["SALES"] },
      { href: "/media-sosial", label: "Media Sosial", icon: Share2, roles: ["ADMIN", "MANAGER_SALES", "MARKETING", "SALES"] },
      { href: "/visit-canvasing", label: "Schedule Tugas Visit", icon: MapPin, roles: ["ADMIN", "MANAGER_SALES", "SALES"] },
      { href: "/closing-mesin", label: "Closing Mesin", icon: Printer, roles: ["ADMIN", "MANAGER_SALES", "SALES"] },
      { href: "/insentif-sales", label: "Verifikasi & Batch Insentif", icon: BadgeDollarSign, roles: ["ADMIN", "MANAGER_SALES", "SALES"] },
      { href: "/ranking-sales", label: "Ranking Sales", icon: Trophy, roles: ["ADMIN", "MANAGER_SALES", "MANAGER_MARKETING", "MARKETING", "SALES"] },
      { href: "/approval-center", label: "Antrean Approval", icon: ClipboardCheck, roles: ["ADMIN", "MANAGER_SALES"] },
      { href: "/sales", label: "Sales", icon: Users, roles: ["ADMIN", "MANAGER_SALES"] },
      { href: "/perhitungan-sales", label: "Perhitungan Sales", icon: Settings, roles: ["ADMIN", "MANAGER_SALES"] },
    ],
  },
  {
    id: "marketing-core",
    title: "Marketing",
    items: [
      { href: "/marketing", label: "Marketing", icon: Briefcase, roles: ["ADMIN", "MANAGER_MARKETING"] },
      { href: "/marketing/artikel-web", label: "Update Artikel Web", icon: Globe, roles: ["ADMIN", "MANAGER_MARKETING", "MARKETING"] },
      { href: "/marketing/seo-geo", label: "SEO & GEO Monitor", icon: Sparkles, roles: ["ADMIN", "MANAGER_MARKETING", "MARKETING"] },
      { href: "/marketing/requests", label: "Request Marketing", icon: ListChecks, roles: ["ADMIN", "MANAGER_MARKETING", "MARKETING"] },
      { href: "/marketing/google-ads", label: "Iklan Google Ads", icon: BarChart3, roles: ["ADMIN", "MANAGER_MARKETING", "MARKETING"] },
      { href: "/marketing/budget", label: "Laporan Budget", icon: Wallet, roles: ["ADMIN", "MANAGER_MARKETING"] },
      { href: "/whatsapp-sales", label: "WhatsApp Sales", icon: MessageSquare, roles: ["ADMIN", "MANAGER_SALES", "MANAGER_MARKETING", "MARKETING"] },
      { href: "/ranking-marketing", label: "Ranking Marketing", icon: Award, roles: ["ADMIN", "MANAGER_MARKETING", "MARKETING"] },
      { href: "/perhitungan-marketing", label: "Perhitungan Ranking", icon: Settings, roles: ["ADMIN", "MANAGER_MARKETING"] },
    ],
  },
  {
    id: "laporan-sistem",
    title: "Laporan & Sistem",
    items: [
      { href: "/laporan", label: "Laporan", icon: FileSpreadsheet, roles: ["ADMIN", "MANAGER_SALES", "MANAGER_MARKETING"] },
      { href: "/master-data", label: "Master Data", icon: Database, roles: ["ADMIN"] },
      { href: "/pengaturan", label: "Pengaturan", icon: Settings, roles: ["ADMIN"] },
      { href: "/absensi", label: "Absensi Harian", icon: Fingerprint, roles: ["ADMIN", "MANAGER_SALES", "MANAGER_MARKETING", "MARKETING", "SALES"] },
      { href: "/cuti", label: "Pengajuan Cuti", icon: CalendarOff, roles: ["ADMIN", "MANAGER_SALES", "MANAGER_MARKETING", "MARKETING", "SALES"] },
      { href: "/ganti-password", label: "Ganti Password", icon: KeyRound, roles: ["ADMIN", "MANAGER_SALES", "MANAGER_MARKETING", "MARKETING", "SALES"] },
    ],
  },
];

const TECH_MANAGER_ROLES = ["ADMIN", "MANAGER_TEKNISI"];
const TECH_LEAD_ROLES = ["ADMIN", "MANAGER_TEKNISI", "KEPALA_TEKNISI"];
const TECH_ALL_ROLES = ["ADMIN", "MANAGER_TEKNISI", "KEPALA_TEKNISI", "TEKNISI"];

const TECH_GROUPS: NavGroup[] = [
  {
    id: "tech-analitik",
    title: "Analitik & Ringkasan",
    items: [
      { href: "/teknisi/dashboard", label: "Dashboard Utama", icon: Wrench, roles: TECH_LEAD_ROLES },
      { href: "/teknisi/kpi-teknisi", label: "KPI Teknisi", icon: Award, roles: TECH_LEAD_ROLES },
    ],
  },
  {
    id: "tech-armada",
    title: "Armada & Inventory",
    items: [
      { href: "/teknisi/mesin-sewa", label: "Mesin Sewa", icon: Printer, roles: TECH_LEAD_ROLES },
      { href: "/teknisi/tarik-mesin", label: "Tarik Mesin", icon: Truck, roles: TECH_LEAD_ROLES },
      { href: "/teknisi/pergantian-part", label: "Pergantian Part", icon: Cog, roles: TECH_ALL_ROLES },
    ],
  },
  {
    id: "tech-layanan",
    title: "Layanan & Teknisi",
    items: [
      { href: "/teknisi/service-call", label: "Service Call (Copy Service)", icon: PhoneCall, roles: TECH_ALL_ROLES },
      { href: "/teknisi/laporan-service", label: "Laporan Service (Sewa)", icon: ClipboardCheck, roles: TECH_ALL_ROLES },
      { href: "/teknisi/laporan-pm", label: "Laporan PM", icon: FileCheck2, roles: TECH_ALL_ROLES },
      { href: "/teknisi/kartu-pelanggan", label: "Data Kartu Pelanggan", icon: FileBadge2, roles: TECH_ALL_ROLES },
      { href: "/teknisi/rekap-kunjungan", label: "Rekap Kunjungan", icon: FileSpreadsheet, roles: TECH_LEAD_ROLES },
      { href: "/teknisi/live-tracking", label: "Live GPS Teknisi", icon: Navigation, roles: TECH_LEAD_ROLES, liveDot: true },
      { href: "/teknisi/status-lapangan", label: "Status Lapangan (GPS)", icon: Radio, roles: TECH_ALL_ROLES },
      { href: "/teknisi/visit-customer", label: "Visit Customer Existing", icon: UserCheck, roles: TECH_LEAD_ROLES },
      { href: "/teknisi/distribusi-invoice", label: "Distribusi Invoice", icon: Send, roles: TECH_ALL_ROLES },
      { href: "/teknisi/insentive-service", label: "Insentive Service", icon: BadgeDollarSign, roles: TECH_MANAGER_ROLES },
    ],
  },
  {
    id: "tech-sdm",
    title: "SDM, Cabang & Akses",
    items: [
      { href: "/teknisi/lembur", label: "Monitoring Lembur", icon: Clock, roles: TECH_ALL_ROLES },
      { href: "/teknisi/data-teknisi", label: "Data Teknisi", icon: HardHat, roles: TECH_LEAD_ROLES },
      { href: "/teknisi/claim-operasional", label: "Claim Operasional", icon: Receipt, roles: TECH_ALL_ROLES },
      { href: "/teknisi/visit-cabang", label: "Jadwal Visit Cabang", icon: CalendarCheck, roles: TECH_LEAD_ROLES },
      { href: "/teknisi/cabang", label: "Data Cabang", icon: Building2, roles: TECH_MANAGER_ROLES },
      { href: "/teknisi/users-akses", label: "Users & Akses", icon: UserCog, roles: TECH_MANAGER_ROLES },
      { href: "/absensi", label: "Absensi Harian", icon: Fingerprint, roles: TECH_ALL_ROLES },
      { href: "/cuti", label: "Pengajuan Cuti", icon: CalendarOff, roles: TECH_ALL_ROLES },
      { href: "/ganti-password", label: "Ganti Password", icon: KeyRound, roles: TECH_ALL_ROLES },
    ],
  },
];

const AR_MANAGER_ROLES = ["ADMIN", "MANAGER_AR"];
const AR_ALL_ROLES = ["ADMIN", "MANAGER_AR", "STAFF_AR"];

const AR_GROUPS: NavGroup[] = [
  {
    id: "ar-analitik",
    title: "Analitik AR",
    items: [
      { href: "/ar/dashboard", label: "Dashboard AR", icon: LayoutDashboard, roles: AR_ALL_ROLES },
    ],
  },
  {
    id: "ar-operasional",
    title: "Penagihan & Piutang",
    items: [
      { href: "/ar/kontrak", label: "Kontrak & Billing", icon: FileSignature, roles: AR_ALL_ROLES },
      { href: "/ar/invoice", label: "Daftar Invoice", icon: FileText, roles: AR_ALL_ROLES },
      { href: "/ar/pembayaran", label: "Pembayaran (Cash-In)", icon: Wallet, roles: AR_ALL_ROLES },
      { href: "/ar/piutang-macet", label: "Piutang Macet", icon: AlertOctagon, roles: AR_ALL_ROLES, badgeKey: "ar_bad_debt" },
    ],
  },
  {
    id: "ar-akses",
    title: "Akses & Pengaturan",
    items: [
      { href: "/ar/users", label: "Users & Akses AR", icon: UserCog, roles: AR_MANAGER_ROLES },
      { href: "/absensi", label: "Absensi Harian", icon: Fingerprint, roles: AR_ALL_ROLES },
      { href: "/cuti", label: "Pengajuan Cuti", icon: CalendarOff, roles: AR_ALL_ROLES },
      { href: "/ganti-password", label: "Ganti Password", icon: KeyRound, roles: AR_ALL_ROLES },
    ],
  },
];

const FIN_MANAGER_ROLES = ["ADMIN", "MANAGER_FINANCE"];
const FIN_ALL_ROLES = ["ADMIN", "MANAGER_FINANCE", "STAFF_FINANCE"];

const FIN_GROUPS: NavGroup[] = [
  {
    id: "fin-analitik",
    title: "Analitik Finance",
    items: [
      { href: "/finance/dashboard", label: "Dashboard Finance", icon: LayoutDashboard, roles: FIN_ALL_ROLES },
    ],
  },
  {
    id: "fin-operasional",
    title: "Kas, AP & Pencairan",
    items: [
      { href: "/finance/kas-bank", label: "Kas & Bank Cabang", icon: Landmark, roles: FIN_ALL_ROLES },
      { href: "/finance/hutang-ap", label: "Hutang Supplier (AP)", icon: CreditCard, roles: FIN_ALL_ROLES },
      { href: "/finance/pencairan", label: "Pencairan & Payroll", icon: HandCoins, roles: FIN_ALL_ROLES },
      { href: "/marketing/budget", label: "Laporan Budget Marketing", icon: Wallet, roles: FIN_ALL_ROLES },
      { href: "/finance/laporan", label: "Laporan & Audit Log", icon: FileBarChart2, roles: FIN_ALL_ROLES },
    ],
  },
  {
    id: "fin-akses",
    title: "Akses & Pengaturan",
    items: [
      { href: "/finance/users", label: "Users & Akses Finance", icon: UserCog, roles: FIN_MANAGER_ROLES },
      { href: "/absensi", label: "Absensi Harian", icon: Fingerprint, roles: FIN_ALL_ROLES },
      { href: "/cuti", label: "Pengajuan Cuti", icon: CalendarOff, roles: FIN_ALL_ROLES },
      { href: "/ganti-password", label: "Ganti Password", icon: KeyRound, roles: FIN_ALL_ROLES },
    ],
  },
];

const ADM_ALL_ROLES = ["ADMIN", "ADMINISTRASI"];

const ADM_GROUPS: NavGroup[] = [
  {
    id: "adm-analitik",
    title: "Analitik Administrasi",
    items: [
      { href: "/administrasi/dashboard", label: "Dashboard Admin & GA", icon: LayoutDashboard, roles: ADM_ALL_ROLES },
    ],
  },
  {
    id: "adm-operasional",
    title: "Dokumen & GA",
    items: [
      { href: "/administrasi/surat-jalan", label: "PO, Surat Jalan & BAST", icon: Truck, roles: ADM_ALL_ROLES },
      { href: "/administrasi/distribusi-invoice", label: "Distribusi Invoice", icon: Send, roles: ADM_ALL_ROLES },
      { href: "/administrasi/arsip-surat", label: "Arsip & Nomor Surat", icon: FolderArchive, roles: ADM_ALL_ROLES },
      { href: "/administrasi/aset-ga", label: "Aset & Kendaraan GA", icon: Car, roles: ADM_ALL_ROLES },
    ],
  },
  {
    id: "adm-akses",
    title: "Akun",
    items: [
      { href: "/absensi", label: "Absensi Harian", icon: Fingerprint, roles: ADM_ALL_ROLES },
      { href: "/cuti", label: "Pengajuan Cuti", icon: CalendarOff, roles: ADM_ALL_ROLES },
      { href: "/ganti-password", label: "Ganti Password", icon: KeyRound, roles: ADM_ALL_ROLES },
    ],
  },
];

const TAX_ALL_ROLES = ["ADMIN", "MANAGER_FINANCE", "TAX"];

const TAX_GROUPS: NavGroup[] = [
  {
    id: "tax-analitik",
    title: "Analitik Pajak",
    items: [
      { href: "/tax/dashboard", label: "Dashboard Pajak", icon: Percent, roles: TAX_ALL_ROLES },
    ],
  },
  {
    id: "tax-faktur",
    title: "PPN & PPh 23",
    items: [
      { href: "/tax/ppn-keluaran", label: "Faktur Pajak Keluaran", icon: FileOutput, roles: TAX_ALL_ROLES },
      { href: "/tax/ppn-masukan", label: "Faktur Pajak Masukan", icon: FileInput, roles: TAX_ALL_ROLES },
      { href: "/tax/pph23", label: "Bukti Potong PPh 23", icon: FileCheck, roles: TAX_ALL_ROLES },
    ],
  },
  {
    id: "tax-spt",
    title: "SPT & Pelaporan",
    items: [
      { href: "/tax/spt", label: "Rekap PPh 21 & SPT", icon: Archive, roles: TAX_ALL_ROLES },
      { href: "/absensi", label: "Absensi Harian", icon: Fingerprint, roles: TAX_ALL_ROLES },
      { href: "/cuti", label: "Pengajuan Cuti", icon: CalendarOff, roles: TAX_ALL_ROLES },
      { href: "/ganti-password", label: "Ganti Password", icon: KeyRound, roles: TAX_ALL_ROLES },
    ],
  },
];

const REGIONAL_GROUPS: NavGroup[] = [
  {
    id: "regional-1-menu",
    title: "Regional 1",
    items: [
      { href: "/regional", label: "Dashboard Ringkasan", icon: LayoutDashboard, roles: ["REGIONAL_1"] },
      { href: "/regional/keuangan", label: "Keuangan & Omset", icon: Wallet, roles: ["REGIONAL_1"] },
      { href: "/regional/sales-marketing", label: "Sales & Marketing", icon: BarChart3, roles: ["REGIONAL_1"] },
      { href: "/regional/armada", label: "Armada & Teknisi", icon: Wrench, roles: ["REGIONAL_1"] },
      { href: "/teknisi/kpi-teknisi", label: "KPI Teknisi", icon: Award, roles: ["REGIONAL_1"] },
      { href: "/teknisi/live-tracking", label: "Live GPS Teknisi", icon: Navigation, roles: ["REGIONAL_1"], liveDot: true },
      { href: "/regional/cabang-karyawan", label: "Cabang & Karyawan", icon: Building2, roles: ["REGIONAL_1"] },
      { href: "/approval-center", label: "Antrean Approval", icon: ClipboardCheck, roles: ["REGIONAL_1"] },
    ],
  },
  {
    id: "regional-2-menu",
    title: "Regional 2",
    items: [
      { href: "/regional", label: "Dashboard Ringkasan", icon: LayoutDashboard, roles: ["REGIONAL_2"] },
      { href: "/regional/keuangan", label: "Keuangan & Omset", icon: Wallet, roles: ["REGIONAL_2"] },
      { href: "/regional/sales-marketing", label: "Sales & Marketing", icon: BarChart3, roles: ["REGIONAL_2"] },
      { href: "/regional/armada", label: "Armada & Teknisi", icon: Wrench, roles: ["REGIONAL_2"] },
      { href: "/teknisi/kpi-teknisi", label: "KPI Teknisi", icon: Award, roles: ["REGIONAL_2"] },
      { href: "/teknisi/live-tracking", label: "Live GPS Teknisi", icon: Navigation, roles: ["REGIONAL_2"], liveDot: true },
      { href: "/regional/cabang-karyawan", label: "Cabang & Karyawan", icon: Building2, roles: ["REGIONAL_2"] },
      { href: "/approval-center", label: "Antrean Approval", icon: ClipboardCheck, roles: ["REGIONAL_2"] },
    ],
  },
  {
    id: "regional-akun",
    title: "Akun",
    items: [
      { href: "/absensi", label: "Absensi Harian", icon: Fingerprint, roles: ["REGIONAL_1", "REGIONAL_2"] },
      { href: "/cuti", label: "Pengajuan Cuti", icon: CalendarOff, roles: ["REGIONAL_1", "REGIONAL_2"] },
      { href: "/ganti-password", label: "Ganti Password", icon: KeyRound, roles: ["REGIONAL_1", "REGIONAL_2"] },
    ],
  },
];

const HRD_ALL_ROLES = ["ADMIN", "HRD"];

const HRD_GROUPS: NavGroup[] = [
  {
    id: "hrd-analitik",
    title: "Analitik HRD",
    items: [
      { href: "/hrd/dashboard", label: "Dashboard HRD & SDM", icon: LayoutDashboard, roles: HRD_ALL_ROLES },
    ],
  },
  {
    id: "hrd-sdm",
    title: "Karyawan & Kehadiran",
    items: [
      { href: "/hrd/karyawan", label: "Data Karyawan", icon: UsersRound, roles: HRD_ALL_ROLES },
      { href: "/hrd/absensi", label: "Absensi & Kehadiran", icon: Fingerprint, roles: HRD_ALL_ROLES },
      { href: "/hrd/cuti", label: "Cuti & Izin", icon: CalendarOff, roles: HRD_ALL_ROLES, badgeKey: "hrd_pending_leaves" },
      { href: "/approval-center", label: "Antrean Approval (Tahap 3)", icon: ClipboardCheck, roles: HRD_ALL_ROLES, badgeKey: "hrd_pending_leaves" },
      { href: "/hrd/kontrak", label: "Kontrak PKWT", icon: FileBadge2, roles: HRD_ALL_ROLES },
    ],
  },
  {
    id: "hrd-payroll",
    title: "Payroll & Evaluasi",
    items: [
      { href: "/hrd/payroll-lembur", label: "Rekap Payroll & Lembur", icon: Banknote, roles: HRD_ALL_ROLES },
      { href: "/hrd/evaluasi", label: "Evaluasi KPI", icon: Star, roles: HRD_ALL_ROLES },
      { href: "/absensi", label: "Absensi Harian", icon: Fingerprint, roles: HRD_ALL_ROLES },
      { href: "/cuti", label: "Pengajuan Cuti", icon: CalendarOff, roles: HRD_ALL_ROLES },
      { href: "/ganti-password", label: "Ganti Password", icon: KeyRound, roles: HRD_ALL_ROLES },
    ],
  },
];

const OWNER_ASSISTANT_ROLES = ["ADMIN", "OWNER", "SEKRETARIS_OWNER"];

const OWNER_GROUPS: NavGroup[] = [
  {
    id: "owner-utama",
    title: "Personal Asisten Owner",
    items: [
      { href: "/owner-assistant", label: "Dashboard Owner", icon: Crown, roles: OWNER_ASSISTANT_ROLES },
      { href: "/owner-assistant?tab=agenda", label: "Agenda Owner", icon: CalendarCheck, roles: OWNER_ASSISTANT_ROLES },
      { href: "/owner-assistant?tab=instruksi", label: "Instruksi Owner", icon: ClipboardCheck, roles: OWNER_ASSISTANT_ROLES },
      { href: "/owner-assistant?tab=followup", label: "Follow-up Tugas", icon: FileClock, roles: OWNER_ASSISTANT_ROLES },
      { href: "/owner-assistant?tab=komunikasi", label: "Komunikasi Penting", icon: MessageSquare, roles: OWNER_ASSISTANT_ROLES },
    ],
  },
  {
    id: "owner-administrasi",
    title: "Relasi, Arsip & Laporan",
    items: [
      { href: "/owner-assistant?tab=kontak", label: "Kontak Penting", icon: Contact, roles: OWNER_ASSISTANT_ROLES },
      { href: "/owner-assistant?tab=dokumen", label: "Dokumen & Arsip", icon: FolderArchive, roles: OWNER_ASSISTANT_ROLES },
      { href: "/owner-assistant?tab=laporan", label: "Laporan Harian & Mingguan", icon: FileBarChart2, roles: OWNER_ASSISTANT_ROLES },
      { href: "/marketing/budget", label: "Laporan Budget Marketing", icon: Wallet, roles: ["ADMIN", "SEKRETARIS_OWNER"] },
      { href: "/owner-assistant?tab=checklist", label: "Checklist Rutin", icon: ListChecks, roles: OWNER_ASSISTANT_ROLES },
      { href: "/absensi", label: "Absensi Harian", icon: Fingerprint, roles: OWNER_ASSISTANT_ROLES },
      { href: "/cuti", label: "Pengajuan Cuti", icon: CalendarOff, roles: OWNER_ASSISTANT_ROLES },
      { href: "/ganti-password", label: "Ganti Password", icon: KeyRound, roles: OWNER_ASSISTANT_ROLES },
    ],
  },
];

function isItemActive(path: string, href: string): boolean {
  const cleanHref = href.split("?")[0];
  if (cleanHref === "/marketing" || cleanHref === "/regional") return path === cleanHref;
  return path === cleanHref || path.startsWith(cleanHref + "/");
}

export function ErpShell({ profile, children }: { profile: UserProfile; children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pendingHref, setPendingHref] = useState<string | null>(null);

  const isAdmin = profile.role === "ADMIN";
  const isTechOnlyRole =
    profile.role === "MANAGER_TEKNISI" ||
    profile.role === "KEPALA_TEKNISI" ||
    profile.role === "TEKNISI";
  const isArOnlyRole = profile.role === "MANAGER_AR" || profile.role === "STAFF_AR";
  const isManagerFinance = profile.role === "MANAGER_FINANCE";
  const isFinOnlyRole = profile.role === "MANAGER_FINANCE" || profile.role === "STAFF_FINANCE";
  const isAdmOnlyRole = profile.role === "ADMINISTRASI";
  const isTaxOnlyRole = profile.role === "TAX";
  const isRegional1Role = profile.role === "REGIONAL_1";
  const isRegional2Role = profile.role === "REGIONAL_2";
  const isRegionalOnlyRole = isRegional1Role || isRegional2Role;
  const isHrdOnlyRole = profile.role === "HRD";
  const isOwnerOnlyRole = profile.role === "OWNER" || profile.role === "SEKRETARIS_OWNER";
  const canAccessAr = isAdmin || isArOnlyRole;
  const canAccessHrd = isAdmin || isHrdOnlyRole;

  const [arBadDebtCount, setArBadDebtCount] = useState<number>(0);
  const [hrdPendingLeaves, setHrdPendingLeaves] = useState<number>(0);

  const [adminTab, setAdminTab] = useState<"sales" | "teknisi" | "ar" | "finance" | "adm" | "tax" | "hrd" | "owner">(() =>
    pathname.startsWith("/owner-assistant")
      ? "owner"
      : pathname.startsWith("/hrd")
        ? "hrd"
        : pathname.startsWith("/tax")
          ? "tax"
          : pathname.startsWith("/administrasi")
            ? "adm"
            : pathname.startsWith("/finance")
              ? "finance"
              : pathname.startsWith("/ar")
                ? "ar"
                : pathname.startsWith("/teknisi")
                  ? "teknisi"
                  : "sales"
  );

  const [finTab, setFinTab] = useState<"finance" | "tax">(() =>
    pathname.startsWith("/tax") ? "tax" : "finance"
  );

  // Sinkronkan tab Admin & Manager Finance otomatis mengikuti URL aktif
  useEffect(() => {
    setPendingHref(null);
    if (isAdmin) {
      setAdminTab(
        pathname.startsWith("/owner-assistant")
          ? "owner"
          : pathname.startsWith("/hrd")
            ? "hrd"
            : pathname.startsWith("/tax")
              ? "tax"
              : pathname.startsWith("/administrasi")
                ? "adm"
                : pathname.startsWith("/finance")
                  ? "finance"
                  : pathname.startsWith("/ar")
                    ? "ar"
                    : pathname.startsWith("/teknisi")
                      ? "teknisi"
                      : "sales"
      );
    } else if (isManagerFinance) {
      setFinTab(pathname.startsWith("/tax") ? "tax" : "finance");
    }
  }, [pathname, isAdmin, isManagerFinance]);

  // Muat badge jumlah pengajuan cuti/izin menunggu untuk sidebar HRD
  useEffect(() => {
    if (!canAccessHrd) return;
    let active = true;
    fetch("/api/hrd/dashboard?summaryOnly=1")
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (active && j && typeof j.pendingLeavesCount === "number") {
          setHrdPendingLeaves(j.pendingLeavesCount);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [canAccessHrd, pathname]);

  // Muat badge jumlah piutang macet (>60 hari) untuk sidebar AR
  useEffect(() => {
    if (!canAccessAr) return;
    let active = true;
    fetch("/api/ar/dashboard?summaryOnly=1")
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (active && j && typeof j.badDebtCount === "number") {
          setArBadDebtCount(j.badDebtCount);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [canAccessAr, pathname]);

  const visibleSalesGroups = useMemo(
    () =>
      SALES_MKT_GROUPS.map((g) => ({
        ...g,
        items: g.items.filter((m) => m.roles.includes(profile.role)),
      })).filter((g) => g.items.length > 0),
    [profile.role]
  );

  const visibleTechGroups = useMemo(
    () =>
      TECH_GROUPS.map((g) => ({
        ...g,
        items: g.items.filter((m) => m.roles.includes(profile.role)),
      })).filter((g) => g.items.length > 0),
    [profile.role]
  );

  const visibleArGroups = useMemo(
    () =>
      AR_GROUPS.map((g) => ({
        ...g,
        items: g.items.filter((m) => m.roles.includes(profile.role)),
      })).filter((g) => g.items.length > 0),
    [profile.role]
  );

  const visibleFinGroups = useMemo(
    () =>
      FIN_GROUPS.map((g) => ({
        ...g,
        items: g.items.filter((m) => m.roles.includes(profile.role)),
      })).filter((g) => g.items.length > 0),
    [profile.role]
  );

  const visibleAdmGroups = useMemo(
    () =>
      ADM_GROUPS.map((g) => ({
        ...g,
        items: g.items.filter((m) => m.roles.includes(profile.role)),
      })).filter((g) => g.items.length > 0),
    [profile.role]
  );

  const visibleTaxGroups = useMemo(
    () =>
      TAX_GROUPS.map((g) => ({
        ...g,
        items: g.items.filter((m) => m.roles.includes(profile.role)),
      })).filter((g) => g.items.length > 0),
    [profile.role]
  );

  const visibleRegionalGroups = useMemo(
    () =>
      REGIONAL_GROUPS.map((g) => ({
        ...g,
        items: g.items.filter((m) => m.roles.includes(profile.role)),
      })).filter((g) => g.items.length > 0),
    [profile.role]
  );

  const visibleHrdGroups = useMemo(
    () =>
      HRD_GROUPS.map((g) => ({
        ...g,
        items: g.items.filter((m) => m.roles.includes(profile.role)),
      })).filter((g) => g.items.length > 0),
    [profile.role]
  );

  const visibleOwnerGroups = useMemo(
    () =>
      OWNER_GROUPS.map((g) => ({
        ...g,
        items: g.items.filter((m) => m.roles.includes(profile.role)),
      })).filter((g) => g.items.length > 0),
    [profile.role]
  );

  const activeGroups = useMemo(() => {
    if (isOwnerOnlyRole) return visibleOwnerGroups;
    if (isHrdOnlyRole) return visibleHrdGroups;
    if (isRegionalOnlyRole) return visibleRegionalGroups;
    if (isTaxOnlyRole) return visibleTaxGroups;
    if (isAdmOnlyRole) return visibleAdmGroups;
    if (isManagerFinance) return finTab === "tax" ? visibleTaxGroups : visibleFinGroups;
    if (isFinOnlyRole) return visibleFinGroups;
    if (isArOnlyRole) return visibleArGroups;
    if (isTechOnlyRole) return visibleTechGroups;
    if (isAdmin) {
      if (adminTab === "owner") return visibleOwnerGroups;
      if (adminTab === "hrd") return visibleHrdGroups;
      if (adminTab === "tax") return visibleTaxGroups;
      if (adminTab === "adm") return visibleAdmGroups;
      if (adminTab === "finance") return visibleFinGroups;
      if (adminTab === "ar") return visibleArGroups;
      if (adminTab === "teknisi") return visibleTechGroups;
      return visibleSalesGroups;
    }
    return visibleSalesGroups;
  }, [isOwnerOnlyRole, isHrdOnlyRole, isRegionalOnlyRole, isTaxOnlyRole, isAdmOnlyRole, isManagerFinance, finTab, isFinOnlyRole, isArOnlyRole, isTechOnlyRole, isAdmin, adminTab, visibleOwnerGroups, visibleHrdGroups, visibleRegionalGroups, visibleTaxGroups, visibleAdmGroups, visibleFinGroups, visibleArGroups, visibleTechGroups, visibleSalesGroups]);

  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    const allGroups = [...SALES_MKT_GROUPS, ...TECH_GROUPS, ...AR_GROUPS, ...FIN_GROUPS, ...ADM_GROUPS, ...TAX_GROUPS, ...REGIONAL_GROUPS, ...HRD_GROUPS, ...OWNER_GROUPS];
    for (const g of allGroups) {
      if (g.items.some((it) => isItemActive(pathname, it.href))) {
        initial[g.id] = true;
      }
    }
    return initial;
  });

  // Pastikan grup yang memuat route aktif selalu terbuka saat berpindah halaman atau tab
  useEffect(() => {
    const matchedIds = activeGroups
      .filter((g) => g.items.some((it) => isItemActive(pathname, it.href)))
      .map((g) => g.id);

    setOpenGroups((prev) => {
      const next = { ...prev };
      if (matchedIds.length > 0) {
        for (const id of matchedIds) next[id] = true;
      } else if (activeGroups[0]) {
        next[activeGroups[0].id] = true;
      }
      return next;
    });
  }, [pathname, activeGroups]);

  const allAllowedItems = useMemo(() => {
    const combined = [...visibleSalesGroups, ...visibleTechGroups, ...visibleArGroups, ...visibleFinGroups, ...visibleAdmGroups, ...visibleTaxGroups, ...visibleRegionalGroups, ...visibleHrdGroups, ...visibleOwnerGroups].flatMap((g) => g.items);
    return combined;
  }, [visibleSalesGroups, visibleTechGroups, visibleArGroups, visibleFinGroups, visibleAdmGroups, visibleTaxGroups, visibleRegionalGroups, visibleHrdGroups, visibleOwnerGroups]);

  const defaultHome = isOwnerOnlyRole
    ? "/owner-assistant"
    : isHrdOnlyRole
      ? "/hrd/dashboard"
    : isRegional1Role
      ? "/regional?reg=1"
      : isRegional2Role
        ? "/regional?reg=2"
        : isTaxOnlyRole
          ? "/tax/dashboard"
          : isAdmOnlyRole
            ? "/administrasi/dashboard"
            : isFinOnlyRole
              ? "/finance/dashboard"
              : isArOnlyRole
                ? "/ar/dashboard"
                : profile.role === "TEKNISI"
                  ? "/teknisi/service-call"
                  : isTechOnlyRole
                    ? "/teknisi/dashboard"
                    : "/dashboard";
  const isRouteAllowed =
    pathname === "/" || allAllowedItems.some((m) => isItemActive(pathname, m.href));

  useEffect(() => {
    if (!isRouteAllowed) {
      router.replace(defaultHome);
    }
  }, [isRouteAllowed, router, defaultHome]);

  async function handleLogout() {
    invalidateCache();
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  }

  function toggleGroup(id: string) {
    setOpenGroups((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  const currentPath = pendingHref || pathname;

  return (
    <div className="min-h-screen flex bg-[#F4F8FC]">
      {/* Sidebar Navy Blue */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 bg-[#0B1F3A] text-white transform transition-transform lg:static lg:translate-x-0 flex flex-col ${
          open ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        {/* Header Logo */}
        <div className="h-14 px-4 flex items-center justify-between border-b border-white/10 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <img src="/logo-aufa.png" alt="Aufa Jaya" className="w-8 h-8 rounded-lg object-contain shrink-0" />
            <div className="min-w-0">
              <p className="font-bold text-base tracking-tight leading-tight truncate">Aufa Jaya</p>
              <p className="text-[11px] text-sky-300 leading-tight truncate">
                {isOwnerOnlyRole || (isAdmin && adminTab === "owner")
                  ? "Personal Asisten Owner"
                  : isHrdOnlyRole || (isAdmin && adminTab === "hrd")
                    ? "HRD & SDM"
                  : isRegional1Role
                    ? "Executive Regional 1"
                    : isRegional2Role
                      ? "Executive Regional 2"
                      : isTaxOnlyRole || (isAdmin && adminTab === "tax") || (isManagerFinance && finTab === "tax")
                        ? "Perpajakan (Tax)"
                        : isAdmOnlyRole || (isAdmin && adminTab === "adm")
                          ? "Administrasi & GA"
                          : isFinOnlyRole || (isAdmin && adminTab === "finance")
                            ? "Finance & Treasury"
                            : isArOnlyRole || (isAdmin && adminTab === "ar")
                              ? "Account Receivable"
                              : isTechOnlyRole || (isAdmin && adminTab === "teknisi")
                                ? "Technical Operations"
                                : "Enterprise ERP System"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Tutup menu"
            className="lg:hidden text-slate-300 hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Tab Switcher 7 Divisi (Khusus ADMIN) */}
        {isAdmin && (
          <div className="px-2.5 pt-2.5 pb-2 border-b border-white/10 shrink-0">
            <div
              role="tablist"
              aria-label="Pilih divisi menu"
              className="grid grid-cols-4 gap-1 rounded-xl bg-white/10 p-1"
            >
              {[
                { key: "sales", label: "Sales & Marketing" },
                { key: "teknisi", label: "Teknisi" },
                { key: "ar", label: "AR" },
                { key: "finance", label: "Finance" },
                { key: "adm", label: "Admin" },
                { key: "tax", label: "Tax" },
                { key: "hrd", label: "HRD" },
                { key: "owner", label: "Owner PA" },
              ].map((t) => (
                <button
                  key={t.key}
                  type="button"
                  role="tab"
                  aria-selected={adminTab === t.key}
                  onClick={() => setAdminTab(t.key as "sales" | "teknisi" | "ar" | "finance" | "adm" | "tax" | "hrd" | "owner")}
                  className={`py-1.5 px-1 rounded-lg text-[9.5px] leading-tight text-center flex items-center justify-center font-semibold transition-colors cursor-pointer ${
                    adminTab === t.key
                      ? "bg-sky-500 text-white shadow-sm"
                      : "text-slate-200 hover:bg-white/10"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Tab Switcher Finance & Tax (Khusus MANAGER_FINANCE) */}
        {isManagerFinance && (
          <div className="px-2.5 pt-2.5 pb-2 border-b border-white/10 shrink-0">
            <div
              role="tablist"
              aria-label="Pilih divisi Finance atau Tax"
              className="grid grid-cols-2 gap-1 rounded-xl bg-white/10 p-1"
            >
              {[
                { key: "finance", label: "Finance" },
                { key: "tax", label: "Perpajakan (Tax)" },
              ].map((t) => (
                <button
                  key={t.key}
                  type="button"
                  role="tab"
                  aria-selected={finTab === t.key}
                  onClick={() => setFinTab(t.key as "finance" | "tax")}
                  className={`py-1.5 px-2 rounded-lg text-[10px] font-semibold transition-colors cursor-pointer ${
                    finTab === t.key
                      ? "bg-sky-500 text-white shadow-sm"
                      : "text-slate-200 hover:bg-white/10"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Collapsible Navigation Groups */}
        <nav className="flex-1 px-2.5 py-2 overflow-y-auto divide-y divide-white/10">
          {activeGroups.map((group) => {
            const isOpen = Boolean(openGroups[group.id]);
            const hasActiveChild = group.items.some((it) => isItemActive(currentPath, it.href));

            return (
              <div key={group.id} className="py-1.5 first:pt-0.5">
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => toggleGroup(group.id)}
                  className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-[11px] font-bold tracking-wider uppercase transition-colors cursor-pointer ${
                    hasActiveChild
                      ? "text-sky-300 hover:bg-white/5"
                      : "text-slate-300/80 hover:text-white hover:bg-white/5"
                  }`}
                >
                  <span>{group.title}</span>
                  {isOpen ? (
                    <ChevronDown className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  )}
                </button>

                {isOpen && (
                  <div className="mt-1 space-y-0.5">
                    {group.items.map((item) => {
                      const Icon = item.icon;
                      const active = isItemActive(currentPath, item.href);
                      return (
                        <Link
                          key={`${group.id}-${item.href}`}
                          href={item.href}
                          prefetch={false}
                          onClick={() => {
                            setOpen(false);
                            if (item.href !== pathname) setPendingHref(item.href);
                          }}
                          className={`flex items-center gap-2.5 px-3 py-2 rounded-xl text-[13px] font-medium transition-colors ${
                            active
                              ? "bg-sky-500 text-white shadow-sm"
                              : "text-slate-200 hover:bg-white/10"
                          }`}
                        >
                          <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                          <span className="flex-1 text-[12.5px] leading-snug break-words">{item.label}</span>
                          {item.liveDot && (
                            <span
                              className="w-2 h-2 rounded-full bg-emerald-400 shrink-0"
                              aria-hidden="true"
                            />
                          )}
                          {item.badgeKey === "ar_bad_debt" && arBadDebtCount > 0 && (
                            <span className="px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-bold leading-none">
                              {arBadDebtCount}
                            </span>
                          )}
                          {item.badgeKey === "hrd_pending_leaves" && hrdPendingLeaves > 0 && (
                            <span className="px-1.5 py-0.5 rounded-full bg-amber-500 text-white text-[10px] font-bold leading-none">
                              {hrdPendingLeaves}
                            </span>
                          )}
                        </Link>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </nav>

        {/* User Profile & Logout */}
        <div className="p-2.5 border-t border-white/10 shrink-0">
          <div className="px-3 py-2 mb-1.5 rounded-xl bg-white/5">
            <p className="text-xs font-semibold truncate">{profile.full_name}</p>
            <p className="text-[11px] text-sky-300">
              {profile.role === "SEKRETARIS_OWNER" ? "Personal Asisten Owner" : profile.role}
            </p>
            {profile.role === "MARKETING" && profile.is_acoid_manager && (
              <span className="inline-flex items-center mt-1 px-2 py-0.5 rounded-full bg-amber-400/20 border border-amber-400/50 text-amber-300 text-[10px] font-bold">
                &#9733; Pengelola Web Acoid
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-[13px] font-medium text-rose-300 hover:bg-rose-500/15 transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" aria-hidden="true" />
            <span>Logout</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        {pendingHref && (
          <div className="fixed top-0 left-0 right-0 z-50 h-0.5 bg-sky-500 animate-pulse" />
        )}
        <header className="h-16 bg-white border-b border-slate-200/80 px-4 lg:px-6 flex items-center justify-between sticky top-0 z-30">
          <button
            type="button"
            onClick={() => setOpen(true)}
            aria-label="Buka menu"
            className="lg:hidden p-2 rounded-lg hover:bg-slate-100 cursor-pointer"
          >
            <Menu className="w-5 h-5 text-slate-700" aria-hidden="true" />
          </button>
          <div className="text-sm text-slate-500 hidden sm:block">
            Aufa Jaya Management System — Real-time ERP Dashboard
          </div>
          <div className="flex items-center gap-2">
            <NotificationBell userId={profile.id} />
            {profile.role === "MARKETING" && profile.is_acoid_manager && (
              <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-100 border border-amber-400 text-amber-800">
                &#9733; Pengelola Web Acoid
              </span>
            )}
            <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold bg-sky-100 text-[#0B1F3A]">
              Role: {profile.role === "SEKRETARIS_OWNER" ? "Personal Asisten Owner" : profile.role}
            </span>
          </div>
        </header>
        <AnnouncementBar role={profile.role} />
        <main className="flex-1 p-4 lg:p-6 overflow-x-hidden">{isRouteAllowed ? children : null}</main>
      </div>
    </div>
  );
}
