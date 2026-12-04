"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Check,
  Copy,
  MessageCircle,
  Pencil,
  RotateCcw,
  Sparkles,
} from "lucide-react";
import {
  OBJECTION_OPTIONS,
  buildWhatsappUrl,
  generateObjectionReplies,
  type ObjectionKey,
} from "@/lib/sales-objection-templates";

interface PipelineProspect {
  id: string;
  nama: string;
  instansi: string;
  no_wha: string;
  minat: string;
  pain_poin?: string | null;
}

export default function AsistenSalesPage() {
  const [situation, setSituation] = useState<ObjectionKey>("harga_kemahalan");
  const [clientName, setClientName] = useState("");
  const [phone, setPhone] = useState("");
  const [unitNeed, setUnitNeed] = useState("");
  const [notes, setNotes] = useState("");

  const [prospects, setProspects] = useState<PipelineProspect[]>([]);
  const [prospectSearch, setProspectSearch] = useState("");
  const [selectedProspectId, setSelectedProspectId] = useState("");
  const [loadingProspects, setLoadingProspects] = useState(false);

  const [editedTexts, setEditedTexts] = useState<Record<string, string>>({});
  const [editingCardId, setEditingCardId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    setLoadingProspects(true);
    fetch("/api/pipeline")
      .then((r) => (r.ok ? r.json() : { data: [] }))
      .then((json) => {
        if (!alive) return;
        setProspects((json.data || []) as PipelineProspect[]);
      })
      .catch(() => {})
      .finally(() => {
        if (alive) setLoadingProspects(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  const filteredProspects = useMemo(() => {
    const q = prospectSearch.trim().toLowerCase();
    const list = q
      ? prospects.filter((p) =>
          `${p.nama} ${p.instansi} ${p.no_wha} ${p.minat}`.toLowerCase().includes(q)
        )
      : prospects;
    return list.slice(0, 60);
  }, [prospects, prospectSearch]);

  const recommendations = useMemo(
    () =>
      generateObjectionReplies({
        situation,
        clientName,
        unitNeed,
        notes,
      }),
    [situation, clientName, unitNeed, notes]
  );

  // Reset edit manual saat situasi atau konteks berubah signifikan lewat tombol utama / pilih pill
  function handleSelectSituation(nextKey: ObjectionKey) {
    setSituation(nextKey);
    setEditedTexts({});
    setEditingCardId(null);
  }

  function handlePickProspect(prospectId: string) {
    setSelectedProspectId(prospectId);
    const picked = prospects.find((p) => p.id === prospectId);
    if (!picked) return;
    const combinedName =
      picked.instansi && picked.instansi !== "Pribadi" && picked.instansi !== "-"
        ? `${picked.nama} (${picked.instansi})`
        : picked.nama;
    setClientName(combinedName);
    setPhone(picked.no_wha && picked.no_wha !== "-" ? picked.no_wha : "");
    setUnitNeed(picked.minat ? `${picked.minat} Mesin Fotokopi` : "");
    if (picked.pain_poin) setNotes(picked.pain_poin);
    setEditedTexts({});
    setEditingCardId(null);
  }

  function handleRegenerate(e: React.FormEvent) {
    e.preventDefault();
    setEditedTexts({});
    setEditingCardId(null);
  }

  async function handleCopy(id: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => {
        setCopiedId((prev) => (prev === id ? null : prev));
      }, 2000);
    } catch {
      // Fallback jika clipboard API tidak tersedia
    }
  }

  const activeSituationLabel =
    OBJECTION_OPTIONS.find((o) => o.key === situation)?.label || "Harga Kemahalan";

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#0B1F3A] flex items-center gap-2">
          <Sparkles className="w-6 h-6 text-sky-600 shrink-0" aria-hidden="true" />
          <span>Asisten Sales (Balas Keberatan Klien)</span>
        </h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Pilih situasi keberatan klien untuk langsung mendapatkan 3 opsi balasan WhatsApp siap kirim khas PT Aufa Jaya Indonesia.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* KOLOM KIRI: Card 1. Pilih Situasi Klien */}
        <form
          onSubmit={handleRegenerate}
          className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-5"
        >
          <div className="border-b border-slate-100 pb-3">
            <h2 className="text-base font-bold text-[#0B1F3A]">1. Pilih Situasi Klien</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Isi konteks singkat atau ambil otomatis dari daftar Pipeline Anda.
            </p>
          </div>

          {/* Shortcut Opsional: Ambil dari Pipeline Saya */}
          <div className="rounded-xl border border-sky-200 bg-sky-50/60 p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="asisten-pipeline-search" className="text-[11px] font-bold text-[#0B1F3A]">
                Ambil dari Pipeline Saya (Opsional)
              </label>
              <span className="text-[10px] text-slate-500">
                {loadingProspects ? "Memuat..." : `${prospects.length} prospek`}
              </span>
            </div>
            <input
              id="asisten-pipeline-search"
              type="text"
              value={prospectSearch}
              onChange={(e) => setProspectSearch(e.target.value)}
              placeholder="Cari nama klien, instansi, atau no. WA..."
              className="w-full px-3 py-1.5 rounded-lg border border-sky-200 bg-white text-xs"
            />
            <select
              aria-label="Pilih prospek dari Pipeline Saya"
              value={selectedProspectId}
              onChange={(e) => handlePickProspect(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-sky-200 bg-white text-xs cursor-pointer"
            >
              <option value="">-- Pilih Prospek dari Pipeline (atau ketik manual) --</option>
              {filteredProspects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nama} - {p.instansi} ({p.minat})
                </option>
              ))}
            </select>
          </div>

          {/* Pil Situasi Keberatan */}
          <div className="space-y-2">
            <span className="block text-xs font-bold text-[#0B1F3A]">Situasi Keberatan Klien</span>
            <div className="flex flex-wrap gap-2">
              {OBJECTION_OPTIONS.map((opt) => {
                const active = situation === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => handleSelectSituation(opt.key)}
                    className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
                      active
                        ? "bg-[#0B1F3A] text-white border-[#0B1F3A] shadow-sm"
                        : "bg-white text-slate-700 border-slate-200 hover:border-sky-400 hover:text-[#0B1F3A]"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Input Konteks */}
          <div className="space-y-3">
            <div>
              <label htmlFor="asisten-client-name" className="block text-xs font-semibold text-slate-600 mb-1">
                Nama Klien
              </label>
              <input
                id="asisten-client-name"
                type="text"
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                placeholder="Contoh: Pak Budi - PT Karya Mandiri"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white"
              />
            </div>

            <div>
              <label htmlFor="asisten-phone" className="block text-xs font-semibold text-slate-600 mb-1">
                No. WhatsApp (Opsional)
              </label>
              <input
                id="asisten-phone"
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="Contoh: 081234567890"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white"
              />
            </div>

            <div>
              <label htmlFor="asisten-unit" className="block text-xs font-semibold text-slate-600 mb-1">
                Unit / Kebutuhan
              </label>
              <input
                id="asisten-unit"
                type="text"
                value={unitNeed}
                onChange={(e) => setUnitNeed(e.target.value)}
                placeholder="Contoh: Sewa Canon IRA400"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white"
              />
            </div>

            <div>
              <label htmlFor="asisten-notes" className="block text-xs font-semibold text-slate-600 mb-1">
                Catatan / Pesan Klien (Opsional)
              </label>
              <textarea
                id="asisten-notes"
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Misal: Klien membandingkan dengan harga kompetitor atau minta free kirim..."
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white"
              />
            </div>
          </div>

          <button
            type="submit"
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#0B1F3A] hover:bg-[#122C52] text-white text-sm font-semibold shadow-sm transition-colors cursor-pointer"
          >
            <Sparkles className="w-4 h-4 text-sky-300" aria-hidden="true" />
            <span>Buat Rekomendasi Balasan</span>
          </button>
        </form>

        {/* KOLOM KANAN: Card 2. Rekomendasi Balasan Siap Kirim */}
        <section className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
          <div className="border-b border-slate-100 pb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-[#0B1F3A]">2. Rekomendasi Balasan Siap Kirim</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                3 variasi pendekatan untuk situasi <strong className="text-[#0B1F3A]">{activeSituationLabel}</strong>
              </p>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-sky-50 border border-sky-200 text-sky-800 text-[11px] font-bold">
              PT Aufa Jaya Indonesia
            </span>
          </div>

          <div className="space-y-4">
            {recommendations.map((rec) => {
              const currentText = editedTexts[rec.id] ?? rec.text;
              const isEditing = editingCardId === rec.id;
              const isModified = editedTexts[rec.id] !== undefined && editedTexts[rec.id] !== rec.text;
              const isCopied = copiedId === rec.id;
              const waUrl = buildWhatsappUrl(phone, currentText);

              return (
                <article
                  key={rec.id}
                  className="rounded-2xl border border-slate-200 bg-[#F8FAFC] p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-[#0B1F3A] text-white text-[11px] font-bold">
                        Opsi {rec.optionNumber} &bull; {rec.approachLabel}
                      </span>
                      {isModified && (
                        <span className="text-[10px] font-semibold text-amber-700">Diedit</span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5">
                      {isModified && (
                        <button
                          type="button"
                          onClick={() =>
                            setEditedTexts((prev) => {
                              const next = { ...prev };
                              delete next[rec.id];
                              return next;
                            })
                          }
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-semibold text-slate-600 cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3" aria-hidden="true" />
                          <span>Reset</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setEditingCardId(isEditing ? null : rec.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-semibold text-[#0B1F3A] cursor-pointer"
                      >
                        <Pencil className="w-3 h-3" aria-hidden="true" />
                        <span>{isEditing ? "Selesai Edit" : "Edit Teks"}</span>
                      </button>
                    </div>
                  </div>

                  {isEditing ? (
                    <textarea
                      aria-label={`Edit balasan Opsi ${rec.optionNumber}`}
                      rows={6}
                      value={currentText}
                      onChange={(e) =>
                        setEditedTexts((prev) => ({ ...prev, [rec.id]: e.target.value }))
                      }
                      className="w-full p-3 rounded-xl border border-sky-300 bg-white text-xs text-slate-800 leading-relaxed focus:outline-none focus:ring-2 focus:ring-sky-500"
                    />
                  ) : (
                    <div className="p-3.5 rounded-xl bg-white border border-slate-200/80 text-xs sm:text-[13px] text-slate-800 whitespace-pre-line leading-relaxed">
                      {currentText}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => handleCopy(rec.id, currentText)}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                        isCopied
                          ? "bg-emerald-50 border-emerald-300 text-emerald-800"
                          : "bg-white border-slate-200 text-[#0B1F3A] hover:bg-slate-50"
                      }`}
                    >
                      {isCopied ? (
                        <>
                          <Check className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Tersalin &#10003;</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Salin Teks</span>
                        </>
                      )}
                    </button>

                    <a
                      href={waUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-sm transition-colors cursor-pointer"
                    >
                      <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Kirim via WA</span>
                    </a>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
