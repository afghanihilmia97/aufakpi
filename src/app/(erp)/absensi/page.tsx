"use client";

import { uploadFileDirectToSupabase } from "@/lib/client-upload";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Camera,
  MapPin,
  Clock,
  CheckCircle2,
  LogIn,
  LogOut,
  AlertTriangle,
  RefreshCw,
  Building2,
  Briefcase,
  X,
  Upload,
  ExternalLink,
} from "lucide-react";

interface AttendanceRecord {
  id: string;
  attendance_date: string;
  work_mode: string;
  check_in: string | null;
  check_in_photo_url: string | null;
  check_in_lat: number | null;
  check_in_lng: number | null;
  check_out: string | null;
  check_out_photo_url: string | null;
  check_out_lat: number | null;
  check_out_lng: number | null;
  late_minutes: number;
  early_leave_minutes: number;
  status: string;
  notes: string | null;
}

interface ProfileInfo {
  id: string;
  full_name: string;
  role: string;
  division: string;
  branch_name: string;
}

const STATUS_BADGE: Record<string, string> = {
  HADIR: "bg-emerald-100 text-emerald-800 border-emerald-200",
  TERLAMBAT: "bg-amber-100 text-amber-800 border-amber-200",
  DINAS_LUAR: "bg-sky-100 text-sky-800 border-sky-200",
  IZIN: "bg-yellow-100 text-yellow-800 border-yellow-200",
  SAKIT: "bg-orange-100 text-orange-800 border-orange-200",
  CUTI: "bg-indigo-100 text-indigo-800 border-indigo-200",
  ALPHA: "bg-rose-100 text-rose-800 border-rose-200",
};

function formatWibClock(msUtc: number) {
  const wib = new Date(msUtc + 7 * 60 * 60 * 1000);
  const hh = String(wib.getUTCHours()).padStart(2, "0");
  const mm = String(wib.getUTCMinutes()).padStart(2, "0");
  const ss = String(wib.getUTCSeconds()).padStart(2, "0");
  const days = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
  const months = [
    "Januari", "Februari", "Maret", "April", "Mei", "Juni",
    "Juli", "Agustus", "September", "Oktober", "November", "Desember",
  ];
  const dateLabel = `${days[wib.getUTCDay()]}, ${wib.getUTCDate()} ${months[wib.getUTCMonth()]} ${wib.getUTCFullYear()}`;
  const shortDate = `${String(wib.getUTCDate()).padStart(2, "0")}/${String(wib.getUTCMonth() + 1).padStart(2, "0")}/${wib.getUTCFullYear()}`;
  return {
    timeStr: `${hh}:${mm}:${ss}`,
    hhmm: `${hh}:${mm}`,
    hours: wib.getUTCHours(),
    dateLabel,
    shortDate,
  };
}

function drawWatermarkedBlob(
  source: HTMLVideoElement | HTMLImageElement,
  meta: { name: string; dateStr: string; timeStr: string; gpsText: string; modeLabel: string }
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const srcW = source instanceof HTMLVideoElement ? source.videoWidth : source.naturalWidth;
    const srcH = source instanceof HTMLVideoElement ? source.videoHeight : source.naturalHeight;
    if (!srcW || !srcH) {
      reject(new Error("Frame kamera belum siap. Tunggu sebentar lalu coba lagi."));
      return;
    }

    const maxW = 720;
    const scale = srcW > maxW ? maxW / srcW : 1;
    const w = Math.round(srcW * scale);
    const h = Math.round(srcH * scale);

    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      reject(new Error("Canvas tidak didukung browser ini."));
      return;
    }

    ctx.drawImage(source, 0, 0, w, h);

    // Watermark bar rapi di bagian bawah
    const barH = Math.max(66, Math.round(h * 0.13));
    ctx.fillStyle = "rgba(15, 28, 46, 0.78)";
    ctx.fillRect(0, h - barH, w, barH);

    // Garis aksen cyan di atas bar watermark
    ctx.fillStyle = "#00A8E8";
    ctx.fillRect(0, h - barH, w, 3);

    const padX = Math.max(12, Math.round(w * 0.025));
    const fontTitle = Math.max(13, Math.round(w * 0.026));
    const fontSub = Math.max(11, Math.round(w * 0.02));

    ctx.fillStyle = "#FFFFFF";
    ctx.font = `bold ${fontTitle}px sans-serif`;
    ctx.fillText(`${meta.name}  •  ${meta.modeLabel}`, padX, h - barH + Math.round(barH * 0.42));

    ctx.fillStyle = "#E2E8F0";
    ctx.font = `${fontSub}px monospace`;
    ctx.fillText(
      `${meta.dateStr} ${meta.timeStr} WIB  |  ${meta.gpsText}`,
      padX,
      h - barH + Math.round(barH * 0.78)
    );

    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error("Gagal mengompresi foto selfie."));
          return;
        }
        resolve(blob);
      },
      "image/jpeg",
      0.7
    );
  });
}

