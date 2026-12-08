import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { createServerSupabase } from "@/lib/supabase/server";
import { getSessionProfile } from "@/lib/auth-server";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

const ALLOWED_MIME_TO_EXT: Record<string, string[]> = {
  "image/jpeg": ["jpg", "jpeg"],
  "image/png": ["png"],
  "image/webp": ["webp"],
  "application/pdf": ["pdf"],
};

const PRIVATE_DOC_ROLES = new Set([
  "HRD",
  "TAX",
  "MANAGER_FINANCE",
  "STAFF_FINANCE",
  "MANAGER_AR",
  "STAFF_AR",
  "ADMINISTRASI",
  "OWNER",
  "SEKRETARIS_OWNER",
]);

function matchesMagicBytes(mime: string, buf: Buffer): boolean {
  if (mime === "image/jpeg") {
    return buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (mime === "image/png") {
    return (
      buf.length >= 8 &&
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47 &&
      buf[4] === 0x0d &&
      buf[5] === 0x0a &&
      buf[6] === 0x1a &&
      buf[7] === 0x0a
    );
  }
  if (mime === "image/webp") {
    return (
      buf.length >= 12 &&
      buf.subarray(0, 4).toString("ascii") === "RIFF" &&
      buf.subarray(8, 12).toString("ascii") === "WEBP"
    );
  }
  if (mime === "application/pdf") {
    return buf.length >= 5 && buf.subarray(0, 5).toString("ascii") === "%PDF-";
  }
  return false;
}

function getAdminSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
}

export async function POST(request: Request) {
  const rl = await checkRateLimit({ key: `upload:${getClientIp(request)}`, limit: 25, windowSeconds: 600 });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Terlalu banyak upload dalam waktu singkat. Coba lagi sebentar lagi." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const formData = await request.formData();
  const file = formData.get("file") as File | null;
  if (!file) return NextResponse.json({ error: "File wajib diunggah." }, { status: 400 });
  if (file.size > 5 * 1024 * 1024) return NextResponse.json({ error: "Ukuran file maksimal 5MB." }, { status: 400 });

  const mime = (file.type || "").toLowerCase();
  const allowedExts = ALLOWED_MIME_TO_EXT[mime];
  const rawExt = (file.name.split(".").pop() || "").toLowerCase().replace(/[^a-z0-9]/g, "");

  if (!allowedExts || !allowedExts.includes(rawExt)) {
    return NextResponse.json(
      { error: "Format file tidak diizinkan. Hanya menerima JPG, PNG, WebP, atau PDF." },
      { status: 400 }
    );
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  if (!matchesMagicBytes(mime, buffer)) {
    return NextResponse.json(
      { error: "Isi file tidak sesuai dengan format yang diizinkan (validasi signature gagal)." },
      { status: 400 }
    );
  }

  const safeExt = allowedExts[0];
  const requestedScope = String(formData.get("scope") || "").toLowerCase();
  const usePrivateBucket = requestedScope === "private" || PRIVATE_DOC_ROLES.has(profile.role);

  if (usePrivateBucket) {
    const admin = getAdminSupabase();
    if (admin) {
      const bucketName = "private-documents";
      const roleFolder = profile.role.toLowerCase();
      const privPath = `${roleFolder}/${profile.id}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${safeExt}`;

      let uploadRes = await admin.storage.from(bucketName).upload(privPath, buffer, {
        contentType: mime,
        upsert: false,
      });

      // Auto-create private bucket jika belum tersedia di Supabase Storage
      if (uploadRes.error && /bucket.*not found/i.test(uploadRes.error.message)) {
        await admin.storage.createBucket(bucketName, { public: false });
        uploadRes = await admin.storage.from(bucketName).upload(privPath, buffer, {
          contentType: mime,
          upsert: false,
        });
      }

      if (!uploadRes.error) {
        return NextResponse.json({
          url: `/api/upload/file?path=${encodeURIComponent(privPath)}`,
          private: true,
        });
      }
    }
  }

  const path = `${profile.id}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${safeExt}`;
  const supabase = await createServerSupabase();
  const { error } = await supabase.storage.from("transaction-proofs").upload(path, buffer, {
    contentType: mime,
    upsert: false,
  });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const { data: pub } = supabase.storage.from("transaction-proofs").getPublicUrl(path);
  return NextResponse.json({ url: pub.publicUrl, private: false });
}
