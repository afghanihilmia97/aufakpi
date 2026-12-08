"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Crown,
  CalendarDays,
  ClipboardCheck,
  FileClock,
  MessageSquare,
  Contact,
  FolderArchive,
  FileBarChart2,
  ListChecks,
  CheckCircle2,
  AlertCircle,
  X,
} from "lucide-react";
import { DashboardTab } from "@/components/owner-assistant/DashboardTab";
import { AgendaTab } from "@/components/owner-assistant/AgendaTab";
import { InstruksiTab } from "@/components/owner-assistant/InstruksiTab";
import { FollowupTab } from "@/components/owner-assistant/FollowupTab";
import { KomunikasiTab } from "@/components/owner-assistant/KomunikasiTab";
import { KontakTab } from "@/components/owner-assistant/KontakTab";
import { DokumenTab } from "@/components/owner-assistant/DokumenTab";
import { LaporanTab } from "@/components/owner-assistant/LaporanTab";
import { ChecklistTab } from "@/components/owner-assistant/ChecklistTab";

const TABS = [
  { key: "dashboard", label: "Dashboard", icon: Crown },
  { key: "agenda", label: "Agenda Owner", icon: CalendarDays },
  { key: "instruksi", label: "Instruksi Owner", icon: ClipboardCheck },
  { key: "followup", label: "Follow-up Tugas", icon: FileClock },
  { key: "komunikasi", label: "Komunikasi", icon: MessageSquare },
  { key: "kontak", label: "Kontak Penting", icon: Contact },
  { key: "dokumen", label: "Dokumen & Arsip", icon: FolderArchive },
  { key: "laporan", label: "Laporan", icon: FileBarChart2 },
  { key: "checklist", label: "Checklist Rutin", icon: ListChecks },
] as const;

type TabKey = (typeof TABS)[number]["key"];

function OwnerAssistantContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const tabParam = searchParams.get("tab") as TabKey | null;
  const activeTab: TabKey = TABS.some((t) => t.key === tabParam) ? (tabParam as TabKey) : "dashboard";

  const [toast, setToast] = useState<{ message: string; type: "success" | "error" } | null>(null);

  const notify = useCallback((message: string, type: "success" | "error" = "success") => {
    setToast({ message, type });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  const navigateTab = (key: string) => {
    if (key === "dashboard") {
      router.push("/owner-assistant");
    } else {
      router.push(`/owner-assistant?tab=${key}`);
    }
  };

  return (
    <div className="space-y-5">
      {/* Executive Header */}
      <div className="rounded-2xl bg-gradient-to-r from-[#1F4E78] via-[#183d5e] to-[#0B1F3A] text-white p-5 shadow-md">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
              <Crown className="w-6 h-6 text-amber-300" />
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-sky-200">
                PT Aufa Jaya Indonesia
              </p>
              <h1 className="text-xl font-bold tracking-tight">
                Personal Asisten Owner
              </h1>
              <p className="text-xs text-slate-200/90 mt-0.5">
                Pusat kendali agenda, instruksi, follow-up, komunikasi, relasi, arsip, laporan, dan checklist rutin Owner.
              </p>
            </div>
          </div>
        </div>

        {/* 9-Module Navigation Tabs */}
        <div
          role="tablist"
          aria-label="Modul Personal Asisten Owner"
          className="mt-4 flex flex-wrap gap-1.5"
        >
          {TABS.map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.key;
            return (
              <button
                key={t.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => navigateTab(t.key)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                  active
                    ? "bg-white text-[#1F4E78] shadow-sm"
                    : "bg-white/10 text-slate-100 hover:bg-white/20"
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Active Module View */}
      <div>
        {activeTab === "dashboard" && <DashboardTab notify={notify} onNavigateTab={navigateTab} />}
        {activeTab === "agenda" && <AgendaTab notify={notify} />}
        {activeTab === "instruksi" && <InstruksiTab notify={notify} />}
        {activeTab === "followup" && <FollowupTab notify={notify} />}
        {activeTab === "komunikasi" && <KomunikasiTab notify={notify} />}
        {activeTab === "kontak" && <KontakTab notify={notify} />}
        {activeTab === "dokumen" && <DokumenTab notify={notify} />}
        {activeTab === "laporan" && <LaporanTab notify={notify} />}
        {activeTab === "checklist" && <ChecklistTab notify={notify} />}
      </div>

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          className={`fixed bottom-5 right-5 z-50 flex items-center gap-2.5 px-4 py-3 rounded-2xl shadow-lg border text-xs font-semibold max-w-sm ${
            toast.type === "error"
              ? "bg-rose-50 border-rose-200 text-rose-800"
              : "bg-emerald-50 border-emerald-200 text-emerald-800"
          }`}
        >
          {toast.type === "error" ? (
            <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
          ) : (
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
          )}
          <span className="flex-1">{toast.message}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Tutup notifikasi"
            className="p-0.5 rounded hover:bg-black/5 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}

export default function OwnerAssistantPage() {
  return (
    <Suspense
      fallback={
        <div className="p-10 text-center text-sm text-slate-400">
          Memuat modul Personal Asisten Owner...
        </div>
      }
    >
      <OwnerAssistantContent />
    </Suspense>
  );
}
