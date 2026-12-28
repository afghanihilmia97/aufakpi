"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { getCached, setCached } from "@/lib/client-cache";
import { createClient } from "@/lib/supabase/client";
import {
  MessageSquare,
  Settings,
  CheckCircle2,
  RefreshCw,
  Trash2,
  History,
  RotateCcw,
  X,
  Search,
  AlertTriangle,
  Loader2,
} from "lucide-react";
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
  is_deleted?: boolean;
  deleted_at?: string | null;
  deleted_by_name?: string | null;
  deleted_by_role?: string | null;
  delete_reason?: string | null;
  sales?: { id: string; name: string; regional_id: number } | null;
}

interface WaMessage {
  id: string;
  direction: "INBOUND" | "OUTBOUND";
  sender_name?: string | null;
  body: string;
  sent_at: string;
  is_deleted?: boolean;
  deleted_at?: string | null;
  deleted_by_id?: string | null;
  deleted_by_name?: string | null;
  deleted_by_role?: string | null;
  deleted_source?: string | null;
  delete_reason?: string | null;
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

interface WaDeleteLogItem {
  id: string;
  delete_scope: "MESSAGE" | "CONTACT";
  message_id: string | null;
  contact_id: string | null;
  device_name: string | null;
  device_phone: string | null;
  contact_name: string | null;
  contact_phone: string | null;
  original_sender: string | null;
  original_message: string | null;
  original_sent_at: string | null;
  deleted_by_id: string | null;
  deleted_by_name: string;
  deleted_by_role: string;
  deleted_source: string;
  delete_reason: string | null;
  deleted_at: string;
  is_still_deleted: boolean;
}

const PILLS = ["Semua", "Belum Dibalas", "Hot", "Warm", "Cold", "Bukan Leads"];
const LEAD_STATUSES = ["Cold", "Warm", "Hot", "Closing", "Non-Prospek"];
const NON_LEAD_TAGS = ["Rekan Kerja", "Keluarga", "Teman / Pribadi"];

function formatDateTimeId(iso?: string | null): string {
  if (!iso) return "-";
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function WhatsAppSalesPage() {
  const [activeTab, setActiveTab] = useState<"inbox" | "delete_logs">("inbox");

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

  // RBAC & Audit Logs state
  const [canViewDeleteLogs, setCanViewDeleteLogs] = useState(false);
  const [canRestoreDeleted, setCanRestoreDeleted] = useState(false);
  const [deleteLogsCount, setDeleteLogsCount] = useState(0);

  // Delete Logs tab state
  const [deleteLogs, setDeleteLogs] = useState<WaDeleteLogItem[]>([]);
  const [logDeviceOptions, setLogDeviceOptions] = useState<string[]>([]);
  const [logDeviceFilter, setLogDeviceFilter] = useState("ALL");
  const [logFromDate, setLogFromDate] = useState("");
  const [logToDate, setLogToDate] = useState("");
  const [logSearch, setLogSearch] = useState("");
  const [loadingLogs, setLoadingLogs] = useState(false);
  const [restoringId, setRestoringId] = useState<string | null>(null);

  // Soft-Delete Confirmation Modal state
  const [deleteTarget, setDeleteTarget] = useState<{
    scope: "MESSAGE" | "CONTACT";
    id: string;
    preview: string;
  } | null>(null);
  const [deleteReason, setDeleteReason] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [toastMsg, setToastMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);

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

  const loadInbox = useCallback(
    async (silent = false) => {
      const key = `wa:inbox:${salesFilter}`;
      if (!silent) {
        const cached = getCached<{
          contacts: WaContact[];
          devices: WaDevice[];
          sales: { id: string; name: string; regional_id: number }[];
          canViewDeleteLogs?: boolean;
          canRestoreDeleted?: boolean;
          deleteLogsCount?: number;
        }>(key);
        if (cached) {
          setContacts(cached.contacts || []);
          setDevices(cached.devices || []);
          setSalesList(cached.sales || []);
          if (typeof cached.canViewDeleteLogs === "boolean") {
            setCanViewDeleteLogs(cached.canViewDeleteLogs);
          }
          if (typeof cached.canRestoreDeleted === "boolean") {
            setCanRestoreDeleted(cached.canRestoreDeleted);
          }
          if (typeof cached.deleteLogsCount === "number") {
            setDeleteLogsCount(cached.deleteLogsCount);
          }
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
          setCanViewDeleteLogs(Boolean(json.canViewDeleteLogs));
          setCanRestoreDeleted(Boolean(json.canRestoreDeleted));
          setDeleteLogsCount(Number(json.deleteLogsCount || 0));
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [salesFilter]
  );

  const loadDeleteLogs = useCallback(async () => {
    if (!canViewDeleteLogs) return;
    setLoadingLogs(true);
    try {
      const qs = new URLSearchParams();
      if (logDeviceFilter !== "ALL") qs.set("device", logDeviceFilter);
      if (logFromDate) qs.set("from", logFromDate);
      if (logToDate) qs.set("to", logToDate);
      if (logSearch.trim()) qs.set("q", logSearch.trim());

      const res = await fetch(`/api/whatsapp/delete-logs?${qs.toString()}`, {
        cache: "no-store",
      });
      if (!res.ok) return;
      const json = await res.json();
      setDeleteLogs(json.logs || []);
      setLogDeviceOptions(json.devices || []);
    } finally {
      setLoadingLogs(false);
    }
  }, [canViewDeleteLogs, logDeviceFilter, logFromDate, logToDate, logSearch]);

  useEffect(() => {
    loadInbox(false);
  }, [loadInbox]);

  useEffect(() => {
    loadMessages(selectedId);
  }, [selectedId, loadMessages]);

  useEffect(() => {
    if (activeTab === "delete_logs" && canViewDeleteLogs) {
      loadDeleteLogs();
    }
  }, [activeTab, canViewDeleteLogs, loadDeleteLogs]);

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
        { event: "*", schema: "public", table: "whatsapp_messages" },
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

  async function handleConfirmSoftDelete(e: React.FormEvent) {
    e.preventDefault();
    if (!deleteTarget) return;
    setDeleting(true);
    setToastMsg(null);
    try {
      const res = await fetch("/api/whatsapp/inbox", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scope: deleteTarget.scope,
          messageId: deleteTarget.scope === "MESSAGE" ? deleteTarget.id : undefined,
          contactId: deleteTarget.scope === "CONTACT" ? deleteTarget.id : undefined,
          reason: deleteReason.trim() || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setToastMsg({ type: "error", text: json.error || "Gagal menghapus chat." });
      } else {
        setToastMsg({
          type: "success",
          text:
            deleteTarget.scope === "CONTACT"
              ? "Percakapan berhasil dihapus (soft-delete) dan tercatat di audit log."
              : "Pesan berhasil dihapus (soft-delete) dan tercatat di audit log.",
        });
        setDeleteTarget(null);
        setDeleteReason("");
        await loadInbox(true);
        if (selectedIdRef.current) await loadMessages(selectedIdRef.current);
        if (activeTab === "delete_logs") await loadDeleteLogs();
      }
    } catch {
      setToastMsg({ type: "error", text: "Gangguan jaringan saat menghapus chat." });
    } finally {
      setDeleting(false);
    }
  }

  async function handleRestore(params: {
    scope: "MESSAGE" | "CONTACT";
    messageId?: string | null;
    contactId?: string | null;
    keyId: string;
  }) {
    setRestoringId(params.keyId);
    setToastMsg(null);
    try {
      const res = await fetch("/api/whatsapp/delete-logs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scope: params.scope,
          messageId: params.messageId,
          contactId: params.contactId,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setToastMsg({ type: "error", text: json.error || "Gagal memulihkan chat." });
      } else {
        setToastMsg({ type: "success", text: "Chat berhasil dipulihkan kembali." });
        await loadInbox(true);
        if (selectedIdRef.current) await loadMessages(selectedIdRef.current);
        if (activeTab === "delete_logs") await loadDeleteLogs();
      }
    } finally {
      setRestoringId(null);
    }
  }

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
    if (res.ok) loadInbox(true);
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
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              void loadInbox(false);
              if (selectedId) void loadMessages(selectedId);
              if (activeTab === "delete_logs" && canViewDeleteLogs) void loadDeleteLogs();
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </button>
          {canViewDeleteLogs && (
            <button
              type="button"
              onClick={() => setShowDeviceManager((prev) => !prev)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0F1C2E] text-white text-xs font-semibold hover:bg-[#1a2d47] cursor-pointer"
            >
              <Settings className="w-3.5 h-3.5" />{" "}
              {showDeviceManager ? "Sembunyikan" : "Kelola"} Perangkat WA ({devices.length})
            </button>
          )}
        </div>
      </div>

      {toastMsg && (
        <div
          className={`rounded-xl px-4 py-2.5 text-xs font-semibold flex items-center justify-between border ${
            toastMsg.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-rose-50 border-rose-200 text-rose-800"
          }`}
        >
          <span>{toastMsg.text}</span>
          <button
            type="button"
            onClick={() => setToastMsg(null)}
            className="p-0.5 hover:opacity-70 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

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

      {canViewDeleteLogs && showDeviceManager && (
        <WaDeviceManagerPanel salesList={salesList} onDevicesChanged={() => loadInbox(true)} />
      )}

      {/* Tab Switcher: Inbox Live Chat vs Riwayat Chat Dihapus (khusus 4 role pengawas) */}
      {canViewDeleteLogs && (
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-2">
          <button
            type="button"
            onClick={() => setActiveTab("inbox")}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
              activeTab === "inbox"
                ? "bg-[#0F1C2E] text-white shadow-xs"
                : "bg-white border border-slate-200 text-slate-600 hover:text-[#0F1C2E]"
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5" />
            Inbox Live Chat
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("delete_logs")}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
              activeTab === "delete_logs"
                ? "bg-[#0F1C2E] text-white shadow-xs"
                : "bg-white border border-slate-200 text-slate-600 hover:text-[#0F1C2E]"
            }`}
          >
            <History className="w-3.5 h-3.5 text-[#00A8E8]" />
            Riwayat Chat Dihapus
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                deleteLogsCount > 0
                  ? "bg-rose-500 text-white"
                  : activeTab === "delete_logs"
                    ? "bg-white/20 text-white"
                    : "bg-slate-200 text-slate-700"
              }`}
            >
              {deleteLogsCount}
            </span>
          </button>
        </div>
      )}

      {activeTab === "delete_logs" && canViewDeleteLogs ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-[#0F1C2E] flex items-center gap-2">
                <History className="w-4 h-4 text-[#00A8E8]" />
                Audit Log Riwayat Chat WA Dihapus
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Seluruh pesan dan percakapan yang dihapus tersimpan aman (soft-delete) untuk pengawasan Admin, Manager Sales, Manager Marketing, dan Marketing.
              </p>
            </div>
            <button
              type="button"
              onClick={() => loadDeleteLogs()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Muat Ulang
            </button>
          </div>

          {/* Filter Bar */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 bg-[#F5F7FA] p-3.5 rounded-xl border border-slate-200/80">
            <div>
              <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">
                WA Sales / Device
              </label>
              <select
                value={logDeviceFilter}
                onChange={(e) => setLogDeviceFilter(e.target.value)}
                className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs text-[#0F1C2E]"
              >
                <option value="ALL">Semua WA Sales / Device</option>
                {logDeviceOptions.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">
                Dari Tanggal
              </label>
              <input
                type="date"
                value={logFromDate}
                onChange={(e) => setLogFromDate(e.target.value)}
                className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs text-[#0F1C2E]"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">
                Sampai Tanggal
              </label>
              <input
                type="date"
                value={logToDate}
                onChange={(e) => setLogToDate(e.target.value)}
                className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs text-[#0F1C2E]"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">
                Cari Isi Pesan / Kontak / Alasan
              </label>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={logSearch}
                  onChange={(e) => setLogSearch(e.target.value)}
                  placeholder="Kata kunci..."
                  className="w-full h-9 pl-8 pr-2.5 rounded-lg border border-slate-300 bg-white text-xs text-[#0F1C2E]"
                />
              </div>
            </div>
          </div>

          {/* Audit Table */}
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full text-xs text-left">
              <thead className="bg-[#0F1C2E] text-white text-[11px] uppercase tracking-wider">
                <tr>
                  <th className="px-3.5 py-3 whitespace-nowrap">Waktu Dihapus</th>
                  <th className="px-3.5 py-3">Dihapus Oleh</th>
                  <th className="px-3.5 py-3">WA Sales / Device</th>
                  <th className="px-3.5 py-3">Kontak Pelanggan</th>
                  <th className="px-3.5 py-3 min-w-[240px]">Isi Pesan Asli yang Dihapus</th>
                  <th className="px-3.5 py-3 text-center">Sumber</th>
                  <th className="px-3.5 py-3">Alasan</th>
                  {canRestoreDeleted && <th className="px-3.5 py-3 text-center">Aksi</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loadingLogs ? (
                  <tr>
                    <td colSpan={canRestoreDeleted ? 8 : 7} className="px-4 py-10 text-center text-slate-400">
                      <Loader2 className="w-4 h-4 animate-spin inline-block mr-2" />
                      Memuat riwayat chat dihapus...
                    </td>
                  </tr>
                ) : deleteLogs.length === 0 ? (
                  <tr>
                    <td colSpan={canRestoreDeleted ? 8 : 7} className="px-4 py-10 text-center text-slate-400">
                      Belum ada riwayat penghapusan chat WA.
                    </td>
                  </tr>
                ) : (
                  deleteLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50/70 align-top">
                      <td className="px-3.5 py-3 whitespace-nowrap text-slate-700 font-medium">
                        {formatDateTimeId(log.deleted_at)}
                        <span className="block text-[10px] text-slate-400">
                          {log.delete_scope === "CONTACT" ? "Seluruh Percakapan" : "Pesan Tunggal"}
                        </span>
                      </td>
                      <td className="px-3.5 py-3">
                        <p className="font-semibold text-[#0F1C2E]">{log.deleted_by_name}</p>
                        <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-bold">
                          {log.deleted_by_role}
                        </span>
                      </td>
                      <td className="px-3.5 py-3">
                        <p className="font-semibold text-[#0F1C2E]">{log.device_name || "-"}</p>
                        {log.device_phone && (
                          <p className="text-[11px] font-mono text-slate-500">{log.device_phone}</p>
                        )}
                      </td>
                      <td className="px-3.5 py-3">
                        <p className="font-semibold text-[#0F1C2E]">{log.contact_name || "-"}</p>
                        {log.contact_phone && (
                          <p className="text-[11px] font-mono text-slate-500">{log.contact_phone}</p>
                        )}
                      </td>
                      <td className="px-3.5 py-3">
                        <div className="rounded-lg bg-rose-50/70 border border-dashed border-rose-200 px-2.5 py-1.5 text-slate-800 whitespace-pre-wrap leading-relaxed">
                          {log.original_message || "-"}
                        </div>
                        {log.original_sent_at && (
                          <p className="text-[10px] text-slate-400 mt-1">
                            Dikirim: {formatDateTimeId(log.original_sent_at)}
                          </p>
                        )}
                      </td>
                      <td className="px-3.5 py-3 text-center whitespace-nowrap">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                            log.deleted_source === "WHATSAPP_HP"
                              ? "bg-amber-100 text-amber-800 border-amber-200"
                              : "bg-sky-100 text-sky-800 border-sky-200"
                          }`}
                        >
                          {log.deleted_source === "WHATSAPP_HP" ? "WhatsApp HP" : "Web App"}
                        </span>
                      </td>
                      <td className="px-3.5 py-3 text-slate-600 max-w-[180px]">
                        {log.delete_reason || "-"}
                      </td>
                      {canRestoreDeleted && (
                        <td className="px-3.5 py-3 text-center whitespace-nowrap">
                          {log.is_still_deleted ? (
                            <button
                              type="button"
                              disabled={restoringId === log.id}
                              onClick={() =>
                                handleRestore({
                                  scope: log.delete_scope,
                                  messageId: log.message_id,
                                  contactId: log.contact_id,
                                  keyId: log.id,
                                })
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-600 hover:text-white text-emerald-700 border border-emerald-200 text-[11px] font-semibold transition-colors cursor-pointer disabled:opacity-50"
                            >
                              {restoringId === log.id ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <RotateCcw className="w-3 h-3" />
                              )}
                              Pulihkan
                            </button>
                          ) : (
                            <span className="inline-flex px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-semibold">
                              Aktif / Dipulihkan
                            </span>
                          )}
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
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
            {salesList.length > 1 && (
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
            )}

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
                      c.is_deleted
                        ? selected?.id === c.id
                          ? "bg-rose-50 border-dashed border-rose-400"
                          : "bg-rose-50/40 border-dashed border-rose-200 hover:bg-rose-50/70"
                        : selected?.id === c.id
                          ? "bg-sky-50 border-[#00A8E8]"
                          : "bg-white hover:bg-slate-50"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-bold text-xs text-[#0F1C2E] truncate flex items-center gap-1.5">
                          <span className="truncate">{c.contact_name}</span>
                          {c.is_deleted && (
                            <span className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 text-[9px] font-bold shrink-0">
                              Dihapus
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500">{c.phone_number}</div>
                      </div>
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-700 shrink-0">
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

                    <div className="flex items-center gap-2">
                      {selected.is_deleted ? (
                        canRestoreDeleted && (
                          <button
                            type="button"
                            disabled={restoringId === selected.id}
                            onClick={() =>
                              handleRestore({
                                scope: "CONTACT",
                                contactId: selected.id,
                                keyId: selected.id,
                              })
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-600 hover:text-white text-emerald-700 border border-emerald-200 text-xs font-semibold cursor-pointer"
                          >
                            <RotateCcw className="w-3.5 h-3.5" /> Pulihkan Percakapan
                          </button>
                        )
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setDeleteReason("");
                            setDeleteTarget({
                              scope: "CONTACT",
                              id: selected.id,
                              preview: `${selected.contact_name} (${selected.phone_number})`,
                            });
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-200 bg-rose-50/60 hover:bg-rose-600 hover:text-white text-rose-700 text-xs font-semibold transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" /> Hapus Percakapan
                        </button>
                      )}
                    </div>
                  </div>

                  {selected.is_deleted && (
                    <div className="rounded-lg bg-rose-50 border border-dashed border-rose-300 px-3 py-1.5 text-[11px] text-rose-800 font-medium">
                      Percakapan ini dihapus oleh{" "}
                      <strong>{selected.deleted_by_name || "User"}</strong> ({selected.deleted_by_role || "-"}) pada{" "}
                      {formatDateTimeId(selected.deleted_at)}
                      {selected.delete_reason ? ` | Alasan: ${selected.delete_reason}` : ""}
                    </div>
                  )}

                  {canViewDeleteLogs && (
                    <>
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
                    </>
                  )}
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
                          className={`group relative max-w-[78%] rounded-2xl px-3.5 py-2.5 text-xs border ${
                            m.is_deleted
                              ? "bg-rose-50/70 border-dashed border-rose-300 text-slate-700"
                              : m.direction === "OUTBOUND"
                                ? "bg-emerald-50 border-emerald-200 text-slate-800"
                                : "bg-slate-50 border-slate-200 text-slate-800"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-3 mb-0.5">
                            <span className="text-[10px] font-bold text-slate-500">
                              {m.sender_name ||
                                (m.direction === "OUTBOUND" ? "Sales" : selected.contact_name)}
                            </span>
                            {!m.is_deleted && (
                              <button
                                type="button"
                                title="Hapus pesan ini"
                                onClick={() => {
                                  setDeleteReason("");
                                  setDeleteTarget({
                                    scope: "MESSAGE",
                                    id: m.id,
                                    preview: m.body.slice(0, 120),
                                  });
                                }}
                                className="opacity-60 group-hover:opacity-100 p-1 rounded hover:bg-rose-100 text-slate-400 hover:text-rose-600 transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            )}
                          </div>

                          <div
                            className={`whitespace-pre-wrap leading-relaxed ${
                              m.is_deleted ? "line-through text-slate-500" : ""
                            }`}
                          >
                            {m.body}
                          </div>

                          {m.is_deleted && (
                            <div className="mt-1.5 pt-1.5 border-t border-dashed border-rose-200 flex flex-wrap items-center justify-between gap-2 text-[10px] text-rose-700 font-semibold">
                              <span>
                                Dihapus oleh {m.deleted_by_name || "User"} •{" "}
                                {formatDateTimeId(m.deleted_at)}
                                {m.delete_reason ? ` (${m.delete_reason})` : ""}
                              </span>
                              {canRestoreDeleted && (
                                <button
                                  type="button"
                                  disabled={restoringId === m.id}
                                  onClick={() =>
                                    handleRestore({
                                      scope: "MESSAGE",
                                      messageId: m.id,
                                      keyId: m.id,
                                    })
                                  }
                                  className="inline-flex items-center gap-0.5 text-emerald-700 hover:underline cursor-pointer"
                                >
                                  <RotateCcw className="w-2.5 h-2.5" /> Pulihkan
                                </button>
                              )}
                            </div>
                          )}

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
      )}

      {/* Modal Konfirmasi Soft-Delete */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => !deleting && setDeleteTarget(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-[#0F1C2E] text-white px-5 py-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-400" />
                <h3 className="text-sm font-bold">
                  {deleteTarget.scope === "CONTACT"
                    ? "Hapus Percakapan WA"
                    : "Hapus Pesan WA"}
                </h3>
              </div>
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="p-1 rounded-lg hover:bg-white/10 text-slate-300 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmSoftDelete} className="p-5 space-y-4">
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs text-slate-700">
                <p className="text-[10px] font-bold text-slate-500 uppercase mb-1">
                  {deleteTarget.scope === "CONTACT" ? "Percakapan:" : "Isi Pesan:"}
                </p>
                <p className="line-clamp-3 whitespace-pre-wrap">{deleteTarget.preview}</p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Alasan Penghapusan (Opsional)
                </label>
                <input
                  type="text"
                  value={deleteReason}
                  onChange={(e) => setDeleteReason(e.target.value)}
                  placeholder="Contoh: Salah kirim, spam, duplikat..."
                  maxLength={300}
                  className="w-full h-9 px-3 rounded-xl border border-slate-300 text-xs text-[#0F1C2E] focus:outline-none focus:ring-2 focus:ring-[#00A8E8]"
                />
                <p className="text-[10px] text-slate-500 mt-1">
                  Penghapusan bersifat soft-delete dan otomatis tercatat pada audit log pengawasan.
                </p>
              </div>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => setDeleteTarget(null)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={deleting}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                >
                  {deleting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Ya, Hapus
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
