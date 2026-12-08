import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import crypto from "crypto";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

function safeSecretEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function getServiceSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    throw new Error("Supabase service role credentials are not configured.");
  }
  return createClient(url, serviceKey, { auth: { persistSession: false } });
}

const MONTH_MAP: Record<string, number> = {
  jan: 1, januari: 1, january: 1,
  feb: 2, februari: 2, february: 2,
  mar: 3, maret: 3, march: 3,
  apr: 4, april: 4,
  may: 5, mei: 5,
  jun: 6, juni: 6, june: 6,
  jul: 7, juli: 7, july: 7,
  aug: 8, agu: 8, agt: 8, agustus: 8, august: 8,
  sep: 9, sept: 9, september: 9,
  oct: 10, okt: 10, oktober: 10, october: 10,
  nov: 11, november: 11,
  dec: 12, des: 12, desember: 12, december: 12,
};

function parseSheetDate(val: unknown): string {
  const today = new Date().toISOString().slice(0, 10);
  const s = String(val ?? "").trim();
  if (!s) return today;

  // ISO YYYY-MM-DD or ISO timestamp
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;

  // M/D/YYYY or D/M/YYYY (with / or -)
  const slash = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/);
  if (slash) {
    const a = Number(slash[1]);
    const b = Number(slash[2]);
    let y = Number(slash[3]);
    if (y < 100) y += 2000;
    // If first part > 12 -> D/M/YYYY; if second part > 12 -> M/D/YYYY; otherwise default M/D/YYYY (Google Sheets US default)
    let month: number;
    let day: number;
    if (a > 12 && b <= 12) {
      day = a;
      month = b;
    } else if (b > 12 && a <= 12) {
      month = a;
      day = b;
    } else {
      month = a;
      day = b;
    }
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${y}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    }
  }

  // DD-MMM-YY or DD MMM YYYY
  const textDate = s.match(/^(\d{1,2})[\s/-]+([A-Za-z]+)[\s/-]+(\d{2,4})$/);
  if (textDate) {
    const day = Number(textDate[1]);
    const month = MONTH_MAP[textDate[2].toLowerCase()];
    let y = Number(textDate[3]);
    if (y < 100) y += 2000;
    if (month && day >= 1 && day <= 31) {
      return `${y}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    }
  }

  const parsed = new Date(s);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString().slice(0, 10);
  }
  return today;
}

function parseSheetTime(val: unknown): string {
  const s = String(val ?? "").trim().replace(/[.;]/g, ":");
  const m = s.match(/(\d{1,2}):(\d{1,2})/);
  if (m) {
    const hh = Math.min(23, Math.max(0, Number(m[1])));
    const mm = Math.min(59, Math.max(0, Number(m[2])));
    return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
  }
  return "09:00";
}

function cleanPhone(val: unknown): string {
  const rawStr = String(val ?? "").trim().replace(/['`]/g, "");
  if (!rawStr || rawStr === "-") return "-";
  const digits = rawStr.replace(/\D/g, "");
  if (digits.startsWith("8") && digits.length >= 9) return `0${digits}`.slice(0, 40);
  return rawStr.slice(0, 40);
}

function pickField(row: Record<string, unknown>, keys: string[]): string {
  const rowKeys = Object.keys(row);
  for (const target of keys) {
    const normTarget = target.toLowerCase().replace(/[^a-z0-9]/g, "");
    const found = rowKeys.find((k) => k.toLowerCase().replace(/[^a-z0-9]/g, "") === normTarget);
    if (found && String(row[found] ?? "").trim() !== "") {
      return String(row[found]).trim();
    }
  }
  return "";
}

const SKIP_NAMES = new Set([
  "kosong",
  "tidak ada call",
  "januari",
  "februari",
  "maret",
  "april",
  "mei",
  "juni",
  "juli",
  "agustus",
  "september",
  "oktober",
  "november",
  "desember",
]);

