import Link from "next/link";
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  FileCheck2,
  KeyRound,
  Lock,
  MessageSquareText,
  TrendingUp,
  Users,
  Wrench,
} from "lucide-react";

const EXECUTIVE_METRICS = [
  {
    value: "19",
    label: "Sales Terdaftar",
    detail: "Terintegrasi KPI & Pipeline",
  },
  {
    value: "2",
    label: "Wilayah Regional",
    detail: "Koordinasi Target & Closing",
  },
  {
    value: "12",
    label: "Cabang Teknisi",
    detail: "Armada Sewa & Layanan Lapangan",
  },
  {
    value: "24/7",
    label: "Sinkronisasi Sistem",
    detail: "Data Terpusat Real-Time",
  },
];

const DIVISIONS = [
  {
    id: "sales",
    tag: "DIVISI 01",
    title: "Divisi Sales & KPI",
    subtitle: "Pemantauan pipeline prospek, aktivitas lapangan, hingga pencapaian closing secara terukur.",
    icon: TrendingUp,
    accentBg: "bg-[#0B1F3A]",
    accentText: "text-amber-400",
    points: [
      "Pipeline Prospek & Import Excel",
      "Closing Mesin + Bukti PO",
      "Visit/Canvasing Check-In GPS",
      "Media Sosial (IG/FB/TikTok)",
      "Ranking KPI otomatis",
    ],
    highlights: [
      { label: "Cakupan Tim", value: "19 Sales Aktif" },
      { label: "Wilayah", value: "2 Regional" },
      { label: "Pelacakan", value: "GPS & Bukti PO" },
    ],
  },
  {
    id: "marketing",
    tag: "DIVISI 02",
    title: "Divisi Marketing & WhatsApp",
    subtitle: "Distribusi prospek lintas sales, komunikasi pelanggan langsung, dan evaluasi performa konten tim.",
    icon: MessageSquareText,
    accentBg: "bg-[#122C52]",
    accentText: "text-amber-400",
    points: [
      "Penugasan Multi-Sales",
      "WhatsApp Sales Live Inbox (Scan QR)",
      "Monitoring Konten Sosmed Tim",
      "Kalkulasi Ranking Marketing",
    ],
    highlights: [
      { label: "Kanal Utama", value: "WhatsApp Live" },
      { label: "Distribusi", value: "Multi-Sales" },
      { label: "Evaluasi", value: "Ranking Otomatis" },
    ],
  },
  {
    id: "teknisi",
    tag: "DIVISI 03",
    title: "Divisi Teknisi & Armada Sewa",
    subtitle: "Pengendalian unit mesin sewa, jadwal servis dan preventive maintenance, hingga administrasi operasional cabang.",
    icon: Wrench,
    accentBg: "bg-[#0B1F3A]",
    accentText: "text-amber-400",
    points: [
      "Manajemen Mesin Sewa & Tarik Mesin 12 Cabang",
      "Service Call, Laporan Service & PM",
      "Pergantian Part",
      "Monitoring Lembur Payroll & Claim Operasional",
    ],
    highlights: [
      { label: "Jaringan", value: "12 Kantor Cabang" },
      { label: "Layanan", value: "Service Call & PM" },
      { label: "Kontrol Biaya", value: "Lembur & Claim" },
    ],
  },
];

const SECURITY_FEATURES = [
  {
    title: "Enkripsi & SSL",
    description: "Seluruh pertukaran data antara perangkat karyawan dan server dilindungi koneksi HTTPS terenkripsi.",
    icon: Lock,
  },
  {
    title: "Otentikasi NIP & Rate Limit",
    description: "Login berbasis NIP resmi perusahaan dilengkapi pembatasan percobaan masuk untuk mencegah akses tidak sah.",
    icon: KeyRound,
  },
  {
    title: "Audit Log Aktivitas",
    description: "Setiap penambahan, perubahan, dan penghapusan data tercatat lengkap beserta aktor dan stempel waktu.",
    icon: FileCheck2,
  },
  {
    title: "Otorisasi 8 Role RBAC",
    description: "Hak akses dipisahkan secara ketat untuk 8 peran mulai dari Admin, Manager, Kepala Teknisi, Sales, Marketing, hingga Teknisi.",
    icon: Users,
  },
];

