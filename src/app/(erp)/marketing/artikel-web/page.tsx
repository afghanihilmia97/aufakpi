"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Globe, Plus, Search, X, ExternalLink, Download, Calendar } from "lucide-react";
import { TablePaginationBar } from "@/components/ui/TablePagination";
import { useTablePagination } from "@/hooks/useTablePagination";

interface WebArticle {
  id: string;
  publish_date: string;
  website_name: string;
  title: string;
  article_url: string | null;
  target_keyword: string | null;
  status: "PUBLISHED" | "DRAFT";
  notes: string | null;
  created_by: string | null;
  created_by_name: string | null;
}

function getCurrentYm() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export default function UpdateArtikelWebPage() {
  const [articles, setArticles] = useState<WebArticle[]>([]);
  const [viewer, setViewer] = useState<{ id: string; role: string; full_name: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  const [period, setPeriod] = useState(getCurrentYm);
  const [websiteFilter, setWebsiteFilter] = useState("ALL");
  const [search, setSearch] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const todayIso = new Date().toISOString().slice(0, 10);
  const [form, setForm] = useState({
    publish_date: todayIso,
    website_name: "Web Acoid",
    title: "",
    article_url: "",
    target_keyword: "",
    status: "PUBLISHED" as "PUBLISHED" | "DRAFT",
    notes: "",
  });

  async function loadAll() {
    setLoading(true);
    setErrorMsg("");
    try {
      const qs = new URLSearchParams();
      if (period) qs.set("period", period);
      if (websiteFilter !== "ALL") qs.set("website", websiteFilter);
      const res = await fetch(`/api/marketing/web-articles?${qs.toString()}`);
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error || "Gagal memuat data artikel web.");
      } else {
        setArticles(json.data || []);
        if (json.viewer) setViewer(json.viewer);
      }
    } catch {
      setErrorMsg("Koneksi terganggu saat memuat data artikel.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [period, websiteFilter]);

  const websiteOptions = useMemo(() => {
    const set = new Set<string>(["Web Acoid"]);
    for (const a of articles) {
      if (a.website_name) set.add(a.website_name);
    }
    return Array.from(set);
  }, [articles]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return articles;
    return articles.filter((a) =>
      `${a.title} ${a.website_name} ${a.target_keyword || ""} ${a.created_by_name || ""} ${a.notes || ""}`
        .toLowerCase()
        .includes(q)
    );
  }, [articles, search]);

  const kpi = useMemo(() => {
    const total = filtered.length;
    const published = filtered.filter((a) => a.status === "PUBLISHED").length;
    const draft = filtered.filter((a) => a.status === "DRAFT").length;
    return { total, published, draft };
  }, [filtered]);

  const pagination = useTablePagination(filtered, 20);

  function resetForm() {
    setEditingId(null);
    setForm({
      publish_date: todayIso,
      website_name: "Web Acoid",
      title: "",
      article_url: "",
      target_keyword: "",
      status: "PUBLISHED",
      notes: "",
    });
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setStatusMsg("");
    setErrorMsg("");
    try {
      const method = editingId ? "PATCH" : "POST";
      const body = editingId ? { id: editingId, ...form } : form;
      const res = await fetch("/api/marketing/web-articles", {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (res.ok) {
        setStatusMsg(editingId ? "Artikel berhasil diperbarui." : "Artikel web baru berhasil ditambahkan.");
        resetForm();
        setShowForm(false);
        loadAll();
      } else {
        setErrorMsg(json.error || "Gagal menyimpan artikel.");
      }
    } catch {
      setErrorMsg("Kesalahan jaringan saat menyimpan artikel.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(a: WebArticle) {
    if (!window.confirm(`Hapus artikel "${a.title}"?`)) return;
    const res = await fetch(`/api/marketing/web-articles?id=${encodeURIComponent(a.id)}`, { method: "DELETE" });
    const json = await res.json().catch(() => ({}));
    if (res.ok) {
      setStatusMsg("Artikel berhasil dihapus.");
      loadAll();
    } else {
      setErrorMsg(json.error || "Gagal menghapus artikel.");
    }
  }

  function handleExportCsv() {
    const headers = ["Tanggal", "Website", "Judul Artikel", "URL", "Keyword Target", "Status", "Penulis", "Catatan"];
    const lines = [
      headers.join(","),
      ...filtered.map((a) =>
        [
          a.publish_date,
          `"${String(a.website_name).replace(/"/g, '""')}"`,
          `"${String(a.title).replace(/"/g, '""')}"`,
          a.article_url || "",
          `"${String(a.target_keyword || "").replace(/"/g, '""')}"`,
          a.status,
          `"${String(a.created_by_name || "").replace(/"/g, '""')}"`,
          `"${String(a.notes || "").replace(/"/g, '""')}"`,
        ].join(",")
      ),
    ];
    const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `update-artikel-web-${period || todayIso}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#0B1F3A] flex items-center gap-2">
            <Globe className="w-6 h-6 text-sky-600" aria-hidden="true" /> Update Artikel Web
          </h1>
          <p className="text-sm text-slate-600">
            Catat dan pantau publikasi artikel SEO website beserta keyword target dan status tayang.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-[#0B1F3A] hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" /> Export CSV
          </button>
          <button
            type="button"
            onClick={() => {
              if (showForm && !editingId) setShowForm(false);
              else {
                resetForm();
                setShowForm(true);
              }
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#122C52] cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" /> Tambah Artikel
          </button>
        </div>
      </div>

      {/* 3 Kartu KPI */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <div className="text-xs font-semibold text-slate-600">Total Artikel</div>
          <div className="text-2xl font-extrabold text-[#0B1F3A] mt-0.5">{kpi.total}</div>
        </div>
        <div className="bg-white rounded-2xl border border-emerald-200 p-4">
          <div className="text-xs font-semibold text-emerald-800">Published</div>
          <div className="text-2xl font-extrabold text-emerald-800 mt-0.5">{kpi.published}</div>
        </div>
        <div className="bg-white rounded-2xl border border-amber-200 p-4">
          <div className="text-xs font-semibold text-amber-800">Draft</div>
          <div className="text-2xl font-extrabold text-amber-800 mt-0.5">{kpi.draft}</div>
        </div>
      </div>

      {(statusMsg || errorMsg) && (
        <div className="space-y-2">
          {statusMsg && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-900 flex items-center justify-between">
              <span>{statusMsg}</span>
              <button type="button" onClick={() => setStatusMsg("")} className="cursor-pointer"><X className="w-3.5 h-3.5" /></button>
            </div>
          )}
          {errorMsg && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-800 flex items-center justify-between">
              <span>{errorMsg}</span>
              <button type="button" onClick={() => setErrorMsg("")} className="cursor-pointer"><X className="w-3.5 h-3.5" /></button>
            </div>
          )}
        </div>
      )}

      {/* Form Tambah / Edit */}
      {showForm && (
        <form onSubmit={handleSubmit} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#0B1F3A]">
              {editingId ? "Edit Artikel Web" : "Tambah Update Artikel Web"}
            </h2>
            <button type="button" onClick={() => setShowForm(false)} className="p-1 cursor-pointer"><X className="w-4 h-4 text-slate-600" /></button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Tanggal *</label>
              <input type="date" required value={form.publish_date} onChange={(e) => setForm({ ...form, publish_date: e.target.value })} className="w-full px-3 py-2 rounded-xl border text-xs" />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Website *</label>
              <input type="text" required value={form.website_name} onChange={(e) => setForm({ ...form, website_name: e.target.value })} placeholder="Web Acoid" className="w-full px-3 py-2 rounded-xl border text-xs" />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Judul Artikel *</label>
              <input type="text" required minLength={3} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Contoh: Tips Memilih Mesin Fotocopy Sewa untuk Kantor" className="w-full px-3 py-2 rounded-xl border text-xs" />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Link URL Artikel</label>
              <input type="url" value={form.article_url} onChange={(e) => setForm({ ...form, article_url: e.target.value })} placeholder="https://..." className="w-full px-3 py-2 rounded-xl border text-xs" />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Keyword Target</label>
              <input type="text" value={form.target_keyword} onChange={(e) => setForm({ ...form, target_keyword: e.target.value })} placeholder="sewa mesin fotocopy jakarta" className="w-full px-3 py-2 rounded-xl border text-xs" />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Status</label>
              <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as "PUBLISHED" | "DRAFT" })} className="w-full px-3 py-2 rounded-xl border text-xs bg-white cursor-pointer">
                <option value="PUBLISHED">Published</option>
                <option value="DRAFT">Draft</option>
              </select>
            </div>
            <div className="sm:col-span-2 lg:col-span-4">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Catatan</label>
              <input type="text" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Catatan optimasi on-page / backlink (opsional)" className="w-full px-3 py-2 rounded-xl border text-xs" />
            </div>
          </div>

          <div className="flex gap-2">
            <button type="submit" disabled={saving} className="px-5 py-2 rounded-xl bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#122C52] disabled:opacity-50 cursor-pointer">
              {saving ? "Menyimpan..." : editingId ? "Simpan Perubahan" : "Simpan Artikel"}
            </button>
            <button type="button" onClick={() => setShowForm(false)} className="px-4 py-2 rounded-xl border text-xs cursor-pointer">Batal</button>
          </div>
        </form>
      )}

      {/* Filter & Tabel */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[200px] max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" aria-hidden="true" />
            <input type="text" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Cari judul, keyword, penulis..." className="w-full pl-9 pr-3 py-2 rounded-xl border text-xs" />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5 border rounded-xl px-2.5 py-1.5 bg-white">
              <Calendar className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
              <input type="month" aria-label="Filter periode artikel" value={period} onChange={(e) => setPeriod(e.target.value)} className="text-xs font-semibold text-[#0B1F3A] bg-transparent focus:outline-none cursor-pointer" />
            </div>
            <select aria-label="Filter website" value={websiteFilter} onChange={(e) => setWebsiteFilter(e.target.value)} className="px-3 py-2 rounded-xl border text-xs bg-white font-semibold cursor-pointer">
              <option value="ALL">Semua Website</option>
              {websiteOptions.map((w) => <option key={w} value={w}>{w}</option>)}
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left whitespace-nowrap">
            <thead className="bg-[#0B1F3A] text-white">
              <tr>
                <th className="p-2.5">Tanggal</th>
                <th className="p-2.5">Website</th>
                <th className="p-2.5">Judul Artikel</th>
                <th className="p-2.5">Keyword Target</th>
                <th className="p-2.5">Link</th>
                <th className="p-2.5 text-center">Status</th>
                <th className="p-2.5">Penulis</th>
                <th className="p-2.5 text-center">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={8} className="p-6 text-center text-slate-500">Memuat daftar artikel...</td></tr>
              ) : filtered.length === 0 ? (
                <tr><td colSpan={8} className="p-6 text-center text-slate-500">Belum ada artikel pada periode ini.</td></tr>
              ) : (
                pagination.paginatedItems.map((a) => {
                  const canEdit =
                    viewer?.role === "ADMIN" ||
                    viewer?.role === "MANAGER_MARKETING" ||
                    a.created_by === viewer?.id;
                  return (
                    <tr key={a.id} className="border-b hover:bg-slate-50/70">
                      <td className="p-2.5 font-semibold">{a.publish_date}</td>
                      <td className="p-2.5">
                        <span className="px-2 py-0.5 rounded-full bg-sky-50 border border-sky-200 text-sky-900 text-[10px] font-semibold">
                          {a.website_name}
                        </span>
                      </td>
                      <td className="p-2.5 whitespace-normal max-w-[280px]">
                        <div className="font-semibold text-[#0B1F3A]">{a.title}</div>
                        {a.notes && <div className="text-[10px] text-slate-500 mt-0.5">{a.notes}</div>}
                      </td>
                      <td className="p-2.5 text-slate-700">{a.target_keyword || "-"}</td>
                      <td className="p-2.5">
                        {a.article_url ? (
                          <a
                            href={a.article_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 font-semibold hover:bg-emerald-100"
                          >
                            <ExternalLink className="w-3 h-3" aria-hidden="true" /> Buka
                          </a>
                        ) : (
                          <span className="text-slate-400">-</span>
                        )}
                      </td>
                      <td className="p-2.5 text-center">
                        <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${a.status === "PUBLISHED" ? "bg-emerald-100 text-emerald-900 border-emerald-200" : "bg-amber-100 text-amber-900 border-amber-200"}`}>
                          {a.status === "PUBLISHED" ? "Published" : "Draft"}
                        </span>
                      </td>
                      <td className="p-2.5 text-slate-600">{a.created_by_name || "-"}</td>
                      <td className="p-2.5 text-center space-x-1">
                        {canEdit && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingId(a.id);
                                setForm({
                                  publish_date: a.publish_date,
                                  website_name: a.website_name,
                                  title: a.title,
                                  article_url: a.article_url || "",
                                  target_keyword: a.target_keyword || "",
                                  status: a.status,
                                  notes: a.notes || "",
                                });
                                setShowForm(true);
                                window.scrollTo({ top: 0, behavior: "smooth" });
                              }}
                              className="px-2 py-1 rounded bg-sky-50 text-[#0B1F3A] font-semibold hover:bg-sky-100 cursor-pointer"
                            >
                              Edit
                            </button>
                            <button type="button" onClick={() => handleDelete(a)} className="px-2 py-1 rounded bg-rose-50 text-rose-800 font-semibold hover:bg-rose-100 cursor-pointer">
                              Hapus
                            </button>
                          </>
                        )}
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
            onPageSizeChange={pagination.setPageSize}
            showPageSizeSelect={true}
            className="px-0 pb-0"
          />
        )}
      </div>
    </div>
  );
}
