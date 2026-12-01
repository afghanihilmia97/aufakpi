"use client";

import React, { useCallback, useEffect, useState } from "react";
import { getCached, setCached } from "@/lib/client-cache";
import { MessageSquare, Settings, CheckCircle2, RefreshCw, Copy, Check } from "lucide-react";

interface WaContact {
  id: string;
  sales_id: string;
  phone_number: string;
  contact_name: string;
  interest?: string | null;
  lead_status: string;
  non_lead_tag?: string | null;
  custom_label?: string | null;
  needs_reply: boolean;
  last_message?: string | null;
  last_message_at: string;
  in_pipeline?: boolean;
  sales?: { id: string; name: string; regional_id: number } | null;
}

interface WaMessage {
  id: string;
  direction: "INBOUND" | "OUTBOUND";
  sender_name?: string | null;
  body: string;
  sent_at: string;
}

interface WaDevice {
  id: string;
  sales_id: string;
  phone_number_id: string;
  display_phone: string;
  provider?: string | null;
  sales?: { id: string; name: string } | null;
}

const PILLS = ["Semua", "Belum Dibalas", "Hot", "Warm", "Cold", "Bukan Leads"];
const LEAD_STATUSES = ["Cold", "Warm", "Hot", "Closing", "Non-Prospek"];
const NON_LEAD_TAGS = ["Rekan Kerja", "Keluarga", "Teman / Pribadi"];
const GATEWAY_PROVIDERS = [
  { value: "WAHA", label: "WAHA (Self-Host VPS / QR)" },
  { value: "EVOLUTION_API", label: "Evolution API (VPS / QR)" },
  { value: "FONNTE", label: "Fonnte (Scan QR)" },
  { value: "WABLAS", label: "Wablas (Scan QR)" },
  { value: "BAILEYS_CUSTOM", label: "Baileys Custom (VPS)" },
];

