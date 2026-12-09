export type ObjectionKey =
  | "harga_kemahalan"
  | "diskusi_atasan"
  | "sudah_ada_vendor"
  | "belum_ada_budget"
  | "no_respon"
  | "minta_diskon"
  | "bandingkan_tipe";

export interface ObjectionOption {
  key: ObjectionKey;
  label: string;
}

export interface ReplyRecommendation {
  id: string;
  optionNumber: number;
  approachLabel: string;
  text: string;
}

export const OBJECTION_OPTIONS: ObjectionOption[] = [
  { key: "harga_kemahalan", label: "Harga Kemahalan" },
  { key: "diskusi_atasan", label: "Diskusi Atasan" },
  { key: "sudah_ada_vendor", label: "Sudah Ada Vendor" },
  { key: "belum_ada_budget", label: "Belum Ada Budget" },
  { key: "no_respon", label: "No Respon" },
  { key: "minta_diskon", label: "Minta Diskon" },
  { key: "bandingkan_tipe", label: "Bandingkan Tipe Mesin" },
];

export function normalizeWhatsappNumber(phone: string): string {
  let digits = String(phone || "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("0")) {
    digits = "62" + digits.slice(1);
  } else if (digits.startsWith("8")) {
    digits = "62" + digits;
  }
  return digits;
}

