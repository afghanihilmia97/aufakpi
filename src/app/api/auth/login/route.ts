import { NextResponse } from "next/server";
import { z } from "zod";
import { createServerSupabase } from "@/lib/supabase/server";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

const loginSchema = z.object({
  nip: z.string().trim().min(1, "NIP wajib diisi.").max(64),
  password: z.string().min(1, "Password wajib diisi.").max(128),
});

export async function POST(request: Request) {
  const ip = getClientIp(request);
  const ipRl = await checkRateLimit({ key: `login:ip:${ip}`, limit: 10, windowSeconds: 600 });
  if (!ipRl.allowed) {
    return NextResponse.json(
      { error: "Terlalu banyak percobaan login. Coba lagi beberapa menit lagi." },
      { status: 429, headers: { "Retry-After": String(ipRl.retryAfterSeconds) } }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Format permintaan tidak valid." }, { status: 400 });
  }

  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "NIP atau password tidak valid." },
      { status: 400 }
    );
  }

  const normalizedNip = parsed.data.nip.toLowerCase();
  const nipRl = await checkRateLimit({ key: `login:nip:${normalizedNip}`, limit: 10, windowSeconds: 600 });
  if (!nipRl.allowed) {
    return NextResponse.json(
      { error: "Terlalu banyak percobaan login untuk NIP ini. Coba lagi nanti." },
      { status: 429, headers: { "Retry-After": String(nipRl.retryAfterSeconds) } }
    );
  }

  const supabase = await createServerSupabase();
  const internalEmail = `${normalizedNip}@nip.local`;
  const { data, error: authErr } = await supabase.auth.signInWithPassword({
    email: internalEmail,
    password: parsed.data.password,
  });

  if (authErr || !data.user) {
    return NextResponse.json({ error: "NIP atau password tidak valid." }, { status: 401 });
  }

  const { data: profile } = await supabase
    .from("users")
    .select("is_active, role")
    .eq("id", data.user.id)
    .maybeSingle();

  if (profile && !profile.is_active) {
    await supabase.auth.signOut();
    return NextResponse.json({ error: "Akun Anda sedang dinonaktifkan." }, { status: 403 });
  }

  return NextResponse.json({ ok: true, role: profile?.role || null });
}
