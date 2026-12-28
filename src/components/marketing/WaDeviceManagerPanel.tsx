"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Link2,
  Loader2,
  Plus,
  QrCode,
  RefreshCw,
  Trash2,
  Unplug,
  Webhook,
  Wifi,
  WifiOff,
} from "lucide-react";
import WaQrPairingModal, { type WaManagedDevice } from "./WaQrPairingModal";

interface SalesOption {
  id: string;
  name: string;
  regional_id: number;
}

interface WaDeviceManagerPanelProps {
  salesList: SalesOption[];
  onDevicesChanged?: () => void;
}

export default function WaDeviceManagerPanel({
  salesList,
  onDevicesChanged,
}: WaDeviceManagerPanelProps) {
  const [devices, setDevices] = useState<WaManagedDevice[]>([]);
  const [hasAccountToken, setHasAccountToken] = useState(true);
  const [webhookUrlPreview, setWebhookUrlPreview] = useState("");
  const [loading, setLoading] = useState(true);
  const [bannerMsg, setBannerMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Add device form state
  const [showAddForm, setShowAddForm] = useState(false);
  const [salesId, setSalesId] = useState("");
  const [deviceName, setDeviceName] = useState("");
  const [phone, setPhone] = useState("");
  const [useExistingToken, setUseExistingToken] = useState(false);
  const [existingToken, setExistingToken] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState("");

  // Per-device action loading
  const [busyMap, setBusyMap] = useState<Record<string, string>>({});

  // QR/Pairing Modal state
  const [qrDevice, setQrDevice] = useState<WaManagedDevice | null>(null);

  useEffect(() => {
    if (!salesId && salesList.length > 0) {
      setSalesId(salesList[0].id);
    }
  }, [salesId, salesList]);

  const loadDevices = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/marketing/wa-devices", { cache: "no-store" });
      const json = await res.json();
      if (res.ok) {
        setDevices(json.devices || []);
        setHasAccountToken(json.hasAccountToken !== false);
        setWebhookUrlPreview(json.webhookUrlPreview || "");
      } else {
        setBannerMsg({ type: "error", text: json.error || "Gagal memuat daftar perangkat WA." });
      }
    } catch {
      setBannerMsg({ type: "error", text: "Gagal menghubungi server untuk memuat perangkat WA." });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDevices();
  }, [loadDevices]);

  function setDeviceBusy(id: string, action: string | null) {
    setBusyMap((prev) => {
      const next = { ...prev };
      if (action) next[id] = action;
      else delete next[id];
      return next;
    });
  }

  async function handleCreateDevice(e: React.FormEvent) {
    e.preventDefault();
    setFormError("");
    setBannerMsg(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/marketing/wa-devices/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sales_id: salesId,
          device_name: deviceName.trim(),
          phone: phone.trim(),
          existing_token: useExistingToken ? existingToken.trim() : undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFormError(json.error || "Gagal membuat perangkat WA Sales.");
        return;
      }

      setDeviceName("");
      setPhone("");
      setExistingToken("");
      setUseExistingToken(false);
      setShowAddForm(false);

      await loadDevices();
      onDevicesChanged?.();

      if (json.webhookWarning) {
        setBannerMsg({ type: "error", text: json.webhookWarning });
      } else {
        setBannerMsg({
          type: "success",
          text: "Perangkat berhasil ditambahkan dan webhook otomatis tersinkron. Silakan scan QR atau masukkan Kode Pairing.",
        });
      }

      if (json.device) {
        setQrDevice(json.device as WaManagedDevice);
      }
    } catch {
      setFormError("Terjadi gangguan jaringan saat membuat perangkat.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCheckStatus(dev: WaManagedDevice) {
    setDeviceBusy(dev.id, "status");
    setBannerMsg(null);
    try {
      const res = await fetch(
        `/api/marketing/wa-devices/status?device_id=${encodeURIComponent(dev.id)}`,
        { cache: "no-store" }
      );
      const json = await res.json();
      if (!res.ok) {
        setBannerMsg({ type: "error", text: json.error || "Gagal mengecek status perangkat." });
      } else {
        setBannerMsg({
          type: "success",
          text: `Status ${dev.sales?.name || dev.display_phone}: ${
            json.device_status === "connect" ? "Terhubung" : "Terputus"
          }${json.package ? ` | Paket: ${json.package}` : ""}${
            json.expired ? ` | Aktif s/d: ${json.expired}` : ""
          }`,
        });
        await loadDevices();
        onDevicesChanged?.();
      }
    } catch {
      setBannerMsg({ type: "error", text: "Gagal menghubungi server saat cek status." });
    } finally {
      setDeviceBusy(dev.id, null);
    }
  }

  async function handleDisconnect(dev: WaManagedDevice) {
    if (!window.confirm(`Putuskan koneksi WhatsApp untuk ${dev.sales?.name || dev.display_phone}?`)) {
      return;
    }
    setDeviceBusy(dev.id, "disconnect");
    setBannerMsg(null);
    try {
      const res = await fetch("/api/marketing/wa-devices/disconnect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ device_id: dev.id }),
      });
      const json = await res.json();
      if (!res.ok) {
        setBannerMsg({ type: "error", text: json.error || "Gagal memutuskan perangkat." });
      } else {
        setBannerMsg({
          type: "success",
          text: `Koneksi WhatsApp ${dev.sales?.name || dev.display_phone} telah diputuskan.`,
        });
        await loadDevices();
        onDevicesChanged?.();
      }
    } catch {
      setBannerMsg({ type: "error", text: "Gagal menghubungi server saat memutuskan perangkat." });
    } finally {
      setDeviceBusy(dev.id, null);
    }
  }

  async function handleSyncWebhook(dev: WaManagedDevice) {
    setDeviceBusy(dev.id, "webhook");
    setBannerMsg(null);
    try {
      const res = await fetch("/api/marketing/wa-devices/sync-webhook", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ device_id: dev.id }),
      });
      const json = await res.json();
      if (!res.ok) {
        const rawResp = json.fonnteResponse ? ` (${JSON.stringify(json.fonnteResponse)})` : "";
        setBannerMsg({
          type: "error",
          text: `${json.error || "Gagal menyinkronkan webhook."}${rawResp}`,
        });
      } else {
        const detail = json.fonnteDetail ? ` | Respon Fonnte: ${json.fonnteDetail}` : "";
        const tokenNote = json.hasWebhookToken
          ? " (dengan ?token=...)"
          : " (PERINGATAN: WHATSAPP_WEBHOOK_SECRET belum terpasang!)";
        setBannerMsg({
          type: "success",
          text: `Webhook untuk ${dev.sales?.name || dev.display_phone} berhasil disinkronkan ke ${json.webhookUrlPreview}${tokenNote}${detail}`,
        });
        await loadDevices();
      }
    } catch {
      setBannerMsg({ type: "error", text: "Gagal menghubungi server saat sync webhook." });
    } finally {
      setDeviceBusy(dev.id, null);
    }
  }

  async function handleDeleteDevice(dev: WaManagedDevice) {
    if (
      !window.confirm(
        `Hapus perangkat ${dev.sales?.name || dev.display_phone} dari daftar monitoring? (Riwayat chat yang sudah masuk tetap aman.)`
      )
    ) {
      return;
    }
    setDeviceBusy(dev.id, "delete");
    try {
      const res = await fetch(`/api/marketing/wa-devices?id=${encodeURIComponent(dev.id)}`, {
        method: "DELETE",
      });
      if (res.ok) {
        await loadDevices();
        onDevicesChanged?.();
      }
    } finally {
      setDeviceBusy(dev.id, null);
    }
  }

  const connectedCount = devices.filter((d) => d.connection_status === "connected").length;

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-xs">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-bold text-base text-[#0F1C2E] flex items-center gap-2">
            <Link2 className="w-4 h-4 text-[#00A8E8]" /> Manajemen Perangkat WA Sales (Fonnte)
          </h2>
          <p className="text-xs text-slate-600 mt-0.5">
            {connectedCount} terhubung dari {devices.length} perangkat terdaftar. Webhook otomatis mengarah ke{" "}
            <code className="text-[11px] bg-slate-100 px-1.5 py-0.5 rounded text-[#0F1C2E] font-semibold">
              {webhookUrlPreview || "/api/whatsapp/webhook"}
            </code>
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadDevices}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh
          </button>
          <button
            type="button"
            onClick={() => {
              setShowAddForm((prev) => !prev);
              setFormError("");
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#00A8E8] text-white text-xs font-bold hover:bg-[#0090c7] transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" /> Hubungkan WA Sales Baru
          </button>
        </div>
      </div>

      {/* Info Banner if FONNTE_ACCOUNT_TOKEN is missing */}
      {!hasAccountToken && (
        <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <div className="font-bold">FONNTE_ACCOUNT_TOKEN belum dikonfigurasi di server</div>
            <p className="mt-0.5 text-amber-800">
              Tambahkan variabel lingkungan <code className="font-mono font-bold">FONNTE_ACCOUNT_TOKEN</code> di
              Pengaturan Environment Variables Vercel agar pembuatan perangkat Fonnte otomatis aktif. Sementara itu, Anda tetap bisa menautkan perangkat dengan opsi <b>&quot;Sudah punya Device Token Fonnte?&quot;</b>.
            </p>
          </div>
        </div>
      )}

      {/* Feedback Banner */}
      {bannerMsg && (
        <div
          className={`flex items-center justify-between gap-2 p-3 rounded-xl border text-xs font-semibold ${
            bannerMsg.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-rose-50 border-rose-200 text-rose-700"
          }`}
        >
          <span className="flex items-center gap-1.5">
            {bannerMsg.type === "success" ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            )}
            {bannerMsg.text}
          </span>
          <button
            type="button"
            onClick={() => setBannerMsg(null)}
            className="text-slate-500 hover:text-slate-800 font-bold cursor-pointer"
          >
            &times;
          </button>
        </div>
      )}

      {/* Add Device Form */}
      {showAddForm && (
        <form
          onSubmit={handleCreateDevice}
          className="bg-[#F5F7FA] border border-slate-200 rounded-2xl p-4 space-y-3"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold text-[#0F1C2E] uppercase tracking-wide">
              Tambah Perangkat WA Sales Baru
            </h3>
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="text-xs text-slate-500 hover:text-slate-800 font-semibold cursor-pointer"
            >
              Batal
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Sales</label>
              <select
                required
                value={salesId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setSalesId(nextId);
                  const found = salesList.find((s) => s.id === nextId);
                  if (found && !deviceName.trim()) {
                    setDeviceName(`WA ${found.name}`.slice(0, 30));
                  }
                }}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-[#00A8E8]"
              >
                {salesList.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} (R{s.regional_id})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Nama Device (2-30 karakter)
              </label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={30}
                value={deviceName}
                onChange={(e) => setDeviceName(e.target.value)}
                placeholder="Contoh: WA Sales Budi"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-[#00A8E8]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Nomor WA Sales (08xxx / 628xxx)
              </label>
              <input
                type="text"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="Contoh: 081234567890"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-mono focus:outline-none focus:ring-2 focus:ring-[#00A8E8]"
              />
            </div>
          </div>

          {/* Toggle existing Fonnte token */}
          <div className="pt-1 space-y-2">
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={useExistingToken}
                onChange={(e) => setUseExistingToken(e.target.checked)}
                className="rounded border-slate-300 text-[#00A8E8] focus:ring-[#00A8E8]"
              />
              <span className="font-semibold">Sudah punya Device Token Fonnte?</span>
              <span className="text-slate-500">(opsional, untuk menautkan device lama)</span>
            </label>

            {useExistingToken && (
              <div>
                <input
                  type="password"
                  required={useExistingToken}
                  value={existingToken}
                  onChange={(e) => setExistingToken(e.target.value)}
                  placeholder="Tempel Device Token dari dashboard Fonnte (disimpan aman di server)"
                  className="w-full sm:w-2/3 px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-mono focus:outline-none focus:ring-2 focus:ring-[#00A8E8]"
                />
              </div>
            )}
          </div>

          {formError && (
            <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700">
              {formError}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0F1C2E] text-white text-xs font-bold hover:bg-[#1a2d47] disabled:opacity-50 cursor-pointer"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" /> Membuat &amp; Sinkron Webhook...
                </>
              ) : (
                <>
                  <QrCode className="w-3.5 h-3.5" /> Simpan &amp; Buka Scan QR
                </>
              )}
            </button>
          </div>
        </form>
      )}

      {/* Device List */}
      {loading ? (
        <div className="py-8 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-[#00A8E8]" /> Memuat daftar perangkat WA Sales...
        </div>
      ) : devices.length === 0 ? (
        <div className="py-8 text-center rounded-xl border border-dashed border-slate-300 bg-[#F5F7FA] space-y-2">
          <p className="text-xs font-semibold text-slate-700">
            Belum ada perangkat WA Sales yang terhubung.
          </p>
          <p className="text-[11px] text-slate-500">
            Klik tombol <b>&quot;+ Hubungkan WA Sales Baru&quot;</b> untuk mendaftarkan nomor WA sales dan scan QR langsung di sini.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {devices.map((dev) => {
            const isConnected = dev.connection_status === "connected";
            const busyAction = busyMap[dev.id];
            const canUseFonnteActions = Boolean(dev.has_token);

            return (
              <div
                key={dev.id}
                className="rounded-xl border border-slate-200 bg-[#F5F7FA]/60 p-4 flex flex-col justify-between gap-3"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-bold text-sm text-[#0F1C2E] truncate">
                        {dev.sales?.name || "Sales"}
                      </div>
                      <div className="text-xs font-mono text-slate-600">{dev.display_phone}</div>
                      {dev.label && (
                        <div className="text-[11px] text-slate-500 truncate mt-0.5">
                          Device: {dev.label} ({dev.provider || "FONNTE"})
                        </div>
                      )}
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold shrink-0 ${
                        isConnected
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-rose-100 text-rose-700"
                      }`}
                    >
                      {isConnected ? (
                        <>
                          <Wifi className="w-3 h-3" /> Terhubung
                        </>
                      ) : (
                        <>
                          <WifiOff className="w-3 h-3" /> Terputus
                        </>
                      )}
                    </span>
                  </div>

                  {/* Package & Expiry metadata */}
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-600 pt-1 border-t border-slate-200/80">
                    <span>
                      Paket: <b>{dev.fonnte_package || "-"}</b>
                    </span>
                    {dev.fonnte_expired && (
                      <span>
                        Aktif s/d: <b>{dev.fonnte_expired}</b>
                      </span>
                    )}
                    {dev.fonnte_quota && (
                      <span>
                        Kuota: <b>{dev.fonnte_quota}</b>
                      </span>
                    )}
                  </div>
                </div>

                {/* Actions */}
                <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-200/80">
                  {!isConnected && canUseFonnteActions && (
                    <button
                      type="button"
                      onClick={() => setQrDevice(dev)}
                      disabled={Boolean(busyAction)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#00A8E8] text-white text-[11px] font-bold hover:bg-[#0090c7] disabled:opacity-50 cursor-pointer"
                    >
                      <QrCode className="w-3.5 h-3.5" /> Scan QR / Hubungkan
                    </button>
                  )}

                  {canUseFonnteActions && (
                    <button
                      type="button"
                      onClick={() => handleCheckStatus(dev)}
                      disabled={Boolean(busyAction)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 text-slate-700 text-[11px] font-semibold hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                    >
                      {busyAction === "status" ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <RefreshCw className="w-3.5 h-3.5" />
                      )}
                      Cek Status
                    </button>
                  )}

                  {isConnected && canUseFonnteActions && (
                    <button
                      type="button"
                      onClick={() => handleDisconnect(dev)}
                      disabled={Boolean(busyAction)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-rose-300 text-rose-700 text-[11px] font-semibold hover:bg-rose-50 disabled:opacity-50 cursor-pointer"
                    >
                      {busyAction === "disconnect" ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Unplug className="w-3.5 h-3.5" />
                      )}
                      Putuskan
                    </button>
                  )}

                  {canUseFonnteActions && (
                    <button
                      type="button"
                      onClick={() => handleSyncWebhook(dev)}
                      disabled={Boolean(busyAction)}
                      title="Sinkronkan Webhook URL produksi ke Fonnte"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 text-slate-700 text-[11px] font-semibold hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                    >
                      {busyAction === "webhook" ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Webhook className="w-3.5 h-3.5" />
                      )}
                      Sync Webhook
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => handleDeleteDevice(dev)}
                    disabled={Boolean(busyAction)}
                    title="Hapus perangkat dari daftar"
                    aria-label="Hapus perangkat"
                    className="ml-auto inline-flex items-center justify-center p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 disabled:opacity-50 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* QR & Pairing Code Modal */}
      <WaQrPairingModal
        device={qrDevice}
        onClose={() => setQrDevice(null)}
        onConnected={() => {
          loadDevices();
          onDevicesChanged?.();
        }}
      />
    </div>
  );
}