export default function WhatsAppSalesPage() {
  const [contacts, setContacts] = useState<WaContact[]>([]);
  const [devices, setDevices] = useState<WaDevice[]>([]);
  const [salesList, setSalesList] = useState<{ id: string; name: string; regional_id: number }[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [messages, setMessages] = useState<WaMessage[]>([]);
  const [search, setSearch] = useState("");
  const [pill, setPill] = useState("Semua");
  const [salesFilter, setSalesFilter] = useState("ALL");
  const [showConfig, setShowConfig] = useState(false);
  const [loading, setLoading] = useState(true);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const [devSalesId, setDevSalesId] = useState("");
  const [devProvider, setDevProvider] = useState("WAHA");
  const [devSession, setDevSession] = useState("");
  const [devDisplay, setDevDisplay] = useState("");
  const [devError, setDevError] = useState("");

  const loadInbox = useCallback(async () => {
    const key = `wa:inbox:${salesFilter}`;
    const cached = getCached<{ contacts: WaContact[]; devices: WaDevice[]; sales: { id: string; name: string; regional_id: number }[] }>(key);
    if (cached) {
      setContacts(cached.contacts || []);
      setDevices(cached.devices || []);
      setSalesList(cached.sales || []);
      if (!devSalesId && cached.sales?.[0]?.id) setDevSalesId(cached.sales[0].id);
      setLoading(false);
    } else {
      setLoading(true);
    }
    const res = await fetch(`/api/whatsapp/inbox?salesId=${encodeURIComponent(salesFilter)}`);
    const json = await res.json();
    if (res.ok) {
      setCached(key, json);
      setContacts(json.contacts || []);
      setDevices(json.devices || []);
      setSalesList(json.sales || []);
      if (!devSalesId && json.sales?.[0]?.id) setDevSalesId(json.sales[0].id);
    }
    setLoading(false);
  }, [salesFilter, devSalesId]);

  useEffect(() => {
    loadInbox();
  }, [loadInbox]);

  useEffect(() => {
    if (!selectedId) {
      setMessages([]);
      return;
    }
    fetch(`/api/whatsapp/inbox?contactId=${selectedId}`)
      .then((r) => r.json())
      .then((j) => setMessages(j.messages || []));
  }, [selectedId]);

  const filtered = contacts.filter((c) => {
    if (pill === "Belum Dibalas" && !c.needs_reply) return false;
    if (pill === "Hot" && (c.lead_status !== "Hot" || c.non_lead_tag)) return false;
    if (pill === "Warm" && (c.lead_status !== "Warm" || c.non_lead_tag)) return false;
    if (pill === "Cold" && (c.lead_status !== "Cold" || c.non_lead_tag)) return false;
    if (pill === "Bukan Leads" && !c.non_lead_tag && c.lead_status !== "Non-Prospek") return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      return `${c.contact_name} ${c.phone_number} ${c.custom_label || ""} ${c.last_message || ""}`.toLowerCase().includes(q);
    }
    return true;
  });

  const selected = filtered.find((c) => c.id === selectedId) || filtered[0] || null;
  useEffect(() => {
    if (selected && selected.id !== selectedId) setSelectedId(selected.id);
  }, [selected, selectedId]);

  async function updateContact(id: string, patch: Record<string, unknown>) {
    const res = await fetch("/api/whatsapp/inbox", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, ...patch }),
    });
    if (res.ok) loadInbox();
  }

  async function handleAddDevice(e: React.FormEvent) {
    e.preventDefault();
    setDevError("");
    const res = await fetch("/api/whatsapp/devices", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sales_id: devSalesId,
        provider: devProvider,
        session_name: devSession,
        display_phone: devDisplay,
      }),
    });
    const json = await res.json();
    if (res.ok) {
      setDevSession("");
      setDevDisplay("");
      loadInbox();
    } else {
      setDevError(json.error || "Gagal menghubungkan perangkat WA.");
    }
  }

  async function handleDeleteDevice(id: string) {
    await fetch(`/api/whatsapp/devices?id=${id}`, { method: "DELETE" });
    loadInbox();
  }

  const webhookUrl = typeof window !== "undefined" ? `${window.location.origin}/api/whatsapp/webhook` : "/api/whatsapp/webhook";

  function copyWebhook() {
    if (typeof navigator !== "undefined") {
      navigator.clipboard.writeText(webhookUrl);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 1800);
    }
  }

  const realLeads = contacts.filter((c) => !c.non_lead_tag && c.lead_status !== "Non-Prospek");
  const matchedPipeline = realLeads.filter((c) => c.in_pipeline).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#0B1F3A] flex items-center gap-2">
            <MessageSquare className="w-6 h-6 text-emerald-600" /> WhatsApp Sales — Inbox Live Chat (Non-Official)
          </h1>
          <p className="text-sm text-slate-500">Pantau chat WA HP Sales (via Scan QR WAHA / Evolution API / Fonnte / Wablas) &amp; cocokkan otomatis dengan Pipeline Sales.</p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={loadInbox} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50">
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </button>
          <button type="button" onClick={() => setShowConfig(!showConfig)} className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#122C52]">
            <Settings className="w-3.5 h-3.5" /> Koneksi WA Non-Official ({devices.length})
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
        <div className="bg-white rounded-2xl border p-4">
          <div className="text-xs text-slate-500">Total Lead WA Masuk</div>
          <div className="text-xl font-extrabold text-[#0B1F3A] mt-0.5">{realLeads.length} Kontak</div>
        </div>
        <div className="bg-white rounded-2xl border p-4">
          <div className="text-xs text-slate-500">Sudah Tercatat di Pipeline Sales</div>
          <div className="text-xl font-extrabold text-emerald-600 mt-0.5">{matchedPipeline} / {realLeads.length}</div>
        </div>
        <div className="bg-white rounded-2xl border p-4">
          <div className="text-xs text-slate-500">Belum Dibalas Sales</div>
          <div className="text-xl font-extrabold text-amber-600 mt-0.5">{contacts.filter((c) => c.needs_reply && !c.non_lead_tag).length} Chat</div>
        </div>
      </div>

      {showConfig && (
        <div className="bg-sky-50/70 rounded-2xl border border-sky-200 p-5 space-y-4">
          <div className="space-y-1.5">
            <h2 className="font-bold text-sm text-[#0B1F3A]">Konfigurasi Gateway WhatsApp Non-Official (Scan QR HP Sales)</h2>
            <p className="text-xs text-slate-600">
              Scan QR WA HP tiap Sales di gateway Anda (<b>WAHA / Evolution API di VPS</b> atau <b>Fonnte / Wablas</b>), lalu tempel Webhook URL ini di pengaturan gateway:
            </p>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <code className="bg-white px-2.5 py-1 rounded-lg border text-xs text-sky-800 font-semibold">{webhookUrl}</code>
              <button type="button" onClick={copyWebhook} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border text-xs font-semibold text-slate-700 hover:bg-slate-50">
                {copiedUrl ? <><Check className="w-3.5 h-3.5 text-emerald-600" /> Tersalin</> : <><Copy className="w-3.5 h-3.5" /> Salin URL</>}
              </button>
            </div>
          </div>
          <form onSubmit={handleAddDevice} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
            <select value={devSalesId} onChange={(e) => setDevSalesId(e.target.value)} className="px-3 py-2 rounded-xl border bg-white text-xs">
              {salesList.map((s) => <option key={s.id} value={s.id}>{s.name} (R{s.regional_id})</option>)}
            </select>
            <select value={devProvider} onChange={(e) => setDevProvider(e.target.value)} className="px-3 py-2 rounded-xl border bg-white text-xs">
              {GATEWAY_PROVIDERS.map((g) => <option key={g.value} value={g.value}>{g.label}</option>)}
            </select>
            <input type="text" required value={devSession} onChange={(e) => setDevSession(e.target.value)} placeholder="Session / Device ID (mis. sales-abe)" className="px-3 py-2 rounded-xl border bg-white text-xs" />
            <input type="text" required value={devDisplay} onChange={(e) => setDevDisplay(e.target.value)} placeholder="No. WA Sales (+62812...)" className="px-3 py-2 rounded-xl border bg-white text-xs" />
            <button type="submit" className="px-3 py-2 rounded-xl bg-sky-600 text-white text-xs font-semibold hover:bg-sky-700">+ Hubungkan WA</button>
          </form>
          {devError && <div className="text-xs font-semibold text-rose-600">{devError}</div>}
          <div className="flex flex-wrap gap-2">
            {devices.map((d) => (
              <span key={d.id} className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white border text-xs">
                <span className="w-2 h-2 rounded-full bg-emerald-500" />
                <b>{d.sales?.name || d.sales_id}</b> ({d.display_phone}) • <span className="text-sky-700 font-semibold">{d.provider || "WAHA"}</span> • Session: {d.phone_number_id}
                <button type="button" onClick={() => handleDeleteDevice(d.id)} className="text-rose-600 font-bold">&times;</button>
              </span>
            ))}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-4 bg-white rounded-2xl border p-4 flex flex-col gap-3 max-h-[74vh]">
          <div className="flex items-center justify-between">
            <h2 className="font-extrabold text-xs tracking-wide text-[#0B1F3A] uppercase">INBOX LIVE CHAT WA</h2>
            <span className="px-2.5 py-0.5 rounded-full bg-sky-100 text-sky-800 text-[11px] font-bold">{filtered.length} Kontak</span>
          </div>
          <input type="text" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Cari nama, nomor WA, atau label..." className="w-full px-3 py-2 rounded-xl border text-xs" />
          <div className="flex flex-wrap gap-1.5">
            {PILLS.map((p) => (
              <button key={p} type="button" onClick={() => setPill(p)} className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold ${pill === p ? "bg-[#0B1F3A] text-white border-[#0B1F3A]" : "bg-white text-slate-600 hover:bg-slate-50"}`}>
                {p}
              </button>
            ))}
          </div>
          <select value={salesFilter} onChange={(e) => setSalesFilter(e.target.value)} className="w-full px-3 py-1.5 rounded-xl border text-xs bg-white">
            <option value="ALL">Semua WA Sales</option>
            {salesList.map((s) => <option key={s.id} value={s.id}>WA: {s.name}</option>)}
          </select>

          <div className="flex-1 overflow-y-auto space-y-2 pr-1">
            {loading ? (
              <div className="text-center py-8 text-xs text-slate-400">Memuat inbox WA...</div>
            ) : filtered.length === 0 ? (
              <div className="text-center py-8 text-xs text-slate-400">Belum ada chat masuk dari gateway WA Non-Official.</div>
            ) : filtered.map((c) => (
              <button key={c.id} type="button" onClick={() => setSelectedId(c.id)} className={`w-full text-left p-3 rounded-xl border transition-all ${selected?.id === c.id ? "bg-sky-50 border-sky-400" : "bg-white hover:bg-slate-50"}`}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-bold text-xs text-[#0B1F3A] truncate">{c.contact_name}</div>
                    <div className="text-[11px] text-slate-500">{c.phone_number}</div>
                  </div>
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-700">{c.non_lead_tag || c.lead_status}</span>
                </div>
                <div className="text-xs text-slate-600 truncate mt-1">{c.last_message || "-"}</div>
                <div className="flex items-center justify-between mt-2 pt-1.5 border-t text-[10px]">
                  <span className="font-semibold text-sky-700">WA: {c.sales?.name || "-"}</span>
                  <span className={c.needs_reply ? "text-amber-700 font-semibold" : "text-emerald-600 font-semibold"}>
                    {c.needs_reply ? "Perlu Balas" : "✓ Terbalas"}
                  </span>
                </div>
              </button>
            ))}
          </div>
        </div>

        <div className="lg:col-span-8 bg-white rounded-2xl border p-5 flex flex-col gap-4 max-h-[74vh]">
          {!selected ? (
            <div className="flex-1 flex items-center justify-center text-sm text-slate-400 py-16">
              Pilih kontak di sebelah kiri untuk membaca isi chat WA Sales.
            </div>
          ) : (
            <>
              <div className="border-b pb-3 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-extrabold text-base text-[#0B1F3A]">{selected.contact_name}</h3>
                    <span className="px-2 py-0.5 rounded bg-slate-100 text-xs font-mono text-slate-700">{selected.phone_number}</span>
                    <span className="px-2 py-0.5 rounded bg-sky-100 text-sky-800 text-[11px] font-bold">SALES: {selected.sales?.name || "-"}</span>
                    {selected.in_pipeline && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-100 text-emerald-700 text-[11px] font-bold">
                        <CheckCircle2 className="w-3 h-3" /> Masuk Pipeline
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {LEAD_STATUSES.map((st) => (
                    <button key={st} type="button" onClick={() => updateContact(selected.id, { lead_status: st, non_lead_tag: st === "Non-Prospek" ? selected.non_lead_tag : null })} className={`px-2.5 py-1 rounded-lg border text-xs font-semibold ${selected.lead_status === st && !selected.non_lead_tag ? "bg-rose-600 text-white border-rose-600" : "bg-white text-slate-700 hover:bg-slate-50"}`}>
                      {st}
                    </button>
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <span className="text-slate-500 font-semibold">Bukan Leads? Tandai Nomor Ini:</span>
                  {NON_LEAD_TAGS.map((tag) => (
                    <button key={tag} type="button" onClick={() => updateContact(selected.id, { non_lead_tag: selected.non_lead_tag === tag ? null : tag, lead_status: selected.non_lead_tag === tag ? "Cold" : "Non-Prospek" })} className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold ${selected.non_lead_tag === tag ? "bg-slate-800 text-white border-slate-800" : "bg-slate-50 text-slate-600 hover:bg-slate-100"}`}>
                      {tag}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex-1 overflow-y-auto space-y-2.5 pr-1">
                {messages.length === 0 ? (
                  <div className="text-center py-8 text-xs text-slate-400">Belum ada riwayat pesan untuk kontak ini.</div>
                ) : messages.map((m) => (
                  <div key={m.id} className={`flex ${m.direction === "OUTBOUND" ? "justify-end" : "justify-start"}`}>
                    <div className={`max-w-[78%] rounded-2xl px-3.5 py-2.5 text-xs border ${m.direction === "OUTBOUND" ? "bg-emerald-50 border-emerald-200 text-slate-800" : "bg-slate-50 border-slate-200 text-slate-800"}`}>
                      <div className="text-[10px] font-bold text-slate-500 mb-0.5">{m.sender_name || (m.direction === "OUTBOUND" ? "Sales" : selected.contact_name)}</div>
                      <div className="whitespace-pre-wrap leading-relaxed">{m.body}</div>
                      <div className="text-[10px] text-slate-400 mt-1 text-right">{new Date(m.sent_at).toLocaleString("id-ID")}</div>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
