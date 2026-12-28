"use client";

import React, { useEffect, useMemo, useState } from "react";
import { exportSheetsToExcel, readSpreadsheetToObjects } from "@/lib/spreadsheet";
import { normalizeTimeInputValue } from "@/lib/time-utils";
import { Upload, Download, X, CheckCircle2, AlertCircle, FileSpreadsheet } from "lucide-react";
import type { BranchOption, CrudField } from "@/components/teknisi/TechCrudModule";

interface TechImportModalProps {
  open: boolean;
  onClose: () => void;
  moduleSlug: string;
  title: string;
  fields: CrudField[];
  branches: BranchOption[];
  onImported: (summaryMsg: string) => void;
}

interface ParsedRowResult {
  rowNum: number;
  data: Record<string, unknown>;
  errors: string[];
}

function normalizeKey(str: string): string {
  return str
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function normalizeKeyNoParen(str: string): string {
  return str
    .toLowerCase()
    .replace(/\(.*?\)/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

const MONTH_MAP: Record<string, string> = {
  jan: "01", januari: "01", january: "01",
  feb: "02", februari: "02", february: "02",
  mar: "03", maret: "03", march: "03",
  apr: "04", april: "04",
  may: "05", mei: "05",
  jun: "06", juni: "06", june: "06",
  jul: "07", juli: "07", july: "07",
  aug: "08", agu: "08", agt: "08", agustus: "08", august: "08",
  sep: "09", sept: "09", september: "09",
  oct: "10", okt: "10", oktober: "10", october: "10",
  nov: "11", november: "11",
  dec: "12", des: "12", desember: "12", december: "12",
};

function formatExcelDate(val: unknown): string {
  if (val == null || val === "") return "";
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    const y = val.getFullYear();
    const m = String(val.getMonth() + 1).padStart(2, "0");
    const d = String(val.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }
  if (typeof val === "number" && val > 20000 && val < 80000) {
    const dt = new Date(Math.round((val - 25569) * 86400 * 1000));
    if (!Number.isNaN(dt.getTime())) {
      const y = dt.getUTCFullYear();
      const m = String(dt.getUTCMonth() + 1).padStart(2, "0");
      const d = String(dt.getUTCDate()).padStart(2, "0");
      return `${y}-${m}-${d}`;
    }
  }
  const s = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  // Support DD/MM/YYYY or DD-MM-YYYY
  const dmy = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);
  if (dmy) {
    const yr = dmy[3].length === 2 ? `20${dmy[3]}` : dmy[3];
    return `${yr}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}`;
  }
  // Support DD-MMM-YY or DD-MMM-YYYY (English & Indonesian months, e.g. 02-Nov-26, 1-Agu-29, 1-Des-29)
  const dMonY = s.match(/^(\d{1,2})[\s\/\-]([a-zA-Z]+)[\s\/\-](\d{2,4})$/);
  if (dMonY) {
    const mon = MONTH_MAP[dMonY[2].toLowerCase()];
    if (mon) {
      const yr = dMonY[3].length === 2 ? `20${dMonY[3]}` : dMonY[3];
      return `${yr}-${mon}-${dMonY[1].padStart(2, "0")}`;
    }
  }
  return s;
}

const KEY_ALIASES: Record<string, string[]> = {
  sn: ["serial_number", "no_sn", "sn_mesin"],
  machine_type: ["tipe", "type", "tipe_mesin", "type_mesin", "mesin", "model"],
  category: ["kategori", "jenis_sewa"],
  client_pt: ["klien_pt", "nama_klien_pt", "klien", "perusahaan", "customer", "pt"],
  client_name: ["nama_klien", "klien", "customer", "perusahaan", "klien_pt", "pt"],
  branch_name: ["cabang", "nama_cabang", "branch"],
  branch_id: ["cabang", "penempatan_cabang", "branch", "nama_cabang", "kode_cabang"],
  start_date: ["awal_sewa", "mulai_sewa", "tanggal_mulai", "tanggal_mulai_sewa", "tgl_mulai", "tgl_sewa"],
  technician_name: ["nama_teknisi", "teknisi", "teknisi_ditugaskan"],
  part_name: ["nama_sparepart", "sparepart", "nama_part", "part"],
  qty: ["jumlah", "kuantitas"],
  counter_awal: ["counter_start", "counter_awal_bw", "awal_bw", "bw_awal", "counter_1", "awal_counter", "cnt_awal"],
  counter_akhir: ["counter_end", "counter_akhir_bw", "akhir_bw", "bw_akhir", "counter_2", "akhir_counter", "cnt_akhir"],
  counter_start: ["counter_awal", "counter_awal_bw", "awal_bw", "bw_awal", "counter_1", "awal_counter", "cnt_awal"],
  counter_end: ["counter_akhir", "counter_akhir_bw", "akhir_bw", "bw_akhir", "counter_2", "akhir_counter", "cnt_akhir"],
  counter_color_awal: [
    "counter_awal_warna",
    "counter_warna_awal",
    "color_awal",
    "warna_awal",
    "counter_color_start",
    "cnt_color_awal",
  ],
  counter_color_akhir: [
    "counter_akhir_warna",
    "counter_warna_akhir",
    "color_akhir",
    "warna_akhir",
    "counter_color_end",
    "cnt_color_akhir",
  ],
  damage_desc: ["deskripsi_kerusakan", "kerusakan", "catatan", "notes"],
  notes: ["note", "catatan", "note_catatan", "keterangan"],
  keterangan: ["keterangan", "ket", "catatan", "notes", "note"],
  no_bukti: ["no_bukti", "nomor_bukti", "kode_bukti", "no_kartu"],
  pembayaran_service: ["pembayaran_service", "pembayaran", "biaya_service", "status_bayar"],
  issue: ["keluhan", "keluhan_kerusakan", "keluhan_awal"],
  action_taken: ["tindakan", "tindakan_perbaikan"],
  name: ["nama", "nama_lengkap", "nama_lengkap_teknisi", "nama_cabang"],
  code: ["kode", "kode_cabang"],
  join_date: ["tanggal_masuk", "tanggal_masuk_kerja", "tgl_masuk"],
  birth_date: ["tanggal_lahir", "tgl_lahir"],
  employment_status: ["status_kepegawaian", "status_pegawai"],
  withdrawal_date: ["tanggal_tarik", "tgl_tarik"],
  kategori_tarik: ["kategori", "kategori_tarik", "kategori_tarik_mesin", "jenis_tarik", "project_non_project"],
  teknisi_name: ["nama_teknisi", "teknisi", "teknisi_pelaksana"],
  tanggal: ["tanggal", "tanggal_pm", "tgl_pm", "pm_date", "tgl", "date", "call_date", "tanggal_service_call", "tanggal_call"],
  report_date: ["tanggal_service", "tanggal_laporan", "tanggal"],
  overtime_date: ["tanggal_lembur", "tanggal"],
  claim_date: ["tanggal_claim", "tanggal"],
  duration_hours: ["durasi", "durasi_jam", "jam_lembur"],
  rate_per_hour: ["tarif_per_jam", "tarif"],
  amount: ["nominal", "nominal_claim", "biaya"],
  phone: ["no_hp", "no_hp_whatsapp", "hp", "wa", "telepon"],
  address: ["alamat", "alamat_pemasangan", "alamat_klien", "alamat_domisili", "alamat_kantor_cabang"],
  time_in: ["jam_masuk", "masuk", "jam_mulai", "start_time", "waktu_masuk"],
  time_out: ["jam_keluar", "keluar", "jam_selesai", "end_time", "waktu_keluar"],
  jam_masuk: ["time_in", "masuk", "jam_mulai", "start_time", "waktu_masuk"],
  jam_keluar: ["time_out", "keluar", "jam_selesai", "end_time", "waktu_keluar"],
};

export function TechImportModal({
  open,
  onClose,
  moduleSlug,
  title,
  fields,
  branches,
  onImported,
}: TechImportModalProps) {
  const importableFields = useMemo(
    () => fields.filter((f) => f.type !== "file"),
    [fields]
  );

  const [fileName, setFileName] = useState("");
  const [parsedRows, setParsedRows] = useState<ParsedRowResult[]>([]);
  const [importing, setImporting] = useState(false);
  const [progressText, setProgressText] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) {
      setFileName("");
      setParsedRows([]);
      setErrorMsg("");
      setImporting(false);
    }
  }, [open]);

  const branchLookup = useMemo(() => {
    const map = new Map<string, BranchOption>();
    for (const b of branches) {
      map.set(b.name.trim().toLowerCase(), b);
      map.set(b.code.trim().toLowerCase(), b);
      map.set(b.id.trim().toLowerCase(), b);
    }
    return map;
  }, [branches]);

  if (!open) return null;

  const validRows = parsedRows.filter((r) => r.errors.length === 0);
  const invalidRows = parsedRows.filter((r) => r.errors.length > 0);
  const previewRows = parsedRows.slice(0, 10);

  async function handleDownloadTemplate() {
    const headers = importableFields.map((f) => f.key);
    const today = new Date().toISOString().slice(0, 10);
    const sampleRow = importableFields.map((f) => {
      if (f.type === "branch_name" || f.type === "branch_id") return branches[0]?.name || "Jakarta";
      if (f.type === "date") return today;
      if (f.type === "time") return f.key.includes("out") || f.key.includes("keluar") ? "10:30" : "09:00";
      if (f.type === "select") return f.options?.[0]?.value || "";
      if (f.type === "number") return f.defaultValue ?? 1;
      if (f.type === "checkbox") return "true";
      return f.placeholder ? f.placeholder.replace(/^Contoh:\s*/i, "") : "";
    });

    const sheets: { name: string; rows: unknown[][] }[] = [
      { name: "Template", rows: [headers, sampleRow] },
    ];

    if (branches.length > 0) {
      sheets.push({
        name: "Daftar_Cabang",
        rows: [
          ["Nama Cabang (Valid)", "Kode Cabang"],
          ...branches.map((b) => [b.name, b.code]),
        ],
      });
    }

    await exportSheetsToExcel(`template-${moduleSlug}.xlsx`, sheets);
  }

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg("");
    setFileName(file.name);

    try {
      const rawJson = await readSpreadsheetToObjects(file);
      if (rawJson.length === 0) {
        setErrorMsg("File kosong. Pastikan baris pertama berisi header kolom dan ada minimal 1 baris data.");
        setParsedRows([]);
        return;
      }

      const results: ParsedRowResult[] = rawJson.map((rawObj, idx) => {
        // Bangun map kolom ter-normalisasi untuk baris ini (prioritaskan key lengkap termasuk isi kurung)
        const normRow = new Map<string, unknown>();
        for (const [k, v] of Object.entries(rawObj)) {
          normRow.set(normalizeKey(k), v);
        }
        for (const [k, v] of Object.entries(rawObj)) {
          const stripped = normalizeKeyNoParen(k);
          if (stripped && !normRow.has(stripped)) {
            normRow.set(stripped, v);
          }
        }

        const data: Record<string, unknown> = {};
        const rowErrors: string[] = [];

        for (const f of importableFields) {
          const candidates = [
            normalizeKey(f.key),
            normalizeKey(f.label),
            ...(KEY_ALIASES[f.key] || []),
          ];

          let rawVal: unknown = undefined;
          for (const c of candidates) {
            if (normRow.has(c)) {
              rawVal = normRow.get(c);
              break;
            }
          }

          if (f.type === "checkbox") {
            const s = String(rawVal ?? "").trim().toLowerCase();
            if (s === "" && f.defaultValue !== undefined) data[f.key] = Boolean(f.defaultValue);
            else data[f.key] = !["false", "0", "no", "tidak", "nonaktif"].includes(s);
            continue;
          }

          if (f.type === "number") {
            const isIntCounter =
              f.key === "counter_awal" ||
              f.key === "counter_akhir" ||
              f.key === "counter_start" ||
              f.key === "counter_end" ||
              f.key === "counter_color_awal" ||
              f.key === "counter_color_akhir" ||
              f.key === "qty";
            const rawStr = String(rawVal ?? "").trim();
            if (rawStr === "") {
              data[f.key] = f.defaultValue ?? 0;
            } else if (typeof rawVal === "number" && Number.isFinite(rawVal)) {
              data[f.key] = isIntCounter ? Math.round(rawVal) : rawVal;
            } else {
              const str = isIntCounter
                ? rawStr.replace(/[^\d-]/g, "")
                : rawStr.replace(/[^\d.,-]/g, "").replace(",", ".");
              if (str === "" || str === "-") {
                data[f.key] = f.defaultValue ?? 0;
              } else {
                const n = Number(str);
                if (Number.isNaN(n)) {
                  rowErrors.push(`${f.label} harus berupa angka`);
                } else {
                  data[f.key] = isIntCounter ? Math.round(n) : n;
                }
              }
            }
            continue;
          }

          if (f.type === "date") {
            const formatted = formatExcelDate(rawVal);
            if (!formatted) {
              if (f.required) rowErrors.push(`${f.label} wajib diisi`);
              data[f.key] = "";
            } else if (!/^\d{4}-\d{2}-\d{2}$/.test(formatted)) {
              rowErrors.push(`${f.label} harus format YYYY-MM-DD`);
              data[f.key] = formatted;
            } else {
              data[f.key] = formatted;
            }
            continue;
          }

          if (
            f.type === "time" ||
            f.key === "time_in" ||
            f.key === "time_out" ||
            f.key === "jam_masuk" ||
            f.key === "jam_keluar"
          ) {
            const normTime = normalizeTimeInputValue(rawVal as string | number | null | undefined);
            if (!normTime && f.required) {
              rowErrors.push(`${f.label} wajib diisi dengan format HH:mm`);
            }
            data[f.key] = normTime;
            continue;
          }

          const strVal =
            f.key === "sn"
              ? String(rawVal ?? "").replace(/\s+/g, " ").trim()
              : String(rawVal ?? "").trim();

          if (f.type === "branch_name" || f.type === "branch_id") {
            if (!strVal) {
              if (f.required) rowErrors.push(`${f.label} wajib diisi`);
              data[f.key] = "";
            } else {
              const matched = branchLookup.get(strVal.toLowerCase());
              if (!matched) {
                rowErrors.push(`Cabang "${strVal}" tidak ada di daftar 11 cabang`);
                data[f.key] = strVal;
              } else {
                data[f.key] = f.type === "branch_id" ? matched.id : matched.name;
              }
            }
            continue;
          }

          if (f.type === "select" && f.options && f.options.length > 0) {
            if (!strVal) {
              data[f.key] = f.defaultValue ?? f.options[0].value;
            } else {
              const found = f.options.find(
                (o) => o.value.toLowerCase() === strVal.toLowerCase() || o.label.toLowerCase() === strVal.toLowerCase()
              );
              if (!found) {
                rowErrors.push(`${f.label} "${strVal}" tidak valid`);
                data[f.key] = strVal;
              } else {
                data[f.key] = found.value;
              }
            }
            continue;
          }

          if (!strVal && f.required) {
            rowErrors.push(`${f.label} wajib diisi`);
          }
          data[f.key] = strVal;
        }

        return { rowNum: idx + 2, data, errors: rowErrors };
      });

      setParsedRows(results);
    } catch {
      setErrorMsg("Gagal membaca file. Pastikan format file adalah .xlsx, .xls, atau .csv yang valid.");
      setParsedRows([]);
    }
  }

  async function handleConfirmImport() {
    if (validRows.length === 0) return;
    setImporting(true);
    setErrorMsg("");
    setProgressText("");

    const CHUNK_SIZE = 400;
    let totalInserted = 0;
    let totalUpdated = 0;
    let totalSkipped = 0;
    let totalFailed = 0;

    try {
      for (let i = 0; i < validRows.length; i += CHUNK_SIZE) {
        const chunk = validRows.slice(i, i + CHUNK_SIZE);
        setProgressText(`Mengimpor ${Math.min(i + chunk.length, validRows.length)} / ${validRows.length} baris...`);

        const res = await fetch(`/api/teknisi/${moduleSlug}/import`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ rows: chunk.map((r) => r.data) }),
        });
        const json = await res.json();
        if (!res.ok) {
          setErrorMsg(json.error || `Gagal mengimpor batch pada baris ${i + 1}.`);
          setImporting(false);
          setProgressText("");
          return;
        }
        totalInserted += Number(json.inserted || 0);
        totalUpdated += Number(json.updated || 0);
        totalSkipped += Number(json.skipped || 0);
        totalFailed += Number(json.failed || 0);
      }

      const parts: string[] = [];
      if (totalInserted > 0) parts.push(`${totalInserted} data baru ditambahkan`);
      if (totalUpdated > 0) parts.push(`${totalUpdated} data diperbarui (anti-duplikat)`);
      if (totalSkipped > 0) parts.push(`${totalSkipped} duplikat dilewati`);
      if (totalFailed > 0) parts.push(`${totalFailed} baris gagal`);
      onImported(`Import selesai: ${parts.join(", ") || "0 perubahan"}.`);
      onClose();
    } catch {
      setErrorMsg("Terjadi kesalahan jaringan saat mengimpor data.");
    } finally {
      setImporting(false);
      setProgressText("");
    }
  }

  const previewCols = importableFields.slice(0, 6);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Import Excel/CSV ${title}`}
    >
      <div
        className="bg-white rounded-2xl max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="w-5 h-5 text-emerald-700" aria-hidden="true" />
            <div>
              <h2 className="text-sm font-bold text-[#0B1F3A]">Import Excel / CSV: {title}</h2>
              <p className="text-xs text-slate-600">
                Mendukung format .xlsx, .xls, dan .csv dengan validasi otomatis 11 cabang &amp; anti-duplikat.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal import"
            className="p-1.5 rounded-lg hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4 text-slate-600" aria-hidden="true" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-5 overflow-y-auto space-y-4">
          {/* Step 1: Download Template & Upload File */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2">
              <div className="text-xs font-bold text-[#0B1F3A]">1. Unduh Template Resmi</div>
              <p className="text-[11px] text-slate-600">
                Template berisi nama kolom yang sesuai database serta sheet daftar 11 cabang yang valid.
              </p>
              <button
                type="button"
                onClick={handleDownloadTemplate}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-[#0B1F3A] hover:bg-slate-100 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" /> Download Template (.xlsx)
              </button>
            </div>

            <div className="rounded-xl border border-sky-200 bg-sky-50/50 p-4 space-y-2">
              <label htmlFor="tech-import-file" className="block text-xs font-bold text-[#0B1F3A]">
                2. Pilih File Excel / CSV
              </label>
              <p className="text-[11px] text-slate-600">
                {fileName ? `File dipilih: ${fileName}` : "Pilih file .xlsx, .xls, atau .csv dari perangkat Anda."}
              </p>
              <input
                id="tech-import-file"
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={handleFileChange}
                className="block w-full text-xs text-slate-700 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-[#0B1F3A] file:text-white hover:file:bg-[#122C52] cursor-pointer"
              />
            </div>
          </div>

          {errorMsg && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-800">
              {errorMsg}
            </div>
          )}

          {/* Validation Summary */}
          {parsedRows.length > 0 && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="px-3 py-1 rounded-full bg-slate-100 text-[#0B1F3A] font-bold">
                  Total Baris: {parsedRows.length}
                </span>
                <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-emerald-100 text-emerald-900 font-bold">
                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" /> Valid: {validRows.length}
                </span>
                <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-rose-100 text-rose-900 font-bold">
                  <AlertCircle className="w-3.5 h-3.5" aria-hidden="true" /> Error: {invalidRows.length}
                </span>
              </div>

              {/* Preview Table (First 10 rows) */}
              <div>
                <div className="text-xs font-bold text-[#0B1F3A] mb-1.5">
                  Preview {previewRows.length} Baris Pertama (dari {parsedRows.length} baris)
                </div>
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="w-full text-[11px] text-left whitespace-nowrap">
                    <thead className="bg-[#0B1F3A] text-white">
                      <tr>
                        <th className="p-2">Baris</th>
                        <th className="p-2">Status</th>
                        {previewCols.map((c) => (
                          <th key={c.key} className="p-2">{c.label}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {previewRows.map((r) => (
                        <tr
                          key={r.rowNum}
                          className={`border-b ${r.errors.length > 0 ? "bg-rose-50/70" : "hover:bg-slate-50"}`}
                        >
                          <td className="p-2 font-mono">{r.rowNum}</td>
                          <td className="p-2">
                            {r.errors.length === 0 ? (
                              <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-900 font-semibold">
                                Valid
                              </span>
                            ) : (
                              <span className="text-rose-800 font-semibold whitespace-normal">
                                {r.errors.join("; ")}
                              </span>
                            )}
                          </td>
                          {previewCols.map((c) => (
                            <td key={c.key} className="p-2 max-w-[160px] truncate">
                              {String(r.data[c.key] ?? "-")}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] text-slate-600">
            {invalidRows.length > 0
              ? "Baris error akan dilewati otomatis. Hanya baris valid yang akan diimpor."
              : "Siap untuk batch import ke Supabase."}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={importing || validRows.length === 0}
              onClick={handleConfirmImport}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
            >
              <Upload className="w-3.5 h-3.5" aria-hidden="true" />
              {importing ? (progressText || "Mengimpor...") : `Import ${validRows.length} Baris Valid`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
