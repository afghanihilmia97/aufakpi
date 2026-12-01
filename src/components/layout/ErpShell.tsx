"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  ClipboardPlus,
  Printer,
  Share2,
  MapPin,
  BookUser,
  MessageSquare,
  Users,
  Briefcase,
  Trophy,
  Award,
  FileSpreadsheet,
  Database,
  Settings,
  LogOut,
  Menu,
  X,
  Wrench,
  Truck,
  Cog,
  PhoneCall,
  ClipboardCheck,
  FileCheck2,
  Clock,
  HardHat,
  Receipt,
  Building2,
  KeyRound,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { invalidateCache } from "@/lib/client-cache";
import type { UserProfile } from "@/types/database";

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  roles: string[];
}

interface NavGroup {
  title: string;
  items: NavItem[];
}

const MENU_ITEMS: NavItem[] = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard, roles: ["ADMIN", "MANAGER_SALES", "MANAGER_MARKETING", "MARKETING", "SALES"] },
  { href: "/pipeline", label: "Pipeline Sales", icon: ClipboardPlus, roles: ["ADMIN", "MANAGER_SALES", "MANAGER_MARKETING", "MARKETING", "SALES"] },
  { href: "/closing-mesin", label: "Closing Mesin", icon: Printer, roles: ["ADMIN", "MANAGER_SALES", "SALES"] },
  { href: "/media-sosial", label: "Media Sosial", icon: Share2, roles: ["ADMIN", "MANAGER_SALES", "MARKETING", "SALES"] },
  { href: "/visit-canvasing", label: "Visit / Canvasing", icon: MapPin, roles: ["ADMIN", "MANAGER_SALES", "SALES"] },
  { href: "/database", label: "Database", icon: BookUser, roles: ["ADMIN", "MANAGER_SALES", "SALES"] },
  { href: "/sales", label: "Sales", icon: Users, roles: ["ADMIN", "MANAGER_SALES"] },
  { href: "/marketing", label: "Marketing", icon: Briefcase, roles: ["ADMIN", "MANAGER_MARKETING"] },
  { href: "/whatsapp-sales", label: "WhatsApp Sales", icon: MessageSquare, roles: ["ADMIN", "MANAGER_MARKETING", "MARKETING"] },
  { href: "/ranking-sales", label: "Ranking Sales", icon: Trophy, roles: ["ADMIN", "MANAGER_SALES", "MANAGER_MARKETING", "MARKETING", "SALES"] },
  { href: "/perhitungan-sales", label: "Perhitungan Sales", icon: Settings, roles: ["ADMIN", "MANAGER_SALES"] },
  { href: "/ranking-marketing", label: "Ranking Marketing", icon: Award, roles: ["ADMIN", "MANAGER_MARKETING", "MARKETING"] },
  { href: "/perhitungan-marketing", label: "Perhitungan Ranking", icon: Settings, roles: ["ADMIN", "MANAGER_MARKETING"] },
  { href: "/laporan", label: "Laporan", icon: FileSpreadsheet, roles: ["ADMIN", "MANAGER_SALES", "MANAGER_MARKETING"] },
  { href: "/master-data", label: "Master Data", icon: Database, roles: ["ADMIN"] },
  { href: "/pengaturan", label: "Pengaturan", icon: Settings, roles: ["ADMIN"] },
  { href: "/ganti-password", label: "Ganti Password", icon: Settings, roles: ["ADMIN", "MANAGER_SALES", "MANAGER_MARKETING", "MARKETING", "SALES"] },
];

const TECH_ROLES = ["ADMIN", "MANAGER_TEKNISI", "TEKNISI"];

const TECH_MENU_GROUPS: NavGroup[] = [
  {
    title: "ANALITIK & RINGKASAN",
    items: [
      { href: "/teknisi/dashboard", label: "Dashboard Utama", icon: Wrench, roles: TECH_ROLES },
    ],
  },
  {
    title: "ARMADA & INVENTORY",
    items: [
      { href: "/teknisi/mesin-sewa", label: "Mesin Sewa", icon: Printer, roles: TECH_ROLES },
      { href: "/teknisi/tarik-mesin", label: "Tarik Mesin", icon: Truck, roles: TECH_ROLES },
      { href: "/teknisi/pergantian-part", label: "Pergantian Part", icon: Cog, roles: TECH_ROLES },
    ],
  },
  {
    title: "LAYANAN & TEKNISI",
    items: [
      { href: "/teknisi/service-call", label: "Service Call", icon: PhoneCall, roles: TECH_ROLES },
      { href: "/teknisi/laporan-service", label: "Laporan Service", icon: ClipboardCheck, roles: TECH_ROLES },
      { href: "/teknisi/laporan-pm", label: "Laporan PM", icon: FileCheck2, roles: TECH_ROLES },
    ],
  },
  {
    title: "SDM, CABANG & AKSES",
    items: [
      { href: "/teknisi/lembur", label: "Monitoring Lembur", icon: Clock, roles: TECH_ROLES },
      { href: "/teknisi/data-teknisi", label: "Data Teknisi", icon: HardHat, roles: TECH_ROLES },
      { href: "/teknisi/claim-operasional", label: "Claim Operasional", icon: Receipt, roles: TECH_ROLES },
      { href: "/teknisi/cabang", label: "Data Cabang", icon: Building2, roles: TECH_ROLES },
      { href: "/ganti-password", label: "Ganti Password", icon: KeyRound, roles: ["MANAGER_TEKNISI", "TEKNISI"] },
    ],
  },
];

