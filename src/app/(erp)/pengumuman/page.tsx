"use client";

import React, { useCallback, useEffect, useState } from "react";
import { TablePaginationBar } from "@/components/ui/TablePagination";
import { useTablePagination } from "@/hooks/useTablePagination";
import {
  AlertTriangle,
  CheckCircle2,
  Info,
  Megaphone,
  Pencil,
  Plus,
  ShieldAlert,
  Trash2,
  X,
} from "lucide-react";

type AnnouncementCategory = "INFO" | "WARNING" | "URGENT";
type TargetRole = "SALES" | "MARKETING" | "MANAGER_SALES" | "MANAGER_MARKETING";

interface AnnouncementItem {
  id: string;
  title: string;
  content: string;
  category: AnnouncementCategory;
  target_roles: TargetRole[];
  is_active: boolean;
  expires_at?: string | null;
  created_by_name?: string | null;
  created_by_role?: string | null;
  created_at: string;
}

const TARGET_OPTIONS: { value: TargetRole; label: string }[] = [
  { value: "SALES", label: "Sales" },
  { value: "MARKETING", label: "Marketing" },
  { value: "MANAGER_SALES", label: "Manager Sales" },
  { value: "MANAGER_MARKETING", label: "Manager Marketing" },
];

function formatCreatorRole(role?: string | null): string {
  switch (role) {
    case "MANAGER_SALES":
      return "Manager Sales";
    case "MANAGER_MARKETING":
      return "Manager Marketing";
    case "ADMIN":
      return "Admin";
    default:
      return "";
  }
}

const CATEGORY_META: Record<
  AnnouncementCategory,
  { label: string; badgeClass: string; borderClass: string; icon: React.ComponentType<{ className?: string }> }
> = {
  INFO: {
    label: "Info",
    badgeClass: "bg-sky-100 text-sky-900 border-sky-200",
    borderClass: "border-l-sky-500",
    icon: Info,
  },
  WARNING: {
    label: "Gangguan / Peringatan",
    badgeClass: "bg-amber-100 text-amber-900 border-amber-300",
    borderClass: "border-l-amber-500",
    icon: AlertTriangle,
  },
  URGENT: {
    label: "Penting / Darurat",
    badgeClass: "bg-rose-100 text-rose-900 border-rose-300",
    borderClass: "border-l-rose-600",
    icon: ShieldAlert,
  },
};

