"use client";

import React, { useState } from "react";

export default function GantiPasswordPage() {
  const [currentPassword, setCurrentPassword] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [msg, setMsg] = useState("");
  const [isErr, setIsErr] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setIsErr(false);
    if (password.length < 8) { setIsErr(true); setMsg("Password baru minimal 8 karakter."); return; }
    if (password !== confirm) { setIsErr(true); setMsg("Konfirmasi password tidak cocok."); return; }
    const res = await fetch("/api/auth/change-password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ current_password: currentPassword, new_password: password }),
    });
    const json = await res.json();
    setIsErr(!res.ok);
    setMsg(res.ok ? "Password berhasil diganti." : json.error || "Gagal mengganti password.");
    if (res.ok) { setCurrentPassword(""); setPassword(""); setConfirm(""); }
  }

  return (
    <div className="max-w-md space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-[#0B1F3A]">Ganti Password</h1>
        <p className="text-sm text-slate-500">Perbarui password akun NIP kamu dengan verifikasi password lama.</p>
      </div>
      {msg && (
        <div className={`p-3 rounded-xl border text-sm ${isErr ? "bg-rose-50 border-rose-200 text-rose-800" : "bg-sky-50 border-sky-200 text-sky-900"}`}>
          {msg}
        </div>
      )}
      <form onSubmit={handleSubmit} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Password Lama</label>
          <input type="password" required value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} className="w-full px-3 py-2 rounded-xl border text-sm" />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Password Baru (min. 8 karakter)</label>
          <input type="password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} className="w-full px-3 py-2 rounded-xl border text-sm" />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Ulangi Password Baru</label>
          <input type="password" required minLength={8} value={confirm} onChange={(e) => setConfirm(e.target.value)} className="w-full px-3 py-2 rounded-xl border text-sm" />
        </div>
        <button type="submit" className="w-full py-2.5 rounded-xl bg-[#0B1F3A] text-white text-sm font-semibold">Simpan Password Baru</button>
      </form>
    </div>
  );
}
