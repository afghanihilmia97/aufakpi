"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { getCached, setCached } from "@/lib/client-cache";
import { createClient } from "@/lib/supabase/client";
import { MessageSquare, Settings, CheckCircle2, RefreshCw } from "lucide-react";
import WaDeviceManagerPanel from "@/components/marketing/WaDeviceManagerPanel";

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
  connection_status?: string | null;
  sales?: { id: string; name: string } | null;
}

const PILLS = ["Semua", "Belum Dibalas", "Hot", "Warm", "Cold", "Bukan Leads"];
const LEAD_STATUSES = ["Cold", "Warm", "Hot", "Closing", "Non-Prospek"];
const NON_LEAD_TAGS = ["Rekan Kerja", "Keluarga", "Teman / Pribadi"];

export default function WhatsAppSalesPage() {
  const [contacts, setContacts] = useState<WaContact[]>([]);
  const [devices, setDevices] = useState<WaDevice[]>([]);
  const [salesList, setSalesList] = useState<{ id: string; name: string; regional_id: number }[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [messages, setMessages] = useState<WaMessage[]>([]);
  const [search, setSearch] = useState("");
  const [pill, setPill] = useState("Semua");
  const [salesFilter, setSalesFilter] = useState("ALL");
  const [showDeviceManager, setShowDeviceManager] = useState(true);
  const [loading, setLoading] = useState(true);
  const selectedIdRef = useRef<string | null>(null);

  useEffect(() => {
    selectedIdRef.current = selectedId;
  }, [selectedId]);

  const loadMessages = useCallback(async (contactId: string | null) => {
    if (!contactId) {
      setMessages([]);
      return;
    }
    try {
      const res = await fetch(`/api/whatsapp/inbox?contactId=${encodeURIComponent(contactId)}`, {
        cache: "no-store",
      });
      if (!res.ok) return;
      const j = await res.json();
      setMessages(j.messages || []);
    } catch {
      // ignore transient network error
    }
  }, []);

  const loadInbox = useCallback(async (silent = false) => {
    const key = `wa:inbox:${salesFilter}`;
    if (!silent) {
      const cached = getCached<{
        contacts: WaContact[];
        devices: WaDevice[];
        sales: { id: string; name: string; regional_id: number }[];
      }>(key);
      if (cached) {
        setContacts(cached.contacts || []);
        setDevices(cached.devices || []);
        setSalesList(cached.sales || []);
        setLoading(false);
      } else {
        setLoading(true);
      }
    }
    try {
      const res = await fetch(`/api/whatsapp/inbox?salesId=${encodeURIComponent(salesFilter)}`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (res.ok) {
        setCached(key, json);
        setContacts(json.contacts || []);
        setDevices(json.devices || []);
        setSalesList(json.sales || []);
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, [salesFilter]);

  useEffect(() => {
    loadInbox(false);
  }, [loadInbox]);

  useEffect(() => {
    loadMessages(selectedId);
  }, [selectedId, loadMessages]);

  // Supabase Realtime subscription + fallback polling 12 detik (pause saat tab hidden)
  useEffect(() => {
    const supabase = createClient();
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;

    const triggerRefresh = () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        if (typeof document !== "undefined" && document.hidden) return;
        void loadInbox(true);
        if (selectedIdRef.current) {
          void loadMessages(selectedIdRef.current);
        }
      }, 400);
    };

    const channel = supabase
      .channel(`wa-inbox-live-${salesFilter}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "whatsapp_contacts" },
        triggerRefresh
      )
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "whatsapp_messages" },
        triggerRefresh
      )
      .subscribe();

    const intervalId = setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      void loadInbox(true);
      if (selectedIdRef.current) {
        void loadMessages(selectedIdRef.current);
      }
    }, 12_000);

    const handleVisibilityChange = () => {
      if (typeof document !== "undefined" && !document.hidden) {
        void loadInbox(true);
        if (selectedIdRef.current) {
          void loadMessages(selectedIdRef.current);
        }
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      clearInterval(intervalId);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      void supabase.removeChannel(channel);
    };
  }, [salesFilter, loadInbox, loadMessages]);

  const filtered = contacts.filter((c) => {
    if (pill === "Belum Dibalas" && !c.needs_reply) return false;
    if (pill === "Hot" && (c.lead_status !== "Hot" || c.non_lead_tag)) return false;
    if (pill === "Warm" && (c.lead_status !== "Warm" || c.non_lead_tag)) return false;
    if (pill === "Cold" && (c.lead_status !== "Cold" || c.non_lead_tag)) return false;
    if (pill === "Bukan Leads" && !c.non_lead_tag && c.lead_status !== "Non-Prospek") return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      return `${c.contact_name} ${c.phone_number} ${c.custom_label || ""} ${c.last_message || ""}`
        .toLowerCase()
        .includes(q);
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

  const realLeads = contacts.filter((c) => !c.non_lead_tag && c.lead_status !== "Non-Prospek");
  const matchedPipeline = realLeads.filter((c) => c.in_pipeline).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#0F1C2E] flex items-center gap-2">
            <MessageSquare className="w-6 h-6 text-emerald-600" /> WhatsApp Sales - Inbox Live Chat
          </h1>
          <p className="text-sm text-slate-600">
            Hubungkan WA HP Sales dengan Scan QR / Kode Pairing langsung di aplikasi &amp; pantau sinkronisasi Pipeline Sales.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              void loadInbox(false);
              if (selectedId) void loadMessages(selectedId);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </button>
          <button
            type="button"
            onClick={() => setShowDeviceManager((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0F1C2E] text-white text-xs font-semibold hover:bg-[#1a2d47] cursor-pointer"
          >
            <Settings className="w-3.5 h-3.5" />{" "}
            {showDeviceManager ? "Sembunyikan" : "Kelola"} Perangkat WA ({devices.length})
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <div className="text-xs text-slate-600">Total Lead WA Masuk</div>
          <div className="text-xl font-extrabold text-[#0F1C2E] mt-0.5">{realLeads.length} Kontak</div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <div className="text-xs text-slate-600">Sudah Tercatat di Pipeline Sales</div>
          <div className="text-xl font-extrabold text-emerald-600 mt-0.5">
            {matchedPipeline} / {realLeads.length}
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <div className="text-xs text-slate-600">Belum Dibalas Sales</div>
          <div className="text-xl font-extrabold text-amber-600 mt-0.5">
            {contacts.filter((c) => c.needs_reply && !c.non_lead_tag).length} Chat
          </div>
        </div>
      </div>

      {showDeviceManager && (
        <WaDeviceManagerPanel salesList={salesList} onDevicesChanged={() => loadInbox(true)} />
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 p-4 flex flex-col gap-3 max-h-[74vh]">
          <div className="flex items-center justify-between">
            <h2 className="font-extrabold text-xs tracking-wide text-[#0F1C2E] uppercase">
              INBOX LIVE CHAT WA
            </h2>
            <span className="px-2.5 py-0.5 rounded-full bg-sky-100 text-sky-800 text-[11px] font-bold">
              {filtered.length} Kontak
            </span>
          </div>
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama, nomor WA, atau label..."
            className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
          />
          <div className="flex flex-wrap gap-1.5">
            {PILLS.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setPill(p)}
                className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                  pill === p
                    ? "bg-[#0F1C2E] text-white border-[#0F1C2E]"
                    : "bg-white text-slate-600 hover:bg-slate-50"
                }`}
              >
                {p}
              </button>
            ))}
          </div>
          <select
            value={salesFilter}
            onChange={(e) => setSalesFilter(e.target.value)}
            className="w-full px-3 py-1.5 rounded-xl border border-slate-300 text-xs bg-white"
          >
            <option value="ALL">Semua WA Sales</option>
            {salesList.map((s) => (
              <option key={s.id} value={s.id}>
                WA: {s.name}
              </option>
            ))}
          </select>

          <div className="flex-1 overflow-y-auto space-y-2 pr-1">
            {loading ? (
              <div className="text-center py-8 text-xs text-slate-500">Memuat inbox WA...</div>
            ) : filtered.length === 0 ? (
              <div className="text-center py-8 text-xs text-slate-500">
                Belum ada chat masuk dari perangkat WA Sales.
              </div>
            ) : (
              filtered.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setSelectedId(c.id)}
                  className={`w-full text-left p-3 rounded-xl border transition-all cursor-pointer ${
                    selected?.id === c.id
                      ? "bg-sky-50 border-[#00A8E8]"
                      : "bg-white hover:bg-slate-50"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-bold text-xs text-[#0F1C2E] truncate">
                        {c.contact_name}
                      </div>
                      <div className="text-[11px] text-slate-500">{c.phone_number}</div>
                    </div>
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-700">
                      {c.non_lead_tag || c.lead_status}
                    </span>
                  </div>
                  <div className="text-xs text-slate-600 truncate mt-1">{c.last_message || "-"}</div>
                  <div className="flex items-center justify-between mt-2 pt-1.5 border-t text-[10px]">
                    <span className="font-semibold text-sky-700">WA: {c.sales?.name || "-"}</span>
                    <span
                      className={
                        c.needs_reply
                          ? "text-amber-700 font-semibold"
                          : "text-emerald-600 font-semibold"
                      }
                    >
                      {c.needs_reply ? "Perlu Balas" : "Terbalas"}
                    </span>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>

        <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200 p-5 flex flex-col gap-4 max-h-[74vh]">
          {!selected ? (
            <div className="flex-1 flex items-center justify-center text-sm text-slate-500 py-16">
              Pilih kontak di sebelah kiri untuk membaca isi chat WA Sales.
            </div>
          ) : (
            <>
              <div className="border-b pb-3 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-extrabold text-base text-[#0F1C2E]">
                      {selected.contact_name}
                    </h3>
                    <span className="px-2 py-0.5 rounded bg-slate-100 text-xs font-mono text-slate-700">
                      {selected.phone_number}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-sky-100 text-sky-800 text-[11px] font-bold">
                      SALES: {selected.sales?.name || "-"}
                    </span>
                    {selected.in_pipeline && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-100 text-emerald-700 text-[11px] font-bold">
                        <CheckCircle2 className="w-3 h-3" /> Masuk Pipeline
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {LEAD_STATUSES.map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() =>
                        updateContact(selected.id, {
                          lead_status: st,
                          non_lead_tag: st === "Non-Prospek" ? selected.non_lead_tag : null,
                        })
                      }
                      className={`px-2.5 py-1 rounded-lg border text-xs font-semibold cursor-pointer ${
                        selected.lead_status === st && !selected.non_lead_tag
                          ? "bg-rose-600 text-white border-rose-600"
                          : "bg-white text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <span className="text-slate-600 font-semibold">
                    Bukan Leads? Tandai Nomor Ini:
                  </span>
                  {NON_LEAD_TAGS.map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      onClick={() =>
                        updateContact(selected.id, {
                          non_lead_tag: selected.non_lead_tag === tag ? null : tag,
                          lead_status: selected.non_lead_tag === tag ? "Cold" : "Non-Prospek",
                        })
                      }
                      className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                        selected.non_lead_tag === tag
                          ? "bg-slate-800 text-white border-slate-800"
                          : "bg-slate-50 text-slate-600 hover:bg-slate-100"
                      }`}
                    >
                      {tag}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex-1 overflow-y-auto space-y-2.5 pr-1">
                {messages.length === 0 ? (
                  <div className="text-center py-8 text-xs text-slate-500">
                    Belum ada riwayat pesan untuk kontak ini.
                  </div>
                ) : (
                  messages.map((m) => (
                    <div
                      key={m.id}
                      className={`flex ${
                        m.direction === "OUTBOUND" ? "justify-end" : "justify-start"
                      }`}
                    >
                      <div
                        className={`max-w-[78%] rounded-2xl px-3.5 py-2.5 text-xs border ${
                          m.direction === "OUTBOUND"
                            ? "bg-emerald-50 border-emerald-200 text-slate-800"
                            : "bg-slate-50 border-slate-200 text-slate-800"
                        }`}
                      >
                        <div className="text-[10px] font-bold text-slate-500 mb-0.5">
                          {m.sender_name ||
                            (m.direction === "OUTBOUND" ? "Sales" : selected.contact_name)}
                        </div>
                        <div className="whitespace-pre-wrap leading-relaxed">{m.body}</div>
                        <div className="text-[10px] text-slate-400 mt-1 text-right">
                          {new Date(m.sent_at).toLocaleString("id-ID")}
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
