import { NextResponse } from "next/server";
import { z } from "zod";
import { createServerSupabase } from "@/lib/supabase/server";
import { getSessionProfile, logAudit } from "@/lib/auth-server";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

const schema = z.object({
  current_password: z.string().min(1, "Password lama wajib diisi."),
  new_password: z.string().min(8, "Password baru minimal 8 karakter."),
});

export async function POST(request: Request) {
  const rl = await checkRateLimit({ key: `chgpw:${getClientIp(request)}`, limit: 5, windowSeconds: 600 });
  if (!rl.allowed) {
    return NextResponse.json({ error: "Terlalu banyak percobaan ganti password. Coba lagi nanti." }, { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } });
  }
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const parsed = schema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Input password tidak valid." }, { status: 400 });
  }

  const supabase = await createServerSupabase();

  // Verifikasi password lama sebelum mengizinkan penggantian password
  const { error: verifyErr } = await supabase.auth.signInWithPassword({
    email: profile.email,
    password: parsed.data.current_password,
  });
  if (verifyErr) {
    return NextResponse.json({ error: "Password lama tidak sesuai." }, { status: 400 });
  }

  const { error } = await supabase.auth.updateUser({ password: parsed.data.new_password });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await logAudit({ actor: profile, action: "UPDATE", entity_type: "password", entity_id: profile.id });
  return NextResponse.json({ message: "Password berhasil diperbarui." });
}
