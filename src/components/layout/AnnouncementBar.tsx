"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, Info, ShieldAlert, X } from "lucide-react";
import type { UserRole } from "@/types/database";

interface ActiveAnnouncement {
  id: string;
  title: string;
  content: string;
  category: "INFO" | "WARNING" | "URGENT";
}

const BAR_ROLES: UserRole[] = ["SALES", "MARKETING", "MANAGER_SALES", "MANAGER_MARKETING"];

export function AnnouncementBar({ role }: { role: UserRole }) {
  const [activeItem, setActiveItem] = useState<ActiveAnnouncement | null>(null);

  useEffect(() => {
    if (!BAR_ROLES.includes(role)) return;
    let alive = true;

    async function loadActive() {
      try {
        const res = await fetch("/api/announcements?activeOnly=true", { cache: "no-store" });
        if (!res.ok) return;
        const json = await res.json();
        const list = (json.data || []) as ActiveAnnouncement[];
        const nextVisible = list.find((item) => {
          try {
            return sessionStorage.getItem(`dismissed_announcement_${item.id}`) !== "1";
          } catch {
            return true;
          }
        });
        if (alive) setActiveItem(nextVisible || null);
      } catch {
        // Abaikan jika gagal memuat
      }
    }

    loadActive();
    return () => {
      alive = false;
    };
  }, [role]);

  if (!activeItem) return null;

  const isUrgent = activeItem.category === "URGENT";
  const isWarning = activeItem.category === "WARNING";

  const barStyle = isUrgent
    ? "bg-rose-50 border-rose-200 text-rose-950"
    : isWarning
      ? "bg-amber-50 border-amber-200 text-amber-950"
      : "bg-sky-50 border-sky-200 text-sky-950";

  const badgeStyle = isUrgent
    ? "bg-rose-600 text-white"
    : isWarning
      ? "bg-amber-600 text-white"
      : "bg-sky-600 text-white";

  const badgeLabel = isUrgent ? "Darurat" : isWarning ? "Peringatan" : "Info";
  const Icon = isUrgent ? ShieldAlert : isWarning ? AlertTriangle : Info;

  function handleDismiss() {
    if (!activeItem) return;
    try {
      sessionStorage.setItem(`dismissed_announcement_${activeItem.id}`, "1");
    } catch {
      // Ignore storage errors
    }
    setActiveItem(null);
  }

  return (
    <div className={`border-b px-4 lg:px-6 py-2 ${barStyle}`}>
      <div className="flex items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${badgeStyle}`}>
            <Icon className="w-3 h-3" aria-hidden="true" />
            <span>{badgeLabel}</span>
          </span>
          <span className="font-bold truncate shrink-0 max-w-[45%] sm:max-w-none">{activeItem.title}</span>
          <span className="hidden md:inline text-slate-600 truncate">{activeItem.content}</span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Link
            href="/pengumuman"
            className="font-semibold underline underline-offset-2 hover:opacity-80 whitespace-nowrap"
          >
            Lihat Detail
          </Link>
          <button
            type="button"
            onClick={handleDismiss}
            aria-label="Sembunyikan pengumuman sementara"
            className="p-1 rounded-lg hover:bg-black/5 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}