function formatDateTimeId(iso?: string | null): string {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "-";
  return new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

const emptyForm = {
  title: "",
  content: "",
  category: "INFO" as AnnouncementCategory,
  target_roles: ["SALES", "MARKETING", "MANAGER_SALES", "MANAGER_MARKETING"] as TargetRole[],
  expires_at: "",
};

export default function PengumumanPage() {
  const [items, setItems] = useState<AnnouncementItem[]>([]);
  const pagination = useTablePagination(items, 20);
  const [canManage, setCanManage] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/announcements", { cache: "no-store" });
      const json = await res.json();
      if (res.ok) {
        setItems(json.data || []);
        setCanManage(Boolean(json.viewer?.canManage));
      } else {
        setFeedback({ type: "err", text: json.error || "Gagal memuat pengumuman." });
      }
    } catch {
      setFeedback({ type: "err", text: "Koneksi bermasalah saat memuat pengumuman." });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  function toggleTargetRole(role: TargetRole) {
    setForm((prev) => {
      const exists = prev.target_roles.includes(role);
      const next = exists
        ? prev.target_roles.filter((r) => r !== role)
        : [...prev.target_roles, role];
      return { ...prev, target_roles: next };
    });
  }

  function resetForm() {
    setEditingId(null);
    setForm(emptyForm);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (form.target_roles.length === 0) {
      setFeedback({ type: "err", text: "Pilih minimal 1 target penerima." });
      return;
    }
    setSaving(true);
    setFeedback(null);
    try {
      const url = editingId ? `/api/announcements/${editingId}` : "/api/announcements";
      const method = editingId ? "PATCH" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: form.title,
          content: form.content,
          category: form.category,
          target_roles: form.target_roles,
          expires_at: form.expires_at || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFeedback({ type: "err", text: json.error || "Gagal menyimpan pengumuman." });
        return;
      }
      const msg = editingId
        ? "Pengumuman berhasil diperbarui."
        : `Pengumuman berhasil dipublikasikan${json.notified_count ? ` dan dikirim ke ${json.notified_count} akun penerima.` : "."}`;
      setFeedback({ type: "ok", text: msg });
      resetForm();
      await loadData();
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleActive(item: AnnouncementItem) {
    setBusyId(item.id);
    setFeedback(null);
    try {
      const res = await fetch(`/api/announcements/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ is_active: !item.is_active }),
      });
      if (res.ok) {
        setItems((prev) =>
          prev.map((a) => (a.id === item.id ? { ...a, is_active: !item.is_active } : a))
        );
        setFeedback({
          type: "ok",
          text: `Status pengumuman "${item.title}" diubah menjadi ${!item.is_active ? "Aktif" : "Selesai / Arsip"}.`,
        });
      }
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(item: AnnouncementItem) {
    if (!window.confirm(`Hapus pengumuman "${item.title}" secara permanen?`)) return;
    setBusyId(item.id);
    setFeedback(null);
    try {
      const res = await fetch(`/api/announcements/${item.id}`, { method: "DELETE" });
      if (res.ok) {
        setItems((prev) => prev.filter((a) => a.id !== item.id));
        setFeedback({ type: "ok", text: "Pengumuman berhasil dihapus." });
      }
    } finally {
      setBusyId(null);
    }
  }

  function startEdit(item: AnnouncementItem) {
    setEditingId(item.id);
    setForm({
      title: item.title,
      content: item.content,
      category: item.category,
      target_roles: item.target_roles?.length ? item.target_roles : ["SALES", "MARKETING", "MANAGER_SALES"],
      expires_at: item.expires_at ? String(item.expires_at).slice(0, 10) : "",
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#0B1F3A] flex items-center gap-2">
          <Megaphone className="w-6 h-6 text-sky-600 shrink-0" aria-hidden="true" />
          <span>Pengumuman &amp; Info Broadcast</span>
        </h1>
        <p className="text-sm text-slate-500 mt-0.5">
          {canManage
            ? "Buat dan kelola informasi penting untuk tim Sales, Marketing, Manager Sales, dan Manager Marketing beserta notifikasi real-time."
            : "Informasi resmi terbaru dari manajemen terkait operasional, sistem, dan pengumuman tim."}
        </p>
      </div>

      {feedback && (
        <div
          className={`px-4 py-3 rounded-xl border text-xs font-semibold flex items-center justify-between gap-2 ${
            feedback.type === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-900"
              : "bg-rose-50 border-rose-200 text-rose-800"
          }`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Tutup pesan"
            className="p-1 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Form Buat / Edit Pengumuman (ADMIN, MANAGER_SALES & MANAGER_MARKETING) */}
      {canManage && (
        <form onSubmit={handleSubmit} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-[#0B1F3A]">
              {editingId ? "Edit Pengumuman" : "Buat Pengumuman Baru"}
            </h2>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="text-xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                Batal Edit
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="sm:col-span-2">
              <label htmlFor="ann-title" className="block text-[11px] font-semibold text-slate-600 mb-1">
                Judul Pengumuman <span className="text-rose-600">*</span>
              </label>
              <input
                id="ann-title"
                type="text"
                required
                minLength={3}
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                placeholder="Gangguan Web Acoid Sementara"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white"
              />
            </div>

            <div>
              <label htmlFor="ann-category" className="block text-[11px] font-semibold text-slate-600 mb-1">
                Kategori
              </label>
              <select
                id="ann-category"
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value as AnnouncementCategory })}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white font-semibold cursor-pointer"
              >
                <option value="INFO">Info (Biru)</option>
                <option value="WARNING">Gangguan / Peringatan (Amber)</option>
                <option value="URGENT">Penting / Darurat (Merah)</option>
              </select>
            </div>

            <div>
              <label htmlFor="ann-expires" className="block text-[11px] font-semibold text-slate-600 mb-1">
                Tanggal Berakhir (Opsional)
              </label>
              <input
                id="ann-expires"
                type="date"
                value={form.expires_at}
                onChange={(e) => setForm({ ...form, expires_at: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white"
              />
            </div>
          </div>

          <div>
            <span className="block text-[11px] font-semibold text-slate-600 mb-1.5">
              Target Penerima <span className="text-rose-600">*</span>
            </span>
            <div className="flex flex-wrap gap-2">
              {TARGET_OPTIONS.map((opt) => {
                const checked = form.target_roles.includes(opt.value);
                return (
                  <label
                    key={opt.value}
                    className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs cursor-pointer transition ${
                      checked
                        ? "bg-sky-50 border-sky-500 text-[#0B1F3A] font-semibold"
                        : "bg-white border-slate-200 text-slate-600 hover:border-sky-300"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleTargetRole(opt.value)}
                      className="accent-[#0B1F3A] cursor-pointer"
                    />
                    <span>{opt.label}</span>
                  </label>
                );
              })}
            </div>
          </div>

          <div>
            <label htmlFor="ann-content" className="block text-[11px] font-semibold text-slate-600 mb-1">
              Isi Pengumuman <span className="text-rose-600">*</span>
            </label>
            <textarea
              id="ann-content"
              rows={3}
              required
              minLength={3}
              value={form.content}
              onChange={(e) => setForm({ ...form, content: e.target.value })}
              placeholder="Tuliskan detail informasi, perkiraan durasi gangguan, atau instruksi untuk tim..."
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B1F3A] hover:bg-[#122C52] text-white text-xs font-semibold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{saving ? "Menyimpan..." : editingId ? "Simpan Perubahan" : "Publikasikan & Kirim Notifikasi"}</span>
            </button>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                Batal
              </button>
            )}
          </div>
        </form>
      )}

      {/* Daftar Pengumuman */}
      <div className="space-y-3">
        {loading ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center text-xs text-slate-500">
            Memuat daftar pengumuman...
          </div>
        ) : items.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500">
            Belum ada pengumuman yang tersedia saat ini.
          </div>
        ) : (
          pagination.paginatedItems.map((item) => {
            const meta = CATEGORY_META[item.category] || CATEGORY_META.INFO;
            const Icon = meta.icon;
            const isExpired = Boolean(item.expires_at && new Date(item.expires_at).getTime() <= Date.now());
            const effectivelyActive = item.is_active && !isExpired;
            const isBusy = busyId === item.id;

            return (
              <article
                key={item.id}
                className={`bg-white rounded-2xl border border-slate-200 border-l-4 ${meta.borderClass} p-5 shadow-sm transition ${
                  !effectivelyActive ? "opacity-75" : ""
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border text-[11px] font-bold ${meta.badgeClass}`}>
                        <Icon className="w-3 h-3" aria-hidden="true" />
                        <span>{meta.label}</span>
                      </span>
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                          effectivelyActive
                            ? "bg-emerald-50 border-emerald-300 text-emerald-700"
                            : "bg-slate-100 border-slate-200 text-slate-600"
                        }`}
                      >
                        {effectivelyActive ? "Aktif" : isExpired ? "Kedaluwarsa" : "Selesai / Arsip"}
                      </span>
                      {(item.target_roles || []).map((r) => (
                        <span
                          key={r}
                          className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[10px] font-semibold"
                        >
                          {r === "MANAGER_SALES"
                            ? "Manager Sales"
                            : r === "MANAGER_MARKETING"
                              ? "Manager Marketing"
                              : r === "MARKETING"
                                ? "Marketing"
                                : "Sales"}
                        </span>
                      ))}
                    </div>

                    <h3 className="text-base font-bold text-[#0B1F3A]">{item.title}</h3>
                    <p className="text-sm text-slate-700 whitespace-pre-line leading-relaxed">
                      {item.content}
                    </p>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 text-[11px] text-slate-500">
                      <span>
                        Oleh:{" "}
                        <strong className="text-slate-700">{item.created_by_name || "Manajemen"}</strong>
                        {formatCreatorRole(item.created_by_role) && (
                          <span className="ml-1 text-slate-500">
                            ({formatCreatorRole(item.created_by_role)})
                          </span>
                        )}
                      </span>
                      <span>Diposting: {formatDateTimeId(item.created_at)}</span>
                      {item.expires_at && <span>Berlaku s/d: {formatDateTimeId(item.expires_at)}</span>}
                    </div>
                  </div>

                  {canManage && (
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleToggleActive(item)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50 ${
                          item.is_active
                            ? "bg-emerald-50 hover:bg-emerald-100 text-emerald-800"
                            : "bg-slate-100 hover:bg-slate-200 text-slate-700"
                        }`}
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{item.is_active ? "Tandai Selesai" : "Aktifkan"}</span>
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => startEdit(item)}
                        aria-label="Edit pengumuman"
                        className="p-1.5 rounded-lg bg-sky-50 hover:bg-sky-100 text-[#0B1F3A] cursor-pointer disabled:opacity-50"
                      >
                        <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleDelete(item)}
                        aria-label="Hapus pengumuman"
                        className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 cursor-pointer disabled:opacity-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  )}
                </div>
              </article>
            );
          })
        )}
        {!loading && items.length > 0 && (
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
            className="rounded-2xl border border-slate-200"
          />
        )}
      </div>
    </div>
  );
}
