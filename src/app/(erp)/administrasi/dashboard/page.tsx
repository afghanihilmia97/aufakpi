"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Truck, FileCheck2, FolderArchive, BellRing, Printer } from "lucide-react";

interface AdmDashboardRes {
  kpi: {
    poMasukSales: number;
    bastBelumKembali: number;
    kontrakHabisH30: number;
    pengingatAsetGa: number;
  };
  poQueue: {
    id: string;
    transaction_date: string;
    client_name: string;
    customer_name: string;
    machine_type: string;
    unit_count: number;
    sales_name: string;
    has_sj: boolean;
  }[];
  reminders: {
    id: string;
    source: "GA_ASSET" | "CONTRACT";
    title: string;
    subtitle: string;
    expiry_date: string;
    days_left: number;
  }[];
}

export default function AdministrasiDashboardPage() {
  const [data, setData] = useState<AdmDashboardRes | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    fetch("/api/administrasi/dashboard")
      .then(async (r) => {
        const j = await r.json();
        if (!active) return;
        if (!r.ok) setError(j.error || "Gagal memuat Dashboard Administrasi.");
        else setData(j);
      })
      .catch(() => {
        if (active) setError("Koneksi terganggu.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const kpi = data?.kpi;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#0B1F3A] flex items-center gap-2">
          <FolderArchive className="w-6 h-6 text-sky-600" aria-hidden="true" /> Dashboard Administrasi &amp; GA
        </h1>
        <p className="text-sm text-slate-600">
          Pantau antrean PO dari Closing Mesin Sales, status pengembalian BAST, arsip kontrak, serta pengingat STNK &amp; sewa ruko 11 cabang.
        </p>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800">{error}</div>
      )}

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-600">PO Masuk dari Sales</span>
            <Truck className="w-5 h-5 text-sky-600" aria-hidden="true" />
          </div>
          <div className="text-3xl font-extrabold text-[#0B1F3A] mt-2">{loading ? "..." : kpi?.poMasukSales ?? 0}</div>
          <div className="text-xs text-slate-500 mt-1">Closing mesin terbaru</div>
        </div>

        <div className="bg-white rounded-2xl border border-amber-200 p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-amber-800">BAST Belum Kembali</span>
            <FileCheck2 className="w-5 h-5 text-amber-600" aria-hidden="true" />
          </div>
          <div className="text-3xl font-extrabold text-amber-800 mt-2">{loading ? "..." : kpi?.bastBelumKembali ?? 0}</div>
          <div className="text-xs text-slate-500 mt-1">Menunggu scan BAST bertanda tangan</div>
        </div>

        <div className="bg-white rounded-2xl border border-rose-200 p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-rose-800">Kontrak Habis H-30</span>
            <FolderArchive className="w-5 h-5 text-rose-600" aria-hidden="true" />
          </div>
          <div className="text-3xl font-extrabold text-rose-700 mt-2">{loading ? "..." : kpi?.kontrakHabisH30 ?? 0}</div>
          <div className="text-xs text-slate-500 mt-1">Surat/kontrak mendekati habis</div>
        </div>

        <div className="bg-white rounded-2xl border border-indigo-200 p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-indigo-800">Pengingat Aset &amp; GA</span>
            <BellRing className="w-5 h-5 text-indigo-600" aria-hidden="true" />
          </div>
          <div className="text-3xl font-extrabold text-indigo-800 mt-2">{loading ? "..." : kpi?.pengingatAsetGa ?? 0}</div>
          <div className="text-xs text-slate-500 mt-1">STNK/KIR/Sewa Ruko &le; 30 hari</div>
        </div>
      </div>

      {/* Antrean PO (Kiri) + Pengingat Legalitas & GA (Kanan) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-[#0B1F3A]">Antrean PO &amp; Cetak Surat Jalan (dari Closing Mesin Sales)</h2>
              <p className="text-xs text-slate-500">Klik Cetak SJ &amp; BAST untuk membuat dokumen pengiriman dari transaksi Closing Mesin</p>
            </div>
            <Link href="/administrasi/surat-jalan" className="text-xs font-semibold text-sky-700 hover:underline">
              Kelola Semua SJ
            </Link>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left whitespace-nowrap">
              <thead className="bg-[#0B1F3A] text-white">
                <tr>
                  <th className="p-2.5">Tanggal</th>
                  <th className="p-2.5">Klien / Instansi</th>
                  <th className="p-2.5">Tipe Mesin</th>
                  <th className="p-2.5 text-center">Unit</th>
                  <th className="p-2.5">Sales</th>
                  <th className="p-2.5 text-center">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={6} className="p-6 text-center text-slate-500">Memuat antrean PO...</td></tr>
                ) : (data?.poQueue || []).length === 0 ? (
                  <tr><td colSpan={6} className="p-6 text-center text-slate-500">Belum ada closing mesin terbaru.</td></tr>
                ) : (
                  (data?.poQueue || []).map((row) => (
                    <tr key={row.id} className="border-b hover:bg-slate-50/70">
                      <td className="p-2.5">{row.transaction_date}</td>
                      <td className="p-2.5 font-semibold text-[#0B1F3A]">{row.client_name}</td>
                      <td className="p-2.5">{row.machine_type}</td>
                      <td className="p-2.5 text-center font-bold">{row.unit_count}</td>
                      <td className="p-2.5">{row.sales_name}</td>
                      <td className="p-2.5 text-center">
                        {row.has_sj ? (
                          <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">SJ Terbit</span>
                        ) : (
                          <Link
                            href={`/administrasi/surat-jalan?closingId=${row.id}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#0B1F3A] text-white text-[11px] font-semibold hover:bg-[#122C52]"
                          >
                            <Printer className="w-3 h-3" /> Cetak SJ &amp; BAST
                          </Link>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#0B1F3A]">Pengingat Legalitas &amp; GA (H-30)</h2>
            <Link href="/administrasi/aset-ga" className="text-xs font-semibold text-sky-700 hover:underline">Lihat Aset</Link>
          </div>
          {loading ? (
            <p className="text-xs text-slate-500">Memuat pengingat...</p>
          ) : (data?.reminders || []).length === 0 ? (
            <p className="text-xs text-slate-500">Tidak ada aset GA atau kontrak yang jatuh tempo dalam 30 hari ke depan.</p>
          ) : (
            <div className="space-y-2.5">
              {(data?.reminders || []).map((rem) => {
                const isExpired = rem.days_left < 0;
                return (
                  <div
                    key={rem.id}
                    className={`p-3 rounded-xl border text-xs ${
                      isExpired ? "bg-rose-50 border-rose-200" : "bg-amber-50 border-amber-200"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-[#0B1F3A] truncate">{rem.title}</span>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${isExpired ? "bg-rose-600 text-white" : "bg-amber-600 text-white"}`}>
                        {isExpired ? `Lewat ${Math.abs(rem.days_left)} hr` : `H-${rem.days_left}`}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-600 mt-0.5">{rem.subtitle}</div>
                    <div className="text-[10px] text-slate-500 mt-0.5">Jatuh tempo: {rem.expiry_date}</div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
