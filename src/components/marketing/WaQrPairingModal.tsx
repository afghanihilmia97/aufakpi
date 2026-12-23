"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Check,
  CheckCircle2,
  Copy,
  KeyRound,
  Loader2,
  QrCode,
  RefreshCw,
  Smartphone,
  X,
} from "lucide-react";

export interface WaManagedDevice {
  id: string;
  sales_id: string;
  phone_number_id: string;
  display_phone: string;
  label?: string | null;
  provider?: string | null;
  is_active?: boolean;
  connection_status?: string | null;
  fonnte_package?: string | null;
  fonnte_quota?: string | null;
  fonnte_expired?: string | null;
  fonnte_messages?: number | null;
  webhook_synced_at?: string | null;
  last_status_checked_at?: string | null;
  has_token?: boolean;
  sales?: { id: string; name: string; regional_id?: number } | null;
}

interface WaQrPairingModalProps {
  device: WaManagedDevice | null;
  onClose: () => void;
  onConnected: () => void;
}

const QR_REFRESH_SECONDS = 20;

export default function WaQrPairingModal({
  device,
  onClose,
  onConnected,
}: WaQrPairingModalProps) {
  const [activeTab, setActiveTab] = useState<"qr" | "code">("qr");
  const [qrBase64, setQrBase64] = useState<string | null>(null);
  const [qrLoading, setQrLoading] = useState(false);
  const [qrError, setQrError] = useState("");
  const [countdown, setCountdown] = useState(QR_REFRESH_SECONDS);

  const [pairingPhone, setPairingPhone] = useState("");
  const [pairingCode, setPairingCode] = useState<string | null>(null);
  const [pairingLoading, setPairingLoading] = useState(false);
  const [pairingError, setPairingError] = useState("");
  const [copiedCode, setCopiedCode] = useState(false);

  const [connectedSuccess, setConnectedSuccess] = useState(false);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleSuccessConnected = useCallback(() => {
    setConnectedSuccess(true);
    onConnected();
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    closeTimerRef.current = setTimeout(() => {
      onClose();
    }, 2000);
  }, [onConnected, onClose]);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    };
  }, []);

  // Reset state whenever a new device opens
  useEffect(() => {
    if (!device) return;
    setActiveTab("qr");
    setQrBase64(null);
    setQrError("");
    setCountdown(QR_REFRESH_SECONDS);
    const digits = (device.phone_number_id || device.display_phone || "").replace(/\D/g, "");
    setPairingPhone(digits.startsWith("0") ? `62${digits.slice(1)}` : digits);
    setPairingCode(null);
    setPairingError("");
    setConnectedSuccess(false);
  }, [device]);

  // Escape key to close modal
  useEffect(() => {
    if (!device) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [device, onClose]);

  const fetchQr = useCallback(async () => {
    if (!device || connectedSuccess) return;
    setQrLoading(true);
    setQrError("");
    try {
      const res = await fetch("/api/marketing/wa-devices/qr", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ device_id: device.id, type: "qr" }),
      });
      const json = await res.json();
      if (json.alreadyConnected) {
        handleSuccessConnected();
        return;
      }
      if (!res.ok || !json.qrBase64) {
        setQrError(json.error || "Gagal memuat QR Code.");
      } else {
        setQrBase64(json.qrBase64);
        setCountdown(QR_REFRESH_SECONDS);
      }
    } catch {
      setQrError("Gagal menghubungi server untuk memuat QR Code.");
    } finally {
      setQrLoading(false);
    }
  }, [device, connectedSuccess, handleSuccessConnected]);

  // Load initial QR when on QR tab
  useEffect(() => {
    if (!device || activeTab !== "qr" || connectedSuccess) return;
    fetchQr();
  }, [device, activeTab, connectedSuccess, fetchQr]);

  // 20-second countdown auto-refresh for QR tab (paused when tab is hidden)
  useEffect(() => {
    if (!device || activeTab !== "qr" || connectedSuccess) return;
    const interval = setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState !== "visible") return;
      setCountdown((prev) => {
        if (prev <= 1) {
          fetchQr();
          return QR_REFRESH_SECONDS;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [device, activeTab, connectedSuccess, fetchQr]);

  // Auto-detect connection every 4 seconds while modal is open and tab is visible
  useEffect(() => {
    if (!device || connectedSuccess) return;
    const poll = setInterval(async () => {
      if (typeof document !== "undefined" && document.visibilityState !== "visible") return;
      try {
        const res = await fetch(
          `/api/marketing/wa-devices/status?device_id=${encodeURIComponent(device.id)}`,
          { cache: "no-store" }
        );
        if (!res.ok) return;
        const json = await res.json();
        if (json.device_status === "connect") {
          handleSuccessConnected();
        }
      } catch {
        // Ignore transient polling errors
      }
    }, 4000);
    return () => clearInterval(poll);
  }, [device, connectedSuccess, handleSuccessConnected]);

  async function handleRequestPairingCode(e: React.FormEvent) {
    e.preventDefault();
    if (!device) return;
    setPairingLoading(true);
    setPairingError("");
    setPairingCode(null);
    try {
      const res = await fetch("/api/marketing/wa-devices/qr", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          device_id: device.id,
          type: "code",
          whatsapp: pairingPhone,
        }),
      });
      const json = await res.json();
      if (json.alreadyConnected) {
        handleSuccessConnected();
        return;
      }
      if (!res.ok || !json.pairingCode) {
        setPairingError(json.error || "Gagal meminta Kode Pairing.");
      } else {
        setPairingCode(json.pairingCode);
      }
    } catch {
      setPairingError("Gagal menghubungi server untuk meminta Kode Pairing.");
    } finally {
      setPairingLoading(false);
    }
  }

  function handleCopyPairingCode() {
    if (!pairingCode || typeof navigator === "undefined") return;
    navigator.clipboard.writeText(pairingCode);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1800);
  }

  if (!device) return null;

  const qrImgSrc = qrBase64
    ? qrBase64.startsWith("data:image")
      ? qrBase64
      : `data:image/png;base64,${qrBase64}`
    : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="wa-qr-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden">
        {/* Header */}
        <div className="bg-[#0F1C2E] text-white px-5 py-4 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h3 id="wa-qr-modal-title" className="font-bold text-base truncate">
              Hubungkan WhatsApp Sales
            </h3>
            <p className="text-xs text-slate-300 truncate mt-0.5">
              {device.sales?.name || "Sales"} ({device.display_phone}) | {device.label || "Fonnte"}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal"
            className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          {connectedSuccess ? (
            <div className="py-10 text-center space-y-3">
              <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-10 h-10" />
              </div>
              <div className="text-lg font-extrabold text-emerald-700">
                WhatsApp Berhasil Terhubung!
              </div>
              <p className="text-xs text-slate-600">
                Perangkat {device.display_phone} sudah aktif dan siap menerima pesan ke Live Inbox. Modal akan tertutup otomatis...
              </p>
            </div>
          ) : (
            <>
              {/* Tabs */}
              <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-xl">
                <button
                  type="button"
                  onClick={() => setActiveTab("qr")}
                  className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    activeTab === "qr"
                      ? "bg-[#0F1C2E] text-white shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <QrCode className="w-4 h-4" /> Scan QR Code
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab("code")}
                  className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    activeTab === "code"
                      ? "bg-[#0F1C2E] text-white shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <KeyRound className="w-4 h-4" /> Kode Pairing (Tanpa Kamera)
                </button>
              </div>

              {activeTab === "qr" ? (
                <div className="space-y-4">
                  {/* 3-Step Guide */}
                  <ol className="bg-[#F5F7FA] border border-slate-200 rounded-xl p-3.5 text-xs text-slate-700 space-y-1.5 list-decimal list-inside">
                    <li>Buka aplikasi <b>WhatsApp</b> di HP Sales.</li>
                    <li>
                      Ketuk <b>Perangkat Tertaut</b> lalu pilih <b>Tautkan Perangkat</b>.
                    </li>
                    <li>Arahkan kamera HP ke QR Code di bawah ini.</li>
                  </ol>

                  {/* QR Container */}
                  <div className="flex flex-col items-center justify-center">
                    <div className="w-60 h-60 rounded-2xl border-2 border-slate-200 bg-white p-3 flex items-center justify-center shadow-xs">
                      {qrLoading && !qrImgSrc ? (
                        <div className="flex flex-col items-center gap-2 text-slate-500">
                          <Loader2 className="w-7 h-7 animate-spin text-[#00A8E8]" />
                          <span className="text-xs font-medium">Memuat QR Code...</span>
                        </div>
                      ) : qrError ? (
                        <div className="text-center px-3 space-y-2">
                          <p className="text-xs font-semibold text-rose-600">{qrError}</p>
                          <button
                            type="button"
                            onClick={fetchQr}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#0F1C2E] text-white text-xs font-semibold hover:bg-[#1a2d47] cursor-pointer"
                          >
                            <RefreshCw className="w-3.5 h-3.5" /> Coba Lagi
                          </button>
                        </div>
                      ) : qrImgSrc ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={qrImgSrc}
                          alt="QR Code WhatsApp Sales"
                          className="w-full h-full object-contain rounded-lg"
                        />
                      ) : null}
                    </div>

                    <div className="mt-3 flex items-center justify-between w-full max-w-xs text-xs text-slate-600">
                      <span>Auto-refresh dalam <b>{countdown} dtk</b></span>
                      <button
                        type="button"
                        onClick={fetchQr}
                        disabled={qrLoading}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 bg-white font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${qrLoading ? "animate-spin" : ""}`} />
                        Refresh QR
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="bg-[#F5F7FA] border border-slate-200 rounded-xl p-3.5 text-xs text-slate-700 space-y-1">
                    <div className="font-bold text-[#0F1C2E] flex items-center gap-1.5">
                      <Smartphone className="w-4 h-4 text-[#00A8E8]" /> Tautkan dengan Nomor Telepon
                    </div>
                    <p>
                      Di HP Sales, buka <b>WhatsApp &gt; Perangkat Tertaut &gt; Tautkan Perangkat &gt; Tautkan dengan nomor telepon saja</b>, lalu masukkan kode 8 digit di bawah.
                    </p>
                  </div>

                  <form onSubmit={handleRequestPairingCode} className="space-y-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Nomor WhatsApp Sales (format 628xxx)
                      </label>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          required
                          value={pairingPhone}
                          onChange={(e) => setPairingPhone(e.target.value)}
                          placeholder="6281234567890"
                          className="flex-1 px-3 py-2 rounded-xl border border-slate-300 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-[#00A8E8]"
                        />
                        <button
                          type="submit"
                          disabled={pairingLoading}
                          className="px-4 py-2 rounded-xl bg-[#00A8E8] text-white text-xs font-bold hover:bg-[#0090c7] disabled:opacity-50 inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          {pairingLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                          Minta Kode 8 Digit
                        </button>
                      </div>
                    </div>
                  </form>

                  {pairingError && (
                    <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700">
                      {pairingError}
                    </div>
                  )}

                  {pairingCode && (
                    <div className="p-4 rounded-2xl bg-[#F5F7FA] border border-slate-200 text-center space-y-2.5">
                      <div className="text-xs font-semibold text-slate-600">
                        Masukkan Kode Pairing Ini di WhatsApp HP Sales:
                      </div>
                      <div className="font-mono text-3xl font-extrabold tracking-widest text-[#0F1C2E] select-all">
                        {pairingCode}
                      </div>
                      <button
                        type="button"
                        onClick={handleCopyPairingCode}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        {copiedCode ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-600" /> Kode Tersalin
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" /> Salin Kode
                          </>
                        )}
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Live polling footer */}
              <div className="pt-2 border-t border-slate-200 flex items-center justify-between text-[11px] text-slate-500">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-[#00A8E8] animate-pulse" />
                  Menunggu koneksi dari HP Sales (cek otomatis tiap 4 detik)...
                </span>
                <button
                  type="button"
                  onClick={onClose}
                  className="text-slate-600 font-semibold hover:text-slate-900 cursor-pointer"
                >
                  Tutup
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
