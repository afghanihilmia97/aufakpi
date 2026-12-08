import * as XLSX from "xlsx";

export const GENERAL_STATUSES = [
  "Belum Dikerjakan",
  "Sedang Dikerjakan",
  "Menunggu",
  "Selesai",
  "Ditunda",
] as const;

export const PRIORITIES = ["Tinggi", "Sedang", "Rendah"] as const;

export const CHECKLIST_FREQUENCIES = [
  "Harian",
  "Setiap meeting",
  "Mingguan",
  "Bulanan",
] as const;

export const CHECKLIST_STATUSES = [
  "Belum",
  "Sedang Dikerjakan",
  "Selesai",
] as const;

export interface InternalUserOption {
  id: string;
  nip: string;
  full_name: string;
  role: string;
}

export interface OwnerAgenda {
  id: string;
  tanggal: string;
  jam: string | null;
  agenda: string;
  lokasi: string | null;
  peserta: string | null;
  persiapan: string | null;
  status: string;
  catatan: string | null;
}

export interface OwnerInstruction {
  id: string;
  tanggal: string;
  instruksi: string;
  pic: string | null;
  pic_user_id: string | null;
  deadline: string | null;
  prioritas: string;
  status: string;
  update_terakhir: string | null;
  catatan: string | null;
}

export interface OwnerFollowup {
  id: string;
  tugas: string;
  pic: string | null;
  pic_user_id: string | null;
  deadline: string | null;
  followup_terakhir: string | null;
  status: string;
  progres: number;
  tindak_lanjut: string | null;
  catatan: string | null;
}

export interface OwnerCommunication {
  id: string;
  tanggal: string;
  nama: string;
  perusahaan: string | null;
  keperluan: string;
  prioritas: string;
  tindakan: string | null;
  status: string;
  catatan: string | null;
}

export interface OwnerContact {
  id: string;
  nama: string;
  jabatan: string | null;
  perusahaan: string | null;
  nomor_hp: string | null;
  email: string | null;
  kategori: string | null;
  prioritas: string;
  catatan: string | null;
}

export interface OwnerDocument {
  id: string;
  nama_dokumen: string;
  kategori: string | null;
  tanggal: string | null;
  lokasi_file: string | null;
  status: string;
  keterangan: string | null;
}

export interface OwnerReport {
  id: string;
  jenis: "Harian" | "Mingguan";
  tanggal: string | null;
  periode: string | null;
  isi: Record<string, string>;
  ringkasan_wa: string | null;
  created_at: string;
}

export interface OwnerChecklist {
  id: string;
  waktu: string;
  aktivitas: string;
  frekuensi: string;
  status: string;
  catatan: string | null;
  urutan: number;
}

export function statusBadgeClass(status: string): string {
  switch (status) {
    case "Selesai":
      return "bg-emerald-100 text-emerald-800 border-emerald-200";
    case "Sedang Dikerjakan":
      return "bg-sky-100 text-sky-800 border-sky-200";
    case "Menunggu":
      return "bg-amber-100 text-amber-800 border-amber-200";
    case "Ditunda":
      return "bg-rose-100 text-rose-800 border-rose-200";
    default:
      return "bg-slate-100 text-slate-700 border-slate-200";
  }
}

export function priorityBadgeClass(prio: string): string {
  switch (prio) {
    case "Tinggi":
      return "bg-rose-100 text-rose-800 border-rose-200";
    case "Sedang":
      return "bg-amber-100 text-amber-800 border-amber-200";
    default:
      return "bg-emerald-100 text-emerald-800 border-emerald-200";
  }
}

export function exportToExcelAndCsv(
  filename: string,
  rows: Record<string, unknown>[],
  format: "xlsx" | "csv" = "xlsx"
) {
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Data");
  if (format === "csv") {
    const csv = XLSX.utils.sheet_to_csv(ws);
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${filename}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  } else {
    XLSX.writeFile(wb, `${filename}.xlsx`);
  }
}

export type NotifyFn = (message: string, type?: "success" | "error") => void;
