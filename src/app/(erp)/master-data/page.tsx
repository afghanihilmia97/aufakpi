"use client";

import React, { useEffect, useState } from "react";
import { TablePaginationBar } from "@/components/ui/TablePagination";
import { useTablePagination } from "@/hooks/useTablePagination";

interface BranchItem {
  id: string;
  code: string;
  name: string;
}

interface AccountRow {
  id: string;
  nip: string;
  full_name: string;
  role: string;
  is_active: boolean;
  branch_ids?: string[];
  branches?: BranchItem[];
}

export default function MasterDataPage() {
  const [accounts, setAccounts] = useState<AccountRow[]>([]);
  const pagination = useTablePagination(accounts, 20);
  const [branches, setBranches] = useState<BranchItem[]>([]);
  const [msg, setMsg] = useState("");
  const [errMsg, setErrMsg] = useState("");
  const [editing, setEditing] = useState<{
    id: string;
    nip: string;
    role: string;
    password: string;
    branch_ids: string[];
  } | null>(null);
  const [form, setForm] = useState({
    role: "SALES",
    full_name: "",
    regional_id: 1,
    nip: "",
    password: "",
    branch_ids: [] as string[],
  });

  const isTechBranchRole = (role: string) =>
    role === "TEKNISI" || role === "KEPALA_TEKNISI" || role === "STAFF_AR";

  async function loadAccounts() {
    const [accRes, brRes] = await Promise.all([
      fetch("/api/admin/accounts"),
      fetch("/api/teknisi/branches"),
    ]);
    const accJson = await accRes.json();
    setAccounts(accJson.data || []);
    if (brRes.ok) {
      const brJson = await brRes.json();
      setBranches(brJson.data || []);
    }
  }

  useEffect(() => {
    loadAccounts();
  }, []);

  function toggleFormBranch(branchId: string) {
    setForm((prev) => {
      const exists = prev.branch_ids.includes(branchId);
      const nextIds = exists
        ? prev.branch_ids.filter((id) => id !== branchId)
        : [...prev.branch_ids, branchId];
      return { ...prev, branch_ids: nextIds };
    });
  }

  function toggleEditBranch(branchId: string) {
    setEditing((prev) => {
      if (!prev) return prev;
      const exists = prev.branch_ids.includes(branchId);
      const nextIds = exists
        ? prev.branch_ids.filter((id) => id !== branchId)
        : [...prev.branch_ids, branchId];
      return { ...prev, branch_ids: nextIds };
    });
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setMsg("");
    setErrMsg("");
    if (isTechBranchRole(form.role) && form.branch_ids.length === 0) {
      setErrMsg("Pilih minimal 1 wilayah cabang untuk akun Kepala Teknisi / Teknisi.");
      return;
    }
    const payload = {
      role: form.role,
      full_name: form.full_name,
      regional_id: form.regional_id,
      nip: form.nip,
      password: form.password,
      ...(isTechBranchRole(form.role)
        ? { branch_id: form.branch_ids[0] || null, branch_ids: form.branch_ids }
        : {}),
    };
    const res = await fetch("/api/admin/accounts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    if (res.ok) {
      setMsg(`Akun ${form.full_name} (NIP: ${form.nip.toUpperCase()}) berhasil dibuat!`);
      setForm({ ...form, full_name: "", nip: "", password: "", branch_ids: [] });
      loadAccounts();
    } else {
      setErrMsg(json.error || "Gagal membuat akun.");
    }
  }

  async function handleUpdate(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    setMsg("");
    setErrMsg("");
    if (isTechBranchRole(editing.role) && editing.branch_ids.length === 0) {
      setErrMsg("Pilih minimal 1 wilayah cabang sebelum menyimpan perubahan.");
      return;
    }
    const payload: Record<string, unknown> = {
      id: editing.id,
      nip: editing.nip,
      role: editing.role,
      ...(editing.password.trim() ? { password: editing.password } : {}),
      ...(isTechBranchRole(editing.role)
        ? { branch_id: editing.branch_ids[0] || null, branch_ids: editing.branch_ids }
        : {}),
    };
    const res = await fetch("/api/admin/accounts", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const json = await res.json().catch(() => ({}));
    if (res.ok) {
      setMsg("Data akun berhasil diperbarui.");
      setEditing(null);
      loadAccounts();
    } else {
      setErrMsg(json.error || "Gagal memperbarui akun.");
    }
  }

  async function toggleActive(a: AccountRow) {
    await fetch("/api/admin/accounts", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: a.id, is_active: !a.is_active }),
    });
    loadAccounts();
  }

  async function handleDelete(id: string) {
    const res = await fetch(`/api/admin/accounts?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    if (res.ok) loadAccounts();
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#0B1F3A]">Master Data: Akun Login (NIP &amp; Password)</h1>
        <p className="text-sm text-slate-500">
          Buat, edit NIP, atur wilayah cabang, reset password, nonaktifkan, atau hapus akun Sales, Marketing, Manager, Kepala Teknisi, dan Teknisi.
        </p>
      </div>
      {msg && <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-semibold">{msg}</div>}
      {errMsg && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold">{errMsg}</div>}

      <form onSubmit={handleCreate} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
          <select
            aria-label="Role akun baru"
            value={form.role}
            onChange={(e) => setForm({ ...form, role: e.target.value })}
            className="px-3 py-2 rounded-xl border text-xs bg-white font-semibold cursor-pointer"
          >
            <option value="SALES">Sales</option>
            <option value="MARKETING">Marketing</option>
            <option value="MANAGER_SALES">Manager Sales</option>
            <option value="MANAGER_MARKETING">Manager Marketing</option>
            <option value="MANAGER_TEKNISI">Manager Teknisi</option>
            <option value="KEPALA_TEKNISI">Kepala Teknisi</option>
            <option value="TEKNISI">Teknisi</option>
            <option value="MANAGER_AR">Manager AR</option>
            <option value="STAFF_AR">Staff AR</option>
            <option value="MANAGER_FINANCE">Manager Finance</option>
            <option value="STAFF_FINANCE">Staff Finance</option>
            <option value="ADMINISTRASI">Administrasi</option>
            <option value="TAX">Tax (Pajak)</option>
            <option value="REGIONAL_1">Regional 1</option>
            <option value="REGIONAL_2">Regional 2</option>
            <option value="HRD">HRD</option>
            <option value="SEKRETARIS_OWNER">Personal Asisten Owner</option>
            <option value="OWNER">Owner</option>
          </select>
          <input
            type="text"
            required
            placeholder="Nama Lengkap"
            value={form.full_name}
            onChange={(e) => setForm({ ...form, full_name: e.target.value })}
            className="px-3 py-2 rounded-xl border text-xs"
          />
          {isTechBranchRole(form.role) ? (
            <div className="px-3 py-2 rounded-xl bg-indigo-50 border border-indigo-200 text-[11px] font-semibold text-indigo-800">
              Wilayah: {form.branch_ids.length} cabang dipilih
            </div>
          ) : form.role === "REGIONAL_1" || form.role === "REGIONAL_2" ? (
            <div className="px-3 py-2 rounded-xl bg-sky-50 border border-sky-200 text-[11px] font-semibold text-sky-900">
              Wilayah: {form.role === "REGIONAL_1" ? "Regional 1" : "Regional 2"}
            </div>
          ) : (
            <select
              aria-label="Regional"
              value={form.regional_id}
              onChange={(e) => setForm({ ...form, regional_id: Number(e.target.value) })}
              className="px-3 py-2 rounded-xl border text-xs bg-white cursor-pointer"
            >
              <option value={1}>Regional 1</option>
              <option value={2}>Regional 2</option>
            </select>
          )}
          <input
            type="text"
            required
            placeholder="NIP"
            value={form.nip}
            onChange={(e) => setForm({ ...form, nip: e.target.value })}
            className="px-3 py-2 rounded-xl border text-xs uppercase font-mono"
          />
          <input
            type="password"
            required
            minLength={8}
            placeholder="Password (min 8)"
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
            className="px-3 py-2 rounded-xl border text-xs"
          />
          <button type="submit" className="px-4 py-2 rounded-xl bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#122C52] cursor-pointer">
            + Buat Akun
          </button>
        </div>

        {isTechBranchRole(form.role) && (
          <div className="p-4 rounded-xl bg-[#F4F8FC] border border-indigo-200 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-bold text-[#0B1F3A]">
                  {form.role === "KEPALA_TEKNISI"
                    ? `Pilih Wilayah Cabang Kepala Teknisi (${form.branch_ids.length} cabang dipilih)`
                    : form.role === "STAFF_AR"
                      ? `Pilih Wilayah Cabang Staff AR (${form.branch_ids.length} cabang dipilih)`
                      : `Pilih Wilayah Cabang Teknisi (${form.branch_ids.length} cabang dipilih)`}{" "}
                  <span className="text-rose-600">*</span>
                </p>
                <p className="text-[11px] text-slate-500">
                  {form.role === "KEPALA_TEKNISI"
                    ? "Kepala Teknisi dapat membawahi lebih dari 1 cabang. Cabang pertama otomatis menjadi cabang utama."
                    : form.role === "STAFF_AR"
                      ? "Staff AR hanya dapat melihat dan mengelola kontrak, invoice, serta penagihan pada wilayah cabang yang dipilih."
                      : "Teknisi hanya dapat melihat dan menginput data pada wilayah cabang yang dipilih. Cabang pertama otomatis menjadi cabang utama."}
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setForm((prev) => ({ ...prev, branch_ids: branches.map((b) => b.id) }))}
                  className="px-2.5 py-1 rounded-lg border border-indigo-300 bg-white text-indigo-800 hover:bg-indigo-50 text-[11px] font-semibold cursor-pointer"
                >
                  Pilih Semua
                </button>
                <button
                  type="button"
                  onClick={() => setForm((prev) => ({ ...prev, branch_ids: [] }))}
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
        )}
      </form>

      {editing && (
        <form onSubmit={handleUpdate} className="bg-amber-50 rounded-2xl border border-amber-200 p-4 space-y-3">
          <div className="flex flex-wrap gap-2 items-center">
            <span className="text-xs font-bold text-amber-900">Edit NIP / Reset Password{isTechBranchRole(editing.role) ? " / Wilayah Cabang" : ""}:</span>
            <input
              type="text"
              required
              value={editing.nip}
              onChange={(e) => setEditing({ ...editing, nip: e.target.value })}
              className="px-3 py-1.5 rounded-lg border bg-white text-xs font-mono uppercase"
            />
            {editing.role !== "ADMIN" && (
              <select
                aria-label="Edit Role"
                value={editing.role}
                onChange={(e) => setEditing({ ...editing, role: e.target.value })}
                className="px-3 py-1.5 rounded-lg border bg-white text-xs font-semibold cursor-pointer"
              >
                <option value="SALES">Sales</option>
                <option value="MARKETING">Marketing</option>
                <option value="MANAGER_SALES">Manager Sales</option>
                <option value="MANAGER_MARKETING">Manager Marketing</option>
                <option value="MANAGER_TEKNISI">Manager Teknisi</option>
                <option value="KEPALA_TEKNISI">Kepala Teknisi</option>
                <option value="TEKNISI">Teknisi</option>
                <option value="MANAGER_AR">Manager AR</option>
                <option value="STAFF_AR">Staff AR</option>
                <option value="MANAGER_FINANCE">Manager Finance</option>
                <option value="STAFF_FINANCE">Staff Finance</option>
                <option value="ADMINISTRASI">Administrasi</option>
                <option value="TAX">Tax (Pajak)</option>
                <option value="REGIONAL_1">Regional 1</option>
                <option value="REGIONAL_2">Regional 2</option>
                <option value="HRD">HRD</option>
                <option value="SEKRETARIS_OWNER">Personal Asisten Owner</option>
                <option value="OWNER">Owner</option>
              </select>
            )}
            <input
              type="password"
              minLength={8}
              placeholder="Password baru min 8 (opsional)"
              value={editing.password}
              onChange={(e) => setEditing({ ...editing, password: e.target.value })}
              className="px-3 py-1.5 rounded-lg border bg-white text-xs"
            />
            <button type="submit" className="px-3 py-1.5 rounded-lg bg-[#0B1F3A] text-white text-xs font-semibold cursor-pointer">
              Simpan
            </button>
            <button type="button" onClick={() => setEditing(null)} className="px-3 py-1.5 rounded-lg border bg-white text-xs cursor-pointer">
              Batal
            </button>
          </div>

          {isTechBranchRole(editing.role) && (
            <div className="p-3.5 rounded-xl bg-white border border-amber-200 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-bold text-[#0B1F3A]">
                    {editing.role === "KEPALA_TEKNISI"
                      ? `Pilih Wilayah Cabang Kepala Teknisi (${editing.branch_ids.length} cabang dipilih)`
                      : editing.role === "STAFF_AR"
                        ? `Pilih Wilayah Cabang Staff AR (${editing.branch_ids.length} cabang dipilih)`
                        : `Pilih Wilayah Cabang Teknisi (${editing.branch_ids.length} cabang dipilih)`}{" "}
                    <span className="text-rose-600">*</span>
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {editing.role === "KEPALA_TEKNISI"
                      ? "Kepala Teknisi dapat membawahi lebih dari 1 cabang. Cabang pertama otomatis menjadi cabang utama."
                      : editing.role === "STAFF_AR"
                        ? "Staff AR hanya dapat melihat dan mengelola kontrak, invoice, serta penagihan pada wilayah cabang yang dipilih."
                        : "Teknisi hanya dapat melihat dan menginput data pada wilayah cabang yang dipilih. Cabang pertama otomatis menjadi cabang utama."}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setEditing((prev) => (prev ? { ...prev, branch_ids: branches.map((b) => b.id) } : prev))}
                    className="px-2.5 py-1 rounded-lg border border-indigo-300 bg-white text-indigo-800 hover:bg-indigo-50 text-[11px] font-semibold cursor-pointer"
                  >
                    Pilih Semua
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditing((prev) => (prev ? { ...prev, branch_ids: [] } : prev))}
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
          )}
        </form>
      )}

      <div className="bg-white rounded-2xl border border-slate-200 p-5 overflow-x-auto">
        <table className="w-full text-xs text-left">
          <thead className="bg-[#0B1F3A] text-white">
            <tr>
              <th className="p-2.5">NIP</th>
              <th className="p-2.5">Nama</th>
              <th className="p-2.5">Role</th>
              <th className="p-2.5">Cabang / Wilayah</th>
              <th className="p-2.5 text-center">Status</th>
              <th className="p-2.5 text-center">Aksi</th>
            </tr>
          </thead>
          <tbody>
            {pagination.paginatedItems.map((a) => {
              const assignedBranches = a.branches || [];
              return (
                <tr key={a.id} className="border-b hover:bg-slate-50/70">
                  <td className="p-2.5 font-mono font-bold">{a.nip}</td>
                  <td className="p-2.5 font-semibold">{a.full_name}</td>
                  <td className="p-2.5">
                    {a.role === "SEKRETARIS_OWNER"
                      ? "Personal Asisten Owner"
                      : a.role === "OWNER"
                        ? "Owner"
                        : a.role}
                  </td>
                  <td className="p-2.5 max-w-[260px]">
                    {a.role === "REGIONAL_1" ? (
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-sky-100 border border-sky-200 text-sky-900 text-[10px] font-bold">
                        Regional 1
                      </span>
                    ) : a.role === "REGIONAL_2" ? (
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-indigo-100 border border-indigo-200 text-indigo-900 text-[10px] font-bold">
                        Regional 2
                      </span>
                    ) : isTechBranchRole(a.role) ? (
                      assignedBranches.length === 0 ? (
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
                      )
                    ) : (
                      <span className="text-slate-400">-</span>
                    )}
                  </td>
                  <td className="p-2.5 text-center">
                    <button
                      type="button"
                      onClick={() => toggleActive(a)}
                      className={`px-2 py-0.5 rounded-full font-semibold cursor-pointer ${
                        a.is_active ? "bg-emerald-100 text-emerald-700" : "bg-rose-100 text-rose-700"
                      }`}
                    >
                      {a.is_active ? "Aktif" : "Nonaktif"}
                    </button>
                  </td>
                  <td className="p-2.5 text-center space-x-1">
                    <button
                      type="button"
                      onClick={() => {
                        setEditing({
                          id: a.id,
                          nip: a.nip,
                          role: a.role,
                          password: "",
                          branch_ids: a.branch_ids || [],
                        });
                        window.scrollTo({ top: 0, behavior: "smooth" });
                      }}
                      className="px-2 py-1 rounded bg-sky-50 text-[#0B1F3A] font-semibold hover:bg-sky-100 cursor-pointer"
                    >
                      Edit
                    </button>
                    {a.role !== "ADMIN" && (
                      <button
                        type="button"
                        onClick={() => handleDelete(a.id)}
                        className="px-2 py-1 rounded bg-rose-50 text-rose-700 font-semibold hover:bg-rose-100 cursor-pointer"
                      >
                        Hapus
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <TablePaginationBar
          currentPage={pagination.currentPage}
          totalPages={pagination.totalPages}
          totalItems={pagination.totalItems}
          startIndex={pagination.startIndex}
          endIndex={pagination.endIndex}
          pageSize={pagination.pageSize}
          onPageChange={pagination.setCurrentPage}
          onPageSizeChange={pagination.setPageSize}
          showPageSizeSelect={true}
          className="px-0 pb-0"
        />
      </div>
    </div>
  );
}