export function buildWhatsappUrl(phone: string, text: string): string {
  const norm = normalizeWhatsappNumber(phone);
  const encoded = encodeURIComponent(text);
  return norm ? `https://wa.me/${norm}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

export function generateObjectionReplies(params: {
  situation: ObjectionKey;
  clientName?: string;
  unitNeed?: string;
  notes?: string;
}): ReplyRecommendation[] {
  const name = (params.clientName || "").trim() || "Bapak/Ibu";
  const unit = (params.unitNeed || "").trim() || "mesin fotokopi";
  const rawNotes = (params.notes || "").trim();
  const noteLine = rawNotes
    ? `\n\nTerkait catatan ${name} mengenai "${rawNotes}", hal tersebut bisa langsung kami sesuaikan dalam penawaran.`
    : "";

  switch (params.situation) {
    case "harga_kemahalan":
      return [
        {
          id: "harga-1",
          optionNumber: 1,
          approachLabel: "Fokus Layanan & SLA Teknisi",
          text: `Selamat siang ${name}, terima kasih masukannya untuk penawaran ${unit}.\n\nDi PT Aufa Jaya Indonesia, paket sewa kami sudah termasuk perawatan rutin (PM), gratis sparepart, gratis toner, serta dukungan teknisi resmi di 11 cabang sehingga tidak ada biaya perbaikan mendadak di kemudian hari.${noteLine}\n\nJika dibandingkan total biaya operasional bulanan tanpa risiko downtime, paket ini jauh lebih aman dan hemat untuk operasional kantor. Boleh kami jelaskan rincian manfaatnya sebentar?`,
        },
        {
          id: "harga-2",
          optionNumber: 2,
          approachLabel: "Tawarkan Skema Alternatif",
          text: `Baik ${name}, kami sangat memahami pertimbangan efisiensi biaya di kantor.\n\nUntuk kebutuhan ${unit}, kami memiliki beberapa opsi tipe mesin dan skema paket sewa (termasuk penyesuaian kuota copy bulanan atau durasi kontrak) yang bisa disesuaikan dengan anggaran yang ditargetkan.${noteLine}\n\nKira-kira kisaran budget bulanan yang sedang dipertimbangkan di angka berapa ya ${name}, supaya saya bantu buatkan opsi paket yang paling pas?`,
        },
        {
          id: "harga-3",
          optionNumber: 3,
          approachLabel: "Soft Follow-Up & Edukasi Benefit",
          text: `Terima kasih atas waktunya ${name}. Kami mengerti penawaran ${unit} perlu dipertimbangkan matang.\n\nSebagai bahan perbandingan, di PT Aufa Jaya Indonesia seluruh komponen habis pakai (toner & sparepart) plus kunjungan teknisi berkala sudah kami tanggung penuh selama masa sewa, dengan tim teknisi siap siaga di 11 cabang.${noteLine}\n\nApabila ada poin di penawaran yang ingin disesuaikan atau didiskusikan kembali, silakan kabari saya kapan saja ya ${name}.`,
        },
      ];

    case "diskusi_atasan":
      return [
        {
          id: "atasan-1",
          optionNumber: 1,
          approachLabel: "Bantu Ringkasan untuk Atasan",
          text: `Siap ${name}, silakan didiskusikan dulu bersama pimpinan terkait kebutuhan ${unit}.\n\nAgar memudahkan saat presentasi ke atasan, apakah perlu saya buatkan ringkasan perbandingan 1 halaman (harga paket, gratis toner & sparepart, jadwal PM rutin, serta jaminan layanan teknisi 11 cabang PT Aufa Jaya Indonesia)?${noteLine}\n\nKabar saja jika ada data tambahan seperti profil perusahaan atau contoh SLA yang dibutuhkan.`,
        },
        {
          id: "atasan-2",
          optionNumber: 2,
          approachLabel: "Tawarkan Sesi Penjelasan Singkat",
          text: `Baik ${name}, terima kasih informasinya. Kami siap mendukung proses review internal di tim ${name} untuk pengadaan ${unit}.${noteLine}\n\nJika pimpinan ingin menanyakan detail teknis mesin, garansi layanan, atau fleksibilitas kontrak secara langsung, saya siap bergabung meeting singkat 10 menit (online maupun kunjungan ke lokasi). Kira-kira kapan waktu yang paling nyaman untuk saya follow-up kembali?`,
        },
        {
          id: "atasan-3",
          optionNumber: 3,
          approachLabel: "Follow-Up Terjadwal & Sopan",
          text: `Terima kasih kabarnya ${name}. Silakan dibahas terlebih dahulu bersama manajemen untuk rencana ${unit}.\n\nPenawaran dari PT Aufa Jaya Indonesia tetap saya jaga ketersediaan unitnya agar siap kirim saat sudah disetujui.${noteLine}\n\nIzin saya follow-up kembali 2 sampai 3 hari ke depan ya ${name}. Semoga diskusinya berjalan lancar.`,
        },
      ];

    case "sudah_ada_vendor":
      return [
        {
          id: "vendor-1",
          optionNumber: 1,
          approachLabel: "Posisi Sebagai Backup / Pembanding",
          text: `Terima kasih keterbukaannya ${name}, senang mendengar kebutuhan ${unit} di kantor saat ini sudah berjalan.\n\nKami dari PT Aufa Jaya Indonesia tidak bermaksud mengganggu kerja sama yang sedang berjalan, namun izin menitipkan penawaran sebagai bahan pembanding saat perpanjangan kontrak nanti atau jika butuh unit tambahan di divisi lain.${noteLine}\n\nKeunggulan kami ada di respon teknisi cepat di 11 cabang, jadwal PM rutin, dan paket sewa all-in (gratis sparepart & toner). Boleh saya kirimkan company profile singkat untuk arsip?`,
        },
        {
          id: "vendor-2",
          optionNumber: 2,
          approachLabel: "Gali Pain Point Vendor Saat Ini",
          text: `Baik ${name}, terima kasih infonya. Kalau boleh tahu, untuk penggunaan ${unit} dengan vendor saat ini apakah respon teknisi dan ketersediaan toner/sparepart sudah selalu tepat waktu?${noteLine}\n\nBanyak klien kami awalnya juga sudah punya vendor, lalu beralih ke PT Aufa Jaya Indonesia saat kontrak selesai karena butuh dukungan teknisi lebih cepat dan jadwal perawatan PM yang terukur. Kira-kira kontrak berjalan berakhir di bulan apa ya ${name}?`,
        },
        {
          id: "vendor-3",
          optionNumber: 3,
          approachLabel: "Jaga Relasi Jangka Panjang",
          text: `Siap ${name}, terima kasih sudah berkenan merespon. Saya catat dulu untuk kebutuhan ${unit} di kantor ${name}.${noteLine}\n\nJika sewaktu-waktu ada kebutuhan unit mendadak, penambahan cabang, atau evaluasi vendor di akhir periode kontrak, PT Aufa Jaya Indonesia siap membantu dengan dukungan 11 cabang teknisi. Boleh saya simpan kontak ini untuk update promo berkala?`,
        },
      ];

    case "belum_ada_budget":
      return [
        {
          id: "budget-1",
          optionNumber: 1,
          approachLabel: "Solusi Sewa Tanpa Belanja Modal",
          text: `Sangat bisa dipahami ${name}, pengaturan budget operasional memang perlu prioritas.\n\nJustru untuk kebutuhan ${unit}, skema sewa di PT Aufa Jaya Indonesia membantu kantor tanpa perlu keluar biaya pembelian mesin di awal (capex), karena biaya per bulan sudah tetap dan mencakup gratis toner, sparepart, serta perawatan rutin teknisi.${noteLine}\n\nJika berkenan, saya bisa siapkan simulasi paket paling hemat dulu sebagai gambaran anggaran periode berikutnya.`,
        },
        {
          id: "budget-2",
          optionNumber: 2,
          approachLabel: "Tawarkan Opsi Unit Ekonomis",
          text: `Baik ${name}, terima kasih sudah menyampaikan kondisinya dengan terbuka.\n\nKami memiliki beberapa pilihan paket ekonomis untuk ${unit} (termasuk mesin rekondisi berkualitas tinggi dengan garansi teknisi penuh dari 11 cabang PT Aufa Jaya Indonesia) yang biayanya jauh lebih ringan.${noteLine}\n\nKira-kira rencana pengadaan kembali terbuka di kuartal atau bulan apa ya ${name}, supaya saya bantu kirim estimasi untuk keperluan pengajuan RAB?`,
        },
        {
          id: "budget-3",
          optionNumber: 3,
          approachLabel: "Soft Nurturing Tanpa Memaksa",
          text: `Tidak masalah sama sekali ${name}, kami hargai transparansinya. Penawaran ${unit} ini bisa disimpan dulu sebagai referensi anggaran kantor.${noteLine}\n\nNanti saat periode anggaran baru dibuka atau kebutuhan cetak mulai mendesak, silakan hubungi saya kapan saja. PT Aufa Jaya Indonesia siap bantu penyesuaian paket sewa maupun beli sesuai kapasitas budget kantor.`,
        },
      ];

    case "no_respon":
      return [
        {
          id: "norespon-1",
          optionNumber: 1,
          approachLabel: "Sapaan Ringan & Ramah",
          text: `Halo ${name}, semoga sehat dan aktivitas kantor hari ini berjalan lancar.\n\nIzin follow-up singkat terkait penawaran ${unit} dari PT Aufa Jaya Indonesia yang sebelumnya saya kirimkan.${noteLine}\n\nApakah penawarannya sudah sempat dicek, atau ada bagian yang ingin saya bantu jelaskan lebih ringkas?`,
        },
        {
          id: "norespon-2",
          optionNumber: 2,
          approachLabel: "Tawarkan Bantuan Spesifik",
          text: `Selamat siang ${name}, izin menyapa kembali ya.\n\nTerkait rencana ${unit}, bila saat ini masih mempertimbangkan tipe mesin atau skema biaya (sewa all-in gratis toner & sparepart vs beli unit), saya bisa bantu buatkan 2 opsi perbandingan singkat agar lebih mudah dipilih.${noteLine}\n\nCukup balas angka 1 (minta perbandingan) atau 2 (masih pending dulu) ya ${name}, terima kasih.`,
        },
        {
          id: "norespon-3",
          optionNumber: 3,
          approachLabel: "Closing Loop Sopan",
          text: `Halo ${name}, mohon maaf mengganggu di tengah kesibukannya.\n\nSaya izin memastikan saja apakah kebutuhan ${unit} masih berjalan di bulan ini atau sementara ditunda dulu?${noteLine}\n\nKalau memang masih ditunda, tidak apa-apa, saya catat agar tidak sering mengganggu dan siap bantu kapan pun dibutuhkan kembali. Terima kasih ${name}.`,
        },
      ];

    case "minta_diskon":
      return [
        {
          id: "diskon-1",
          optionNumber: 1,
          approachLabel: "Diskon Berbasis Komitmen Kontrak",
          text: `Terima kasih antusiasmenya ${name} untuk penawaran ${unit}.\n\nHarga yang kami ajukan sudah sangat kompetitif karena mencakup paket all-in (gratis sparepart, toner, dan perawatan PM rutin dari 11 cabang teknisi PT Aufa Jaya Indonesia). Namun, untuk membantu proses deal, saya bisa bantu ajukan penyesuaian harga khusus ke manajemen jika kontrak diambil untuk durasi minimal 12 atau 24 bulan (atau lebih dari 1 unit).${noteLine}\n\nKalau saya bantu ajukan di skema tersebut, apakah kita bisa proses minggu ini ${name}?`,
        },
        {
          id: "diskon-2",
          optionNumber: 2,
          approachLabel: "Value-Add Pengganti Potongan Besar",
          text: `Baik ${name}, saya mengerti keinginan mendapatkan penawaran terbaik untuk ${unit}.\n\nDaripada mengurangi kualitas layanan teknisi atau sparepart, saya bisa bantu ajukan benefit tambahan seperti gratis biaya kirim & instalasi, training operator, atau tambahan kuota free copy di bulan pertama.${noteLine}\n\nMenurut ${name}, benefit mana yang paling membantu operasional kantor saat ini?`,
        },
        {
          id: "diskon-3",
          optionNumber: 3,
          approachLabel: "Konfirmasi Target Harga Klien",
          text: `Siap ${name}, saya bantu upayakan yang terbaik untuk pengadaan ${unit}.\n\nSupaya pengajuan saya ke pimpinan PT Aufa Jaya Indonesia bisa langsung tepat sasaran, boleh dibantu info target harga yang ${name} harapkan di angka berapa?${noteLine}\n\nNanti saya cek segera opsi paket dan penyesuaian terbaik yang memungkinkan untuk langsung kita finalkan.`,
        },
      ];

    case "bandingkan_tipe":
      return [
        {
          id: "tipe-1",
          optionNumber: 1,
          approachLabel: "Rekomendasi Berbasis Volume Cetak",
          text: `Siap ${name}, memilih tipe yang tepat untuk ${unit} memang penting supaya biaya per lembar optimal dan mesin awet.\n\nSecara singkat: untuk kebutuhan cetak harian ringan-menengah (dokumen kantor standar) kami sarankan seri BW compact/mid-speed yang hemat biaya, sedangkan untuk volume tinggi atau butuh cetak warna presentasi kami sarankan seri high-speed / Color multifungsi.${noteLine}\n\nKira-kira rata-rata pemakaian cetak per bulan di kantor ${name} berapa rim atau lembar, serta butuh warna (Color) atau hitam-putih (BW) saja?`,
        },
        {
          id: "tipe-2",
          optionNumber: 2,
          approachLabel: "Perbandingan Fitur & Dukungan Teknis",
          text: `Baik ${name}, dengan senang hati saya bantu bandingkan opsi tipe untuk ${unit}.\n\nDi PT Aufa Jaya Indonesia, seluruh tipe mesin yang kami tawarkan (baik BW maupun Color) sudah kami pastikan ketersediaan sparepart-nya dan didukung penuh oleh teknisi di 11 cabang beserta jadwal PM rutin.${noteLine}\n\nBoleh infokan 2 atau 3 tipe yang sedang dibandingkan beserta fitur wajibnya (misal scan bolak-balik/DADF, A3, atau print jaringan), nanti saya kirimkan tabel perbandingannya.`,
        },
        {
          id: "tipe-3",
          optionNumber: 3,
          approachLabel: "Tawarkan Demo / Konsultasi Singkat",
          text: `Terima kasih pertanyaannya ${name}. Agar tidak salah pilih spesifikasi ${unit}, saya bisa bantu rekomendasikan 2 tipe terbaik berdasarkan ukuran kertas (A4/F4/A3), kecepatan cetak, dan target budget kantor.${noteLine}\n\nJika diperlukan, kami juga bisa kirimkan video uji cetak atau jadwalkan konsultasi singkat 5 menit dengan tim kami di PT Aufa Jaya Indonesia. Mau saya siapkan perbandingannya sekarang ${name}?`,
        },
      ];
  }
}