export async function POST(request: Request) {
  const rl = await checkRateLimit({ key: `gsheet-sync:${getClientIp(request)}`, limit: 120, windowSeconds: 60 });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Rate limit exceeded" },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  let body: {
    secret?: string;
    action?: string;
    sales_code?: string;
    sync_key?: string;
    row?: Record<string, unknown>;
  };

  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Format JSON tidak valid." }, { status: 400 });
  }

  const expectedSecret = process.env.GSHEET_SYNC_SECRET;
  const providedSecret = request.headers.get("x-sync-secret") || String(body.secret || "");
  if (!expectedSecret || !providedSecret || !safeSecretEqual(providedSecret, expectedSecret)) {
    return NextResponse.json({ error: "Forbidden: invalid sync secret." }, { status: 403 });
  }

  const syncKey = String(body.sync_key || "").trim();
  const salesCodeOrName = String(body.sales_code || "").trim();
  if (!syncKey) {
    return NextResponse.json({ error: "sync_key wajib diisi." }, { status: 400 });
  }

  const supabase = getServiceSupabase();

  // Dukungan opsional DELETE dari Google Sheets
  if (String(body.action || "").toUpperCase() === "DELETE") {
    const { error } = await supabase.from("sales_pipeline").delete().eq("sync_key", syncKey);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true, action: "DELETE", sync_key: syncKey });
  }

  if (!salesCodeOrName) {
    return NextResponse.json({ error: "sales_code wajib diisi." }, { status: 400 });
  }

  // Cari sales berdasarkan sales_code atau nama sales (case-insensitive)
  const { data: allSales, error: salesErr } = await supabase
    .from("sales")
    .select("id, sales_code, name, username")
    .eq("is_active", true);

  if (salesErr) {
    return NextResponse.json({ error: salesErr.message }, { status: 500 });
  }

  const targetLower = salesCodeOrName.toLowerCase();
  const matchedSales = (allSales || []).find(
    (s) =>
      String(s.sales_code || "").trim().toLowerCase() === targetLower ||
      String(s.name || "").trim().toLowerCase() === targetLower ||
      String(s.username || "").trim().toLowerCase() === targetLower
  );

  if (!matchedSales) {
    return NextResponse.json(
      { error: `Sales '${salesCodeOrName}' tidak ditemukan.` },
      { status: 404 }
    );
  }

  const row = (body.row || {}) as Record<string, unknown>;
  const nama = pickField(row, ["nama", "Nama", "Nama Prospek"]);

  if (!nama || SKIP_NAMES.has(nama.toLowerCase()) || /tidak ada call|\bkosong\b/i.test(nama)) {
    return NextResponse.json({ ok: true, skipped: true, reason: "Baris kosong atau bukan call." });
  }

  const rawMinat = pickField(row, ["minat", "Minat"]).toLowerCase();
  let rawProsp = pickField(row, ["prospektif", "Prospektif", "Prospek", "Status Prospek"]);
  if (!rawProsp) {
    const matchedKey = Object.keys(row).find((k) =>
      /non\s*pros|tidak\s*pros|prospek/i.test(String(row[k] ?? ""))
    );
    if (matchedKey !== undefined) rawProsp = String(row[matchedKey] ?? "").trim();
  }
  const rawKual = pickField(row, ["kualifikasi", "Kualifikasi"]).toUpperCase();
  const rawNurt = pickField(row, ["nurturing", "Nurturing"]).toLowerCase();
  const rawClosing = pickField(row, ["closing", "Closing"]).toLowerCase();

  const nurturing: "Edukasi" | "Kirim Penawaran" | "Penawaran Final" | "Follow Up" | "Closing" =
    rawClosing === "deal" || rawNurt.includes("closing") || rawNurt.includes("deal")
      ? "Closing"
      : rawNurt.includes("final")
        ? "Penawaran Final"
        : rawNurt.includes("kirim") && rawNurt.includes("penawaran")
          ? "Kirim Penawaran"
          : rawNurt.includes("follow") || rawNurt.includes("promo")
            ? "Follow Up"
            : "Edukasi";

  const sumberLead = (pickField(row, ["sumber_lead", "Sumber Lead", "Sumber"]) || "-").slice(0, 120);

  const payload = {
    sales_id: matchedSales.id,
    sync_key: syncKey.slice(0, 160),
    tanggal_masuk: parseSheetDate(pickField(row, ["tanggal_masuk", "Tanggal Masuk", "Tgl Masuk", "Tanggal"])),
    waktu: parseSheetTime(pickField(row, ["waktu", "Waktu", "Jam"])),
    nama: nama.slice(0, 160),
    instansi: (pickField(row, ["instansi", "Instansi", "Perusahaan"]) || "Pribadi").slice(0, 160),
    no_wha: cleanPhone(pickField(row, ["no_wha", "No. Whatsapp", "No Whatsapp", "No. Wha", "No WA", "WhatsApp", "No HP"])),
    sumber_lead: sumberLead,
    minat: rawMinat.includes("sewa") ? "Sewa" : "Beli",
    prospektif: /non|tidak/i.test(rawProsp) ? "Non Prospek" : "Prospek",
    kualifikasi: rawKual.includes("HOT") ? "HOT" : rawKual.includes("WARM") ? "WARM" : "COLD",
    nurturing,
    pain_poin: pickField(row, ["pain_poin", "Pain Poin", "Pain Point", "Keterangan"]).slice(0, 2000),
  };

  // Upsert berdasarkan sync_key (dengan fallback select+update/insert jika index unik bersifat partial)
  let savedRow: Record<string, unknown> | null = null;
  const { data: upserted, error: upsertErr } = await supabase
    .from("sales_pipeline")
    .upsert(payload, { onConflict: "sync_key" })
    .select()
    .single();

  if (!upsertErr && upserted) {
    savedRow = upserted as Record<string, unknown>;
  } else {
    const { data: existing } = await supabase
      .from("sales_pipeline")
      .select("id")
      .eq("sync_key", payload.sync_key)
      .maybeSingle();

    if (existing?.id) {
      const { data: updated, error: updErr } = await supabase
        .from("sales_pipeline")
        .update(payload)
        .eq("id", existing.id)
        .select()
        .single();
      if (updErr) return NextResponse.json({ error: updErr.message }, { status: 500 });
      savedRow = updated as Record<string, unknown>;
    } else {
      const { data: inserted, error: insErr } = await supabase
        .from("sales_pipeline")
        .insert(payload)
        .select()
        .single();
      if (insErr) return NextResponse.json({ error: insErr.message }, { status: 500 });
      savedRow = inserted as Record<string, unknown>;
    }
  }

  // Auto-upsert Sumber Lead baru ke master lead_sources
  if (sumberLead && sumberLead !== "-") {
    await supabase
      .from("lead_sources")
      .upsert({ name: sumberLead }, { onConflict: "name" });
  }

  // PENTING: Jangan push balik ke Google Sheets dari endpoint ini agar tidak terjadi loop.
  return NextResponse.json({ ok: true, data: savedRow });
}
