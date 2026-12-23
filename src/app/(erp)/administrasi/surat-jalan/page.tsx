"use client";

import { uploadFileDirectToSupabase } from "@/lib/client-upload";

import { NumericInput } from "@/components/ui/NumericInput";

import React, { useEffect, useState } from "react";
import { Truck, Plus, X, Printer, Image as ImageIcon } from "lucide-react";
import { PageSizeSelect, TablePaginationBar } from "@/components/ui/TablePagination";
import { useTablePagination } from "@/hooks/useTablePagination";

interface BranchItem { id: string; code: string; name: string; }
interface ClosingItem {
  id: string;
  transaction_date: string;
  category: string;
  unit_count: number;
  customer_name: string | null;
  instansi: string | null;
  machine_type: string | null;
}
interface RentalItem { id: string; sn: string; machine_type: string; client_pt: string; branch_name: string; }
interface DeliveryOrder {
  id: string;
  doc_number: string;
  closing_id: string | null;
  client_name: string;
  branch_name: string;
  machine_type: string | null;
  sn: string | null;
  qty: number;
  doc_type: "SURAT_JALAN" | "BAST_INSTALASI" | "BAST_TARIK";
  issue_date: string;
  status: "PROSES" | "TERKIRIM" | "BAST_KEMBALI";
  bast_file_url: string | null;
  notes: string | null;
}

const STATUS_CLS: Record<string, string> = {
  PROSES: "bg-amber-100 text-amber-900 border-amber-200",
  TERKIRIM: "bg-sky-100 text-sky-900 border-sky-200",
  BAST_KEMBALI: "bg-emerald-100 text-emerald-900 border-emerald-200",
};