export default function AbsensiHarianPage() {
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [todayRecord, setTodayRecord] = useState<AttendanceRecord | null>(null);
  const [history, setHistory] = useState<AttendanceRecord[]>([]);
  const [profileInfo, setProfileInfo] = useState<ProfileInfo | null>(null);

  // Synced server clock
  const [clockOffsetMs, setClockOffsetMs] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Form state
  const [workMode, setWorkMode] = useState<"KANTOR" | "DINAS_LUAR">("KANTOR");
  const [notes, setNotes] = useState("");

  // Camera state
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fallbackInputRef = useRef<HTMLInputElement | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState("");
  const [fallbackFile, setFallbackFile] = useState<File | null>(null);
  const [fallbackPreviewUrl, setFallbackPreviewUrl] = useState<string | null>(null);

  // GPS state
  const [gps, setGps] = useState<{ lat: number; lng: number } | null>(null);
  const [gpsStatus, setGpsStatus] = useState<"loading" | "ok" | "denied">("loading");

  // Early checkout confirmation modal
  const [earlyConfirmOpen, setEarlyConfirmOpen] = useState(false);

  // Lightbox photo modal
  const [previewPhoto, setPreviewPhoto] = useState<{ url: string; title: string } | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/absensi", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal memuat data absensi");
      setTodayRecord(json.todayRecord || null);
      setHistory(json.history || []);
      setProfileInfo(json.profileInfo || null);
      if (json.serverNowIso) {
        const serverTime = new Date(json.serverNowIso).getTime();
        if (!Number.isNaN(serverTime)) {
          setClockOffsetMs(serverTime - Date.now());
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Terjadi kesalahan");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Live 1-second WIB clock ticker
  useEffect(() => {
    const id = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(id);
  }, []);

  // Request GPS
  const requestGps = useCallback(() => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGpsStatus("denied");
      return;
    }
    setGpsStatus("loading");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGps({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setGpsStatus("ok");
      },
      () => {
        setGps(null);
        setGpsStatus("denied");
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 }
    );
  }, []);

  useEffect(() => {
    requestGps();
  }, [requestGps]);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  }, []);

  const startCamera = useCallback(async () => {
    setCameraError("");
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setCameraError(
        "Browser tidak mendukung kamera live. Gunakan tombol Fallback Kamera HP / Upload Foto di bawah."
      );
      return;
    }
    try {
      stopCamera();
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "user" },
          audio: false,
        });
      } catch (firstErr) {
        const firstName = firstErr instanceof DOMException ? firstErr.name : "";
        if (firstName === "OverconstrainedError" || firstName === "NotFoundError") {
          // Fallback untuk webcam PC/laptop yang tidak mendukung constraint facingMode: 'user'
          stream = await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: false,
          });
        } else {
          throw firstErr;
        }
      }

      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
      setCameraActive(true);
      setFallbackFile(null);
      if (fallbackPreviewUrl) {
        URL.revokeObjectURL(fallbackPreviewUrl);
        setFallbackPreviewUrl(null);
      }
    } catch (err) {
      const errName = err instanceof DOMException || err instanceof Error ? err.name : "";
      if (errName === "NotAllowedError" || errName === "PermissionDeniedError") {
        setCameraError(
          "Izin kamera ditolak browser. Klik ikon setelan di sebelah kiri URL lalu pilih Izinkan Kamera, kemudian klik Buka Kamera Live."
        );
      } else if (errName === "NotFoundError" || errName === "DevicesNotFoundError") {
        setCameraError(
          "Perangkat kamera tidak ditemukan di komputer/HP ini. Gunakan tombol Fallback Kamera HP / Upload Foto."
        );
      } else if (errName === "NotReadableError" || errName === "TrackStartError") {
        setCameraError(
          "Kamera sedang digunakan aplikasi lain. Tutup aplikasi lain lalu coba lagi."
        );
      } else {
        setCameraError(
          `Gagal membuka kamera live${errName ? ` (${errName})` : ""}. Gunakan tombol Fallback Kamera HP / Upload Foto di bawah.`
        );
      }
      setCameraActive(false);
    }
  }, [stopCamera, fallbackPreviewUrl]);

  const needsAttendanceAction = !todayRecord?.check_in || !todayRecord?.check_out;

  useEffect(() => {
    if (!loading && needsAttendanceAction) {
      startCamera();
    } else if (!needsAttendanceAction) {
      stopCamera();
    }
    return () => {
      stopCamera();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, needsAttendanceAction]);

  const handleFallbackFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (fallbackPreviewUrl) URL.revokeObjectURL(fallbackPreviewUrl);
    setFallbackFile(file);
    setFallbackPreviewUrl(URL.createObjectURL(file));
    stopCamera();
  };

  const wibClock = formatWibClock(nowMs + clockOffsetMs);

  const executeAttendance = async (action: "check_in" | "check_out") => {
    setSubmitting(true);
    setError("");
    setNotice("");
    try {
      const gpsText =
        gps !== null
          ? `GPS ${gps.lat.toFixed(5)}, ${gps.lng.toFixed(5)}`
          : "GPS tidak aktif";
      const modeLabel =
        action === "check_in"
          ? workMode === "DINAS_LUAR"
            ? "ABSEN MASUK (DINAS LUAR)"
            : "ABSEN MASUK (KANTOR)"
          : "ABSEN PULANG";

      let photoBlob: Blob;
      if (cameraActive && videoRef.current && videoRef.current.videoWidth > 0) {
        photoBlob = await drawWatermarkedBlob(videoRef.current, {
          name: profileInfo?.full_name || "Karyawan",
          dateStr: wibClock.shortDate,
          timeStr: wibClock.hhmm,
          gpsText,
          modeLabel,
        });
      } else if (fallbackFile) {
        const img = new Image();
        const objUrl = URL.createObjectURL(fallbackFile);
        try {
          await new Promise<void>((res, rej) => {
            img.onload = () => res();
            img.onerror = () => rej(new Error("Gagal membaca file foto."));
            img.src = objUrl;
          });
          photoBlob = await drawWatermarkedBlob(img, {
            name: profileInfo?.full_name || "Karyawan",
            dateStr: wibClock.shortDate,
            timeStr: wibClock.hhmm,
            gpsText,
            modeLabel,
          });
        } finally {
          URL.revokeObjectURL(objUrl);
        }
      } else {
        throw new Error(
          "Kamera belum aktif. Klik 'Buka Kamera' atau ambil foto lewat tombol Kamera HP."
        );
      }

      const selfieFile = new File([photoBlob], `selfie-${action}.jpg`, { type: "image/jpeg" });
      const photoUrl = await uploadFileDirectToSupabase(selfieFile, "attendance-photos", action, {
        maxWidth: 1080,
        quality: 0.72,
      });

      const res = await fetch("/api/absensi", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          work_mode: workMode,
          notes: notes.trim(),
          lat: gps ? gps.lat : null,
          lng: gps ? gps.lng : null,
          photo_url: photoUrl,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal menyimpan absensi");

      setNotes("");
      setFallbackFile(null);
      if (fallbackPreviewUrl) {
        URL.revokeObjectURL(fallbackPreviewUrl);
        setFallbackPreviewUrl(null);
      }
      setNotice(
        action === "check_in"
          ? `Absen Masuk berhasil dicatat pada pukul ${json.serverWibTime || wibClock.hhmm} WIB.`
          : `Absen Pulang berhasil dicatat pada pukul ${json.serverWibTime || wibClock.hhmm} WIB.`
      );
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memproses absensi");
    } finally {
      setSubmitting(false);
    }
  };

  const handleClickCheckOut = () => {
    if (wibClock.hours < 17) {
      setEarlyConfirmOpen(true);
      return;
    }
    executeAttendance("check_out");
  };

  const isCheckedIn = Boolean(todayRecord?.check_in);
  const isCheckedOut = Boolean(todayRecord?.check_out);

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      {/* Header Jam Digital Real-Time WIB */}
      <div className="bg-gradient-to-r from-[#0F1C2E] to-[#173252] text-white rounded-2xl p-5 sm:p-6 shadow-md">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 text-[#7DD3FC] text-xs font-semibold mb-2">
              <Clock className="w-3.5 h-3.5" />
              Jam Kerja: 08:00 - 17:00 WIB
            </div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
              Absensi Harian Karyawan
            </h1>
            <p className="text-xs sm:text-sm text-slate-300 mt-1">
              {profileInfo
                ? `${profileInfo.full_name} • ${profileInfo.division} • Cabang ${profileInfo.branch_name}`
                : "Memuat profil karyawan..."}
            </p>
          </div>
          <div className="sm:text-right bg-white/10 rounded-xl px-4 py-3 border border-white/10">
            <div className="text-2xl sm:text-3xl font-mono font-bold tracking-wider text-[#38BDF8]">
              {wibClock.timeStr} <span className="text-sm font-semibold text-white">WIB</span>
            </div>
            <div className="text-xs text-slate-200 mt-0.5">{wibClock.dateLabel}</div>
          </div>
        </div>
      </div>

      {error && (
        <div className="bg-rose-50 border border-rose-200 text-rose-700 px-4 py-3 rounded-xl text-sm flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-700 px-4 py-3 rounded-xl text-sm flex items-start gap-2">
          <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* Kartu Status Absen Hari Ini */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <h2 className="text-base font-bold text-[#0F1C2E]">Status Absensi Hari Ini</h2>
          {todayRecord ? (
            <span
              className={`px-3 py-1 rounded-full text-xs font-bold border ${
                STATUS_BADGE[todayRecord.status] || "bg-slate-100 text-slate-700 border-slate-200"
              }`}
            >
              {todayRecord.status === "TERLAMBAT"
                ? `TERLAMBAT +${todayRecord.late_minutes} menit`
                : todayRecord.status === "DINAS_LUAR"
                  ? "DINAS LUAR"
                  : todayRecord.status}
            </span>
          ) : (
            <span className="px-3 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-600 border border-slate-200">
              Belum Absen Masuk
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {/* Masuk */}
          <div className="rounded-xl border border-slate-200 bg-[#F5F7FA] p-4 flex items-center justify-between gap-3">
            <div>
              <div className="text-xs font-semibold text-slate-500 uppercase flex items-center gap-1.5">
                <LogIn className="w-3.5 h-3.5 text-emerald-600" /> Absen Masuk
              </div>
              <div className="text-xl font-bold text-[#0F1C2E] mt-1 font-mono">
                {todayRecord?.check_in ? `${todayRecord.check_in} WIB` : "--:--"}
              </div>
              {todayRecord?.work_mode && (
                <div className="text-xs text-slate-500 mt-0.5">
                  Mode: {todayRecord.work_mode === "DINAS_LUAR" ? "Dinas Luar" : "Kantor"}
                </div>
              )}
            </div>
            {todayRecord?.check_in_photo_url ? (
              <button
                type="button"
                onClick={() =>
                  setPreviewPhoto({
                    url: todayRecord.check_in_photo_url!,
                    title: `Foto Masuk (${todayRecord.check_in} WIB)`,
                  })
                }
                className="shrink-0 group relative"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={todayRecord.check_in_photo_url}
                  alt="Selfie Masuk"
                  className="w-16 h-16 rounded-lg object-cover border-2 border-emerald-400 shadow-sm group-hover:opacity-90"
                />
              </button>
            ) : (
              <div className="w-16 h-16 rounded-lg border border-dashed border-slate-300 bg-white flex items-center justify-center text-slate-300">
                <Camera className="w-5 h-5" />
              </div>
            )}
          </div>

          {/* Pulang */}
          <div className="rounded-xl border border-slate-200 bg-[#F5F7FA] p-4 flex items-center justify-between gap-3">
            <div>
              <div className="text-xs font-semibold text-slate-500 uppercase flex items-center gap-1.5">
                <LogOut className="w-3.5 h-3.5 text-[#00A8E8]" /> Absen Pulang
              </div>
              <div className="text-xl font-bold text-[#0F1C2E] mt-1 font-mono">
                {todayRecord?.check_out ? `${todayRecord.check_out} WIB` : "--:--"}
              </div>
              {todayRecord && todayRecord.early_leave_minutes > 0 && todayRecord.check_out && (
                <div className="text-xs text-amber-600 mt-0.5">
                  Pulang lebih awal {todayRecord.early_leave_minutes} menit
                </div>
              )}
            </div>
            {todayRecord?.check_out_photo_url ? (
              <button
                type="button"
                onClick={() =>
                  setPreviewPhoto({
                    url: todayRecord.check_out_photo_url!,
                    title: `Foto Pulang (${todayRecord.check_out} WIB)`,
                  })
                }
                className="shrink-0 group relative"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={todayRecord.check_out_photo_url}
                  alt="Selfie Pulang"
                  className="w-16 h-16 rounded-lg object-cover border-2 border-[#00A8E8] shadow-sm group-hover:opacity-90"
                />
              </button>
            ) : (
              <div className="w-16 h-16 rounded-lg border border-dashed border-slate-300 bg-white flex items-center justify-center text-slate-300">
                <Camera className="w-5 h-5" />
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Area Kamera Selfie Live & Aksi Absen */}
      {needsAttendanceAction ? (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-[#0F1C2E]">
                {!isCheckedIn ? "Kamera Selfie — Absen Masuk" : "Kamera Selfie — Absen Pulang"}
              </h2>
              <p className="text-xs text-slate-500">
                Foto otomatis diberi watermark Tanggal, Jam WIB, Nama & Koordinat GPS.
              </p>
            </div>
            {/* Status GPS */}
            <div className="flex items-center gap-2">
              {gpsStatus === "ok" && gps ? (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
                  <MapPin className="w-3.5 h-3.5" />
                  GPS Aktif ({gps.lat.toFixed(4)}, {gps.lng.toFixed(4)})
                </span>
              ) : gpsStatus === "loading" ? (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-slate-100 text-slate-600">
                  <MapPin className="w-3.5 h-3.5 animate-pulse" />
                  Mendeteksi GPS...
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-amber-50 text-amber-700 border border-amber-200">
                  <MapPin className="w-3.5 h-3.5" />
                  GPS tidak aktif
                </span>
              )}
              <button
                type="button"
                onClick={requestGps}
                title="Perbarui lokasi GPS"
                className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-start">
            {/* Preview Kamera */}
            <div className="space-y-3">
              <div className="relative w-full aspect-[4/3] bg-[#0F1C2E] rounded-xl overflow-hidden border border-slate-300 flex items-center justify-center">
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  autoPlay
                  className={`w-full h-full object-cover scale-x-[-1] ${
                    cameraActive ? "block" : "hidden"
                  }`}
                />
                {!cameraActive && fallbackPreviewUrl && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={fallbackPreviewUrl}
                    alt="Preview Selfie"
                    className="w-full h-full object-cover"
                  />
                )}
                {!cameraActive && !fallbackPreviewUrl && (
                  <div className="text-center p-6 text-slate-300 space-y-2">
                    <Camera className="w-10 h-10 mx-auto text-slate-400" />
                    <p className="text-xs">
                      {cameraError || "Menyalakan kamera depan..."}
                    </p>
                  </div>
                )}

                {/* Overlay jam live di sudut video */}
                <div className="absolute bottom-2 left-2 right-2 bg-[#0F1C2E]/75 backdrop-blur-sm text-white text-[11px] px-3 py-1.5 rounded-lg flex items-center justify-between">
                  <span className="truncate font-semibold">{profileInfo?.full_name || "..."}</span>
                  <span className="font-mono text-[#38BDF8] shrink-0 ml-2">{wibClock.timeStr} WIB</span>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={startCamera}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Camera className="w-3.5 h-3.5" />
                  {cameraActive ? "Muat Ulang Kamera" : "Buka Kamera Live"}
                </button>
                <button
                  type="button"
                  onClick={() => fallbackInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Fallback Kamera HP / Upload Foto
                </button>
                <input
                  ref={fallbackInputRef}
                  type="file"
                  accept="image/*"
                  capture="user"
                  onChange={handleFallbackFileChange}
                  className="hidden"
                />
              </div>
            </div>

            {/* Pengaturan Mode Kerja & Tombol Submit */}
            <div className="space-y-4">
              {!isCheckedIn && (
                <div>
                  <label className="block text-xs font-bold text-[#0F1C2E] uppercase mb-2">
                    Mode Kerja Hari Ini
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => setWorkMode("KANTOR")}
                      className={`p-3 rounded-xl border text-left transition-all flex items-start gap-2.5 ${
                        workMode === "KANTOR"
                          ? "border-[#00A8E8] bg-sky-50/70 ring-1 ring-[#00A8E8]"
                          : "border-slate-200 hover:bg-slate-50"
                      }`}
                    >
                      <Building2
                        className={`w-4 h-4 mt-0.5 shrink-0 ${
                          workMode === "KANTOR" ? "text-[#00A8E8]" : "text-slate-400"
                        }`}
                      />
                      <div>
                        <div className="text-sm font-bold text-[#0F1C2E]">Kantor</div>
                        <div className="text-[11px] text-slate-500">Hadir di kantor/cabang</div>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setWorkMode("DINAS_LUAR")}
                      className={`p-3 rounded-xl border text-left transition-all flex items-start gap-2.5 ${
                        workMode === "DINAS_LUAR"
                          ? "border-[#00A8E8] bg-sky-50/70 ring-1 ring-[#00A8E8]"
                          : "border-slate-200 hover:bg-slate-50"
                      }`}
                    >
                      <Briefcase
                        className={`w-4 h-4 mt-0.5 shrink-0 ${
                          workMode === "DINAS_LUAR" ? "text-[#00A8E8]" : "text-slate-400"
                        }`}
                      />
                      <div>
                        <div className="text-sm font-bold text-[#0F1C2E]">Dinas Luar</div>
                        <div className="text-[11px] text-slate-500">Kunjungan klien / lapangan</div>
                      </div>
                    </button>
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-[#0F1C2E] uppercase mb-1.5">
                  Catatan (Opsional)
                </label>
                <textarea
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder={
                    !isCheckedIn
                      ? "Contoh: Kunjungan ke PT ABC / lokasi lapangan..."
                      : "Contoh: Catatan aktivitas selesai hari ini..."
                  }
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#00A8E8]"
                />
              </div>

              {!isCheckedIn ? (
                <button
                  type="button"
                  disabled={submitting || (!cameraActive && !fallbackFile)}
                  onClick={() => executeAttendance("check_in")}
                  className="w-full py-3.5 px-4 rounded-xl bg-[#0F1C2E] hover:bg-[#173252] disabled:opacity-50 text-white font-bold text-sm shadow-sm flex items-center justify-center gap-2 transition-colors"
                >
                  <LogIn className="w-4 h-4 text-[#00A8E8]" />
                  {submitting ? "Mengunggah Foto & Menyimpan..." : "Ambil Foto & Absen Masuk"}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={submitting || (!cameraActive && !fallbackFile)}
                  onClick={handleClickCheckOut}
                  className="w-full py-3.5 px-4 rounded-xl bg-[#00A8E8] hover:bg-[#0284C7] disabled:opacity-50 text-white font-bold text-sm shadow-sm flex items-center justify-center gap-2 transition-colors"
                >
                  <LogOut className="w-4 h-4" />
                  {submitting ? "Mengunggah Foto & Menyimpan..." : "Ambil Foto & Absen Pulang"}
                </button>
              )}

              <p className="text-[11px] text-slate-400">
                * Waktu absensi menggunakan jam server WIB (Asia/Jakarta) secara otomatis.
              </p>
            </div>
          </div>
        </div>
      ) : (
        <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-5 flex items-center gap-3 text-emerald-800">
          <CheckCircle2 className="w-6 h-6 shrink-0 text-emerald-600" />
          <div>
            <div className="font-bold text-sm">Absensi Hari Ini Lengkap</div>
            <div className="text-xs text-emerald-700 mt-0.5">
              Anda sudah melakukan Absen Masuk ({todayRecord?.check_in} WIB) dan Absen Pulang (
              {todayRecord?.check_out} WIB). Terima kasih atas kerja kerasnya hari ini!
            </div>
          </div>
        </div>
      )}

      {/* Riwayat Absensi Saya (Bulan Ini) */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-[#0F1C2E]">Riwayat Absensi Saya (Bulan Ini)</h2>
            <p className="text-xs text-slate-500">Total {history.length} catatan kehadiran bulan berjalan.</p>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-[#F5F7FA] text-slate-600 text-xs uppercase border-b border-slate-200">
                <th className="py-3 px-4 text-left">Tanggal</th>
                <th className="py-3 px-4 text-left">Mode</th>
                <th className="py-3 px-4 text-left">Masuk</th>
                <th className="py-3 px-4 text-left">Pulang</th>
                <th className="py-3 px-4 text-left">Status</th>
                <th className="py-3 px-4 text-left">Catatan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-400">
                    Memuat riwayat absensi...
                  </td>
                </tr>
              ) : history.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-400">
                    Belum ada catatan absensi bulan ini.
                  </td>
                </tr>
              ) : (
                history.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-medium text-[#0F1C2E] whitespace-nowrap">
                      {r.attendance_date}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                      {r.work_mode === "DINAS_LUAR" ? "Dinas Luar" : "Kantor"}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        {r.check_in_photo_url && (
                          <button
                            type="button"
                            onClick={() =>
                              setPreviewPhoto({
                                url: r.check_in_photo_url!,
                                title: `Foto Masuk — ${r.attendance_date} (${r.check_in} WIB)`,
                              })
                            }
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={r.check_in_photo_url}
                              alt="Masuk"
                              className="w-9 h-9 rounded-md object-cover border border-slate-200"
                            />
                          </button>
                        )}
                        <div>
                          <div className="font-mono font-semibold text-slate-800">
                            {r.check_in || "-"}
                          </div>
                          {r.check_in_lat !== null && r.check_in_lng !== null && (
                            <a
                              href={`https://maps.google.com/?q=${r.check_in_lat},${r.check_in_lng}`}
                              target="_blank"
                              rel="noreferrer"
                              className="text-[11px] text-[#00A8E8] hover:underline inline-flex items-center gap-0.5"
                            >
                              Maps <ExternalLink className="w-2.5 h-2.5" />
                            </a>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        {r.check_out_photo_url && (
                          <button
                            type="button"
                            onClick={() =>
                              setPreviewPhoto({
                                url: r.check_out_photo_url!,
                                title: `Foto Pulang — ${r.attendance_date} (${r.check_out} WIB)`,
                              })
                            }
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={r.check_out_photo_url}
                              alt="Pulang"
                              className="w-9 h-9 rounded-md object-cover border border-slate-200"
                            />
                          </button>
                        )}
                        <div>
                          <div className="font-mono font-semibold text-slate-800">
                            {r.check_out || "-"}
                          </div>
                          {r.check_out_lat !== null && r.check_out_lng !== null && (
                            <a
                              href={`https://maps.google.com/?q=${r.check_out_lat},${r.check_out_lng}`}
                              target="_blank"
                              rel="noreferrer"
                              className="text-[11px] text-[#00A8E8] hover:underline inline-flex items-center gap-0.5"
                            >
                              Maps <ExternalLink className="w-2.5 h-2.5" />
                            </a>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span
                        className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-bold border ${
                          STATUS_BADGE[r.status] || "bg-slate-100 text-slate-700 border-slate-200"
                        }`}
                      >
                        {r.status === "TERLAMBAT"
                          ? `TERLAMBAT (+${r.late_minutes}m)`
                          : r.status === "DINAS_LUAR"
                            ? "DINAS LUAR"
                            : r.status}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 max-w-xs truncate">
                      {r.notes || "-"}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Konfirmasi Pulang Sebelum 17:00 WIB */}
      {earlyConfirmOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 shadow-xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-xl bg-amber-100 text-amber-700 shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-bold text-[#0F1C2E]">Konfirmasi Absen Pulang</h3>
                <p className="text-sm text-slate-600 mt-1">
                  Saat ini belum pukul 17:00 WIB ({wibClock.hhmm} WIB). Tetap lakukan Absen Pulang?
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEarlyConfirmOpen(false)}
                className="px-4 py-2 rounded-lg border border-slate-200 text-sm font-semibold text-slate-600 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => {
                  setEarlyConfirmOpen(false);
                  executeAttendance("check_out");
                }}
                className="px-4 py-2 rounded-lg bg-[#00A8E8] hover:bg-[#0284C7] text-white text-sm font-bold"
              >
                Ya, Tetap Absen Pulang
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Preview Foto Besar */}
      {previewPhoto && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
          onClick={() => setPreviewPhoto(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-xl w-full overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
              <div className="font-bold text-sm text-[#0F1C2E]">{previewPhoto.title}</div>
              <button
                type="button"
                onClick={() => setPreviewPhoto(null)}
                className="p-1 rounded-lg hover:bg-slate-100 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-3 bg-slate-950 flex justify-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={previewPhoto.url}
                alt={previewPhoto.title}
                className="max-h-[75vh] rounded-lg object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
