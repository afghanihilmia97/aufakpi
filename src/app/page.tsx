import Link from "next/link";
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  FileCheck2,
  KeyRound,
  Landmark,
  Lock,
  MapPin,
  ShieldCheck,
  TrendingUp,
  UsersRound,
  Wrench,
} from "lucide-react";
import { getSessionProfile } from "@/lib/auth-server";
import type { UserRole } from "@/types/database";

function getDashboardHrefByRole(role?: UserRole | null): string {
  switch (role) {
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
    value: "9 Divisi Terintegrasi",
    subtitle:
      "Sales, Marketing, Teknisi, AR, Finance, Administrasi & GA, Pajak, HRD & SDM, serta Regional 1 & 2",
  },
  {
    value: "11 Cabang • 2 Regional",
    subtitle: "Regional 1 (3 cabang) dan Regional 2 (8 cabang) operasional nasional",
  },
  {
    value: "2.170+ Unit Mesin Sewa",
    subtitle: "Terkelola aktif dengan riwayat PM, service, dan counter BW & Warna",
  },
  {
    value: "Real-Time Sync",
    subtitle: "Live GPS Tracking, WA Sales Inbox & Multi-Level Approval terpusat",
  },
];

const FEATURE_PILLARS = [
  {
    tag: "OPERASIONAL & ARMADA",
    title: "Divisi Teknisi & Armada",
    icon: Wrench,
    highlights: [
      "Monitoring 2.170+ unit Mesin Sewa, Service Call, Laporan Service & PM dengan Counter BW & Warna + Jam Kerja Otomatis.",
      "Data Kartu Pelanggan & Modal Histori Klien terintegrasi dengan Import/Export Excel & Cetak PDF.",
      "Rekap Kunjungan Bulanan 1-31 dengan 11 metrik otomatis & highlight konsumen belum dikunjungi.",
      "Live GPS Tracking peta real-time & halaman Status Lapangan mobile untuk teknisi.",
    ],
  },
  {
    tag: "PERTUMBUHAN & KOMERSIAL",
    title: "Divisi Sales & Marketing",
    icon: TrendingUp,
    highlights: [
      "Data Leads & Pipeline terpadu lengkap dengan Readiness Score, Timeline aktivitas, dan ranking performa.",
      "Schedule Visit & Canvasing berbasis GPS serta pelaporan Closing & Sales Order PDF/Excel.",
      "Perhitungan Batch Insentif Sales resmi lintas regional dan target bulanan.",
      "WA Sales Live Inbox dengan Scan QR Code & Kode Pairing Fonnte langsung di dalam aplikasi.",
    ],
  },
  {
    tag: "FINANSIAL & KEPATUHAN",
    title: "Keuangan, AR, Administrasi & Pajak",
    icon: Landmark,
    highlights: [
      "Analisa Piutang & Import Laporan AR otomatis, Kontrak Sewa, dan monitoring Piutang Macet.",
      "Distribusi Invoice terintegrasi lintas divisi AR, Administrasi, dan Teknisi.",
      "Pengelolaan Kas & Bank, Hutang Supplier (AP), serta pencairan Claim & Payroll Finance.",
      "Modul Perpajakan lengkap untuk Faktur PPN Keluaran/Masukan, Bupot PPh 23, dan SPT.",
    ],
  },
  {
    tag: "SDM & TATA KELOLA",
    title: "HRD, Absensi & Approval Terpusat",
    icon: UsersRound,
    highlights: [
      "Absensi Harian Selfie + GPS dengan aturan jam kerja 08:00-17:00 WIB dan rekap kehadiran otomatis.",
      "Pengajuan Cuti Terpusat: alur 3 tahap lintas divisi & 4 tahap khusus Teknisi (Kepala Teknisi > Manager > Regional > HRD).",
      "Tab Riwayat Cuti Tim Saya untuk memantau status cuti bawahan secara transparan.",
      "Approval Center terpusat bagi Manager Divisi, Kepala Regional 1 & 2, dan HRD.",
    ],
  },
];

