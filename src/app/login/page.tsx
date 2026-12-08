"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Lock, BadgeCheck } from "lucide-react";

export default function LoginPage() {
  const router = useRouter();
  const [nip, setNip] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");
    const res = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nip: nip.trim(), password }),
    });
    const json = await res.json();
    setLoading(false);
    if (!res.ok) {
      setError(json.error || "NIP atau password tidak valid.");
      return;
    }
    const target =
      json.role === "SEKRETARIS_OWNER" || json.role === "OWNER"
        ? "/owner-assistant"
        : json.role === "HRD"
          ? "/hrd/dashboard"
        : json.role === "REGIONAL_1"
          ? "/regional?reg=1"
          : json.role === "REGIONAL_2"
            ? "/regional?reg=2"
            : json.role === "TAX"
              ? "/tax/dashboard"
              : json.role === "ADMINISTRASI"
                ? "/administrasi/dashboard"
                : json.role === "MANAGER_FINANCE" || json.role === "STAFF_FINANCE"
                  ? "/finance/dashboard"
                  : json.role === "MANAGER_AR" || json.role === "STAFF_AR"
                    ? "/ar/dashboard"
                    : json.role === "MANAGER_TEKNISI" || json.role === "KEPALA_TEKNISI"
                      ? "/teknisi/dashboard"
                      : json.role === "TEKNISI"
                        ? "/teknisi/service-call"
                        : "/dashboard";
    router.push(target);
    router.refresh();
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-[#0B1F3A] via-[#122C52] to-[#1C3F70] p-4">
      <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl p-8">
        <div className="flex items-center gap-3 mb-6">
          <img src="/logo-aufa.png" alt="Aufa Jaya" className="w-11 h-11 rounded-xl object-contain" />
          <div>
            <h1 className="text-xl font-bold text-[#0B1F3A]">Aufa Jaya Management System</h1>
            <p className="text-xs text-slate-500">Login menggunakan NIP &amp; Password</p>
          </div>
        </div>

        {error && (
          <div className="mb-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm">{error}</div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">NIP</label>
            <div className="relative">
              <BadgeCheck className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
              <input
                type="text"
                required
                value={nip}
                onChange={(e) => setNip(e.target.value)}
                placeholder="Contoh: SLS001 / MKT001 / MS001 / MM001"
                className="w-full pl-10 pr-3 py-2.5 rounded-xl border border-slate-300 text-sm uppercase focus:ring-2 focus:ring-sky-500 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Password</label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full pl-10 pr-3 py-2.5 rounded-xl border border-slate-300 text-sm focus:ring-2 focus:ring-sky-500 focus:outline-none"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 rounded-xl bg-[#0B1F3A] hover:bg-[#122C52] text-white font-semibold text-sm transition-colors disabled:opacity-60"
          >
            {loading ? "Memverifikasi..." : "Masuk dengan NIP"}
          </button>
        </form>
      </div>
    </div>
  );
}