export function ErpShell({ profile, children }: { profile: UserProfile; children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pendingHref, setPendingHref] = useState<string | null>(null);

  useEffect(() => {
    setPendingHref(null);
  }, [pathname]);

  const isTechOnlyRole = profile.role === "MANAGER_TEKNISI" || profile.role === "TEKNISI";
  const visibleSalesMenu = MENU_ITEMS.filter((m) => m.roles.includes(profile.role));
  const visibleTechGroups = TECH_MENU_GROUPS.map((g) => ({
    title: g.title,
    items: g.items.filter((m) => m.roles.includes(profile.role)),
  })).filter((g) => g.items.length > 0);

  const allVisibleItems: NavItem[] = [
    ...visibleSalesMenu,
    ...visibleTechGroups.flatMap((g) => g.items),
  ];

  const defaultHome = isTechOnlyRole ? "/teknisi/dashboard" : "/dashboard";
  const isRouteAllowed =
    pathname === "/" ||
    allVisibleItems.some((m) => pathname === m.href || pathname.startsWith(m.href + "/"));

  useEffect(() => {
    if (!isRouteAllowed) {
      router.replace(defaultHome);
    }
  }, [isRouteAllowed, router, defaultHome]);

  async function handleLogout() {
    invalidateCache();
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  }

  function renderNavLink(item: NavItem) {
    const Icon = item.icon;
    const currentPath = pendingHref || pathname;
    const active = currentPath === item.href || currentPath.startsWith(item.href + "/");
    return (
      <Link
        key={`${item.href}-${item.label}`}
        href={item.href}
        prefetch={true}
        onClick={() => {
          setOpen(false);
          if (item.href !== pathname) setPendingHref(item.href);
        }}
        className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors ${
          active ? "bg-sky-500 text-white shadow-sm" : "text-slate-200 hover:bg-white/10"
        }`}
      >
        <Icon className="w-4 h-4 shrink-0" />
        <span>{item.label}</span>
      </Link>
    );
  }

  return (
    <div className="min-h-screen flex bg-[#F4F8FC]">
      {/* Sidebar Navy Blue */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 bg-[#0B1F3A] text-white transform transition-transform lg:static lg:translate-x-0 flex flex-col ${
          open ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="h-16 px-5 flex items-center justify-between border-b border-white/10">
          <div>
            <p className="font-bold text-base tracking-tight">Aufa Jaya</p>
            <p className="text-[11px] text-sky-300">
              {isTechOnlyRole ? "Technical Operations" : "Enterprise ERP System"}
            </p>
          </div>
          <button onClick={() => setOpen(false)} aria-label="Tutup menu" className="lg:hidden text-slate-300 cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {visibleSalesMenu.length > 0 && (
            <div className="space-y-1">
              {profile.role === "ADMIN" && (
                <p className="px-3 pt-1 pb-1 text-[10px] font-bold tracking-wider text-sky-300/80 uppercase">
                  SALES &amp; MARKETING
                </p>
              )}
              {visibleSalesMenu.map((item) => renderNavLink(item))}
            </div>
          )}

          {visibleTechGroups.length > 0 && (
            <div className={visibleSalesMenu.length > 0 ? "pt-3 mt-3 border-t border-white/10 space-y-3" : "space-y-3"}>
              {profile.role === "ADMIN" && (
                <p className="px-3 text-[10px] font-bold tracking-wider text-emerald-300 uppercase">
                  TECHNICAL OPERATIONS
                </p>
              )}
              {visibleTechGroups.map((group) => (
                <div key={group.title} className="space-y-1">
                  <p className="px-3 pt-1 text-[10px] font-bold tracking-wider text-sky-300/80 uppercase">
                    {group.title}
                  </p>
                  {group.items.map((item) => renderNavLink(item))}
                </div>
              ))}
            </div>
          )}
        </nav>

        <div className="p-3 border-t border-white/10">
          <div className="px-3 py-2 mb-2 rounded-xl bg-white/5">
            <p className="text-xs font-semibold truncate">{profile.full_name}</p>
            <p className="text-[11px] text-sky-300">{profile.role}</p>
          </div>
          <button
            onClick={handleLogout}
            className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium text-rose-300 hover:bg-rose-500/15 transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>Logout</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        {pendingHref && (
          <div className="fixed top-0 left-0 right-0 z-50 h-0.5 bg-sky-500 animate-pulse" />
        )}
        <header className="h-16 bg-white border-b border-slate-200/80 px-4 lg:px-6 flex items-center justify-between sticky top-0 z-30">
          <button onClick={() => setOpen(true)} aria-label="Buka menu" className="lg:hidden p-2 rounded-lg hover:bg-slate-100 cursor-pointer">
            <Menu className="w-5 h-5 text-slate-700" />
          </button>
          <div className="text-sm text-slate-500 hidden sm:block">
            Aufa Jaya Management System — Real-time ERP Dashboard
          </div>
          <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold bg-sky-100 text-[#0B1F3A]">
            Role: {profile.role}
          </span>
        </header>
        <main className="flex-1 p-4 lg:p-6 overflow-x-hidden">{isRouteAllowed ? children : null}</main>
      </div>
    </div>
  );
}
