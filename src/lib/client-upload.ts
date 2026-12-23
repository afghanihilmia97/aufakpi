"use client";

import { createClient } from "@/lib/supabase/client";

export interface CompressOptions {
  preserveTransparency?: boolean;
}

/**
 * Kompres file gambar di browser via HTML5 Canvas sebelum diunggah ke Supabase Storage.
 * - Foto kamera HP (3-10 MB) otomatis turun ke ~80-180 KB (maxWidth 1280px, JPEG 0.72).
 * - Tanda tangan PNG transparan: maxWidth 800px, WebP/PNG ringan.
 * - File non-gambar (misal PDF): dikembalikan apa adanya.
 */
export async function compressImageFile(
  file: File,
  maxWidth = 1280,
  quality = 0.72,
  options?: CompressOptions
): Promise<File> {
  if (!file.type || !file.type.startsWith("image/")) {
    return file;
  }

  // Jangan kompres ulang gambar yang sudah sangat kecil (< 90 KB) kecuali dimensi diminta sangat kecil
  const isSignature = Boolean(options?.preserveTransparency);
  const targetMax = isSignature ? Math.min(maxWidth, 800) : maxWidth;

  if (typeof window === "undefined" || typeof document === "undefined") {
    return file;
  }

  const objUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Gagal memproses gambar untuk kompresi."));
      el.src = objUrl;
    });

    const origW = img.naturalWidth || img.width;
    const origH = img.naturalHeight || img.height;
    if (!origW || !origH) return file;

    const longestSide = Math.max(origW, origH);
    const scale = longestSide > targetMax ? targetMax / longestSide : 1;
    const targetW = Math.max(1, Math.round(origW * scale));
    const targetH = Math.max(1, Math.round(origH * scale));

    // Jika file sudah kecil (< 90 KB) dan tidak perlu resize, langsung pakai file asli
    if (scale === 1 && file.size <= 90 * 1024) {
      return file;
    }

    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;

    const outputMime = isSignature ? "image/webp" : "image/jpeg";
    if (outputMime === "image/jpeg") {
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(0, 0, targetW, targetH);
    }
    ctx.drawImage(img, 0, 0, targetW, targetH);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), outputMime, isSignature ? 0.8 : quality)
    );

    if (!blob) return file;

    // Jika hasil kompresi kebetulan tidak lebih kecil dan tidak di-resize, pakai file asli
    if (scale === 1 && blob.size >= file.size) {
      return file;
    }

    const ext = outputMime === "image/webp" ? "webp" : "jpg";
    const baseName = file.name.replace(/\.[^.]+$/, "") || "upload";
    return new File([blob], `${baseName}.${ext}`, {
      type: outputMime,
      lastModified: Date.now(),
    });
  } catch {
    return file;
  } finally {
    URL.revokeObjectURL(objUrl);
  }
}

export interface DirectUploadOptions {
  maxWidth?: number;
  quality?: number;
  preserveTransparency?: boolean;
  scope?: "public" | "private";
}

/**
 * Kompres gambar di client lalu unggah LANGSUNG ke Supabase Storage via Signed Upload URL.
 * Payload file TIDAK pernah melewati server Vercel (menghemat >95% Fast Origin Transfer Incoming).
 */
export async function uploadFileDirectToSupabase(
  file: File,
  bucket = "transaction-proofs",
  folder = "general",
  options?: DirectUploadOptions
): Promise<string> {
  if (!file) throw new Error("File wajib dipilih.");
  if (file.size > 20 * 1024 * 1024) {
    throw new Error("Ukuran file maksimal 20MB.");
  }

  const prepared = await compressImageFile(
    file,
    options?.maxWidth ?? (options?.preserveTransparency ? 800 : 1280),
    options?.quality ?? 0.72,
    { preserveTransparency: options?.preserveTransparency }
  );

  if (prepared.size > 5 * 1024 * 1024) {
    throw new Error("Ukuran file setelah kompresi masih melebihi 5MB.");
  }

  const contentType = prepared.type || "image/jpeg";

  const signRes = await fetch("/api/storage/signed-upload", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      bucket,
      folder,
      contentType,
      scope: options?.scope,
    }),
  });
  const signJson = await signRes.json();
  if (!signRes.ok || !signJson.token || !signJson.path || !signJson.bucket) {
    throw new Error(signJson.error || "Gagal menyiapkan sesi upload langsung.");
  }

  const supabase = createClient();
  const { error: uploadErr } = await supabase.storage
    .from(String(signJson.bucket))
    .uploadToSignedUrl(String(signJson.path), String(signJson.token), prepared, {
      contentType,
      upsert: true,
    });

  if (uploadErr) {
    throw new Error(`Gagal mengunggah file ke storage: ${uploadErr.message}`);
  }

  return String(signJson.publicUrl);
}
