"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Bell, CheckCheck, ExternalLink, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

interface NotificationItem {
  id: string;
  user_id: string;
  type: string;
  title: string;
  message: string;
  reference_id?: string | null;
  link_url?: string | null;
  is_read: boolean;
  created_at: string;
}

function formatTimeAgo(iso: string): string {
  const ts = new Date(iso).getTime();
  if (Number.isNaN(ts)) return "";
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return "Baru saja";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} mnt lalu`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} jam lalu`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay} hari lalu`;
}

export function NotificationBell({ userId }: { userId: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [toast, setToast] = useState<NotificationItem | null>(null);
  const [browserPerm, setBrowserPerm] = useState<NotificationPermission | "unsupported">("unsupported");
  const containerRef = useRef<HTMLDivElement>(null);
  const seenIdsRef = useRef<Set<string>>(new Set());
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToastAndBrowserAlert = useCallback((notif: NotificationItem) => {
    setToast(notif);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 8000);

    if (typeof window !== "undefined" && "Notification" in window && Notification.permission === "granted") {
      try {
        const n = new Notification(notif.title, {
          body: notif.message,
          icon: "/logo-aufa.png",
        });
        n.onclick = () => {
          window.focus();
          router.push(notif.link_url || "/teknisi/service-call");
          n.close();
        };
      } catch {
        // Ignore browser notification errors
      }
    }
  }, [router]);

  const fetchNotifications = useCallback(async (isInitial = false) => {
    try {
      const res = await fetch("/api/notifications", { cache: "no-store" });
      if (!res.ok) return;
      const json = await res.json();
      const list = (json.data || []) as NotificationItem[];
      setItems(list);
      setUnreadCount(Number(json.unreadCount || 0));

      if (isInitial) {
        for (const item of list) seenIdsRef.current.add(item.id);
      } else {
        const newlyArrived = list.find((item) => !item.is_read && !seenIdsRef.current.has(item.id));
        for (const item of list) seenIdsRef.current.add(item.id);
        if (newlyArrived) {
          showToastAndBrowserAlert(newlyArrived);
        }
      }
    } catch {
      // Abaikan gangguan jaringan sementara
    }
  }, [showToastAndBrowserAlert]);

  useEffect(() => {
    if (typeof window !== "undefined" && "Notification" in window) {
      setBrowserPerm(Notification.permission);
    }
    fetchNotifications(true);

    // Fallback polling ringan setiap 120 detik (hanya saat tab aktif; real-time ditangani Supabase Realtime)
    const interval = setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState !== "visible") return;
      fetchNotifications(false);
    }, 120000);

    // Supabase Realtime listener khusus user login
    const supabase = createClient();
    const channel = supabase
      .channel(`user-notifications-${userId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "user_notifications",
          filter: `user_id=eq.${userId}`,
        },
        (payload) => {
          const incoming = payload.new as NotificationItem;
          if (!incoming?.id || seenIdsRef.current.has(incoming.id)) return;
          seenIdsRef.current.add(incoming.id);
          setItems((prev) => [incoming, ...prev].slice(0, 20));
          if (!incoming.is_read) {
            setUnreadCount((c) => c + 1);
          }
          showToastAndBrowserAlert(incoming);
        }
      )
      .subscribe();

    return () => {
      clearInterval(interval);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      supabase.removeChannel(channel);
    };
  }, [userId, fetchNotifications, showToastAndBrowserAlert]);

  // Tutup dropdown saat klik di luar
  useEffect(() => {
    if (!open) return;
    const onClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onClickOutside);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onClickOutside);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  async function handleOpenNotification(notif: NotificationItem) {
    setOpen(false);
    setToast(null);
    if (!notif.is_read) {
      setItems((prev) => prev.map((it) => (it.id === notif.id ? { ...it, is_read: true } : it)));
      setUnreadCount((c) => Math.max(0, c - 1));
      fetch("/api/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: notif.id }),
      }).catch(() => {});
    }
    router.push(notif.link_url || "/teknisi/service-call");
  }

  async function handleMarkAllRead() {
    setItems((prev) => prev.map((it) => ({ ...it, is_read: true })));
    setUnreadCount(0);
    await fetch("/api/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ markAllRead: true }),
    }).catch(() => {});
  }

  async function handleRequestBrowserNotif() {
    if (typeof window === "undefined" || !("Notification" in window)) return;
    const perm = await Notification.requestPermission();
    setBrowserPerm(perm);
  }

  return (
    <>
      <div ref={containerRef} className="relative">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-label="Pemberitahuan"
          aria-expanded={open}
          className="relative p-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 transition-colors cursor-pointer"
        >
          <Bell className="w-4 h-4" aria-hidden="true" />
          {unreadCount > 0 && (
            <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center leading-none shadow-sm">
              {unreadCount > 99 ? "99+" : unreadCount}
            </span>
          )}
        </button>

        {open && (
          <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white rounded-2xl border border-slate-200 shadow-2xl z-50 overflow-hidden">
            <div className="px-4 py-3 bg-[#0B1F3A] text-white flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Bell className="w-4 h-4 text-amber-400" aria-hidden="true" />
                <span className="text-xs font-bold">Pemberitahuan</span>
                {unreadCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-bold">
                    {unreadCount} baru
                  </span>
                )}
              </div>
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={handleMarkAllRead}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-300 hover:text-white cursor-pointer"
                >
                  <CheckCheck className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Tandai semua dibaca</span>
                </button>
              )}
            </div>

            {browserPerm === "default" && (
              <div className="px-4 py-2 bg-sky-50 border-b border-sky-100 flex items-center justify-between gap-2">
                <span className="text-[11px] text-sky-900">Aktifkan notifikasi browser untuk tiket baru?</span>
                <button
                  type="button"
                  onClick={handleRequestBrowserNotif}
                  className="px-2 py-1 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-[10px] font-semibold shrink-0 cursor-pointer"
                >
                  Aktifkan
                </button>
              </div>
            )}

            <div className="max-h-96 overflow-y-auto divide-y divide-slate-100">
              {items.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-400">
                  Belum ada pemberitahuan.
                </div>
              ) : (
                items.map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => handleOpenNotification(n)}
                    className={`w-full text-left px-4 py-3 hover:bg-slate-50 transition-colors flex items-start gap-2.5 cursor-pointer ${
                      !n.is_read ? "bg-sky-50/70" : "bg-white"
                    }`}
                  >
                    <span
                      className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${
                        !n.is_read ? "bg-sky-600" : "bg-slate-300"
                      }`}
                      aria-hidden="true"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className={`text-xs truncate ${!n.is_read ? "font-bold text-[#0B1F3A]" : "font-semibold text-slate-700"}`}>
                          {n.title}
                        </p>
                        <span className="text-[10px] text-slate-400 shrink-0">
                          {formatTimeAgo(n.created_at)}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-600 mt-0.5 line-clamp-2 leading-snug">
                        {n.message}
                      </p>
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        )}
      </div>

      {/* Toast Notification Real-Time di pojok layar */}
      {toast && (
        <div className="fixed bottom-4 right-4 z-50 w-80 sm:w-96 bg-[#0B1F3A] text-white rounded-2xl shadow-2xl border border-sky-400/40 p-4 space-y-2">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div className="p-1.5 rounded-lg bg-amber-400/20 text-amber-300 shrink-0">
                <Bell className="w-4 h-4" aria-hidden="true" />
              </div>
              <p className="text-xs font-bold truncate">{toast.title}</p>
            </div>
            <button
              type="button"
              onClick={() => setToast(null)}
              aria-label="Tutup toast"
              className="p-1 rounded-lg hover:bg-white/10 text-slate-300 cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
          <p className="text-[11px] text-slate-200 leading-snug">{toast.message}</p>
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => handleOpenNotification(toast)}
              className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-sky-500 hover:bg-sky-600 text-white text-[11px] font-semibold cursor-pointer"
            >
              <span>{toast.type === "ANNOUNCEMENT" ? "Lihat Pengumuman" : "Buka Service Call"}</span>
              <ExternalLink className="w-3 h-3" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
    </>
  );
}
