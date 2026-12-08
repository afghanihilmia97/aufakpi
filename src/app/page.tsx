import Link from "next/link";
import {
  ArrowRight,
  Building2,
  FileCheck2,
  FileText,
  FolderArchive,
  KeyRound,
  Landmark,
  Lock,
  Map as MapIcon,
  Megaphone,
  Percent,
  ShieldCheck,
  TrendingUp,
  UsersRound,
  Wrench,
} from "lucide-react";
import { getSessionProfile } from "@/lib/auth-server";
import type { UserRole } from "@/types/database";

function getDashboardHrefByRole(role?: UserRole | null): string {
  switch (role) {
    case "OWNER":
    case "SEKRETARIS_OWNER":
      return "/owner-assistant";
    case "HRD":
      return "/hrd/dashboard";
    case "REGIONAL_1":
      return "/regional?reg=1";
    case "REGIONAL_2":
      return "/regional?reg=2";
    case "TAX":
      return "/tax/dashboard";
    case "ADMINISTRASI":
      return "/administrasi/dashboard";
    case "MANAGER_FINANCE":
    case "STAFF_FINANCE":
      return "/finance/dashboard";
    case "MANAGER_AR":
    case "STAFF_AR":
      return "/ar/dashboard";
    case "MANAGER_TEKNISI":
    case "KEPALA_TEKNISI":
      return "/teknisi/dashboard";
    case "TEKNISI":
      return "/teknisi/service-call";
    default:
      return "/dashboard";
  }
}

const HERO_STATS = [
  {
    value: "9 Modul Divisi",
    subtitle: "Terintegrasi End-to-End",
  },
  {
    value: "12 Cabang",
    subtitle: "Operasional Nasional",
  },
  {
    value: "2 Wilayah",
    subtitle: "Executive Regional 1 & 2",
  },
  {
    value: "Real-time",
    subtitle: "Monitoring & Notifikasi",
  },
];

const ECOSYSTEM_DIVISIONS = [
  {
    number: "01",
    title: "Divisi Sales",
    description:
      "Pipeline prospek, Closing Mesin, Visit/Canvasing GPS, Asisten Sales & Ranking.",
    icon: TrendingUp,
  },
  {
    number: "02",
    title: "Divisi Marketing",
    description:
      "Pengelola Web Acoid, WhatsApp Sales Live Inbox, Iklan Google Ads & Artikel Web.",
    icon: Megaphone,
  },
  {
    number: "03",
    title: "Technical Operations",
    description:
      "Manajemen Mesin Sewa, Service Call (Copy Service), Laporan Service (Sewa), Laporan PM, Part & Distribusi Invoice.",
    icon: Wrench,
  },
  {
    number: "04",
    title: "Account Receivable (AR)",
    description:
      "Kontrak & Billing Counter otomatis, Daftar Invoice, Cash-In & Monitoring Piutang Macet.",
    icon: FileText,
  },
  {
    number: "05",
    title: "Finance & Cashflow",
    description:
      "Saldo Kas & Bank, Hutang Supplier (AP), Pencairan Claim/Payroll & Laporan Laba Rugi.",
    icon: Landmark,
  },
  {
    number: "06",
    title: "Administrasi & GA",
    description:
      "Proses PO, Surat Jalan & BAST, Penomoran Surat Resmi, Arsip Kontrak & Aset Cabang.",
    icon: FolderArchive,
  },
  {
    number: "07",
    title: "Perpajakan (Tax)",
    description:
      "Faktur Pajak PPN Keluaran/Masukan, Monitoring Bupot PPh 23, SPT & Export Coretax.",
    icon: Percent,
  },
  {
    number: "08",
    title: "HRD & SDM",
    description:
      "Data Karyawan lintas cabang, Absensi, Approval Cuti/Izin, Kontrak PKWT & Evaluasi KPI.",
    icon: UsersRound,
  },
  {
    number: "09",
    title: "Regional 1 & 2",
    description:
      "Ringkasan 12 KPI eksekutif lintas divisi (Omset, Laba Rugi, Leads, Closing & Armada) per wilayah.",
    icon: MapIcon,
  },
];

const SECURITY_FEATURES = [
  {
    title: "Enkripsi & SSL",
    description:
      "Seluruh pertukaran data antara perangkat karyawan dan server dilindungi koneksi HTTPS terenkripsi.",
    icon: Lock,
  },
  {
    title: "Otentikasi NIP & Rate Limit",
    description:
      "Login berbasis NIP resmi perusahaan dilengkapi pembatasan percobaan masuk untuk mencegah akses tidak sah.",
    icon: KeyRound,
  },
  {
    title: "Audit Log Aktivitas",
    description:
      "Setiap penambahan, perubahan, dan penghapusan data tercatat lengkap beserta aktor dan stempel waktu.",
    icon: FileCheck2,
  },
  {
    title: "Otorisasi RBAC Multi-Divisi",
    description:
      "Pemisahan hak akses ketat per peran dan cabang di seluruh 9 divisi dengan isolasi data otomatis.",
    icon: ShieldCheck,
  },
];

