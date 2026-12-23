"use client";

import { uploadFileDirectToSupabase } from "@/lib/client-upload";

import React, { useEffect, useMemo, useState } from "react";
import { FolderArchive, Plus, Search, X, ExternalLink } from "lucide-react";
import { PageSizeSelect, TablePaginationBar } from "@/components/ui/TablePagination";
import { useTablePagination } from "@/hooks/useTablePagination";

interface BranchItem { id: string; code: string; name: string; }
interface AdmLetter {
  id: string;
  letter_number: string;
  letter_type: "KONTRAK_SEWA" | "SURAT_TUGAS" | "SURAT_TEGURAN" | "SURAT_KUASA" | "LAINNYA";
  subject: string;
  client_or_target: string | null;
  branch_name: string;
  issue_date: string;
  expiry_date: string | null;
  file_url: string | null;
  notes: string | null;
}

export default function AdministrasiArsipSuratPage() {
  const [branches, setBranches] = useState<BranchItem[]>([]);
  const [letters, setLetters] = useState<AdmLetter[]>([]);
  const [nextNum, setNextNum] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [typeFilter, setTypeFilter] = useState("ALL");
  const [search, setSearch] = useState("");

  const todayIso = new Date().toISOString().slice(0, 10);
  const [form, setForm] = useState({
    letter_number: "",
    letter_type: "KONTRAK_SEWA" as AdmLetter["letter_type"],
    subject: "",
    client_or_target: "",
    branch_name: "Pusat",
    issue_date: todayIso,
    expiry_date: "",
    file_url: "",
    notes: "",
  });

  async function loadAll() {
    setLoading(true);
    try {
      const res = await fetch("/api/administrasi/arsip-surat");
      const json = await res.json();
      if (!res.ok) setErrorMsg(json.error || "Gagal memuat arsip surat.");
      else {
        setBranches(json.branches || []);
        setLetters(json.letters || []);
        setNextNum(json.nextLetterNumber || "");
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return letters.filter((l) => {
      if (typeFilter !== "ALL" && l.letter_type !== typeFilter) return false;
      if (!q) return true;
      return `${l.letter_number} ${l.subject} ${l.client_or_target || ""} ${l.branch_name}`.toLowerCase().includes(q);
    });
  }, [letters, typeFilter, search]);

  const pagination = useTablePagination(filtered, 20);

  async function handleUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const url = await uploadFileDirectToSupabase(file, "transaction-proofs", "arsip-surat");
      setForm((p) => ({ ...p, file_url: url }));
    } catch {
      // Abaikan error upload sementara
    } finally {
      setUploading(false);
    }
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setStatusMsg("");
    setErrorMsg("");
    try {
      const res = await fetch("/api/administrasi/arsip-surat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const json = await res.json();
      if (res.ok) {
        setStatusMsg(`Surat ${json.data?.letter_number || ""} berhasil diarsipkan.`);
        setShowForm(false);
        loadAll();
      } else setErrorMsg(json.error || "Gagal menyimpan surat.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(l: AdmLetter) {
    if (!window.confirm(`Hapus arsip surat ${l.letter_number}?`)) return;
    const res = await fetch(`/api/administrasi/arsip-surat?id=${encodeURIComponent(l.id)}`, { method: "DELETE" });
    if (res.ok) loadAll();
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#0B1F3A] flex items-center gap-2">
            <FolderArchive className="w-6 h-6 text-sky-600" aria-hidden="true" /> Arsip Kontrak &amp; Penomoran Surat
          </h1>
          <p className="text-sm text-slate-600">Generator nomor surat resmi otomatis (001/AJI-ADM/XII/2026) dan penyimpanan scan kontrak sewa.</p>
        </div>
        <button
          type="button"
          onClick={() => {
            setForm({
              letter_number: nextNum,
              letter_type: "KONTRAK_SEWA",
              subject: "",
              client_or_target: "",
              branch_name: "Pusat",
              issue_date: todayIso,
              expiry_date: "",
              file_url: "",
              notes: "",
            });
            setShowForm(true);
          }}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B1F3A] text-white text-xs font-semibold cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" /> Buat Nomor / Arsip Surat
        </button>
      </div>

      {(statusMsg || errorMsg) && (
        <div className="space-y-2">
          {statusMsg && <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-900 flex justify-between"><span>{statusMsg}</span><button type="button" onClick={() => setStatusMsg("")} className="cursor-pointer"><X className="w-3.5 h-3.5" /></button></div>}
          {errorMsg && <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-800 flex justify-between"><span>{errorMsg}</span><button type="button" onClick={() => setErrorMsg("")} className="cursor-pointer"><X className="w-3.5 h-3.5" /></button></div>}
        </div>
      )}

      {showForm && (
        <form onSubmit={handleCreate} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
          <h2 className="text-sm font-bold text-[#0B1F3A]">Registrasi Nomor Surat / Arsip Kontrak</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <input type="text" value={form.letter_number} onChange={(e) => setForm({ ...form, letter_number: e.target.value })} placeholder="Otomatis 001/AJI-ADM/..." className="px-3 py-2 rounded-xl border text-xs font-mono" />
            <select value={form.letter_type} onChange={(e) => setForm({ ...form, letter_type: e.target.value as AdmLetter["letter_type"] })} className="px-3 py-2 rounded-xl border text-xs bg-white cursor-pointer">
              <option value="KONTRAK_SEWA">Kontrak Sewa</option>
              <option value="SURAT_TUGAS">Surat Tugas</option>
              <option value="SURAT_TEGURAN">Surat Teguran</option>
              <option value="SURAT_KUASA">Surat Kuasa</option>
              <option value="LAINNYA">Lainnya</option>
            </select>
            <input type="text" required placeholder="Perihal / Judul Surat *" value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} className="sm:col-span-2 px-3 py-2 rounded-xl border text-xs" />
            <input type="text" placeholder="Klien / Tujuan Surat" value={form.client_or_target} onChange={(e) => setForm({ ...form, client_or_target: e.target.value })} className="px-3 py-2 rounded-xl border text-xs" />
            <select value={form.branch_name} onChange={(e) => setForm({ ...form, branch_name: e.target.value })} className="px-3 py-2 rounded-xl border text-xs bg-white cursor-pointer">
              <option value="Pusat">Pusat</option>
              {branches.map((b) => <option key={b.id} value={b.name}>{b.name}</option>)}
            </select>
            <input type="date" value={form.issue_date} onChange={(e) => setForm({ ...form, issue_date: e.target.value })} className="px-3 py-2 rounded-xl border text-xs" />
            <input type="date" value={form.expiry_date} onChange={(e) => setForm({ ...form, expiry_date: e.target.value })} placeholder="Tgl Berakhir (Kontrak)" className="px-3 py-2 rounded-xl border text-xs" />
            <div className="sm:col-span-2">
              <input type="file" accept=".pdf,image/jpeg,image/png,image/webp" onChange={handleUpload} className="w-full text-xs border rounded-xl p-1.5" />
              {uploading && <span className="text-[10px] text-sky-700">Mengunggah file scan...</span>}
            </div>
            <input type="text" placeholder="Catatan tambahan" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="sm:col-span-2 px-3 py-2 rounded-xl border text-xs" />
          </div>
          <div className="flex gap-2">
            <button type="submit" disabled={saving || uploading} className="px-4 py-2 rounded-xl bg-[#0B1F3A] text-white text-xs font-semibold cursor-pointer">Simpan Arsip</button>
            <button type="button" onClick={() => setShowForm(false)} className="px-4 py-2 rounded-xl border text-xs cursor-pointer">Batal</button>
          </div>
        </form>
      )}

      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[200px] max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input type="text" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Cari nomor surat, perihal, klien..." className="w-full pl-9 pr-3 py-2 rounded-xl border text-xs" />
          </div>
          <div className="flex flex-wrap items-center gap-2">
          <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} className="px-3 py-2 rounded-xl border text-xs bg-white font-semibold cursor-pointer">
            <option value="ALL">Semua Jenis Surat</option>
            <option value="KONTRAK_SEWA">Kontrak Sewa</option>
            <option value="SURAT_TUGAS">Surat Tugas</option>
            <option value="SURAT_TEGURAN">Surat Teguran</option>
            <option value="SURAT_KUASA">Surat Kuasa</option>
            <option value="LAINNYA">Lainnya</option>
          </select>
          <PageSizeSelect id="adm-arsip-pagesize" value={pagination.pageSize} onChange={pagination.setPageSize} />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left whitespace-nowrap">
            <thead className="bg-[#0B1F3A] text-white">
              <tr>
                <th className="p-2.5">Nomor Surat</th>
                <th className="p-2.5">Jenis</th>
                <th className="p-2.5">Perihal / Judul</th>
                <th className="p-2.5">Klien / Tujuan</th>
                <th className="p-2.5">Tgl Terbit</th>
                <th className="p-2.5">Berakhir</th>
                <th className="p-2.5 text-center">File</th>
                <th className="p-2.5 text-center">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={8} className="p-6 text-center text-slate-500">Memuat arsip surat...</td></tr>
              ) : filtered.length === 0 ? (
                <tr><td colSpan={8} className="p-6 text-center text-slate-500">Belum ada arsip surat.</td></tr>
              ) : (
                pagination.paginatedItems.map((l) => (
                  <tr key={l.id} className="border-b hover:bg-slate-50/70">
                    <td className="p-2.5 font-mono font-bold text-[#0B1F3A]">{l.letter_number}</td>
                    <td className="p-2.5">{l.letter_type.replace("_", " ")}</td>
                    <td className="p-2.5 font-semibold whitespace-normal max-w-[260px]">{l.subject}</td>
                    <td className="p-2.5">{l.client_or_target || l.branch_name}</td>
                    <td className="p-2.5">{l.issue_date}</td>
                    <td className="p-2.5">{l.expiry_date || "-"}</td>
                    <td className="p-2.5 text-center">
                      {l.file_url ? (
                        <a href={l.file_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 font-semibold">
                          <ExternalLink className="w-3 h-3" /> Buka
                        </a>
                      ) : "-"}
                    </td>
                    <td className="p-2.5 text-center">
                      <button type="button" onClick={() => handleDelete(l)} className="px-2 py-1 rounded bg-rose-50 text-rose-800 font-semibold cursor-pointer">Hapus</button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        {!loading && (
          <TablePaginationBar
            currentPage={pagination.currentPage}
            totalPages={pagination.totalPages}
            totalItems={pagination.totalItems}
            startIndex={pagination.startIndex}
            endIndex={pagination.endIndex}
            pageSize={pagination.pageSize}
            onPageChange={pagination.setCurrentPage}
            className="px-0 pb-0"
          />
        )}
      </div>
    </div>
  );
}
