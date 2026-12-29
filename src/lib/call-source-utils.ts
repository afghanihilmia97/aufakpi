export type CallChannel = "Website" | "Media Sosial" | "Lainnya / Direct";
export type SocialGroup = "Meta" | "TikTok" | "Sosmed Lainnya";

export interface ClassifiedCallSource {
  channel: CallChannel;
  sourceLabel: string;
  socialGroup?: SocialGroup;
}

const KNOWN_WEBSITE_ALIASES: Record<string, string> = {
  "web acoid": "Web Acoid",
  acoid: "Web Acoid",
  "acoid purwokerto": "Acoid Purwokerto",
  adva: "ADVA",
  fjn: "FJN (fotocopyjakarta.net)",
  sfj: "SFJ (sewafotocopyjakarta)",
  fmi: "FMI",
  jakfot: "JAKFOT (jakartafotocopy.com)",
  rfsby: "RFSBY (rentalfotocopysurabaya)",
  "web fid": "Web FID (fotocopy.id)",
  "website lokal": "Website Lokal",
  "web lokal": "Website Lokal",
  website: "Website (Umum)",
  web: "Website (Umum)",
};

export function normalizeWebsiteDomain(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "Website (Umum)";

  const lower = trimmed.toLowerCase().replace(/\s+/g, " ");
  if (KNOWN_WEBSITE_ALIASES[lower]) {
    return KNOWN_WEBSITE_ALIASES[lower];
  }

  // Bersihkan protokol, www., dan path jika berupa URL/domain
  if (/^(https?:\/\/|www\.)/i.test(trimmed) || /[a-z0-9-]+\.(com|co\.id|id|net|org|biz|info)\b/i.test(trimmed)) {
    const cleaned = trimmed
      .toLowerCase()
      .replace(/^https?:\/\//, "")
      .replace(/^www\./, "")
      .split(/[/?#]/)[0]
      .trim();
    if (cleaned) return cleaned;
  }

  // Normalisasi nama domain tanpa titik (mis. Paketusahafotocopycom -> paketusaha-fotocopy)
  if (/com$/i.test(lower) && !lower.includes(".") && lower.length > 6) {
    return `${lower.slice(0, -3)}.com`;
  }

  return trimmed;
}

export function classifyCallSource(
  rawSource?: string | null,
  accountName?: string | null
): ClassifiedCallSource {
  const s = String(rawSource ?? "").trim();
  const acc = String(accountName ?? "").trim();
  const lower = s.toLowerCase().replace(/\s+/g, " ");

  if (!s || lower === "-" || lower === "belum diketahui" || lower === "unknown") {
    return { channel: "Lainnya / Direct", sourceLabel: "Belum Diisi" };
  }

  // 1. Media Sosial — TikTok
  if (/\btik\s*tok\b|\btiktok\b|\btt\s*ads\b|^tt$/i.test(lower)) {
    if (/\bads\b|iklan|paid/i.test(lower)) {
      return { channel: "Media Sosial", sourceLabel: "TikTok Ads", socialGroup: "TikTok" };
    }
    return { channel: "Media Sosial", sourceLabel: "TikTok", socialGroup: "TikTok" };
  }

  // 2. Media Sosial — Meta (Facebook, Instagram, Meta Ads / Meta WhatsApp)
  if (
    /\bmeta\b|\bfacebook\b|\bfb\b|\bfb\s*ads\b|\binstagram\b|\big\b|\big\s*ads\b/i.test(lower)
  ) {
    const hasFb = /\bfacebook\b|\bfb\b/i.test(lower);
    const hasIg = /\binstagram\b|\big\b/i.test(lower);
    const hasAdsOrWa = /\bads\b|whatsapp|\bwa\b/i.test(lower);

    if (hasFb && !hasIg) {
      return { channel: "Media Sosial", sourceLabel: "Meta / Facebook", socialGroup: "Meta" };
    }
    if (hasIg && !hasFb) {
      return { channel: "Media Sosial", sourceLabel: "Meta / Instagram", socialGroup: "Meta" };
    }
    if (hasFb && hasIg) {
      return { channel: "Media Sosial", sourceLabel: "Meta Ads", socialGroup: "Meta" };
    }
    if (hasAdsOrWa || /\bmeta\b/i.test(lower)) {
      return { channel: "Media Sosial", sourceLabel: "Meta Ads", socialGroup: "Meta" };
    }
  }

  // 3. Media Sosial — Lainnya (YouTube, LinkedIn, Threads, X/Twitter, Medsos)
  if (/\byoutube\b|\byt\b/i.test(lower)) {
    return { channel: "Media Sosial", sourceLabel: "YouTube", socialGroup: "Sosmed Lainnya" };
  }
  if (/\blinkedin\b/i.test(lower)) {
    return { channel: "Media Sosial", sourceLabel: "LinkedIn", socialGroup: "Sosmed Lainnya" };
  }
  if (/\bthreads\b/i.test(lower)) {
    return { channel: "Media Sosial", sourceLabel: "Threads", socialGroup: "Sosmed Lainnya" };
  }
  if (/\btwitter\b|\bx\.com\b/i.test(lower)) {
    return { channel: "Media Sosial", sourceLabel: "X / Twitter", socialGroup: "Sosmed Lainnya" };
  }
  if (/\bmedsos\b|\bsosmed\b|media sosial/i.test(lower)) {
    return { channel: "Media Sosial", sourceLabel: "Media Sosial Lainnya", socialGroup: "Sosmed Lainnya" };
  }

  // 4. Google Ads (bukan Website)
  if (/google\s*ads|\bgads\b|adwords/i.test(lower)) {
    return { channel: "Lainnya / Direct", sourceLabel: "Google Ads" };
  }

  // 5. Website — domain, URL, kata web/website/artikel/seo, atau kode web Aufa Jaya
  const isKnownWebAlias = Boolean(KNOWN_WEBSITE_ALIASES[lower]);
  const hasDomainPattern =
    /^(https?:\/\/|www\.)/i.test(s) ||
    /[a-z0-9-]+\.(com|co\.id|id|net|org|biz|info)\b/i.test(s) ||
    /fotocopy.*com$/i.test(lower) ||
    /^sewafotocopy/i.test(lower);
  const hasWebKeyword = /\bweb\b|\bwebsite\b|\bartikel\b|\bseo\b|\bacoid\b/i.test(lower);

  if (isKnownWebAlias || hasDomainPattern || hasWebKeyword) {
    // Jika sumber masih umum ("Website" / "Website Lokal") dan account_name diisi spesifik, pakai account_name
    const isGenericWeb = lower === "website" || lower === "web" || lower === "website lokal" || lower === "web lokal";
    const domainSource = isGenericWeb && acc ? acc : s;
    return {
      channel: "Website",
      sourceLabel: normalizeWebsiteDomain(domainSource),
    };
  }

  // 6. Lainnya / Direct
  if (/\bgmb\b|google maps/i.test(lower)) {
    return { channel: "Lainnya / Direct", sourceLabel: "Google Maps / GMB" };
  }
  if (/whatsapp|\bwa\b/i.test(lower)) {
    return { channel: "Lainnya / Direct", sourceLabel: "WhatsApp Direct" };
  }
  if (/referensi|referral|broker/i.test(lower)) {
    return { channel: "Lainnya / Direct", sourceLabel: "Referral / Broker" };
  }
  if (/walk-in|canvass|visit/i.test(lower)) {
    return { channel: "Lainnya / Direct", sourceLabel: "Walk-in / Visit" };
  }
  if (/chat\s*gpt|chatgpt|gemini|perplexity/i.test(lower)) {
    return { channel: "Lainnya / Direct", sourceLabel: "AI / ChatGPT" };
  }

  return { channel: "Lainnya / Direct", sourceLabel: s };
}

export function getWibDateInfo(now = new Date()): {
  todayStr: string;
  yesterdayStr: string;
  currentYear: number;
  currentMonth: number;
} {
  const wibMs = now.getTime() + 7 * 60 * 60 * 1000;
  const wib = new Date(wibMs);
  const y = wib.getUTCFullYear();
  const m = wib.getUTCMonth() + 1;
  const d = wib.getUTCDate();
  const todayStr = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

  const yest = new Date(wibMs - 24 * 60 * 60 * 1000);
  const yesterdayStr = `${yest.getUTCFullYear()}-${String(yest.getUTCMonth() + 1).padStart(2, "0")}-${String(yest.getUTCDate()).padStart(2, "0")}`;

  return { todayStr, yesterdayStr, currentYear: y, currentMonth: m };
}

export interface RawPipelineCall {
  id: string;
  sales_id: string;
  sales_name: string;
  regional_name: string;
  tanggal_masuk: string;
  nama: string;
  instansi: string;
  sumber_lead: string | null;
  account_name?: string | null;
  prospektif: string | null;
  nurturing?: string | null;
  closing_unit?: number | null;
  pain_poin?: string | null;
}

export interface DrillDownCallRecord {
  id: string;
  tanggal_masuk: string;
  nama: string;
  instansi: string;
  sales_name: string;
  regional_name: string;
  prospektif: string;
  closing_unit: number;
  sumber_lead: string;
  channel: CallChannel;
  source_label: string;
  social_group?: SocialGroup;
  keterangan: string;
}

export interface TrendPoint {
  label: string;
  key: string;
  total: number;
  prospek: number;
  non_prospek: number;
  conv_rate: number;
  prev_total?: number;
  prev_prospek?: number;
  prev_non_prospek?: number;
  prev_conv_rate?: number;
}

export interface SourceStatRow {
  label: string;
  channel: CallChannel;
  socialGroup?: SocialGroup;
  total: number;
  prospek: number;
  non_prospek: number;
  closing_unit: number;
  share_pct: number;
}

export interface SourceScopeBreakdown {
  scopeLabel: string;
  totalCalls: number;
  channelTotals: {
    website: { total: number; share_pct: number };
    social: { total: number; share_pct: number };
    other: { total: number; share_pct: number };
  };
  websites: SourceStatRow[];
  social: {
    metaTotal: number;
    metaProspek: number;
    metaClosing: number;
    metaBreakdown: {
      facebook: number;
      instagram: number;
      metaAds: number;
    };
    tiktokTotal: number;
    tiktokProspek: number;
    tiktokClosing: number;
    tiktokBreakdown: {
      organic: number;
      ads: number;
    };
    platforms: SourceStatRow[];
  };
  others: SourceStatRow[];
}

export interface CallAnalyticsPayload {
  activePeriod: {
    todayStr: string;
    activeYear: number;
    activeMonth: number;
  };
  volumeKpis: {
    daily: {
      total: number;
      prospek: number;
      non_prospek: number;
      prev_total: number;
      delta_pct: number;
      date_label: string;
    };
    monthly: {
      total: number;
      prospek: number;
      non_prospek: number;
      prev_total: number;
      delta_pct: number;
      period_label: string;
    };
    yearly: {
      total: number;
      prospek: number;
      non_prospek: number;
      avg_per_month: number;
      year_label: string;
    };
  };
  trends: {
    daily: TrendPoint[];
    monthly: TrendPoint[];
    yearly: TrendPoint[];
  };
  sources: {
    daily: SourceScopeBreakdown;
    monthly: SourceScopeBreakdown;
    yearly: SourceScopeBreakdown;
  };
  records: {
    daily: DrillDownCallRecord[];
    monthly: DrillDownCallRecord[];
    yearly: DrillDownCallRecord[];
  };
}

const SHORT_MONTHS = ["", "JAN", "FEB", "MAR", "APR", "MEI", "JUN", "JUL", "AGS", "SEP", "OKT", "NOV", "DES"];
const FULL_MONTHS = [
  "",
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];

function calcDeltaPct(curr: number, prev: number): number {
  if (prev === 0 && curr === 0) return 0;
  if (prev === 0 && curr > 0) return 100;
  return Number((((curr - prev) / prev) * 100).toFixed(1));
}

function isProspekRow(prospektif: string | null | undefined): boolean {
  return String(prospektif || "").trim().toLowerCase() === "prospek";
}

function buildScopeBreakdown(
  rows: DrillDownCallRecord[],
  scopeLabel: string
): SourceScopeBreakdown {
  const totalCalls = rows.length;
  let webTotal = 0;
  let socTotal = 0;
  let othTotal = 0;

  const webMap = new Map<string, SourceStatRow>();
  const socMap = new Map<string, SourceStatRow>();
  const othMap = new Map<string, SourceStatRow>();

  let metaTotal = 0;
  let metaProspek = 0;
  let metaClosing = 0;
  let metaFb = 0;
  let metaIg = 0;
  let metaAds = 0;

  let tiktokTotal = 0;
  let tiktokProspek = 0;
  let tiktokClosing = 0;
  let tiktokOrg = 0;
  let tiktokAds = 0;

  for (const r of rows) {
    const isP = isProspekRow(r.prospektif);
    const units = Number(r.closing_unit || 0);

    if (r.channel === "Website") {
      webTotal += 1;
      const cur = webMap.get(r.source_label) || {
        label: r.source_label,
        channel: "Website",
        total: 0,
        prospek: 0,
        non_prospek: 0,
        closing_unit: 0,
        share_pct: 0,
      };
      cur.total += 1;
      if (isP) cur.prospek += 1;
      else cur.non_prospek += 1;
      cur.closing_unit += units;
      webMap.set(r.source_label, cur);
    } else if (r.channel === "Media Sosial") {
      socTotal += 1;
      const cur = socMap.get(r.source_label) || {
        label: r.source_label,
        channel: "Media Sosial",
        socialGroup: r.social_group,
        total: 0,
        prospek: 0,
        non_prospek: 0,
        closing_unit: 0,
        share_pct: 0,
      };
      cur.total += 1;
      if (isP) cur.prospek += 1;
      else cur.non_prospek += 1;
      cur.closing_unit += units;
      socMap.set(r.source_label, cur);

      if (r.social_group === "Meta") {
        metaTotal += 1;
        if (isP) metaProspek += 1;
        metaClosing += units;
        if (r.source_label === "Meta / Facebook") metaFb += 1;
        else if (r.source_label === "Meta / Instagram") metaIg += 1;
        else metaAds += 1;
      } else if (r.social_group === "TikTok") {
        tiktokTotal += 1;
        if (isP) tiktokProspek += 1;
        tiktokClosing += units;
        if (r.source_label === "TikTok Ads") tiktokAds += 1;
        else tiktokOrg += 1;
      }
    } else {
      othTotal += 1;
      const cur = othMap.get(r.source_label) || {
        label: r.source_label,
        channel: "Lainnya / Direct",
        total: 0,
        prospek: 0,
        non_prospek: 0,
        closing_unit: 0,
        share_pct: 0,
      };
      cur.total += 1;
      if (isP) cur.prospek += 1;
      else cur.non_prospek += 1;
      cur.closing_unit += units;
      othMap.set(r.source_label, cur);
    }
  }

  const finalizeList = (map: Map<string, SourceStatRow>, denom: number) =>
    Array.from(map.values())
      .map((item) => ({
        ...item,
        share_pct: denom > 0 ? Number(((item.total / denom) * 100).toFixed(1)) : 0,
      }))
      .sort((a, b) => b.total - a.total || a.label.localeCompare(b.label));

  const pct = (v: number) => (totalCalls > 0 ? Number(((v / totalCalls) * 100).toFixed(1)) : 0);

  return {
    scopeLabel,
    totalCalls,
    channelTotals: {
      website: { total: webTotal, share_pct: pct(webTotal) },
      social: { total: socTotal, share_pct: pct(socTotal) },
      other: { total: othTotal, share_pct: pct(othTotal) },
    },
    websites: finalizeList(webMap, totalCalls),
    social: {
      metaTotal,
      metaProspek,
      metaClosing,
      metaBreakdown: {
        facebook: metaFb,
        instagram: metaIg,
        metaAds,
      },
      tiktokTotal,
      tiktokProspek,
      tiktokClosing,
      tiktokBreakdown: {
        organic: tiktokOrg,
        ads: tiktokAds,
      },
      platforms: finalizeList(socMap, totalCalls),
    },
    others: finalizeList(othMap, totalCalls),
  };
}

export function computeCallAnalytics(params: {
  allRows: RawPipelineCall[];
  filterYear: number;
  filterMonth: number;
}): CallAnalyticsPayload {
  const { todayStr, yesterdayStr, currentYear, currentMonth } = getWibDateInfo();
  const activeYear = params.filterYear > 0 ? params.filterYear : currentYear;
  const activeMonth = params.filterMonth >= 1 && params.filterMonth <= 12 ? params.filterMonth : currentMonth;

  const classifiedAll: DrillDownCallRecord[] = params.allRows.map((r) => {
    const cls = classifyCallSource(r.sumber_lead, r.account_name);
    const units = r.nurturing === "Closing" ? Math.max(0, Number(r.closing_unit || 0)) : 0;
    return {
      id: r.id,
      tanggal_masuk: String(r.tanggal_masuk || "").slice(0, 10),
      nama: r.nama || "-",
      instansi: r.instansi || "-",
      sales_name: r.sales_name || "-",
      regional_name: r.regional_name || "-",
      prospektif: isProspekRow(r.prospektif) ? "Prospek" : "Non Prospek",
      closing_unit: units,
      sumber_lead: r.sumber_lead || "-",
      channel: cls.channel,
      source_label: cls.sourceLabel,
      social_group: cls.socialGroup,
      keterangan: r.pain_poin ? String(r.pain_poin).slice(0, 160) : "-",
    };
  });

  // Sort terbaru ke terlama untuk modal drill-down
  classifiedAll.sort((a, b) => b.tanggal_masuk.localeCompare(a.tanggal_masuk));

  const ymActive = `${activeYear}-${String(activeMonth).padStart(2, "0")}`;
  const prevM = activeMonth === 1 ? 12 : activeMonth - 1;
  const prevY = activeMonth === 1 ? activeYear - 1 : activeYear;
  const ymPrev = `${prevY}-${String(prevM).padStart(2, "0")}`;
  const yPrefix = `${activeYear}-`;

  const dailyRows = classifiedAll.filter((r) => r.tanggal_masuk === todayStr);
  const yesterdayRows = classifiedAll.filter((r) => r.tanggal_masuk === yesterdayStr);
  const monthlyRows = classifiedAll.filter((r) => r.tanggal_masuk.startsWith(ymActive));
  const prevMonthRows = classifiedAll.filter((r) => r.tanggal_masuk.startsWith(ymPrev));
  const yearlyRows = classifiedAll.filter((r) => r.tanggal_masuk.startsWith(yPrefix));

  const countPN = (arr: DrillDownCallRecord[]) => {
    let prospek = 0;
    for (const x of arr) if (x.prospektif === "Prospek") prospek += 1;
    return { total: arr.length, prospek, non_prospek: arr.length - prospek };
  };

  const dStats = countPN(dailyRows);
  const mStats = countPN(monthlyRows);
  const yStats = countPN(yearlyRows);

  // Hitung jumlah bulan yang punya data (atau bulan berjalan) untuk rata-rata per bulan
  const monthsWithData = new Set(yearlyRows.map((r) => r.tanggal_masuk.slice(0, 7))).size;
  const activeMonthsDivisor = Math.max(1, monthsWithData || (activeYear === currentYear ? currentMonth : 12));

  // Trend Harian (1..akhir bulan aktif)
  const daysInMonth = new Date(activeYear, activeMonth, 0).getDate();
  const dailyTrend: TrendPoint[] = [];
  const dailyByDate = new Map<string, { total: number; prospek: number }>();
  for (const r of monthlyRows) {
    const cur = dailyByDate.get(r.tanggal_masuk) || { total: 0, prospek: 0 };
    cur.total += 1;
    if (r.prospektif === "Prospek") cur.prospek += 1;
    dailyByDate.set(r.tanggal_masuk, cur);
  }
  for (let d = 1; d <= daysInMonth; d++) {
    const key = `${ymActive}-${String(d).padStart(2, "0")}`;
    const bucket = dailyByDate.get(key) || { total: 0, prospek: 0 };
    dailyTrend.push({
      label: String(d),
      key,
      total: bucket.total,
      prospek: bucket.prospek,
      non_prospek: bucket.total - bucket.prospek,
      conv_rate: bucket.total > 0 ? Number(((bucket.prospek / bucket.total) * 100).toFixed(1)) : 0,
    });
  }

  // Trend Bulanan (JAN..DES pada tahun aktif + perbandingan YoY tahun sebelumnya)
  const monthlyTrend: TrendPoint[] = [];
  const monthlyByYm = new Map<string, { total: number; prospek: number }>();
  const prevYear = activeYear - 1;
  const prevYearPrefix = `${prevYear}-`;
  const prevYearRows = classifiedAll.filter((r) => r.tanggal_masuk.startsWith(prevYearPrefix));
  const prevMonthlyByYm = new Map<string, { total: number; prospek: number }>();

  for (const r of yearlyRows) {
    const ym = r.tanggal_masuk.slice(0, 7);
    const cur = monthlyByYm.get(ym) || { total: 0, prospek: 0 };
    cur.total += 1;
    if (r.prospektif === "Prospek") cur.prospek += 1;
    monthlyByYm.set(ym, cur);
  }
  for (const r of prevYearRows) {
    const ym = r.tanggal_masuk.slice(0, 7);
    const cur = prevMonthlyByYm.get(ym) || { total: 0, prospek: 0 };
    cur.total += 1;
    if (r.prospektif === "Prospek") cur.prospek += 1;
    prevMonthlyByYm.set(ym, cur);
  }
  for (let m = 1; m <= 12; m++) {
    const mm = String(m).padStart(2, "0");
    const key = `${activeYear}-${mm}`;
    const prevKey = `${prevYear}-${mm}`;
    const bucket = monthlyByYm.get(key) || { total: 0, prospek: 0 };
    const prevBucket = prevMonthlyByYm.get(prevKey) || { total: 0, prospek: 0 };
    monthlyTrend.push({
      label: SHORT_MONTHS[m],
      key,
      total: bucket.total,
      prospek: bucket.prospek,
      non_prospek: bucket.total - bucket.prospek,
      conv_rate: bucket.total > 0 ? Number(((bucket.prospek / bucket.total) * 100).toFixed(1)) : 0,
      prev_total: prevBucket.total,
      prev_prospek: prevBucket.prospek,
      prev_non_prospek: prevBucket.total - prevBucket.prospek,
      prev_conv_rate:
        prevBucket.total > 0 ? Number(((prevBucket.prospek / prevBucket.total) * 100).toFixed(1)) : 0,
    });
  }

  // Trend Tahunan (semua tahun yang ada di data)
  const yearlyByYear = new Map<string, { total: number; prospek: number }>();
  for (const r of classifiedAll) {
    const yr = r.tanggal_masuk.slice(0, 4);
    if (!/^\d{4}$/.test(yr)) continue;
    const cur = yearlyByYear.get(yr) || { total: 0, prospek: 0 };
    cur.total += 1;
    if (r.prospektif === "Prospek") cur.prospek += 1;
    yearlyByYear.set(yr, cur);
  }
  if (!yearlyByYear.has(String(activeYear))) {
    yearlyByYear.set(String(activeYear), { total: 0, prospek: 0 });
  }
  const yearlyTrend: TrendPoint[] = Array.from(yearlyByYear.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([yr, bucket]) => ({
      label: yr,
      key: yr,
      total: bucket.total,
      prospek: bucket.prospek,
      non_prospek: bucket.total - bucket.prospek,
      conv_rate: bucket.total > 0 ? Number(((bucket.prospek / bucket.total) * 100).toFixed(1)) : 0,
    }));

  const monthLabel = `${FULL_MONTHS[activeMonth]} ${activeYear}`;
  const yearLabel = `Tahun ${activeYear}`;

  return {
    activePeriod: { todayStr, activeYear, activeMonth },
    volumeKpis: {
      daily: {
        ...dStats,
        prev_total: yesterdayRows.length,
        delta_pct: calcDeltaPct(dStats.total, yesterdayRows.length),
        date_label: todayStr,
      },
      monthly: {
        ...mStats,
        prev_total: prevMonthRows.length,
        delta_pct: calcDeltaPct(mStats.total, prevMonthRows.length),
        period_label: monthLabel,
      },
      yearly: {
        ...yStats,
        avg_per_month: Number((yStats.total / activeMonthsDivisor).toFixed(1)),
        year_label: yearLabel,
      },
    },
    trends: {
      daily: dailyTrend,
      monthly: monthlyTrend,
      yearly: yearlyTrend,
    },
    sources: {
      daily: buildScopeBreakdown(dailyRows, `Hari Ini (${todayStr})`),
      monthly: buildScopeBreakdown(monthlyRows, monthLabel),
      yearly: buildScopeBreakdown(yearlyRows, yearLabel),
    },
    records: {
      daily: dailyRows,
      monthly: monthlyRows,
      yearly: yearlyRows,
    },
  };
}
