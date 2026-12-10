import { readSpreadsheetTo2D } from "@/lib/spreadsheet";

export interface ParsedArInvoiceRow {
  invoice_number?: string;
  client_name: string;
  branch_name: string;
  category: "SEWA" | "JUAL_MESIN" | "SPAREPART";
  billing_period?: string;
  issue_date: string;
  due_date: string;
  subtotal: number;
  include_ppn: boolean;
  ppn_amount?: number;
  total_amount?: number;
  paid_amount?: number;
  faktur_pajak_no?: string | null;
  status: "DRAFT" | "TERKIRIM" | "PARSIAL" | "LUNAS" | "JATUH_TEMPO";
  notes?: string | null;
}

export interface ArImportParseResult {
  format: "LAPORAN_ANALISA_PIUTANG" | "FLAT_TABLE";
  rows: ParsedArInvoiceRow[];
  sheetName: string;
}

const MONTH_MAP: Record<string, string> = {
  jan: "01",
  feb: "02",
  mar: "03",
  apr: "04",
  may: "05",
  mei: "05",
  jun: "06",
  jul: "07",
  aug: "08",
  agu: "08",
  ags: "08",
  sep: "09",
  sept: "09",
  oct: "10",
  okt: "10",
  nov: "11",
  dec: "12",
  des: "12",
};

const BRANCH_CODE_MAP: Record<string, string> = {
  JKT: "Jakarta",
  CKR: "Cikarang",
  TNG: "Tangerang",
  SMG: "Semarang",
  SBY: "Surabaya",
  BGR: "Bogor",
  BDG: "Bandung",
  PWT: "Purwokerto",
  PWO: "Purwokerto",
  SLO: "Solo",
  CRB: "Cirebon",
  PWK: "Purwakarta",
  HOL: "Jakarta",
};

const CITY_KEYWORDS: [RegExp, string][] = [
  [/\bcikarang\b|\bbekasi\b/i, "Cikarang"],
  [/\btangerang\b|\bbanten\b|\bserpong\b|\bbintaro\b/i, "Tangerang"],
  [/\bsemarang\b/i, "Semarang"],
  [/\bsurabaya\b|\bsidoarjo\b|\bgresik\b/i, "Surabaya"],
  [/\bbogor\b|\bdepok\b|\bcibinong\b/i, "Bogor"],
  [/\bbandung\b|\bcimahi\b/i, "Bandung"],
  [/\bpurwokerto\b|\bbanyumas\b/i, "Purwokerto"],
  [/\bsolo\b|\bsurakarta\b/i, "Solo"],
  [/\bcirebon\b/i, "Cirebon"],
  [/\bpurwakarta\b|\bkarawang\b/i, "Purwakarta"],
  [/\bjakarta\b|\bdki\b/i, "Jakarta"],
];

function addDaysIso(baseIso: string, days: number): string {
  const d = new Date(`${baseIso}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return baseIso;
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function getCellText(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (v instanceof Date) {
    return Number.isNaN(v.getTime()) ? "" : v.toISOString().slice(0, 10);
  }
  if (typeof v === "object") {
    const obj = v as Record<string, unknown>;
    if ("result" in obj) return getCellText(obj.result);
    if (Array.isArray(obj.richText)) {
      return obj.richText
        .map((part) => (part && typeof part === "object" ? String((part as { text?: string }).text || "") : ""))
        .join("")
        .trim();
    }
    if ("text" in obj) return String(obj.text || "").trim();
  }
  return String(v).trim();
}

function cleanStr(v: unknown): string {
  return getCellText(v);
}

function tryParseDateStrict(raw: unknown): string | null {
  if (raw === null || raw === undefined || raw === "") return null;

  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    if (raw.getUTCFullYear() >= 1990) return raw.toISOString().slice(0, 10);
    return null;
  }

  // Excel serial date number
  if (typeof raw === "number" && raw > 25000 && raw < 80000) {
    const utcDays = Math.floor(raw - 25569);
    const dt = new Date(utcDays * 86400 * 1000);
    if (!Number.isNaN(dt.getTime())) return dt.toISOString().slice(0, 10);
  }

  const s = getCellText(raw);
  if (!s) return null;

  // YYYY-MM-DD (or ISO timestamp)
  const isoMatch = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2].padStart(2, "0")}-${isoMatch[3].padStart(2, "0")}`;
  }

  // DD/Mon/YY or DD-Mon-YY or DD Mon YYYY (e.g. "04/Nov/26", "16/Nov/26", "04/Dec/26")
  const dMonY = s.match(/^(\d{1,2})[\s\/\-]([A-Za-z]{3,4})\.?[\s\/\-](\d{2,4})$/);
  if (dMonY) {
    const dd = dMonY[1].padStart(2, "0");
    const monKey = dMonY[2].toLowerCase();
    const mm = MONTH_MAP[monKey];
    const yyyy = dMonY[3].length === 2 ? `20${dMonY[3]}` : dMonY[3];
    if (mm) return `${yyyy}-${mm}-${dd}`;
  }

  // DD/MM/YYYY or DD-MM-YYYY or DD/MM/YY
  const dmy = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);
  if (dmy) {
    const dd = dmy[1].padStart(2, "0");
    const mm = dmy[2].padStart(2, "0");
    const yyyy = dmy[3].length === 2 ? `20${dmy[3]}` : dmy[3];
    if (Number(mm) >= 1 && Number(mm) <= 12 && Number(dd) >= 1 && Number(dd) <= 31) {
      return `${yyyy}-${mm}-${dd}`;
    }
  }

  return null;
}