const REGIONAL_COVERAGE = [
  {
    region: "Regional 1",
    countLabel: "3 Cabang Aktif",
    description: "Cakupan operasional Jabodetabek dan wilayah penyangga utama.",
    branches: ["Jakarta", "Tangerang", "Bogor"],
  },
  {
    region: "Regional 2",
    countLabel: "8 Cabang Aktif",
    description: "Cakupan operasional Jawa Barat, Jawa Tengah, dan Jawa Timur.",
    branches: [
      "Bandung",
      "Cikarang",
      "Cirebon",
      "Purwakarta",
      "Purwokerto",
      "Semarang",
      "Solo",
      "Surabaya",
    ],
  },
];

const SECURITY_FEATURES = [
  {
    title: "Enkripsi & HTTPS",
    description:
      "Seluruh pertukaran data antara perangkat karyawan dan server cloud dilindungi koneksi HTTPS terenkripsi.",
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
      "Setiap penambahan, perubahan, import, dan persetujuan data tercatat lengkap beserta aktor dan stempel waktu.",
    icon: FileCheck2,
  },
  {
    title: "RBAC Multi-Divisi & Cabang",
    description:
      "Pemisahan hak akses ketat per peran dan isolasi data cabang otomatis di seluruh 9 divisi operasional.",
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
  const currentYear = new Date().getFullYear();

  return (
    <div className="min-h-screen bg-[#F5F7FA] text-[#0F1C2E] flex flex-col">
      {/* Top Corporate Bar */}
      <div className="bg-[#0F1C2E] text-white border-b border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-9 flex items-center justify-between text-[11px] sm:text-xs tracking-wider">
          <div className="flex items-center gap-2 font-semibold uppercase">
            <Building2 className="w-3.5 h-3.5 text-[#00A8E8] shrink-0" aria-hidden="true" />
            <span>PT AUFA JAYA INDONESIA</span>
          </div>
          <span className="hidden sm:inline text-slate-300 font-medium">
            Enterprise ERP &amp; Real-Time Operational Platform
          </span>
        </div>
      </div>

      {/* Main Navbar */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <Link
            href="/"
            className="flex items-center gap-3 min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00A8E8] rounded-lg"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/logo-aufa.png"
              alt="Logo PT Aufa Jaya Indonesia"
              className="w-10 h-10 rounded-xl object-contain shrink-0"
            />
            <div className="min-w-0">
              <p className="text-sm sm:text-base font-bold text-[#0F1C2E] leading-tight truncate">
                Aufa Jaya Management System
              </p>
              <p className="text-[11px] text-slate-600 leading-tight truncate">
                PT Aufa Jaya Indonesia | Cloud ERP
              </p>
            </div>
          </Link>

          <nav
            aria-label="Navigasi utama"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600"
          >
            <a
              href="#fitur"
              className="hover:text-[#0F1C2E] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00A8E8] rounded"
            >
              Modul &amp; Fitur
            </a>
            <a
              href="#cabang"
              className="hover:text-[#0F1C2E] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00A8E8] rounded"
            >
              11 Cabang
            </a>
            <a
              href="#keamanan"
              className="hover:text-[#0F1C2E] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00A8E8] rounded"
            >
              Keamanan
            </a>
          </nav>

          <Link
            href={ctaHref}
            className="inline-flex items-center justify-center px-4 py-2 rounded-xl bg-[#0F1C2E] hover:bg-[#192F4D] text-white font-semibold text-sm shadow-xs transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#00A8E8]"
          >
            {topButtonLabel}
          </Link>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero Section */}
        <section className="bg-[#0F1C2E] text-white border-b border-slate-800">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-12 pb-14 sm:pt-16 sm:pb-20 lg:pt-20 lg:pb-24">
            <div className="max-w-4xl mx-auto text-center space-y-6">
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/10 border border-white/15 text-sky-200 text-xs font-semibold tracking-wide">
                <span className="w-2 h-2 rounded-full bg-[#00A8E8]" aria-hidden="true" />
                <span>PT Aufa Jaya Indonesia | Real-Time Cloud ERP</span>
              </div>

              <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold text-white tracking-tight leading-[1.15]">
                Aufa Jaya Management System: Enterprise ERP &amp; Real-Time Operational Platform
              </h1>

              <p className="text-base sm:text-lg text-slate-300 leading-relaxed max-w-3xl mx-auto">
                Satu platform terpadu untuk operasional PT Aufa Jaya Indonesia. Menghubungkan 9 divisi
                dan 11 cabang nasional dalam satu alur kerja real-time, mulai dari penjualan, layanan
                teknisi lapangan, keuangan, perpajakan, hingga SDM.
              </p>

              <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                <Link
                  href={ctaHref}
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#00A8E8] hover:bg-[#38BDF8] text-[#0F1C2E] font-extrabold text-sm sm:text-base shadow-sm transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0F1C2E] focus-visible:ring-[#00A8E8]"
                >
                  <span>{heroButtonLabel}</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </Link>
                <a
                  href="#fitur"
                  className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-white font-semibold text-sm sm:text-base transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0F1C2E] focus-visible:ring-[#00A8E8]"
                >
                  Lihat Fitur Terbaru
                </a>
              </div>
            </div>

            {/* 4 Accurate Operational Stats */}
            <div className="mt-12 sm:mt-14 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-5">
              {HERO_STATS.map((stat) => (
                <div
                  key={stat.value}
                  className="rounded-2xl bg-white/5 border border-white/10 px-5 py-5 flex flex-col justify-between"
                >
                  <p className="text-lg sm:text-xl font-extrabold text-[#00A8E8] tracking-tight">
                    {stat.value}
                  </p>
                  <p className="text-xs sm:text-sm text-slate-300 leading-relaxed mt-2">
                    {stat.subtitle}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Section: Grid Fitur Unggulan Terbaru */}
        <section id="fitur" className="bg-[#F5F7FA] py-16 sm:py-20 border-b border-slate-200/80">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="max-w-3xl mb-10 sm:mb-12">
              <p className="text-xs font-bold uppercase tracking-wider text-[#0284C7]">
                Kapabilitas Sistem Live Terbaru
              </p>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-[#0F1C2E] mt-1.5 tracking-tight">
                Ekosistem 9 Divisi Terintegrasi
              </h2>
              <p className="text-sm sm:text-base text-slate-600 mt-2.5 leading-relaxed">
                Seluruh modul operasional dirancang saling terhubung untuk mempercepat koordinasi
                cabang, akurasi pelaporan counter mesin, dan ketepatan persetujuan berjenjang.
              </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {FEATURE_PILLARS.map((pillar) => {
                const Icon = pillar.icon;
                return (
                  <article
                    key={pillar.title}
                    className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs hover:border-[#00A8E8]/60 transition-colors flex flex-col"
                  >
                    <div className="flex items-center justify-between gap-3 mb-4">
                      <div className="w-11 h-11 rounded-xl bg-[#0F1C2E] text-[#00A8E8] flex items-center justify-center shrink-0">
                        <Icon className="w-5 h-5" aria-hidden="true" />
                      </div>
                      <span className="text-[11px] font-bold tracking-widest text-slate-500 uppercase">
                        {pillar.tag}
                      </span>
                    </div>
                    <h3 className="text-lg font-extrabold text-[#0F1C2E]">{pillar.title}</h3>
                    <ul className="mt-3.5 space-y-2.5 text-sm text-slate-700 leading-relaxed">
                      {pillar.highlights.map((item) => (
                        <li key={item} className="flex items-start gap-2.5">
                          <CheckCircle2
                            className="w-4 h-4 text-[#0284C7] shrink-0 mt-0.5"
                            aria-hidden="true"
                          />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        {/* Section: Cakupan Jaringan 11 Cabang */}
        <section id="cabang" className="bg-white py-16 sm:py-20 border-b border-slate-200/80">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="max-w-3xl mb-10 sm:mb-12">
              <p className="text-xs font-bold uppercase tracking-wider text-[#0284C7]">
                Jaringan Operasional Nasional
              </p>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-[#0F1C2E] mt-1.5 tracking-tight">
                11 Cabang Aktif dalam 2 Wilayah Regional
              </h2>
              <p className="text-sm sm:text-base text-slate-600 mt-2.5 leading-relaxed">
                Setiap cabang terisolasi otomatis berdasarkan hak akses pengguna dan teragregasi
                real-time pada dashboard Kepala Regional 1 &amp; Regional 2.
              </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {REGIONAL_COVERAGE.map((reg) => (
                <div
                  key={reg.region}
                  className="rounded-2xl bg-[#F5F7FA] border border-slate-200 p-6 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-3">
                      <h3 className="text-lg font-extrabold text-[#0F1C2E] flex items-center gap-2">
                        <MapPin className="w-5 h-5 text-[#0284C7]" aria-hidden="true" />
                        {reg.region}
                      </h3>
                      <span className="px-3 py-1 rounded-full bg-[#0F1C2E] text-[#00A8E8] text-xs font-bold">
                        {reg.countLabel}
                      </span>
                    </div>
                    <p className="text-sm text-slate-600">{reg.description}</p>
                  </div>

                  <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-200/80">
                    {reg.branches.map((branch) => (
                      <span
                        key={branch}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-xs font-bold text-[#0F1C2E]"
                      >
                        <span className="w-1.5 h-1.5 rounded-full bg-[#00A8E8]" aria-hidden="true" />
                        {branch}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Section: Keamanan */}
        <section id="keamanan" className="bg-[#F5F7FA] py-16 sm:py-20">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="max-w-3xl mb-10 sm:mb-12">
              <p className="text-xs font-bold uppercase tracking-wider text-[#0284C7]">
                Tata Kelola &amp; Perlindungan Data
              </p>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-[#0F1C2E] mt-1.5 tracking-tight">
                Keamanan Korporasi &amp; Audit Log
              </h2>
              <p className="text-sm sm:text-base text-slate-600 mt-2.5 leading-relaxed">
                Dirancang khusus untuk kebutuhan operasional korporasi dengan otorisasi peran ketat
                dan jejak audit lengkap.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              {SECURITY_FEATURES.map((item) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.title}
                    className="rounded-2xl bg-white border border-slate-200 p-6 flex flex-col"
                  >
                    <div className="w-11 h-11 rounded-xl bg-[#0F1C2E] text-[#00A8E8] flex items-center justify-center mb-4">
                      <Icon className="w-5 h-5" aria-hidden="true" />
                    </div>
                    <h3 className="text-base font-bold text-[#0F1C2E]">{item.title}</h3>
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
        <section className="bg-white py-12 sm:py-16 border-t border-slate-200/80">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="rounded-2xl bg-[#0F1C2E] text-white px-6 py-10 sm:px-10 sm:py-12 flex flex-col md:flex-row items-start md:items-center justify-between gap-6 shadow-lg">
              <div className="max-w-2xl">
                <p className="text-xs font-bold uppercase tracking-wider text-[#00A8E8]">
                  PT Aufa Jaya Indonesia
                </p>
                <h2 className="text-2xl sm:text-3xl font-extrabold text-white mt-1">
                  Akses Portal Karyawan Internal
                </h2>
                <p className="text-sm sm:text-base text-slate-300 mt-2 leading-relaxed">
                  Gunakan NIP dan kata sandi resmi perusahaan untuk masuk ke ruang kerja divisi sesuai
                  otorisasi akun Anda.
                </p>
              </div>
              <Link
                href={ctaHref}
                className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-[#00A8E8] hover:bg-[#38BDF8] text-[#0F1C2E] font-extrabold text-sm sm:text-base shadow-sm transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0F1C2E] focus-visible:ring-[#00A8E8]"
              >
                <span>{heroButtonLabel}</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </section>
      </main>

      {/* Official Corporate Footer */}
      <footer className="bg-[#0F1C2E] text-slate-300 border-t border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-5 text-xs sm:text-sm">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2.5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/logo-aufa.png"
                alt="Logo PT Aufa Jaya Indonesia"
                className="w-7 h-7 rounded-md object-contain bg-white p-0.5"
              />
              <span className="font-bold text-white text-sm">PT Aufa Jaya Indonesia</span>
            </div>
            <p className="text-slate-400 text-xs">
              Jl. BCL Raya No. 8 Lemahabang, Cikarang Utara, Kab. Bekasi
            </p>
          </div>

          <div className="flex flex-col md:items-end gap-1.5">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 border border-white/15 text-[11px] font-semibold text-sky-200">
              <ShieldCheck className="w-3.5 h-3.5 text-[#00A8E8]" aria-hidden="true" />
              Role-Based Access Control • Real-Time Cloud ERP
            </span>
            <p className="text-xs text-slate-400">
              &copy; {currentYear} PT Aufa Jaya Indonesia. Hak cipta dilindungi.
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}
