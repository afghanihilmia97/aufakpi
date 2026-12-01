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
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { invalidateCache } from "@/lib/client-cache";
import type { UserProfile } from "@/types/database";

const MENU_ITEMS = [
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

export function ErpShell({ profile, children }: { profile: UserProfile; children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pendingHref, setPendingHref] = useState<string | null>(null);

  useEffect(() => {
    setPendingHref(null);
  }, [pathname]);

  const visibleMenu = MENU_ITEMS.filter((m) => m.roles.includes(profile.role));
  const isRouteAllowed =
    pathname === "/" ||
    visibleMenu.some((m) => pathname === m.href || pathname.startsWith(m.href + "/"));

  useEffect(() => {
    if (!isRouteAllowed) {
      router.replace("/dashboard");
    }
  }, [isRouteAllowed, router]);

  async function handleLogout() {
    invalidateCache();
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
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
            <p className="text-[11px] text-sky-300">Enterprise ERP System</p>
          </div>
          <button onClick={() => setOpen(false)} className="lg:hidden text-slate-300">
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {visibleMenu.map((item) => {
            const Icon = item.icon;
            const currentPath = pendingHref || pathname;
            const active = currentPath === item.href || currentPath.startsWith(item.href + "/");
            return (
              <Link
                key={item.href}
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
          })}
        </nav>

        <div className="p-3 border-t border-white/10">
          <div className="px-3 py-2 mb-2 rounded-xl bg-white/5">
            <p className="text-xs font-semibold truncate">{profile.full_name}</p>
            <p className="text-[11px] text-sky-300">{profile.role}</p>
          </div>
          <button
            onClick={handleLogout}
            className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium text-rose-300 hover:bg-rose-500/15 transition-colors"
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
          <button onClick={() => setOpen(true)} className="lg:hidden p-2 rounded-lg hover:bg-slate-100">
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