function parseNumber(v: unknown): number {
  if (typeof v === "number") return Number.isFinite(v) ? v : 0;
  const s = cleanStr(v);
  if (!s) return 0;
  // Handle format Indonesia (1.250.000,00) atau internasional (1,250,000.00)
  const stripped = s.replace(/[^\d.,-]/g, "");
  if (!stripped) return 0;
  // Jika ada koma dan titik, tentukan pemisah desimal berdasarkan posisi terakhir
  const lastDot = stripped.lastIndexOf(".");
  const lastComma = stripped.lastIndexOf(",");
  let normalized = stripped;
  if (lastDot > -1 && lastComma > -1) {
    if (lastComma > lastDot) {
      normalized = stripped.replace(/\./g, "").replace(",", ".");
    } else {
      normalized = stripped.replace(/,/g, "");
    }
  } else if (lastComma > -1) {
    // Jika 3 digit setelah koma (misal 1,500,000), itu pemisah ribuan
    const afterComma = stripped.slice(lastComma + 1);
    normalized = afterComma.length === 3 ? stripped.replace(/,/g, "") : stripped.replace(",", ".");
  } else if (lastDot > -1) {
    const parts = stripped.split(".");
    if (parts.length > 2 || (parts.length === 2 && parts[1].length === 3)) {
      normalized = stripped.replace(/\./g, "");
    }
  }
  const n = Number(normalized);
  return Number.isFinite(n) ? n : 0;
}

export function parseFlexibleDate(raw: unknown, fallbackIso: string): string {
  const strict = tryParseDateStrict(raw);
  if (strict) return strict;

  const s = getCellText(raw);
  if (s) {
    const parsed = new Date(s);
    if (!Number.isNaN(parsed.getTime()) && parsed.getUTCFullYear() >= 1990) {
      return parsed.toISOString().slice(0, 10);
    }
  }
  return fallbackIso;
}

function detectBranchName(invoiceNumber: string, clientText: string, fallbackBranch: string): string {
  // 1. Cek segmen kode cabang di nomor invoice (contoh: "0656/KR/BGR/11/2026" -> "BGR")
  const tokens = invoiceNumber
    .toUpperCase()
    .split(/[\/\-\s_]+/)
    .map((t) => t.trim())
    .filter(Boolean);
  for (const token of tokens) {
    if (BRANCH_CODE_MAP[token]) {
      return BRANCH_CODE_MAP[token];
    }
  }

  // 2. Fallback: cek nama kota di teks klien/alamat
  for (const [regex, branchName] of CITY_KEYWORDS) {
    if (regex.test(clientText)) {
      return branchName;
    }
  }

  return fallbackBranch || "Jakarta";
}

