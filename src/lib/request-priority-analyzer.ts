export type AnalyzedPriority = "Critical" | "High" | "Medium" | "Low";

export interface PriorityAnalysisResult {
  priority: AnalyzedPriority;
  reason: string;
}

const CRITICAL_PATTERNS: Array<{ re: RegExp; reason: string }> = [
  { re: /\b(web\s*down|website\s*down|situs\s*down|server\s*down|down\s*total)\b/i, reason: "Website down / tidak dapat diakses" },
  { re: /\b(error\s*500|500\s*error|error\s*404|404\s*not\s*found|502|503|ssl\s*error|not\s*secure)\b/i, reason: "Error server / halaman 404/500" },
  { re: /\b(tidak\s*bisa\s*diakses|gagal\s*dibuka|blank\s*page|halaman\s*kosong|crash)\b/i, reason: "Halaman tidak bisa diakses" },
  { re: /\b(tombol\s*wa\s*rusak|form\s*rusak|wa\s*tidak\s*berfungsi|whatsapp\s*rusak|tombol\s*whatsapp\s*mati|klik\s*wa\s*error)\b/i, reason: "Form atau tombol WhatsApp rusak" },
  { re: /\b(nomor\s*kontak\s*salah|no\s*wa\s*salah|nomor\s*wa\s*salah|telepon\s*salah|hp\s*salah)\b/i, reason: "Nomor kontak / WhatsApp salah" },
  { re: /\b(link\s*utama\s*mati|link\s*mati|broken\s*link\s*utama|malware|hacked|deface|phishing|virus)\b/i, reason: "Link utama mati atau indikasi keamanan/malware" },
];

const HIGH_PATTERNS: Array<{ re: RegExp; reason: string }> = [
  { re: /\b(harga\s*salah|salah\s*harga|price\s*error|nominal\s*salah)\b/i, reason: "Kesalahan informasi harga produk" },
  { re: /\b(promo\s*mendesak|urgent|segera|asap|darurat|mendesak)\b/i, reason: "Permintaan bersifat mendesak / urgent" },
  { re: /\b(iklan\s*bermasalah|landing\s*page\s*bermasalah|ads\s*error|google\s*ads|meta\s*ads)\b/i, reason: "Kendala iklan / landing page kampanye" },
  { re: /\b(web\s*sangat\s*lambat|loading\s*lama|lemot|lambat\s*sekali|slow)\b/i, reason: "Kecepatan akses website sangat lambat" },
  { re: /\b(tampilan\s*rusak|layout\s*berantakan|pecah\s*parah|overlap|tidak\s*responsif)\b/i, reason: "Tampilan / layout rusak signifikan" },
  { re: /\b(produk\s*hilang|mesin\s*hilang|halaman\s*produk\s*hilang)\b/i, reason: "Produk tidak tampil / hilang dari website" },
];

const MEDIUM_PATTERNS: Array<{ re: RegExp; reason: string }> = [
  { re: /\b(katalog|catalog|brosur)\b/i, reason: "Pembaruan katalog produk" },
  { re: /\b(ganti\s*gambar|update\s*gambar|foto\s*produk|image|gambar)\b/i, reason: "Pembaruan gambar / foto produk" },
  { re: /\b(banner|flyer|poster|slider)\b/i, reason: "Pembaruan banner / flyer promosi" },
  { re: /\b(konten|artikel|copywriting|deskripsi|seo|meta\s*title|keyword|google)\b/i, reason: "Pembaruan konten, artikel, atau optimasi SEO" },
];

const LOW_PATTERNS: Array<{ re: RegExp; reason: string }> = [
  { re: /\b(typo|salah\s*ketik|saran\s*minor|ide\s*tambahan|usulan|minor|kosmetik)\b/i, reason: "Perbaikan minor / typo / usulan tambahan" },
];

export function analyzeRequestPriority(
  detailRequest: string,
  category?: string | null
): PriorityAnalysisResult {
  const text = String(detailRequest || "").trim();
  const cat = String(category || "").trim().toLowerCase();

  for (const p of CRITICAL_PATTERNS) {
    if (p.re.test(text)) {
      return { priority: "Critical", reason: p.reason };
    }
  }
  for (const p of HIGH_PATTERNS) {
    if (p.re.test(text)) {
      return { priority: "High", reason: p.reason };
    }
  }
  for (const p of LOW_PATTERNS) {
    if (p.re.test(text)) {
      return { priority: "Low", reason: p.reason };
    }
  }
  for (const p of MEDIUM_PATTERNS) {
    if (p.re.test(text)) {
      return { priority: "Medium", reason: p.reason };
    }
  }

  // Fallback berbasis kategori jika deskripsi belum spesifik
  if (cat === "web accessibility" || cat === "contact info" || cat === "broken link") {
    return { priority: "High", reason: `Kategori ${category} berdampak langsung pada akses/kontak klien` };
  }
  if (cat === "web speed" || cat === "product pricing") {
    return { priority: "High", reason: `Kategori ${category} berdampak langsung pada konversi penjualan` };
  }
  if (cat === "other") {
    return { priority: "Low", reason: "Permintaan umum / kategori lainnya" };
  }
  return { priority: "Medium", reason: "Pembaruan konten, tampilan, atau informasi produk standar" };
}

export function isValidHttpOrDomainUrl(raw: string | null | undefined): boolean {
  const s = String(raw || "").trim();
  if (!s || s.length < 4) return false;
  try {
    const withProto = /^https?:\/\//i.test(s) ? s : `https://${s}`;
    const u = new URL(withProto);
    return Boolean(u.hostname && u.hostname.includes(".") && u.hostname.length >= 4);
  } catch {
    return false;
  }
}
