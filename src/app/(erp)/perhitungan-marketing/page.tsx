"use client";

import { NumericInput } from "@/components/ui/NumericInput";

import React, { useEffect, useState } from "react";

interface CalcRow {
  id: string;
  marketing_name: string;
  regional_id: number;
  sales_names_note: string;
  sales_count: number;
  call_prospek: number;
  avg_call_per_sales: number;
}

export default function PerhitunganMarketingPage() {
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [rows, setRows] = useState<CalcRow[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState({
    marketing_name: "",
    regional_id: 1,
    sales_names_note: "",
    sales_count: 1,
    call_prospek: 0,
  });

  async function loadData() {
    const res = await fetch(`/api/marketing-calculations?year=${year}&month=${month}`);
    const json = await res.json();
    setRows(json.data || []);
  }

  useEffect(() => { loadData(); }, [year, month]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const method = editingId ? "PATCH" : "POST";
    const body = editingId ? { id: editingId, year, month, ...form } : { year, month, ...form };
    const res = await fetch("/api/marketing-calculations", {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (res.ok) {
      setEditingId(null);
      setForm({ marketing_name: "", regional_id: 1, sales_names_note: "", sales_count: 1, call_prospek: 0 });
      loadData();
    }
  }

  async function handleDelete(id: string) {
    const res = await fetch(`/api/marketing-calculations?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    if (res.ok) loadData();
  }

  return (
    <div className="space-y-5">
      <div className="bg-[#0B1F3A] text-white rounded-2xl p-5 flex flex-wrap justify-between items-center gap-3">
        <div>
          <p className="text-xs text-sky-300 uppercase font-semibold">Rumus Ranking Marketing</p>
          <h1 className="text-xl font-bold mt-1">Skor Marketing = Jumlah Call Prospek &divide; Jumlah Sales yang Dipegang</h1>
        </div>
        <div className="flex gap-2">
          <select value={month} onChange={(e) => setMonth(Number(e.target.value))} className="px-3 py-1.5 rounded-xl text-[#0B1F3A] text-xs font-semibold">
            {Array.from({ length: 12 }, (_, i) => <option key={i + 1} value={i + 1}>Bulan {i + 1}</option>)}
          </select>
          <select value={year} onChange={(e) => setYear(Number(e.target.value))} className="px-3 py-1.5 rounded-xl text-[#0B1F3A] text-xs font-semibold">
            {[2025, 2026, 2027].map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="bg-white rounded-2xl border border-slate-200 p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
        <input type="text" required placeholder="Nama Marketing" value={form.marketing_name} onChange={(e) => setForm({ ...form, marketing_name: e.target.value })} className="px-3 py-2 rounded-xl border text-xs lg:col-span-2" />
        <select value={form.regional_id} onChange={(e) => setForm({ ...form, regional_id: Number(e.target.value) })} className="px-3 py-2 rounded-xl border text-xs bg-white">
          <option value={1}>Regional 1</option>
          <option value={2}>Regional 2</option>
        </select>
        <NumericInput min={0} required placeholder="Call Prospek" value={form.call_prospek} onValueChange={(v) => setForm({ ...form, call_prospek: v })} className="px-3 py-2 rounded-xl border text-xs tabular-nums" />
        <NumericInput min={1} required placeholder="Jumlah Sales" value={form.sales_count} onValueChange={(v) => setForm({ ...form, sales_count: v })} className="px-3 py-2 rounded-xl border text-xs tabular-nums" />
        <button type="submit" className="px-4 py-2 rounded-xl bg-[#0B1F3A] text-white text-xs font-semibold">
          {editingId ? "Simpan Edit" : "+ Tambah"}
        </button>
      </form>

      <div className="bg-white rounded-2xl border border-slate-200 p-5 overflow-x-auto">
        <table className="w-full text-xs text-left">
          <thead className="bg-[#0B1F3A] text-white">
            <tr>
              <th className="p-2.5">Rank</th><th className="p-2.5">Marketing</th><th className="p-2.5">Regional</th><th className="p-2.5 text-center">Jumlah Sales</th><th className="p-2.5 text-right">Call Prospek</th><th className="p-2.5 text-right">Hasil (Call/Sales)</th><th className="p-2.5 text-center">Aksi</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((m, idx) => (
              <tr key={m.id} className="border-b">
                <td className="p-2.5 font-bold">#{idx + 1}</td>
                <td className="p-2.5 font-bold text-[#0B1F3A]">{m.marketing_name}</td>
                <td className="p-2.5">Regional {m.regional_id}</td>
                <td className="p-2.5 text-center">{m.sales_count}</td>
                <td className="p-2.5 text-right">{m.call_prospek}</td>
                <td className="p-2.5 text-right font-extrabold text-sky-700">{m.avg_call_per_sales}</td>
                <td className="p-2.5 text-center space-x-1">
                  <button type="button" onClick={() => { setEditingId(m.id); setForm({ marketing_name: m.marketing_name, regional_id: m.regional_id, sales_names_note: m.sales_names_note || "", sales_count: m.sales_count, call_prospek: m.call_prospek }); }} className="px-2 py-1 rounded bg-sky-50 text-[#0B1F3A] font-semibold">Edit</button>
                  <button type="button" onClick={() => handleDelete(m.id)} className="px-2 py-1 rounded bg-rose-50 text-rose-700 font-semibold">Hapus</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
