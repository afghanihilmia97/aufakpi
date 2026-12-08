import { NextResponse } from "next/server";
import { createServerSupabase } from "@/lib/supabase/server";
import { getSessionProfile } from "@/lib/auth-server";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

const ALLOWED_MIME_TO_EXT: Record<string, string[]> = {
  "image/jpeg": ["jpg", "jpeg"],
  "image/png": ["png"],
  "image/webp": ["webp"],
  "application/pdf": ["pdf"],
};

export async function POST(request: Request) {
  const rl = await checkRateLimit({ key: `upload:${getClientIp(request)}`, limit: 25, windowSeconds: 600 });
  if (!rl.allowed) {
    return NextResponse.json({ error: "Terlalu banyak upload dalam waktu singkat. Coba lagi sebentar lagi." }, { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } });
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

  const safeExt = allowedExts[0];
  const path = `${profile.id}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${safeExt}`;
  const buffer = Buffer.from(await file.arrayBuffer());

  const supabase = await createServerSupabase();
  const { error } = await supabase.storage.from("transaction-proofs").upload(path, buffer, {
    contentType: mime,
    upsert: false,
  });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const { data: pub } = supabase.storage.from("transaction-proofs").getPublicUrl(path);
  return NextResponse.json({ url: pub.publicUrl });
}
