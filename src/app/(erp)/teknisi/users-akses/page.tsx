"use client";

import React, { useEffect, useMemo, useState } from "react";
import { UserCog, Plus, Search, X } from "lucide-react";
import { PageSizeSelect, TablePaginationBar } from "@/components/ui/TablePagination";
import { useTablePagination } from "@/hooks/useTablePagination";

interface BranchItem {
  id: string;
  code: string;
  name: string;
}

interface MasterTechnician {
  id: string;
  name: string;
  branch_id?: string | null;
  branch?: { id: string; code?: string; name: string } | { id: string; code?: string; name: string }[] | null;
  nip?: string | null;
  code?: string | null;
  is_active?: boolean;
}

interface TechAccount {
  id: string;
  nip: string;
  full_name: string;
  role: "KEPALA_TEKNISI" | "TEKNISI";
  is_active: boolean;
  created_at: string;
  branch_id: string | null;
  branch: BranchItem | null;
  branch_ids?: string[];
  branches?: BranchItem[];
}

export default function TeknisiUsersAksesPage() {
  const [accounts, setAccounts] = useState<TechAccount[]>([]);
  const [branches, setBranches] = useState<BranchItem[]>([]);
  const [masterTechs, setMasterTechs] = useState<MasterTechnician[]>([]);
  const [selectedTechId, setSelectedTechId] = useState<string>("");
  const [isManualName, setIsManualName] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  const [search, setSearch] = useState("");
  const [filterRole, setFilterRole] = useState<"ALL" | "KEPALA_TEKNISI" | "TEKNISI">("ALL");
  const [filterBranch, setFilterBranch] = useState("ALL");

  const [form, setForm] = useState({
    role: "TEKNISI" as "KEPALA_TEKNISI" | "TEKNISI",
    full_name: "",
    branch_id: "",
    branch_ids: [] as string[],
    nip: "",
    password: "",
  });

  const [editing, setEditing] = useState<{
    id: string;
    nip: string;
    full_name: string;
    role: "KEPALA_TEKNISI" | "TEKNISI";
    branch_id: string;
    branch_ids: string[];
    password: string;
  } | null>(null);

  async function loadAll() {
    setLoading(true);
    setErrorMsg("");
    try {
      const [uRes, bRes, tRes] = await Promise.all([
        fetch("/api/teknisi/users"),
        fetch("/api/teknisi/branches"),
        fetch("/api/teknisi/technicians"),
      ]);
      const [uJson, bJson, tJson] = await Promise.all([uRes.json(), bRes.json(), tRes.json()]);
      if (!uRes.ok) {
        setErrorMsg(uJson.error || "Gagal memuat data akun Teknisi.");
      } else {
        setAccounts(uJson.data || []);
      }
      if (bRes.ok) setBranches(bJson.data || []);
      if (tRes.ok) {
        const list = ((tJson.data || []) as MasterTechnician[]).sort((a, b) =>
          String(a.name || "").localeCompare(String(b.name || ""), "id-ID", { sensitivity: "base" })
        );
        setMasterTechs(list);
      }
    } catch {
      setErrorMsg("Koneksi terganggu saat memuat data akun.");
    } finally {
      setLoading(false);
    }
  }

  function getTechBranchInfo(t: MasterTechnician): { id: string | null; name: string } {
    const bRaw = Array.isArray(t.branch) ? t.branch[0] : t.branch;
    if (bRaw?.id) return { id: bRaw.id, name: bRaw.name || "" };
    if (t.branch_id) {
      const matched = branches.find((b) => b.id === t.branch_id);
      if (matched) return { id: matched.id, name: matched.name };
      return { id: t.branch_id, name: "" };
    }
    return { id: null, name: "" };
  }

  function handleSelectMasterTech(val: string) {
    setSelectedTechId(val);
    if (val === "__MANUAL__") {
      setIsManualName(true);
      setForm((prev) => ({ ...prev, full_name: "" }));
      return;
    }
    setIsManualName(false);
    if (!val) {
      setForm((prev) => ({ ...prev, full_name: "" }));
      return;
    }
    const tech = masterTechs.find((t) => t.id === val);
    if (!tech) return;

    const br = getTechBranchInfo(tech);
    const techNip = String(tech.nip || tech.code || "").trim();

    setForm((prev) => {
      const nextBranchIds = br.id
        ? Array.from(new Set([br.id, ...prev.branch_ids]))
        : prev.branch_ids;
      return {
        ...prev,
        full_name: tech.name,
        branch_ids: nextBranchIds,
        branch_id: nextBranchIds[0] || "",
        nip: prev.nip.trim() ? prev.nip : techNip,
      };
    });
  }

  useEffect(() => {
    loadAll();
  }, []);

  function toggleFormBranch(branchId: string) {
    setForm((prev) => {
      const exists = prev.branch_ids.includes(branchId);
      const nextIds = exists
        ? prev.branch_ids.filter((id) => id !== branchId)
        : [...prev.branch_ids, branchId];
      return { ...prev, branch_ids: nextIds, branch_id: nextIds[0] || "" };
    });
  }

  function toggleEditBranch(branchId: string) {
    setEditing((prev) => {
      if (!prev) return prev;
      const exists = prev.branch_ids.includes(branchId);
      const nextIds = exists
        ? prev.branch_ids.filter((id) => id !== branchId)
        : [...prev.branch_ids, branchId];
      return { ...prev, branch_ids: nextIds, branch_id: nextIds[0] || "" };
    });
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setStatusMsg("");
    setErrorMsg("");
    const branchIdsToSend = form.branch_ids.length > 0 ? form.branch_ids : form.branch_id ? [form.branch_id] : [];
    if (branchIdsToSend.length === 0) {
      setErrorMsg("Pilih minimal 1 wilayah cabang sebelum membuat akun.");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/teknisi/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          role: form.role,
          full_name: form.full_name,
          nip: form.nip,
          password: form.password,
          branch_id: branchIdsToSend[0] || null,
          branch_ids: branchIdsToSend,
        }),
      });
      const json = await res.json();
      if (res.ok) {
        setStatusMsg(`Akun ${form.full_name} (NIP: ${form.nip.toUpperCase()}) berhasil dibuat.`);
        setForm({ role: "TEKNISI", full_name: "", branch_id: "", branch_ids: [], nip: "", password: "" });
        setSelectedTechId("");
        setIsManualName(false);
        loadAll();
      } else {
        setErrorMsg(json.error || "Gagal membuat akun.");
      }
    } catch {
      setErrorMsg("Terjadi kesalahan jaringan saat membuat akun.");
    } finally {
      setSaving(false);
    }
  }

  async function handleUpdate(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    setStatusMsg("");
    setErrorMsg("");
    const branchIdsToSend =
      editing.branch_ids.length > 0 ? editing.branch_ids : editing.branch_id ? [editing.branch_id] : [];
    if (branchIdsToSend.length === 0) {
      setErrorMsg("Pilih minimal 1 wilayah cabang sebelum menyimpan perubahan.");
      return;
    }
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        id: editing.id,
        nip: editing.nip,
        full_name: editing.full_name,
        role: editing.role,
        branch_id: branchIdsToSend[0] || null,
        branch_ids: branchIdsToSend,
      };
      if (editing.password.trim()) {
        payload.password = editing.password;
      }

      const res = await fetch("/api/teknisi/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (res.ok) {
        setStatusMsg("Data akun berhasil diperbarui.");
        setEditing(null);
        loadAll();
      } else {
        setErrorMsg(json.error || "Gagal memperbarui akun.");
      }
    } catch {
      setErrorMsg("Terjadi kesalahan jaringan saat memperbarui akun.");
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleActive(acc: TechAccount) {
    setStatusMsg("");
    setErrorMsg("");
    const res = await fetch("/api/teknisi/users", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: acc.id, is_active: !acc.is_active }),
    });
    const json = await res.json().catch(() => ({}));
    if (res.ok) {
      setStatusMsg(`Status akun ${acc.nip} diubah menjadi ${!acc.is_active ? "Aktif" : "Nonaktif"}.`);
      loadAll();
    } else {
      setErrorMsg(json.error || "Gagal mengubah status akun.");
    }
  }

  async function handleDelete(acc: TechAccount) {
    if (!window.confirm(`Hapus akun ${acc.full_name} (NIP: ${acc.nip}) secara permanen?`)) return;
    setStatusMsg("");
    setErrorMsg("");
    const res = await fetch(`/api/teknisi/users?id=${encodeURIComponent(acc.id)}`, { method: "DELETE" });
    const json = await res.json().catch(() => ({}));
    if (res.ok) {
      setStatusMsg(`Akun ${acc.nip} berhasil dihapus.`);
      loadAll();
    } else {
      setErrorMsg(json.error || "Gagal menghapus akun.");
    }
  }

  const counts = useMemo(() => {
    const kepala = accounts.filter((a) => a.role === "KEPALA_TEKNISI").length;
    const teknisi = accounts.filter((a) => a.role === "TEKNISI").length;
    const aktif = accounts.filter((a) => a.is_active).length;
    return { total: accounts.length, kepala, teknisi, aktif };
  }, [accounts]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return accounts.filter((a) => {
      if (filterRole !== "ALL" && a.role !== filterRole) return false;
      if (filterBranch !== "ALL") {
        const ids = a.branch_ids && a.branch_ids.length > 0 ? a.branch_ids : a.branch_id ? [a.branch_id] : [];
        if (!ids.includes(filterBranch)) return false;
      }
      if (q) {
        const branchNames = (a.branches || (a.branch ? [a.branch] : [])).map((b) => b.name).join(" ");
        return `${a.nip} ${a.full_name} ${a.role} ${branchNames}`.toLowerCase().includes(q);
      }
      return true;
    });
  }, [accounts, filterRole, filterBranch, search]);

  const pagination = useTablePagination(filtered, 20);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#0B1F3A] flex items-center gap-2">
          <UserCog className="w-6 h-6 text-sky-600" aria-hidden="true" /> Users &amp; Akses Divisi Teknisi
        </h1>
        <p className="text-sm text-slate-600">
          Kelola akun login NIP &amp; Password serta pengaturan wilayah cabang untuk Kepala Teknisi dan Teknisi lapangan.
        </p>
      </div>

      {/* Ringkasan */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <div className="text-xs text-slate-600 font-semibold">Total Akun Teknisi</div>
          <div className="text-2xl font-extrabold text-[#0B1F3A] mt-0.5">{counts.total}</div>
        </div>
        <div className="bg-white rounded-2xl border border-indigo-200 p-4">
          <div className="text-xs text-indigo-800 font-semibold">Kepala Teknisi</div>
          <div className="text-2xl font-extrabold text-indigo-800 mt-0.5">{counts.kepala}</div>
        </div>
        <div className="bg-white rounded-2xl border border-sky-200 p-4">
          <div className="text-xs text-sky-800 font-semibold">Teknisi Lapangan</div>
          <div className="text-2xl font-extrabold text-sky-800 mt-0.5">{counts.teknisi}</div>
        </div>
        <div className="bg-white rounded-2xl border border-emerald-200 p-4">
          <div className="text-xs text-emerald-800 font-semibold">Akun Aktif</div>
          <div className="text-2xl font-extrabold text-emerald-800 mt-0.5">{counts.aktif}</div>
        </div>
      </div>

      {/* Notifikasi */}
      {(statusMsg || errorMsg) && (
        <div className="space-y-2">
          {statusMsg && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-900 flex items-center justify-between gap-2">
              <span>{statusMsg}</span>
              <button type="button" onClick={() => setStatusMsg("")} aria-label="Tutup pesan" className="p-1 cursor-pointer">
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          )}
          {errorMsg && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-800 flex items-center justify-between gap-2">
              <span>{errorMsg}</span>
              <button type="button" onClick={() => setErrorMsg("")} aria-label="Tutup error" className="p-1 cursor-pointer">
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* Form Buat Akun */}
      <form onSubmit={handleCreate} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
        <h2 className="text-sm font-bold text-[#0B1F3A]">Buat Akun Baru (Kepala Teknisi / Teknisi)</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
          <div>
            <label htmlFor="u-role" className="block text-[11px] font-semibold text-slate-600 mb-1">Role</label>
            <select
              id="u-role"
              value={form.role}
              onChange={(e) => {
                const nextRole = e.target.value as "KEPALA_TEKNISI" | "TEKNISI";
                setForm((prev) => ({
                  ...prev,
                  role: nextRole,
                  branch_ids:
                    prev.branch_ids.length > 0
                      ? prev.branch_ids
                      : prev.branch_id
                        ? [prev.branch_id]
                        : [],
                }));
              }}
              className="w-full px-3 py-2 rounded-xl border text-xs bg-white font-semibold cursor-pointer"
            >
              <option value="TEKNISI">Teknisi</option>
              <option value="KEPALA_TEKNISI">Kepala Teknisi</option>
            </select>
          </div>
          <div className="sm:col-span-2 lg:col-span-2">
            <div className="flex items-center justify-between mb-1">
              <label htmlFor="u-name" className="block text-[11px] font-semibold text-slate-600">
                Nama Lengkap (Data Teknisi)
              </label>
              {isManualName && (
                <button
                  type="button"
                  onClick={() => {
                    setIsManualName(false);
                    setSelectedTechId("");
                    setForm((prev) => ({ ...prev, full_name: "" }));
                  }}
                  className="text-[10px] font-semibold text-sky-700 hover:underline cursor-pointer"
                >
                  Pilih dari Data Teknisi
                </button>
              )}
            </div>
            {!isManualName ? (
              <select
                id="u-name"
                required
                value={selectedTechId}
                onChange={(e) => handleSelectMasterTech(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border text-xs bg-white font-medium cursor-pointer"
              >
                <option value="">-- Pilih Nama dari Data Teknisi --</option>
                {masterTechs.map((t) => {
                  const br = getTechBranchInfo(t);
                  const label = br.name ? `${t.name} — ${br.name}` : t.name;
                  return (
                    <option key={t.id} value={t.id}>
                      {label}
                    </option>
                  );
                })}
                <option value="__MANUAL__">+ Input Manual (Nama Baru)</option>
              </select>
            ) : (
              <input
                id="u-name"
                type="text"
                required
                minLength={2}
                placeholder="Ketik nama lengkap teknisi baru..."
                value={form.full_name}
                onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border text-xs"
              />
            )}
          </div>
          <div>
            <label htmlFor="u-nip" className="block text-[11px] font-semibold text-slate-600 mb-1">NIP (min 3)</label>
            <input
              id="u-nip"
              type="text"
              required
              minLength={3}
              placeholder="Contoh: TKN001"
              value={form.nip}
              onChange={(e) => setForm({ ...form, nip: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border text-xs uppercase font-mono"
            />
          </div>
          <div>
            <label htmlFor="u-pass" className="block text-[11px] font-semibold text-slate-600 mb-1">Password (min 8)</label>
            <input
              id="u-pass"
              type="password"
              required
              minLength={8}
              placeholder="Minimal 8 karakter"
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border text-xs"
            />
          </div>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#122C52] disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            {saving ? "Menyimpan..." : "Buat Akun"}
          </button>
        </div>

        {/* Multi-Select Cabang Wilayah untuk KEPALA_TEKNISI dan TEKNISI */}
        <div className="p-4 rounded-xl bg-[#F4F8FC] border border-indigo-200 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-bold text-[#0B1F3A]">
                {form.role === "KEPALA_TEKNISI"
                  ? `Pilih Wilayah Cabang Kepala Teknisi (${form.branch_ids.length} cabang dipilih)`
                  : `Pilih Wilayah Cabang Teknisi (${form.branch_ids.length} cabang dipilih)`}{" "}
                <span className="text-rose-600">*</span>
              </p>
              <p className="text-[11px] text-slate-500">
                {form.role === "KEPALA_TEKNISI"
                  ? "Kepala Teknisi dapat membawahi lebih dari 1 cabang. Cabang pertama otomatis menjadi cabang utama."
                  : "Teknisi hanya dapat melihat dan menginput data pada wilayah cabang yang dipilih. Cabang pertama otomatis menjadi cabang utama."}
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() =>
                  setForm((prev) => ({
                    ...prev,
                    branch_ids: branches.map((b) => b.id),
                    branch_id: branches[0]?.id || "",
                  }))
                }
                className="px-2.5 py-1 rounded-lg border border-indigo-300 bg-white text-indigo-800 hover:bg-indigo-50 text-[11px] font-semibold cursor-pointer"
              >
                Pilih Semua
              </button>
              <button
                type="button"
                onClick={() => setForm((prev) => ({ ...prev, branch_ids: [], branch_id: "" }))}
                className="px-2.5 py-1 rounded-lg border border-slate-300 bg-white text-slate-600 hover:bg-slate-50 text-[11px] font-semibold cursor-pointer"
              >
                Reset
              </button>
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
            {branches.map((b) => {
              const checked = form.branch_ids.includes(b.id);
              return (
                <label
                  key={b.id}
                  className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-xs cursor-pointer transition ${
                    checked
                      ? "bg-indigo-50 border-indigo-500 text-[#0B1F3A] font-semibold"
                      : "bg-white border-slate-200 text-slate-700 hover:border-indigo-300"
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleFormBranch(b.id)}
                    className="accent-indigo-600 cursor-pointer"
                  />
                  <span className="truncate">{b.name}</span>
                </label>
              );
            })}
          </div>
        </div>
      </form>

      {/* Form Edit Inline */}
      {editing && (
        <form onSubmit={handleUpdate} className="bg-amber-50 rounded-2xl border border-amber-200 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-amber-900">Edit Akun / Atur Wilayah Cabang / Reset Password</span>
            <button type="button" onClick={() => setEditing(null)} aria-label="Tutup edit" className="p-1 cursor-pointer">
              <X className="w-4 h-4 text-amber-900" aria-hidden="true" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2 items-end">
            <div>
              <label htmlFor="e-role" className="block text-[11px] font-semibold text-amber-900 mb-1">Role</label>
              <select
                id="e-role"
                value={editing.role}
                onChange={(e) => {
                  const nextRole = e.target.value as "KEPALA_TEKNISI" | "TEKNISI";
                  setEditing((prev) =>
                    prev
                      ? {
                          ...prev,
                          role: nextRole,
                          branch_ids:
                            prev.branch_ids.length > 0
                              ? prev.branch_ids
                              : prev.branch_id
                                ? [prev.branch_id]
                                : [],
                        }
                      : prev
                  );
                }}
                className="w-full px-3 py-1.5 rounded-lg border bg-white text-xs font-semibold cursor-pointer"
              >
                <option value="TEKNISI">Teknisi</option>
                <option value="KEPALA_TEKNISI">Kepala Teknisi</option>
              </select>
            </div>
            <div>
              <label htmlFor="e-name" className="block text-[11px] font-semibold text-amber-900 mb-1">Nama</label>
              <input
                id="e-name"
                type="text"
                required
                value={editing.full_name}
                onChange={(e) => setEditing({ ...editing, full_name: e.target.value })}
                className="w-full px-3 py-1.5 rounded-lg border bg-white text-xs"
              />
            </div>
            <div className="px-3 py-1.5 rounded-lg bg-white border border-amber-300 text-[11px] font-semibold text-amber-900">
              Wilayah: {editing.branch_ids.length} cabang dipilih
            </div>
            <div>
              <label htmlFor="e-nip" className="block text-[11px] font-semibold text-amber-900 mb-1">NIP</label>
              <input
                id="e-nip"
                type="text"
                required
                minLength={3}
                value={editing.nip}
                onChange={(e) => setEditing({ ...editing, nip: e.target.value })}
                className="w-full px-3 py-1.5 rounded-lg border bg-white text-xs font-mono uppercase"
              />
            </div>
            <div>
              <label htmlFor="e-pass" className="block text-[11px] font-semibold text-amber-900 mb-1">Password Baru (opsional)</label>
              <input
                id="e-pass"
                type="password"
                minLength={8}
                placeholder="Min 8 karakter"
                value={editing.password}
                onChange={(e) => setEditing({ ...editing, password: e.target.value })}
                className="w-full px-3 py-1.5 rounded-lg border bg-white text-xs"
              />
            </div>
            <div className="flex gap-1.5">
              <button
                type="submit"
                disabled={saving}
                className="flex-1 px-3 py-1.5 rounded-lg bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#122C52] cursor-pointer"
              >
                Simpan
              </button>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="px-3 py-1.5 rounded-lg border bg-white text-xs cursor-pointer"
              >
                Batal
              </button>
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-white border border-amber-200 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-bold text-[#0B1F3A]">
                  {editing.role === "KEPALA_TEKNISI"
                    ? `Pilih Wilayah Cabang Kepala Teknisi (${editing.branch_ids.length} cabang dipilih)`
                    : `Pilih Wilayah Cabang Teknisi (${editing.branch_ids.length} cabang dipilih)`}{" "}
                  <span className="text-rose-600">*</span>
                </p>
                <p className="text-[11px] text-slate-500">
                  {editing.role === "KEPALA_TEKNISI"
                    ? "Kepala Teknisi dapat membawahi lebih dari 1 cabang. Cabang pertama otomatis menjadi cabang utama."
                    : "Teknisi hanya dapat melihat dan menginput data pada wilayah cabang yang dipilih. Cabang pertama otomatis menjadi cabang utama."}
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    setEditing((prev) =>
                      prev
                        ? { ...prev, branch_ids: branches.map((b) => b.id), branch_id: branches[0]?.id || "" }
                        : prev
                    )
                  }
                  className="px-2.5 py-1 rounded-lg border border-indigo-300 bg-white text-indigo-800 hover:bg-indigo-50 text-[11px] font-semibold cursor-pointer"
                >
                  Pilih Semua
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setEditing((prev) => (prev ? { ...prev, branch_ids: [], branch_id: "" } : prev))
                  }
                  className="px-2.5 py-1 rounded-lg border border-slate-300 bg-white text-slate-600 hover:bg-slate-50 text-[11px] font-semibold cursor-pointer"
                >
                  Reset
                </button>
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
              {branches.map((b) => {
                const checked = editing.branch_ids.includes(b.id);
                return (
                  <label
                    key={b.id}
                    className={`flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs cursor-pointer transition ${
                      checked
                        ? "bg-indigo-50 border-indigo-500 text-[#0B1F3A] font-semibold"
                        : "bg-white border-slate-200 text-slate-700 hover:border-indigo-300"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleEditBranch(b.id)}
                      className="accent-indigo-600 cursor-pointer"
                    />
                    <span className="truncate">{b.name}</span>
                  </label>
                );
              })}
            </div>
          </div>
        </form>
      )}

      {/* Filter & Tabel */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" aria-hidden="true" />
            <input
              type="text"
              aria-label="Cari akun teknisi"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari NIP, nama, cabang..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border text-xs bg-white"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter role"
              value={filterRole}
              onChange={(e) => setFilterRole(e.target.value as "ALL" | "KEPALA_TEKNISI" | "TEKNISI")}
              className="px-3 py-2 rounded-xl border text-xs bg-white font-semibold cursor-pointer"
            >
              <option value="ALL">Semua Role</option>
              <option value="KEPALA_TEKNISI">Kepala Teknisi</option>
              <option value="TEKNISI">Teknisi</option>
            </select>
            <select
              aria-label="Filter cabang"
              value={filterBranch}
              onChange={(e) => setFilterBranch(e.target.value)}
              className="px-3 py-2 rounded-xl border text-xs bg-white font-semibold cursor-pointer"
            >
              <option value="ALL">Semua Cabang</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>{b.name} ({b.code})</option>
              ))}
            </select>
            <PageSizeSelect id="teknisi-users-pagesize" value={pagination.pageSize} onChange={pagination.setPageSize} />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left whitespace-nowrap">
            <thead className="bg-[#0B1F3A] text-white">
              <tr>
                <th className="p-2.5">No</th>
                <th className="p-2.5">NIP</th>
                <th className="p-2.5">Nama</th>
                <th className="p-2.5">Role</th>
                <th className="p-2.5">Cabang / Wilayah</th>
                <th className="p-2.5 text-center">Status</th>
                <th className="p-2.5 text-center">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={7} className="p-6 text-center text-slate-500">Memuat daftar akun...</td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-6 text-center text-slate-500">Belum ada akun Kepala Teknisi / Teknisi.</td>
                </tr>
              ) : (
                pagination.paginatedItems.map((a, idx) => {
                  const assignedBranches =
                    a.branches && a.branches.length > 0 ? a.branches : a.branch ? [a.branch] : [];
                  return (
                    <tr key={a.id} className="border-b hover:bg-slate-50/70">
                      <td className="p-2.5">{pagination.startIndex + idx + 1}</td>
                      <td className="p-2.5 font-mono font-bold text-[#0B1F3A]">{a.nip}</td>
                      <td className="p-2.5 font-semibold text-[#0B1F3A]">{a.full_name}</td>
                      <td className="p-2.5">
                        <span
                          className={`px-2 py-0.5 rounded-full border text-[11px] font-bold ${
                            a.role === "KEPALA_TEKNISI"
                              ? "bg-indigo-100 text-indigo-900 border-indigo-200"
                              : "bg-sky-100 text-sky-900 border-sky-200"
                          }`}
                        >
                          {a.role === "KEPALA_TEKNISI" ? "Kepala Teknisi" : "Teknisi"}
                        </span>
                      </td>
                      <td className="p-2.5 whitespace-normal max-w-[260px]">
                        {assignedBranches.length === 0 ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-semibold">
                            Belum diatur
                          </span>
                        ) : (
                          <div className="flex flex-wrap gap-1">
                            {assignedBranches.map((b) => (
                              <span
                                key={b.id}
                                className="inline-flex items-center px-2 py-0.5 rounded-full bg-slate-100 border border-slate-200 text-[#0B1F3A] text-[10px] font-semibold"
                              >
                                {b.name}
                              </span>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="p-2.5 text-center">
                        <button
                          type="button"
                          onClick={() => handleToggleActive(a)}
                          className={`px-2.5 py-0.5 rounded-full font-semibold cursor-pointer ${
                            a.is_active
                              ? "bg-emerald-100 text-emerald-800 hover:bg-emerald-200"
                              : "bg-rose-100 text-rose-800 hover:bg-rose-200"
                          }`}
                        >
                          {a.is_active ? "Aktif" : "Nonaktif"}
                        </button>
                      </td>
                      <td className="p-2.5 text-center space-x-1">
                        <button
                          type="button"
                          onClick={() => {
                            const ids =
                              a.branch_ids && a.branch_ids.length > 0
                                ? a.branch_ids
                                : a.branch_id
                                  ? [a.branch_id]
                                  : [];
                            setEditing({
                              id: a.id,
                              nip: a.nip,
                              full_name: a.full_name,
                              role: a.role,
                              branch_id: ids[0] || "",
                              branch_ids: ids,
                              password: "",
                            });
                            window.scrollTo({ top: 0, behavior: "smooth" });
                          }}
                          className="px-2 py-1 rounded bg-sky-50 text-[#0B1F3A] font-semibold hover:bg-sky-100 cursor-pointer"
                        >
                          Edit / Reset Pass
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(a)}
                          className="px-2 py-1 rounded bg-rose-50 text-rose-800 font-semibold hover:bg-rose-100 cursor-pointer"
                        >
                          Hapus
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        {!loading && (
          <TablePaginationBar
            currentPage={pagination.currentPage}
            totalPages={pagination.totalPages}
            totalItems={pagination.totalItems}
            startIndex={pagination.startIndex}
            endIndex={pagination.endIndex}
            pageSize={pagination.pageSize}
            onPageChange={pagination.setCurrentPage}
            className="px-0 pb-0"
          />
        )}
      </div>
    </div>
  );
}