export default async function HomePage() {
  let profile = null;
  try {
    profile = await getSessionProfile();
  } catch {
    profile = null;
  }

  const isLoggedIn = Boolean(profile);
  const ctaHref = isLoggedIn ? getDashboardHrefByRole(profile?.role) : "/login";
  const topButtonLabel = isLoggedIn ? "Buka Dashboard" : "Masuk (Login)";
  const heroButtonLabel = isLoggedIn ? "Buka Dashboard" : "Masuk ke Sistem (NIP)";

  return (
    <div className="min-h-screen bg-white text-slate-900 flex flex-col">
      {/* Top Corporate Bar */}
      <div className="bg-[#0B1F3A] text-white border-b border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-9 flex items-center justify-between text-[11px] sm:text-xs tracking-wider">
          <div className="flex items-center gap-2 font-semibold uppercase">
            <Building2 className="w-3.5 h-3.5 text-[#F59E0B] shrink-0" aria-hidden="true" />
            <span>PT AUFA JAYA INDONESIA</span>
          </div>
          <span className="hidden sm:inline text-slate-300 font-medium">
            Enterprise ERP Portal
          </span>
        </div>
      </div>

      {/* Main Navbar */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <Link
            href="/"
            className="flex items-center gap-3 min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B1F3A] rounded-lg"
          >
            <img
              src="/logo-aufa.png"
              alt="Aufa Jaya"
              className="w-10 h-10 rounded-xl object-contain shrink-0"
            />
            <div className="min-w-0">
              <p className="text-sm sm:text-base font-bold text-[#0B1F3A] leading-tight truncate">
                Aufa Jaya Management System
              </p>
              <p className="text-[11px] text-slate-500 leading-tight truncate">
                Enterprise ERP &amp; KPI Portal
              </p>
            </div>
          </Link>

          <nav
            aria-label="Navigasi utama"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600"
          >
            <a
              href="#tentang"
              className="hover:text-[#0B1F3A] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B1F3A] rounded"
            >
              Tentang
            </a>
            <a
              href="#divisi"
              className="hover:text-[#0B1F3A] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B1F3A] rounded"
            >
              9 Divisi
            </a>
            <a
              href="#keamanan"
              className="hover:text-[#0B1F3A] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B1F3A] rounded"
            >
              Keamanan
            </a>
          </nav>

          <Link
            href={ctaHref}
            className="inline-flex items-center justify-center px-4 py-2 rounded-xl bg-[#D97706] hover:bg-[#B45309] text-white font-semibold text-sm shadow-sm transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#D97706]"
          >
            {topButtonLabel}
          </Link>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero Section */}
        <section id="tentang" className="bg-white border-b border-slate-200/80">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-12 pb-14 sm:pt-16 sm:pb-20 lg:pt-20 lg:pb-24">
            <div className="max-w-4xl mx-auto text-center space-y-6">
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#F1F5F9] border border-slate-200 text-[#0B1F3A] text-xs font-semibold tracking-wide">
                <span className="w-2 h-2 rounded-full bg-[#D97706]" aria-hidden="true" />
                <span>PT Aufa Jaya Indonesia • Enterprise ERP System</span>
              </div>

              <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold text-[#0B1F3A] tracking-tight leading-[1.15]">
                Satu Platform Terpadu untuk Seluruh Operasional PT Aufa Jaya Indonesia
              </h1>

              <p className="text-base sm:text-lg text-slate-600 leading-relaxed max-w-3xl mx-auto">
                Mengintegrasikan Sales, Marketing, Technical Operations, Account Receivable,
                Finance, Administrasi &amp; GA, Perpajakan, HRD, hingga Monitoring Regional 1 &amp; 2
                dalam satu sistem real-time.
              </p>

              <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                <Link
                  href={ctaHref}
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#0B1F3A] hover:bg-[#122C52] text-white font-semibold text-sm sm:text-base shadow-sm transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#0B1F3A]"
                >
                  <span>{heroButtonLabel}</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </Link>
                <a
                  href="#divisi"
                  className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#F1F5F9] hover:bg-slate-200/80 text-[#0B1F3A] font-semibold text-sm sm:text-base transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#0B1F3A]"
                >
                  Jelajahi 9 Divisi
                </a>
              </div>
            </div>

            {/* 4 Clean Stat Strip */}
            <div className="mt-12 sm:mt-14 grid grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-5">
              {HERO_STATS.map((stat) => (
                <div
                  key={stat.value}
                  className="rounded-2xl bg-[#0B1F3A] text-white px-5 py-5 border border-slate-800 shadow-sm flex flex-col justify-between"
                >
                  <p className="text-lg sm:text-xl font-extrabold text-amber-400 tracking-tight">
                    {stat.value}
                  </p>
                  <p className="text-xs sm:text-sm text-slate-300 font-medium mt-1.5">
                    {stat.subtitle}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Section: Ekosistem 9 Divisi Terintegrasi */}
        <section id="divisi" className="bg-[#F1F5F9] py-16 sm:py-20 border-b border-slate-200/80">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="max-w-3xl mb-10 sm:mb-12">
              <p className="text-xs font-bold uppercase tracking-wider text-[#B45309]">
                Arsitektur Modul Enterprise
              </p>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-[#0B1F3A] mt-1.5 tracking-tight">
                Ekosistem 9 Divisi Terintegrasi
              </h2>
              <p className="text-sm sm:text-base text-slate-600 mt-2.5 leading-relaxed">
                Setiap divisi beroperasi dalam ruang kerja khusus sesuai otorisasi akun, terhubung
                langsung ke pelaporan manajemen dan monitoring eksekutif.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {ECOSYSTEM_DIVISIONS.map((div) => {
                const Icon = div.icon;
                return (
                  <article
                    key={div.number}
                    className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm hover:border-[#0B1F3A]/30 hover:shadow-md transition-all flex flex-col"
                  >
                    <div className="flex items-center justify-between gap-3 mb-4">
                      <div className="w-11 h-11 rounded-xl bg-[#0B1F3A] text-amber-400 flex items-center justify-center shrink-0">
                        <Icon className="w-5 h-5" aria-hidden="true" />
                      </div>
                      <span className="text-[11px] font-bold tracking-widest text-slate-400 uppercase tabular-nums">
                        DIVISI {div.number}
                      </span>
                    </div>
                    <h3 className="text-base font-bold text-[#0B1F3A]">{div.title}</h3>
                    <p className="text-sm text-slate-600 mt-2 leading-relaxed">
                      {div.description}
                    </p>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        {/* Section: Keamanan */}
        <section id="keamanan" className="bg-white py-16 sm:py-20">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="max-w-3xl mb-10 sm:mb-12">
              <p className="text-xs font-bold uppercase tracking-wider text-[#B45309]">
                Tata Kelola &amp; Perlindungan Data
              </p>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-[#0B1F3A] mt-1.5 tracking-tight">
                Keamanan Korporasi &amp; Audit Log
              </h2>
              <p className="text-sm sm:text-base text-slate-600 mt-2.5 leading-relaxed">
                Dirancang untuk kebutuhan korporasi dengan pemisahan hak akses ketat dan jejak
                audit penuh di setiap aktivitas pengguna.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              {SECURITY_FEATURES.map((item) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.title}
                    className="rounded-2xl bg-[#F8FAFC] border border-slate-200 p-6 flex flex-col"
                  >
                    <div className="w-11 h-11 rounded-xl bg-[#0B1F3A] text-amber-400 flex items-center justify-center mb-4">
                      <Icon className="w-5 h-5" aria-hidden="true" />
                    </div>
                    <h3 className="text-base font-bold text-[#0B1F3A]">{item.title}</h3>
                    <p className="text-sm text-slate-600 mt-2 leading-relaxed">
                      {item.description}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Bottom CTA Banner */}
        <section className="bg-[#F1F5F9] py-12 sm:py-16 border-t border-slate-200/80">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="rounded-2xl bg-[#0B1F3A] text-white px-6 py-10 sm:px-10 sm:py-12 flex flex-col md:flex-row items-start md:items-center justify-between gap-6 shadow-lg">
              <div className="max-w-2xl">
                <p className="text-xs font-bold uppercase tracking-wider text-amber-400">
                  PT Aufa Jaya Indonesia
                </p>
                <h2 className="text-2xl sm:text-3xl font-extrabold text-white mt-1">
                  Akses Portal Karyawan Internal
                </h2>
                <p className="text-sm sm:text-base text-slate-300 mt-2 leading-relaxed">
                  Gunakan NIP dan kata sandi resmi Anda untuk masuk ke ruang kerja divisi sesuai
                  otorisasi akun.
                </p>
              </div>
              <Link
                href={ctaHref}
                className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-[#D97706] hover:bg-[#B45309] text-white font-semibold text-sm sm:text-base shadow-sm transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0B1F3A] focus-visible:ring-[#D97706]"
              >
                <span>{heroButtonLabel}</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="bg-white border-t border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs sm:text-sm text-slate-500">
          <div className="flex items-center gap-2.5">
            <img
              src="/logo-aufa.png"
              alt="Aufa Jaya"
              className="w-6 h-6 rounded-md object-contain"
            />
            <span className="font-semibold text-[#0B1F3A]">Aufa Jaya Management System</span>
          </div>
          <p className="text-center sm:text-right">
            &copy; 2026 PT Aufa Jaya Indonesia — Aufa Jaya Management System. Akses terbatas untuk
            karyawan internal.
          </p>
        </div>
      </footer>
    </div>
  );
}
