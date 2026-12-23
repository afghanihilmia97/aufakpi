import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getSessionProfile } from "@/lib/auth-server";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const ALLOWED_BUCKETS = new Set(["transaction-proofs", "attendance-photos", "private-documents"]);

const ALLOWED_MIME_TO_EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
};

const PRIVATE_DOC_ROLES = new Set([
  "HRD",
  "TAX",
  "MANAGER_FINANCE",
  "STAFF_FINANCE",
  "MANAGER_AR",
  "STAFF_AR",
  "ADMINISTRASI",
  "SEKRETARIS_OWNER",
]);

function getAdminSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
}

function getWibDateStr(): string {
  const wib = new Date(Date.now() + 7 * 60 * 60 * 1000);
  return wib.toISOString().slice(0, 10);
}

function sanitizeSegment(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, "")
    .slice(0, 48);
}

export async function POST(request: Request) {
  const rl = await checkRateLimit({
    key: `signed-upload:${getClientIp(request)}`,
    limit: 60,
    windowSeconds: 600,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Terlalu banyak permintaan upload. Coba lagi sebentar lagi." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const admin = getAdminSupabase();
  if (!admin) {
    return NextResponse.json({ error: "Konfigurasi Supabase Storage tidak tersedia." }, { status: 500 });
  }

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const contentType = String(body.contentType || "image/jpeg").trim().toLowerCase();
  const safeExt = ALLOWED_MIME_TO_EXT[contentType];
  if (!safeExt) {
    return NextResponse.json(
      { error: "Format file tidak diizinkan. Hanya menerima JPG, PNG, WebP, atau PDF." },
      { status: 400 }
    );
  }

  const requestedBucket = String(body.bucket || "transaction-proofs").trim();
  const requestedScope = String(body.scope || "").trim().toLowerCase();
  const folder = sanitizeSegment(String(body.folder || ""));

  let bucket = ALLOWED_BUCKETS.has(requestedBucket) ? requestedBucket : "transaction-proofs";
  if (
    bucket !== "attendance-photos" &&
    (requestedScope === "private" || PRIVATE_DOC_ROLES.has(profile.role))
  ) {
    bucket = "private-documents";
  }

  const rand = Math.random().toString(36).slice(2, 8);
  const stamp = `${Date.now()}-${rand}`;
  let path = "";

  if (bucket === "private-documents") {
    const roleFolder = sanitizeSegment(profile.role) || "user";
    path = `${roleFolder}/${profile.id}/${folder ? `${folder}-` : ""}${stamp}.${safeExt}`;
  } else if (bucket === "attendance-photos") {
    const dateStr = getWibDateStr();
    path = `${dateStr}/${profile.id}/${folder || "selfie"}-${stamp}.${safeExt}`;
  } else {
    path = `${folder ? `${folder}/` : ""}${profile.id}/${stamp}.${safeExt}`;
  }

  let signedRes = await admin.storage.from(bucket).createSignedUploadUrl(path);

  if (signedRes.error && /bucket.*not found/i.test(signedRes.error.message)) {
    await admin.storage.createBucket(bucket, { public: bucket !== "private-documents" });
    signedRes = await admin.storage.from(bucket).createSignedUploadUrl(path);
  }

  if (signedRes.error || !signedRes.data) {
    return NextResponse.json(
      { error: signedRes.error?.message || "Gagal membuat URL upload." },
      { status: 500 }
    );
  }

  const publicUrl =
    bucket === "private-documents"
      ? `/api/upload/file?path=${encodeURIComponent(path)}`
      : admin.storage.from(bucket).getPublicUrl(path).data.publicUrl;

  return NextResponse.json(
    {
      signedUrl: signedRes.data.signedUrl,
      token: signedRes.data.token,
      path: signedRes.data.path || path,
      bucket,
      publicUrl,
      private: bucket === "private-documents",
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