function resolveStatus(
  sisaPiutang: number,
  terbayar: number,
  dueDate: string,
  todayIso: string
): "TERKIRIM" | "PARSIAL" | "LUNAS" | "JATUH_TEMPO" {
  if (sisaPiutang <= 0) return "LUNAS";
  if (terbayar > 0 && sisaPiutang > 0) return "PARSIAL";
  if (dueDate < todayIso) return "JATUH_TEMPO";
  return "TERKIRIM";
}

export async function parseArInvoiceSpreadsheet(
  file: File,
  defaultBranch: string,
  todayIso: string
): Promise<ArImportParseResult> {
  const sheets = await readSpreadsheetTo2D(file);
  const sheetEntries = Object.entries(sheets).filter(([, rows]) => rows.length > 0);
  if (sheetEntries.length === 0) {
    return { format: "FLAT_TABLE", rows: [], sheetName: "" };
  }

  const [sheetName, matrix] = sheetEntries[0];

  // 1. Deteksi otomatis Format "LAPORAN ANALISA PIUTANG" di 25 baris pertama
  let headerRowIdx = -1;
  let colNo = 0;
  let colInvoice = -1;
  let colTanggal = -1;
  let colTotalPiutang = -1;
  let colTerbayar = -1;
  let colSaldoPiutang = -1;
  let colAdminRental = -1;
  let colSales = -1;

  const scanLimit = Math.min(25, matrix.length);
  for (let r = 0; r < scanLimit; r++) {
    const row = matrix[r] || [];
    const normCells = row.map((c) => cleanStr(c).toUpperCase().replace(/\s+/g, " "));
    const invIdx = normCells.findIndex(
      (c) => c === "NO INVOICE" || c === "NO. INVOICE" || c === "NOMOR INVOICE" || c.includes("NO INVOICE")
    );
    const totalIdx = normCells.findIndex((c) => c.includes("TOTAL PIUTANG"));
    const saldoIdx = normCells.findIndex((c) => c.includes("SALDO PIUTANG"));

    if (invIdx >= 0 && (totalIdx >= 0 || saldoIdx >= 0)) {
      headerRowIdx = r;
      // Gabungkan deteksi header dengan baris tepat di bawahnya jika header ter-merge 2 baris
      const nextRowNorm = (matrix[r + 1] || []).map((c) => getCellText(c).toUpperCase().replace(/\s+/g, " "));
      const findCol = (matcher: (c: string) => boolean) => {
        const idx1 = normCells.findIndex(matcher);
        if (idx1 >= 0) return idx1;
        return nextRowNorm.findIndex(matcher);
      };

      const noIdx = findCol((c) => c === "NO" || c === "NO.");
      colNo = noIdx >= 0 ? noIdx : 0;
      colInvoice = invIdx;
      colTanggal = findCol((c) => c === "TANGGAL" || c === "TGL" || c.includes("TANGGAL") || c.includes("TGL INV"));
      colTotalPiutang = totalIdx >= 0 ? totalIdx : findCol((c) => c.includes("TOTAL PIUTANG"));
      colTerbayar = findCol((c) => c.includes("TERBAYAR") || c.includes("PEMBAYARAN"));
      colSaldoPiutang = saldoIdx >= 0 ? saldoIdx : findCol((c) => c.includes("SALDO PIUTANG") || c.includes("SISA PIUTANG"));
      colAdminRental = findCol((c) => c.includes("ADMIN RENTAL") || c === "ADMIN");
      colSales = findCol((c) => c === "SALES" || c.includes("NAMA SALES"));
      break;
    }
  }

  // Format A: LAPORAN ANALISA PIUTANG bertingkat
  if (headerRowIdx >= 0) {
    const parsedRows: ParsedArInvoiceRow[] = [];
    let currentClientName = "";
    let currentClientInfo = "";

    for (let r = headerRowIdx + 1; r < matrix.length; r++) {
      const row = matrix[r] || [];
      const valNo = getCellText(row[colNo]);
      const valInv = colInvoice >= 0 ? getCellText(row[colInvoice]) : "";
      const isRowNumber = /^\d+\.?$/.test(valNo);
      const upperNo = valNo.toUpperCase();

      // 1. Deteksi baris Nama Klien (termasuk baris merged A..O di exceljs di mana valInv === valNo!)
      if (valNo && !isRowNumber && (!valInv || valInv === valNo)) {
        if (
          upperNo === "NO" ||
          upperNo === "NO." ||
          upperNo.startsWith("PIUTANG") ||
          upperNo.startsWith("TOTAL") ||
          upperNo.startsWith("GRAND") ||
          upperNo.startsWith("SUBTOTAL") ||
          upperNo.startsWith("JUMLAH")
        ) {
          continue;
        }

        const lines = valNo
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean);
        if (lines.length > 0) {
          currentClientName = lines[0];
          currentClientInfo = lines.slice(1).join(" | ");
        }
        continue;
      }

      // 2. Deteksi baris Detail Invoice: kolom NO adalah angka (/^\d+\.?$/) DAN NO INVOICE terisi & berbeda dari col A
      if (isRowNumber && valInv && valInv !== valNo) {
        const upperInv = valInv.toUpperCase();
        if (
          upperInv === "NO INVOICE" ||
          upperInv === "NO. INVOICE" ||
          upperInv.startsWith("TOTAL") ||
          upperInv.startsWith("GRAND") ||
          upperInv.startsWith("PIUTANG")
        ) {
          continue;
        }

        // Ambil tanggal dari colTanggal; bila kosong/tidak valid, scan kolom sekitar colInvoice
        let parsedIssueDate = colTanggal >= 0 ? tryParseDateStrict(row[colTanggal]) : null;
        if (!parsedIssueDate) {
          for (let c = Math.max(0, colInvoice - 1); c <= Math.min(row.length - 1, colInvoice + 4); c++) {
            if (c === colNo || c === colInvoice) continue;
            const candidate = tryParseDateStrict(row[c]);
            if (candidate) {
              parsedIssueDate = candidate;
              break;
            }
          }
        }
        const issueDate = parsedIssueDate || todayIso;
        const dueDate = addDaysIso(issueDate, 30);

        const totalVal = colTotalPiutang >= 0 ? parseNumber(row[colTotalPiutang]) : 0;
        const totalTagihan = Math.max(0, Math.round(totalVal));
        const terbayar = colTerbayar >= 0 ? Math.max(0, Math.round(parseNumber(row[colTerbayar]))) : 0;
        const rawSaldoCell = colSaldoPiutang >= 0 ? row[colSaldoPiutang] : "";
        const sisaPiutang =
          colSaldoPiutang >= 0 && getCellText(rawSaldoCell) !== ""
            ? Math.max(0, Math.round(parseNumber(rawSaldoCell)))
            : Math.max(0, totalTagihan - terbayar);

        // Jika saldo piutang > 0 tetapi totalTagihan 0, gunakan saldo + terbayar sebagai totalTagihan
        const finalTotal = totalTagihan > 0 ? totalTagihan : sisaPiutang + terbayar;
        const branchName = detectBranchName(
          valInv,
          `${currentClientName} ${currentClientInfo}`,
          defaultBranch
        );
        const status = resolveStatus(sisaPiutang, terbayar, dueDate, todayIso);

        const adminRental = colAdminRental >= 0 ? getCellText(row[colAdminRental]) : "";
        const salesName = colSales >= 0 ? getCellText(row[colSales]) : "";
        const noteParts = [
          adminRental ? `Admin Rental: ${adminRental}` : "",
          salesName ? `Sales: ${salesName}` : "",
          currentClientInfo ? `Info Klien: ${currentClientInfo}` : "",
        ].filter(Boolean);

        parsedRows.push({
          invoice_number: valInv,
          client_name: (currentClientName || "-").slice(0, 200),
          branch_name: branchName,
          category: "SEWA",
          billing_period: issueDate.slice(0, 7),
          issue_date: issueDate,
          due_date: dueDate,
          subtotal: finalTotal,
          include_ppn: false,
          ppn_amount: 0,
          total_amount: finalTotal,
          paid_amount: terbayar,
          faktur_pajak_no: null,
          status,
          notes: noteParts.length > 0 ? noteParts.join(" • ").slice(0, 1500) : null,
        });
      }
    }

    return { format: "LAPORAN_ANALISA_PIUTANG", rows: parsedRows, sheetName };
  }

  // Format B: Tabel Datar Standar (header di baris 1)
  const headers = (matrix[0] || []).map((h) => cleanStr(h));
  const flatRows: ParsedArInvoiceRow[] = [];

  for (let r = 1; r < matrix.length; r++) {
    const rowArr = matrix[r] || [];
    const obj: Record<string, unknown> = {};
    let hasValue = false;
    headers.forEach((h, idx) => {
      if (!h) return;
      const val = rowArr[idx];
      if (val !== "" && val !== null && val !== undefined) hasValue = true;
      obj[h] = val;
    });
    if (!hasValue) continue;

    const invNo = cleanStr(obj["No Invoice"] ?? obj["invoice_number"] ?? obj["NO INVOICE"]);
    const clientName = cleanStr(obj["Klien"] ?? obj["client_name"] ?? obj["Nama Klien"]);
    if (!clientName && !invNo) continue;

    const issueDate = parseFlexibleDate(
      obj["Tgl Terbit"] ?? obj["issue_date"] ?? obj["Tanggal"],
      todayIso
    );
    const dueDate = parseFlexibleDate(
      obj["Jatuh Tempo"] ?? obj["due_date"],
      addDaysIso(issueDate, 30)
    );
    const subtotalVal = Math.max(0, Math.round(parseNumber(obj["Subtotal"] ?? obj["subtotal"])));
    const totalColVal = Math.max(0, Math.round(parseNumber(obj["Total"] ?? obj["total_amount"])));
    const ppnColVal = Math.max(0, Math.round(parseNumber(obj["PPN"] ?? obj["ppn_amount"])));
    const paidVal = Math.max(0, Math.round(parseNumber(obj["Terbayar"] ?? obj["paid_amount"])));
    const includePpnRaw = cleanStr(obj["PPN"] ?? "YA").toUpperCase();
    const includePpn = includePpnRaw !== "TIDAK" && includePpnRaw !== "0";

    const finalSubtotal = subtotalVal > 0 ? subtotalVal : totalColVal;
    const finalTotal =
      totalColVal > 0
        ? totalColVal
        : finalSubtotal + (ppnColVal > 0 ? ppnColVal : includePpn ? Math.round(finalSubtotal * 0.11) : 0);
    const sisa = Math.max(0, finalTotal - paidVal);

    const rawCat = cleanStr(obj["Kategori"] ?? obj["category"] ?? "SEWA").toUpperCase();
    const category: "SEWA" | "JUAL_MESIN" | "SPAREPART" =
      rawCat === "JUAL_MESIN" || rawCat === "SPAREPART" ? rawCat : "SEWA";

    const rawStatus = cleanStr(obj["Status"] ?? obj["status"]).toUpperCase();
    const validStatuses = new Set(["DRAFT", "TERKIRIM", "PARSIAL", "LUNAS", "JATUH_TEMPO"]);
    const status = (
      validStatuses.has(rawStatus) ? rawStatus : resolveStatus(sisa, paidVal, dueDate, todayIso)
    ) as ParsedArInvoiceRow["status"];

    const branchRaw = cleanStr(obj["Cabang"] ?? obj["branch_name"]);
    const branchName = branchRaw || detectBranchName(invNo, clientName, defaultBranch);

    flatRows.push({
      invoice_number: invNo || undefined,
      client_name: (clientName || "-").slice(0, 200),
      branch_name: branchName,
      category,
      billing_period: cleanStr(obj["Periode"] ?? obj["billing_period"]) || issueDate.slice(0, 7),
      issue_date: issueDate,
      due_date: dueDate,
      subtotal: finalSubtotal,
      include_ppn: totalColVal > 0 ? false : includePpn,
      ppn_amount: totalColVal > 0 ? Math.max(0, totalColVal - finalSubtotal) : ppnColVal > 0 ? ppnColVal : undefined,
      total_amount: finalTotal,
      paid_amount: paidVal,
      faktur_pajak_no: cleanStr(obj["No Faktur Pajak"] ?? obj["faktur_pajak_no"]) || null,
      status,
      notes: cleanStr(obj["Catatan"] ?? obj["notes"]) || null,
    });
  }

  return { format: "FLAT_TABLE", rows: flatRows, sheetName };
}
