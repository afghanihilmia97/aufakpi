/**
 * Reusable client-side spreadsheet reader & exporter powered by ExcelJS (lazy-loaded)
 * + RFC 4180 CSV parser/exporter. Zero dependency on vulnerable SheetJS `xlsx`.
 */

function parseCsvTo2D(text: string): unknown[][] {
  const clean = text.replace(/^\uFEFF/, "");
  // Auto-detect delimiter (semicolon vs comma) on first line
  const firstLine = clean.split(/\r?\n/, 1)[0] || "";
  const semiCount = (firstLine.match(/;/g) || []).length;
  const commaCount = (firstLine.match(/,/g) || []).length;
  const delim = semiCount > commaCount ? ";" : ",";

  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    const next = clean[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delim) {
      row.push(cell);
      cell = "";
    } else if (ch === "\r" && next === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
      i++;
    } else if (ch === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }

  // Drop trailing completely empty rows
  while (rows.length > 0 && rows[rows.length - 1].every((c) => c.trim() === "")) {
    rows.pop();
  }

  return rows;
}

function normalizeCellValue(raw: unknown): unknown {
  if (raw === null || raw === undefined) return "";
  if (raw instanceof Date) {
    if (Number.isNaN(raw.getTime())) return "";
    // Excel time-only cells use 1899-12-30 / 1899-12-31 epoch
    if (raw.getUTCFullYear() <= 1900) {
      const hh = String(raw.getUTCHours()).padStart(2, "0");
      const mm = String(raw.getUTCMinutes()).padStart(2, "0");
      return `${hh}:${mm}`;
    }
    const y = raw.getUTCFullYear();
    const m = String(raw.getUTCMonth() + 1).padStart(2, "0");
    const d = String(raw.getUTCDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }
  if (typeof raw === "object") {
    const obj = raw as Record<string, unknown>;
    if ("result" in obj) return normalizeCellValue(obj.result);
    if (Array.isArray(obj.richText)) {
      return obj.richText
        .map((part) => (part && typeof part === "object" ? String((part as { text?: string }).text || "") : ""))
        .join("");
    }
    if ("text" in obj) return String(obj.text || "");
    if ("hyperlink" in obj) return String(obj.hyperlink || "");
    if ("error" in obj) return "";
  }
  return raw;
}

export async function readSpreadsheetTo2D(
  input: File | ArrayBuffer,
  fileName?: string
): Promise<Record<string, unknown[][]>> {
  const name = (fileName || (input instanceof File ? input.name : "")).toLowerCase();
  const buffer = input instanceof File ? await input.arrayBuffer() : input;

  if (name.endsWith(".csv")) {
    const text = new TextDecoder("utf-8").decode(buffer);
    return { CSV: parseCsvTo2D(text) };
  }

  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);

  const sheets: Record<string, unknown[][]> = {};
  wb.eachSheet((ws) => {
    const matrix: unknown[][] = [];
    const colCount = Math.max(ws.columnCount || 0, ws.actualColumnCount || 0);
    const rowCount = ws.rowCount || 0;

    for (let r = 1; r <= rowCount; r++) {
      const row = ws.getRow(r);
      const arr: unknown[] = new Array(colCount).fill("");
      row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
        if (colNumber >= 1) {
          arr[colNumber - 1] = normalizeCellValue(cell.value);
        }
      });
      matrix.push(arr);
    }
    sheets[ws.name] = matrix;
  });

  return sheets;
}

export async function readSpreadsheetToObjects(
  input: File | ArrayBuffer,
  fileName?: string
): Promise<Record<string, unknown>[]> {
  const sheets = await readSpreadsheetTo2D(input, fileName);
  const firstSheetName = Object.keys(sheets)[0];
  if (!firstSheetName) return [];

  const matrix = sheets[firstSheetName] || [];
  if (matrix.length < 2) return [];

  const headers = (matrix[0] || []).map((h, idx) => {
    const s = String(h ?? "").trim();
    return s || `__EMPTY_${idx}`;
  });

  const rows: Record<string, unknown>[] = [];
  for (let r = 1; r < matrix.length; r++) {
    const line = matrix[r] || [];
    const hasAny = line.some((v) => String(v ?? "").trim() !== "");
    if (!hasAny) continue;
    const obj: Record<string, unknown> = {};
    for (let c = 0; c < headers.length; c++) {
      obj[headers[c]] = line[c] !== undefined && line[c] !== null ? line[c] : "";
    }
    rows.push(obj);
  }
  return rows;
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export async function exportSheetsToExcel(
  filename: string,
  sheets: { name: string; rows: unknown[][] }[]
): Promise<void> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();

  for (const s of sheets) {
    const ws = wb.addWorksheet(s.name.slice(0, 31) || "Sheet1");
    for (const row of s.rows) {
      ws.addRow(row);
    }
  }

  const out = await wb.xlsx.writeBuffer();
  const finalName = filename.endsWith(".xlsx") ? filename : `${filename}.xlsx`;
  triggerDownload(
    new Blob([out], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    }),
    finalName
  );
}

export async function exportObjectsToExcel(
  filename: string,
  rows: Record<string, unknown>[],
  sheetName = "Data"
): Promise<void> {
  const headers = rows.length > 0 ? Object.keys(rows[0]) : [];
  const aoa: unknown[][] = [
    headers,
    ...rows.map((r) => headers.map((h) => r[h] ?? "")),
  ];
  await exportSheetsToExcel(filename, [{ name: sheetName, rows: aoa }]);
}

export function exportObjectsToCsv(
  filename: string,
  rows: Record<string, unknown>[]
): void {
  const headers = rows.length > 0 ? Object.keys(rows[0]) : [];
  const escapeCsv = (val: unknown) => `"${String(val ?? "").replace(/"/g, '""')}"`;
  const lines = [
    headers.map(escapeCsv).join(","),
    ...rows.map((r) => headers.map((h) => escapeCsv(r[h])).join(",")),
  ];
  const finalName = filename.endsWith(".csv") ? filename : `${filename}.csv`;
  triggerDownload(
    new Blob(["\uFEFF" + lines.join("\n")], { type: "text/csv;charset=utf-8;" }),
    finalName
  );
}
