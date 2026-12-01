"use client";

import React, { useState } from "react";
import { Save, RotateCcw, Plus, Trash2 } from "lucide-react";
import type { TransactionCategory } from "@/types/database";

const CATEGORIES: { value: TransactionCategory; label: string; group: string }[] = [
  { value: "JUAL_BARU", label: "Jual Baru", group: "Penjualan" },
  { value: "JUAL_REKONDISI", label: "Jual Rekondisi", group: "Penjualan" },
  { value: "EX_KANTOR", label: "Ex Kantor", group: "Penjualan" },
  { value: "SEWA_BW", label: "Sewa BW", group: "Sewa" },
  { value: "SEWA_COLOUR", label: "Sewa Colour", group: "Sewa" },
  { value: "JUAL_HIGHSPEED", label: "Jual Highspeed", group: "Produk" },
];

export default function InputDataPage() {
  const today = new Date().toISOString().slice(0, 10);
  const [activityDate, setActivityDate] = useState(today);
  const [callProspek, setCallProspek] = useState(0);
  const [callNonProspek, setCallNonProspek] = useState(0);
  const [notes, setNotes] = useState("");
  const [transactions, setTransactions] = useState<{ category: TransactionCategory; unit_count: number; notes: string }[]>([]);
  const [status, setStatus] = useState<{ type: "success" | "error"; msg: string } | null>(null);
  const [saving, setSaving] = useState(false);

  function addTx() {
    setTransactions([...transactions, { category: "JUAL_BARU", unit_count: 1, notes: "" }]);
  }

  function resetForm() {
    setActivityDate(today);
    setCallProspek(0);
    setCallNonProspek(0);
    setNotes("");
    setTransactions([]);
    setStatus(null);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setStatus(null);
    const res = await fetch("/api/activities", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        activity_date: activityDate,
        call_prospek: callProspek,
        call_non_prospek: callNonProspek,
        notes,
        transactions,
      }),
    });
    const json = await res.json();
    setSaving(false);
    if (!res.ok) {
      setStatus({ type: "error", msg: json.error || "Gagal menyimpan data." });
    } else {
      setStatus({ type: "success", msg: "Aktivitas harian & transaksi berhasil disimpan ke database." });
      resetForm();
    }
  }

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#0B1F3A]">Input Aktivitas Harian Sales</h1>
        <p className="text-sm text-slate-500">Catat aktivitas telepon, penjualan, sewa, dan penjualan highspeed.</p>
      </div>

      {status && (
        <div className={`p-3.5 rounded-xl text-sm border ${status.type === "success" ? "bg-emerald-50 border-emerald-200 text-emerald-800" : "bg-rose-50 border-rose-200 text-rose-800"}`}>
          {status.msg}
        </div>
      )}

      <form onSubmit={handleSubmit} className="bg-white rounded-2xl border border-slate-200 p-6 space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Tanggal Aktivitas</label>
            <input type="date" required value={activityDate} onChange={(e) => setActivityDate(e.target.value)} className="w-full px-3 py-2 rounded-xl border text-sm" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Call Prospek</label>
            <input type="number" min={0} required value={callProspek} onChange={(e) => setCallProspek(Number(e.target.value))} className="w-full px-3 py-2 rounded-xl border text-sm" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Call Non Prospek</label>
            <input type="number" min={0} required value={callNonProspek} onChange={(e) => setCallNonProspek(Number(e.target.value))} className="w-full px-3 py-2 rounded-xl border text-sm" />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">Keterangan Aktivitas Telepon</label>
          <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} className="w-full px-3 py-2 rounded-xl border text-sm" placeholder="Ringkasan follow-up / prospek hari ini..." />
        </div>

        <div className="border-t pt-4">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-bold text-[#0B1F3A]">Transaksi Penjualan / Sewa / Highspeed</h2>
            <button type="button" onClick={addTx} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-100 text-[#0B1F3A] text-xs font-semibold hover:bg-sky-200">
              <Plus className="w-3.5 h-3.5" /> Tambah Transaksi
            </button>
          </div>

          <div className="space-y-3">
            {transactions.map((tx, idx) => (
              <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center bg-[#F4F8FC] p-3 rounded-xl">
                <select
                  value={tx.category}
                  onChange={(e) => {
                    const copy = [...transactions];
                    copy[idx].category = e.target.value as TransactionCategory;
                    setTransactions(copy);
                  }}
                  className="sm:col-span-4 px-2.5 py-2 rounded-lg border bg-white text-sm"
                >
                  {CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.group} — {c.label}</option>)}
                </select>
                <input
                  type="number"
                  min={1}
                  value={tx.unit_count}
                  onChange={(e) => {
                    const copy = [...transactions];
                    copy[idx].unit_count = Number(e.target.value);
                    setTransactions(copy);
                  }}
                  className="sm:col-span-2 px-2.5 py-2 rounded-lg border bg-white text-sm"
                  placeholder="Unit"
                />
                <input
                  type="text"
                  value={tx.notes}
                  onChange={(e) => {
                    const copy = [...transactions];
                    copy[idx].notes = e.target.value;
                    setTransactions(copy);
                  }}
                  className="sm:col-span-5 px-2.5 py-2 rounded-lg border bg-white text-sm"
                  placeholder="Keterangan klien / nomor PO"
                />
                <button type="button" onClick={() => setTransactions(transactions.filter((_, i) => i !== idx))} className="sm:col-span-1 text-rose-600 flex justify-center">
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </div>

        <div className="flex gap-3 pt-2">
          <button type="submit" disabled={saving} className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0B1F3A] text-white text-sm font-semibold hover:bg-[#122C52]">
            <Save className="w-4 h-4" /> {saving ? "Menyimpan..." : "Simpan Data"}
          </button>
          <button type="button" onClick={resetForm} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border text-sm font-medium text-slate-700 hover:bg-slate-50">
            <RotateCcw className="w-4 h-4" /> Reset Form
          </button>
        </div>
      </form>
    </div>
  );
}
