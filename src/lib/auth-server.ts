import { cache } from "react";
import { createClient } from "@supabase/supabase-js";
import { createServerSupabase } from "@/lib/supabase/server";
import type { UserProfile, UserRole } from "@/types/database";

function getServiceSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
}

export const getSessionProfile = cache(async (): Promise<UserProfile | null> => {
  const supabase = await createServerSupabase();
  let userId: string | null = null;

  const { data: userData } = await supabase.auth.getUser();
  if (userData?.user?.id) {
    userId = userData.user.id;
  } else {
    // Fallback jika getUser() gagal sesaat (mis. token baru saja dirotasi antar tab/request paralel)
    const { data: sessionData } = await supabase.auth.getSession();
    userId = sessionData?.session?.user?.id ?? null;
  }

  if (!userId) return null;

  // Gunakan service role untuk membaca profil user setelah identitas auth terverifikasi
  // agar tidak pernah gagal karena policy RLS atau PGRST116
  const db = getServiceSupabase() || supabase;
  const { data: profile } = await db
    .from("users")
    .select("id, nip, username, full_name, email, role, is_active")
    .eq("id", userId)
    .maybeSingle();

  if (!profile || !profile.is_active) return null;

  let sales_id: string | null = null;
  let marketing_id: string | null = null;
  let is_acoid_manager = false;

  if (profile.role === "SALES") {
    const { data: s } = await db.from("sales").select("id").eq("user_id", userId).maybeSingle();
    sales_id = s?.id ?? null;
  } else if (profile.role === "MARKETING") {
    const { data: m } = await db
      .from("marketing")
      .select("id, is_acoid_manager")
      .eq("user_id", userId)
      .maybeSingle();
    marketing_id = m?.id ?? null;
    is_acoid_manager = Boolean(m?.is_acoid_manager);
  }

  return { ...profile, sales_id, marketing_id, is_acoid_manager } as UserProfile;
});

export async function logAudit(params: {
  actor: UserProfile;
  action: string;
  entity_type: string;
  entity_id?: string | null;
  old_data?: unknown;
  new_data?: unknown;
}) {
  const supabase = await createServerSupabase();
  await supabase.from("audit_logs").insert({
    actor_id: params.actor.id,
    actor_name: params.actor.full_name,
    actor_role: params.actor.role,
    action: params.action,
    entity_type: params.entity_type,
    entity_id: params.entity_id ?? null,
    old_data: params.old_data ?? null,
    new_data: params.new_data ?? null,
  });
}

export function hasRole(profile: UserProfile | null, allowed: UserRole[]): boolean {
  return !!profile && allowed.includes(profile.role);
}