export default function HomePage() {
  return (
    <div className="min-h-screen bg-white text-slate-900 flex flex-col">
      {/* Top Bar */}
      <div className="bg-[#0B1F3A] text-white border-b border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-9 flex items-center justify-between text-[11px] sm:text-xs tracking-wider">
          <div className="flex items-center gap-2 font-semibold uppercase">
            <Building2 className="w-3.5 h-3.5 text-[#F59E0B] shrink-0" aria-hidden="true" />
            <span>PT AUFA JAYA INDONESIA</span>
          </div>
          <span className="hidden sm:inline text-slate-300 font-medium">
            Portal Sistem Manajemen Terpadu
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
                Enterprise Resource &amp; KPI Portal
              </p>
            </div>
          </Link>

          <nav aria-label="Navigasi utama" className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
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
              Divisi
            </a>
            <a
              href="#keamanan"
              className="hover:text-[#0B1F3A] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B1F3A] rounded"
            >
              Keamanan
            </a>
          </nav>

          <Link
            href="/login"
            className="inline-flex items-center justify-center px-4 py-2 rounded-xl bg-[#D97706] hover:bg-[#B45309] text-white font-semibold text-sm shadow-sm transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#D97706]"
          >
            Login Sistem
          </Link>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero Split 2 Columns */}
        <section id="tentang" className="bg-white border-b border-slate-200/80">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-20 lg:py-24">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
              {/* Left Column */}
              <div className="lg:col-span-7 space-y-6">
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#F1F5F9] border border-slate-200 text-[#0B1F3A] text-xs font-semibold tracking-wide uppercase">
                  <span className="w-2 h-2 rounded-full bg-[#D97706]" aria-hidden="true" />
                  Executive Corporate Portal
                </div>

                <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold text-[#0B1F3A] tracking-tight leading-[1.15]">
                  Kendali Penuh Operasional PT Aufa Jaya Indonesia
                </h1>

                <p className="text-base sm:text-lg text-slate-600 leading-relaxed max-w-2xl">
                  Sistem manajemen terpadu untuk memantau kinerja{" "}
                  <span className="font-semibold text-slate-800">19 Sales di 2 Wilayah Regional</span>,
                  operasional{" "}
                  <span className="font-semibold text-slate-800">Divisi Marketing &amp; WhatsApp Sales</span>,
                  serta layanan{" "}
                  <span className="font-semibold text-slate-800">12 Kantor Cabang Teknisi</span>{" "}
                  secara real-time dalam satu pusat kendali yang akurat dan transparan.
                </p>

                <div className="flex flex-wrap items-center gap-3 pt-2">
                  <Link
                    href="/login"
                    className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#0B1F3A] hover:bg-[#122C52] text-white font-semibold text-sm sm:text-base shadow-sm transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#0B1F3A]"
                  >
                    <span>Login dengan NIP</span>
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </Link>
                  <a
                    href="#divisi"
                    className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#F1F5F9] hover:bg-slate-200/80 text-[#0B1F3A] font-semibold text-sm sm:text-base transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#0B1F3A]"
                  >
                    Lihat Cakupan Divisi
                  </a>
                </div>
              </div>

              {/* Right Column: Executive Dark Navy Panel */}
              <div className="lg:col-span-5">
                <div className="rounded-2xl bg-[#0B1F3A] text-white p-6 sm:p-7 shadow-xl border border-slate-800">
                  <div className="flex items-center justify-between gap-3 pb-5 border-b border-white/10">
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-400">
                        Ringkasan Eksekutif
                      </p>
                      <h2 className="text-base sm:text-lg font-bold text-white mt-0.5">
                        Live KPI &amp; Status Operasional
                      </h2>
                    </div>
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 text-xs font-semibold shrink-0">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
                      Aktif
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-3.5 py-5">
                    {EXECUTIVE_METRICS.map((metric) => (
                      <div
                        key={metric.label}
                        className="rounded-xl bg-white/[0.06] border border-white/10 p-4"
                      >
                        <p className="text-2xl sm:text-3xl font-extrabold text-amber-400 tabular-nums leading-none">
                          {metric.value}
                        </p>
                        <p className="text-xs sm:text-sm font-semibold text-white mt-2">
                          {metric.label}
                        </p>
                        <p className="text-[11px] text-slate-300 mt-0.5 leading-snug">
                          {metric.detail}
                        </p>
                      </div>
                    ))}
                  </div>

                  <div className="pt-4 border-t border-white/10 flex items-center justify-between text-xs text-slate-300">
                    <span>Akses Internal Karyawan</span>
                    <span className="font-semibold text-white">Sales, Marketing &amp; Teknisi</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Section 3 Divisions */}
        <section id="divisi" className="bg-[#F1F5F9] py-16 sm:py-20 border-b border-slate-200/80">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="max-w-3xl mb-10 sm:mb-12">
              <p className="text-xs font-bold uppercase tracking-wider text-[#B45309]">
                Arsitektur Modul Terpadu
              </p>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-[#0B1F3A] mt-1.5 tracking-tight">
                Integrasi Divisi &amp; Operasional Utama
              </h2>
              <p className="text-sm sm:text-base text-slate-600 mt-2.5 leading-relaxed">
                Setiap divisi bekerja pada ruang kerja khusus sesuai peran, namun seluruh metrik
                tetap terhubung langsung ke dasbor manajemen.
              </p>
            </div>

            <div className="space-y-6">
              {DIVISIONS.map((div, index) => {
                const Icon = div.icon;
                const isReversed = index % 2 === 1;
                return (
                  <article
                    key={div.id}
                    className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden"
                  >
                    <div className="grid grid-cols-1 lg:grid-cols-12">
                      {/* Visual Executive Summary Block */}
                      <div
                        className={`lg:col-span-4 ${div.accentBg} text-white p-6 sm:p-8 flex flex-col justify-between ${
                          isReversed ? "lg:order-2" : "lg:order-1"
                        }`}
                      >
                        <div>
                          <div className="flex items-center justify-between gap-3">
                            <span className="text-[11px] font-bold tracking-widest text-amber-400 uppercase">
                              {div.tag}
                            </span>
                            <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center">
                              <Icon className={`w-5 h-5 ${div.accentText}`} aria-hidden="true" />
                            </div>
                          </div>
                          <h3 className="text-xl font-bold text-white mt-4">{div.title}</h3>
                          <p className="text-xs sm:text-sm text-slate-300 mt-2 leading-relaxed">
                            {div.subtitle}
                          </p>
                        </div>

                        <div className="grid grid-cols-3 gap-2 pt-6 mt-6 border-t border-white/10">
                          {div.highlights.map((item) => (
                            <div key={item.label}>
                              <p className="text-[10px] uppercase tracking-wide text-slate-400">
                                {item.label}
                              </p>
                              <p className="text-xs font-semibold text-white mt-0.5">
                                {item.value}
                              </p>
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Feature List Block */}
                      <div
                        className={`lg:col-span-8 p-6 sm:p-8 flex flex-col justify-center ${
                          isReversed ? "lg:order-1" : "lg:order-2"
                        }`}
                      >
                        <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-4">
                          Ruang Lingkup &amp; Fitur Operasional
                        </p>
                        <ul className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                          {div.points.map((point) => (
                            <li
                              key={point}
                              className="flex items-start gap-2.5 p-3 rounded-xl bg-[#F8FAFC] border border-slate-200/80"
                            >
                              <CheckCircle2
                                className="w-4 h-4 text-[#D97706] shrink-0 mt-0.5"
                                aria-hidden="true"
                              />
                              <span className="text-sm font-medium text-slate-800 leading-snug">
                                {point}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        {/* Section Security */}
        <section id="keamanan" className="bg-white py-16 sm:py-20">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="max-w-3xl mb-10 sm:mb-12">
              <p className="text-xs font-bold uppercase tracking-wider text-[#B45309]">
                Tata Kelola &amp; Perlindungan Data
              </p>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-[#0B1F3A] mt-1.5 tracking-tight">
                Keamanan 3 Lapis &amp; Audit Log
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
                  Akses Portal Karyawan
                </h2>
                <p className="text-sm sm:text-base text-slate-300 mt-2 leading-relaxed">
                  Gunakan NIP dan kata sandi resmi Anda untuk masuk ke dasbor Sales, Marketing,
                  atau Divisi Teknisi sesuai otorisasi akun.
                </p>
              </div>
              <Link
                href="/login"
                className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-[#D97706] hover:bg-[#B45309] text-white font-semibold text-sm sm:text-base shadow-sm transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0B1F3A] focus-visible:ring-[#D97706]"
              >
                <span>Login Sistem</span>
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
          <p>&copy; 2026 PT Aufa Jaya Indonesia. Hak Cipta Dilindungi.</p>
        </div>
      </footer>
    </div>
  );
}