export default function AdministrasiSuratJalanPage() {
  const [branches, setBranches] = useState<BranchItem[]>([]);
  const [orders, setOrders] = useState<DeliveryOrder[]>([]);
  const pagination = useTablePagination(orders, 20);
  const [closings, setClosings] = useState<ClosingItem[]>([]);
  const [rentals, setRentals] = useState<RentalItem[]>([]);
  const [nextDocNum, setNextDocNum] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [printDoc, setPrintDoc] = useState<DeliveryOrder | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const todayIso = new Date().toISOString().slice(0, 10);
  const [form, setForm] = useState({
    doc_number: "",
    closing_id: "",
    client_name: "",
    branch_name: "",
    machine_type: "",
    sn: "",
    qty: 1,
    doc_type: "SURAT_JALAN" as DeliveryOrder["doc_type"],
    issue_date: todayIso,
    status: "PROSES" as DeliveryOrder["status"],
    bast_file_url: "",
    notes: "",
  });

  async function loadAll() {
    setLoading(true);
    try {
      const res = await fetch("/api/administrasi/surat-jalan");
      const json = await res.json();
      if (!res.ok) setErrorMsg(json.error || "Gagal memuat data surat jalan.");
      else {
        const br: BranchItem[] = json.branches || [];
        setBranches(br);
        setOrders(json.orders || []);
        setClosings(json.closings || []);
        setRentals(json.rentalMachines || []);
        setNextDocNum(json.nextDocNumber || "");

        // Jika datang dari tombol Cetak SJ & BAST di dashboard (?closingId=...)
        if (typeof window !== "undefined") {
          const cid = new URLSearchParams(window.location.search).get("closingId");
          if (cid && !editingId) {
            const matched = (json.closings || []).find((c: ClosingItem) => c.id === cid);
            if (matched) {
              setForm((p) => ({
                ...p,
                doc_number: json.nextDocNumber || "",
                closing_id: matched.id,
                client_name: matched.instansi || matched.customer_name || "",
                branch_name: br[0]?.name || "Jakarta",
                machine_type: matched.machine_type || matched.category,
                qty: Number(matched.unit_count || 1),
              }));
              setShowForm(true);
            }
          }
        }
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleUploadBast(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const url = await uploadFileDirectToSupabase(file, "transaction-proofs", "surat-jalan");
      setForm((p) => ({ ...p, bast_file_url: url, status: "BAST_KEMBALI" }));
    } catch {
      // Abaikan error upload sementara
    } finally {
      setUploading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setStatusMsg("");
    setErrorMsg("");
    try {
      const method = editingId ? "PATCH" : "POST";
      const body = editingId ? { id: editingId, ...form } : form;
      const res = await fetch("/api/administrasi/surat-jalan", {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (res.ok) {
        setStatusMsg(editingId ? "Dokumen berhasil diperbarui." : `Dokumen ${json.data?.doc_number || ""} berhasil dibuat.`);
        setShowForm(false);
        setEditingId(null);
        loadAll();
      } else setErrorMsg(json.error || "Gagal menyimpan dokumen.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(o: DeliveryOrder) {
    if (!window.confirm(`Hapus dokumen ${o.doc_number} (${o.client_name})?`)) return;
    const res = await fetch(`/api/administrasi/surat-jalan?id=${encodeURIComponent(o.id)}`, { method: "DELETE" });
    if (res.ok) {
      setStatusMsg("Dokumen dihapus.");
      loadAll();
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3 print:hidden">
        <div>
          <h1 className="text-2xl font-bold text-[#0B1F3A] flex items-center gap-2">
            <Truck className="w-6 h-6 text-sky-600" aria-hidden="true" /> PO, Surat Jalan &amp; BAST
          </h1>
          <p className="text-sm text-slate-600">Buat &amp; cetak Surat Jalan / BAST berkop PT Aufa Jaya Indonesia dan arsipkan scan BAST bertanda tangan.</p>
        </div>
        <button
          type="button"
          onClick={() => {
            setEditingId(null);
            setForm({
              doc_number: nextDocNum,
              closing_id: "",
              client_name: "",
              branch_name: branches[0]?.name || "Jakarta",
              machine_type: "",
              sn: "",
              qty: 1,
              doc_type: "SURAT_JALAN",
              issue_date: todayIso,
              status: "PROSES",
              bast_file_url: "",
              notes: "",
            });
            setShowForm(true);
          }}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#122C52] cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" /> Buat Surat Jalan / BAST
        </button>
      </div>

      {(statusMsg || errorMsg) && (
        <div className="space-y-2 print:hidden">
          {statusMsg && <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-900 flex justify-between"><span>{statusMsg}</span><button type="button" onClick={() => setStatusMsg("")} className="cursor-pointer"><X className="w-3.5 h-3.5" /></button></div>}
          {errorMsg && <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-800 flex justify-between"><span>{errorMsg}</span><button type="button" onClick={() => setErrorMsg("")} className="cursor-pointer"><X className="w-3.5 h-3.5" /></button></div>}
        </div>
      )}

      {showForm && (
        <form onSubmit={handleSubmit} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 print:hidden">
          <div className="flex justify-between items-center">
            <h2 className="text-sm font-bold text-[#0B1F3A]">{editingId ? "Edit Surat Jalan / BAST" : "Buat Surat Jalan / BAST Baru"}</h2>
            <button type="button" onClick={() => setShowForm(false)} className="cursor-pointer"><X className="w-4 h-4" /></button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-indigo-50/50 border border-indigo-200 rounded-xl p-3">
            <div>
              <label className="block text-[11px] font-bold text-[#0B1F3A] mb-1">Auto-Fill dari Closing Mesin Sales</label>
              <select
                value={form.closing_id}
                onChange={(e) => {
                  const c = closings.find((x) => x.id === e.target.value);
                  if (!c) return setForm((p) => ({ ...p, closing_id: "" }));
                  setForm((p) => ({
                    ...p,
                    closing_id: c.id,
                    client_name: c.instansi || c.customer_name || "",
                    machine_type: c.machine_type || c.category,
                    qty: Number(c.unit_count || 1),
                  }));
                }}
                className="w-full px-3 py-2 rounded-xl border text-xs bg-white cursor-pointer"
              >
                <option value="">-- Pilih Closing Sales (opsional) --</option>
                {closings.map((c) => <option key={c.id} value={c.id}>{c.transaction_date} | {c.instansi || c.customer_name} ({c.machine_type || c.category})</option>)}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#0B1F3A] mb-1">Atau Auto-Fill dari Mesin Sewa</label>
              <select
                onChange={(e) => {
                  const m = rentals.find((x) => x.id === e.target.value);
                  if (!m) return;
                  setForm((p) => ({
                    ...p,
                    client_name: m.client_pt,
                    branch_name: m.branch_name,
                    machine_type: m.machine_type,
                    sn: m.sn,
                  }));
                }}
                className="w-full px-3 py-2 rounded-xl border text-xs bg-white cursor-pointer"
              >
                <option value="">-- Pilih Unit Mesin Sewa (opsional) --</option>
                {rentals.slice(0, 80).map((m) => <option key={m.id} value={m.id}>{m.sn} | {m.client_pt} ({m.branch_name})</option>)}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <input type="text" placeholder="No. Dokumen (otomatis)" value={form.doc_number} onChange={(e) => setForm({ ...form, doc_number: e.target.value })} className="px-3 py-2 rounded-xl border text-xs font-mono" />
            <select value={form.doc_type} onChange={(e) => setForm({ ...form, doc_type: e.target.value as DeliveryOrder["doc_type"] })} className="px-3 py-2 rounded-xl border text-xs bg-white cursor-pointer">
              <option value="SURAT_JALAN">Surat Jalan</option>
              <option value="BAST_INSTALASI">BAST Instalasi</option>
              <option value="BAST_TARIK">BAST Penarikan</option>
            </select>
            <input type="text" required placeholder="Nama Klien / PT *" value={form.client_name} onChange={(e) => setForm({ ...form, client_name: e.target.value })} className="px-3 py-2 rounded-xl border text-xs" />
            <select required value={form.branch_name} onChange={(e) => setForm({ ...form, branch_name: e.target.value })} className="px-3 py-2 rounded-xl border text-xs bg-white cursor-pointer">
              <option value="">Pilih Cabang *</option>
              {branches.map((b) => <option key={b.id} value={b.name}>{b.name}</option>)}
            </select>
            <input type="text" placeholder="Tipe Mesin" value={form.machine_type} onChange={(e) => setForm({ ...form, machine_type: e.target.value })} className="px-3 py-2 rounded-xl border text-xs" />
            <input type="text" placeholder="Serial Number (SN)" value={form.sn} onChange={(e) => setForm({ ...form, sn: e.target.value })} className="px-3 py-2 rounded-xl border text-xs font-mono" />
            <NumericInput min={1} value={form.qty} onValueChange={(v) => setForm({ ...form, qty: v })} className="px-3 py-2 rounded-xl border text-xs tabular-nums" />
            <input type="date" value={form.issue_date} onChange={(e) => setForm({ ...form, issue_date: e.target.value })} className="px-3 py-2 rounded-xl border text-xs" />
            <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as DeliveryOrder["status"] })} className="px-3 py-2 rounded-xl border text-xs bg-white cursor-pointer">
              <option value="PROSES">Proses</option>
              <option value="TERKIRIM">Terkirim</option>
              <option value="BAST_KEMBALI">BAST Kembali</option>
            </select>
            <div className="sm:col-span-2">
              <input type="file" accept="image/jpeg,image/png,image/webp,.pdf" onChange={handleUploadBast} className="w-full text-xs border rounded-xl p-1.5" />
              {uploading && <span className="text-[10px] text-sky-700">Mengunggah scan BAST...</span>}
            </div>
            <input type="text" placeholder="Catatan pengiriman" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="px-3 py-2 rounded-xl border text-xs" />
          </div>

          <div className="flex gap-2">
            <button type="submit" disabled={saving || uploading} className="px-4 py-2 rounded-xl bg-[#0B1F3A] text-white text-xs font-semibold cursor-pointer">Simpan Dokumen</button>
            <button type="button" onClick={() => setShowForm(false)} className="px-4 py-2 rounded-xl border text-xs cursor-pointer">Batal</button>
          </div>
        </form>
      )}

      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 print:hidden">
        <div className="flex justify-end">
          <PageSizeSelect id="adm-sj-pagesize" value={pagination.pageSize} onChange={pagination.setPageSize} />
        </div>
        <div className="overflow-x-auto">
        <table className="w-full text-xs text-left whitespace-nowrap">
          <thead className="bg-[#0B1F3A] text-white">
            <tr>
              <th className="p-2.5">No. Dokumen</th>
              <th className="p-2.5">Tanggal</th>
              <th className="p-2.5">Klien / PT</th>
              <th className="p-2.5">Cabang</th>
              <th className="p-2.5">Mesin &amp; SN</th>
              <th className="p-2.5 text-center">Qty</th>
              <th className="p-2.5 text-center">Status</th>
              <th className="p-2.5 text-center">Scan BAST</th>
              <th className="p-2.5 text-center">Aksi</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={9} className="p-6 text-center text-slate-500">Memuat data surat jalan...</td></tr>
            ) : orders.length === 0 ? (
              <tr><td colSpan={9} className="p-6 text-center text-slate-500">Belum ada surat jalan / BAST.</td></tr>
            ) : (
              pagination.paginatedItems.map((o) => (
                <tr key={o.id} className="border-b hover:bg-slate-50/70">
                  <td className="p-2.5">
                    <div className="font-mono font-bold text-[#0B1F3A]">{o.doc_number}</div>
                    <div className="text-[10px] text-slate-500">{o.doc_type.replace("_", " ")}</div>
                  </td>
                  <td className="p-2.5">{o.issue_date}</td>
                  <td className="p-2.5 font-semibold">{o.client_name}</td>
                  <td className="p-2.5">{o.branch_name}</td>
                  <td className="p-2.5">{o.machine_type || "-"} {o.sn ? `(${o.sn})` : ""}</td>
                  <td className="p-2.5 text-center font-bold">{o.qty}</td>
                  <td className="p-2.5 text-center">
                    <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${STATUS_CLS[o.status] || STATUS_CLS.PROSES}`}>
                      {o.status.replace("_", " ")}
                    </span>
                  </td>
                  <td className="p-2.5 text-center">
                    {o.bast_file_url ? (
                      <button type="button" onClick={() => setPreviewUrl(o.bast_file_url)} className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 font-semibold cursor-pointer">
                        <ImageIcon className="w-3 h-3" /> Lihat
                      </button>
                    ) : "-"}
                  </td>
                  <td className="p-2.5 text-center space-x-1">
                    <button type="button" onClick={() => setPrintDoc(o)} className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-50 text-emerald-800 font-semibold cursor-pointer">
                      <Printer className="w-3 h-3" /> Cetak
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(o.id);
                        setForm({
                          doc_number: o.doc_number,
                          closing_id: o.closing_id || "",
                          client_name: o.client_name,
                          branch_name: o.branch_name,
                          machine_type: o.machine_type || "",
                          sn: o.sn || "",
                          qty: o.qty,
                          doc_type: o.doc_type,
                          issue_date: o.issue_date,
                          status: o.status,
                          bast_file_url: o.bast_file_url || "",
                          notes: o.notes || "",
                        });
                        setShowForm(true);
                      }}
                      className="px-2 py-1 rounded bg-sky-50 text-[#0B1F3A] font-semibold cursor-pointer"
                    >
                      Edit
                    </button>
                    <button type="button" onClick={() => handleDelete(o)} className="px-2 py-1 rounded bg-rose-50 text-rose-800 font-semibold cursor-pointer">Hapus</button>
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

      {/* Modal Cetak Print/PDF Surat Jalan & BAST */}
      {printDoc && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4 print:static print:bg-white print:p-0">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-6 space-y-5 shadow-2xl print:shadow-none print:max-w-none print:rounded-none">
            <div className="flex justify-between items-center border-b pb-3 print:hidden">
              <span className="text-sm font-bold text-[#0B1F3A]">Preview Cetak {printDoc.doc_type.replace("_", " ")}</span>
              <div className="flex gap-2">
                <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#0B1F3A] text-white text-xs font-semibold cursor-pointer">
                  <Printer className="w-3.5 h-3.5" /> Cetak / PDF
                </button>
                <button type="button" onClick={() => setPrintDoc(null)} className="p-1.5 rounded-lg border cursor-pointer"><X className="w-4 h-4" /></button>
              </div>
            </div>

            <div className="flex items-start justify-between border-b-2 border-[#0B1F3A] pb-4">
              <div className="flex items-center gap-3">
                <img src="/logo-aufa.png" alt="PT Aufa Jaya Indonesia" className="w-12 h-12 object-contain" />
                <div>
                  <h2 className="text-lg font-extrabold text-[#0B1F3A]">PT AUFA JAYA INDONESIA</h2>
                  <p className="text-xs text-slate-600">Rental &amp; Penjualan Mesin Fotocopy | 11 Cabang Nasional</p>
                  <p className="text-[11px] text-slate-500">Divisi Administrasi &amp; General Affairs ({printDoc.branch_name})</p>
                </div>
              </div>
              <div className="text-right">
                <div className="text-base font-extrabold text-[#0B1F3A]">{printDoc.doc_type.replace("_", " ")}</div>
                <div className="text-xs font-mono font-bold text-sky-700">{printDoc.doc_number}</div>
                <div className="text-[11px] text-slate-500 mt-0.5">Tanggal: {printDoc.issue_date}</div>
              </div>
            </div>

            <div className="text-xs space-y-1">
              <div className="text-slate-500">Kepada Yth.</div>
              <div className="text-sm font-bold text-[#0B1F3A]">{printDoc.client_name}</div>
              <div className="text-slate-600">Wilayah Cabang: {printDoc.branch_name}</div>
            </div>

            <table className="w-full text-xs border border-slate-200">
              <thead className="bg-slate-100 text-[#0B1F3A]">
                <tr>
                  <th className="p-2.5 text-left border-b">No</th>
                  <th className="p-2.5 text-left border-b">Nama / Tipe Unit</th>
                  <th className="p-2.5 text-left border-b">Serial Number (SN)</th>
                  <th className="p-2.5 text-center border-b">Qty</th>
                  <th className="p-2.5 text-left border-b">Keterangan</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="p-3 border-b">1</td>
                  <td className="p-3 border-b font-semibold">{printDoc.machine_type || "Mesin Fotocopy"}</td>
                  <td className="p-3 border-b font-mono">{printDoc.sn || "-"}</td>
                  <td className="p-3 border-b text-center font-bold">{printDoc.qty} Unit</td>
                  <td className="p-3 border-b">{printDoc.notes || "Unit diterima dalam kondisi baik & lengkap."}</td>
                </tr>
              </tbody>
            </table>

            <div className="grid grid-cols-3 gap-4 pt-6 text-center text-xs">
              <div>
                <p className="text-slate-500">Hormat Kami,</p>
                <div className="h-16" />
                <p className="font-bold border-t border-slate-400 pt-1">Admin PT Aufa Jaya</p>
              </div>
              <div>
                <p className="text-slate-500">Pengirim / Teknisi,</p>
                <div className="h-16" />
                <p className="font-bold border-t border-slate-400 pt-1">( ........................... )</p>
              </div>
              <div>
                <p className="text-slate-500">Diterima Oleh (Klien),</p>
                <div className="h-16" />
                <p className="font-bold border-t border-slate-400 pt-1">Nama &amp; Stempel</p>
              </div>
            </div>
          </div>
        </div>
      )}

      {previewUrl && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4" onClick={() => setPreviewUrl(null)}>
          <div className="bg-white rounded-2xl max-w-2xl w-full p-4 space-y-3" onClick={(e) => e.stopPropagation()}>
            <div className="flex justify-between items-center border-b pb-2">
              <span className="font-bold text-sm text-[#0B1F3A]">Scan BAST Bertanda Tangan</span>
              <button type="button" onClick={() => setPreviewUrl(null)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            {previewUrl.toLowerCase().endsWith(".pdf") ? (
              <iframe src={previewUrl} className="w-full h-[70vh] rounded-xl border" title="Preview BAST" />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={previewUrl} alt="Scan BAST" className="max-h-[70vh] mx-auto rounded-xl object-contain" />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
