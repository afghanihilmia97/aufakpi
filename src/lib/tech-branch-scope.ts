import { createClient } from "@supabase/supabase-js";
import { createServerSupabase } from "@/lib/supabase/server";
import type { UserProfile } from "@/types/database";

export interface TechBranchScope {
  unrestricted: boolean;
  allowedBranchIds: string[];
  allowedBranchNames: string[];
}

function getScopeDb() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (url && serviceKey) {
    return createClient(url, serviceKey, { auth: { persistSession: false } });
  }
  return createServerSupabase();
}

/**
 * Mengambil daftar cabang yang diizinkan untuk user Divisi Teknisi:
 * - ADMIN & MANAGER_TEKNISI: unrestricted (semua cabang)
 * - KEPALA_TEKNISI: semua cabang di tech_user_branches (fallback ke tech_technicians.branch_id)
 * - TEKNISI: cabang di tech_user_branches (fallback ke tech_technicians.branch_id);
 *   FALLBACK WAJIB: jika kosong, kembalikan semua cabang aktif agar dropdown Cabang tidak pernah kosong.
 */
export async function getTechBranchScope(profile: UserProfile): Promise<TechBranchScope> {
  if (profile.role === "ADMIN" || profile.role === "MANAGER_TEKNISI") {
    return { unrestricted: true, allowedBranchIds: [], allowedBranchNames: [] };
  }

  const db = getScopeDb();
  const branchIdSet = new Set<string>();
  const branchNameSet = new Set<string>();

  const [ubRes, techRes] = await Promise.all([
    db
      .from("tech_user_branches")
      .select("branch_id, branch:branch_id(id, name)")
      .eq("user_id", profile.id),
    db
      .from("tech_technicians")
      .select("branch_id, branch:branch_id(id, name)")
      .eq("user_id", profile.id)
      .maybeSingle(),
  ]);

  if (!ubRes.error && Array.isArray(ubRes.data)) {
    for (const row of ubRes.data) {
      if (row.branch_id) branchIdSet.add(row.branch_id);
      const rel = row.branch as unknown as { id?: string; name?: string } | { id?: string; name?: string }[] | null;
      const bObj = Array.isArray(rel) ? rel[0] : rel;
      if (bObj?.name) branchNameSet.add(bObj.name.trim());
    }
  }

  // Fallback ke cabang utama di tech_technicians jika tech_user_branches kosong
  if (branchIdSet.size === 0 && !techRes.error && techRes.data) {
    if (techRes.data.branch_id) branchIdSet.add(techRes.data.branch_id);
    const rel = techRes.data.branch as unknown as { id?: string; name?: string } | { id?: string; name?: string }[] | null;
    const bObj = Array.isArray(rel) ? rel[0] : rel;
    if (bObj?.name) branchNameSet.add(bObj.name.trim());
  }

  // Jika branch_id ada tapi relasi nama belum ter-resolve, muat langsung dari tech_branches
  if (branchIdSet.size > 0 && branchNameSet.size === 0) {
    const { data: matchedBranches } = await db
      .from("tech_branches")
      .select("id, name")
      .in("id", Array.from(branchIdSet));
    for (const b of matchedBranches || []) {
      if (b.name) branchNameSet.add(b.name.trim());
    }
  }

  // FALLBACK WAJIB untuk TEKNISI: jika belum ada cabang ter-assign, kembalikan semua cabang aktif
  if (profile.role === "TEKNISI" && branchIdSet.size === 0) {
    const { data: allActive } = await db
      .from("tech_branches")
      .select("id, name")
      .eq("is_active", true)
      .order("name", { ascending: true });
    for (const b of allActive || []) {
      if (b.id) branchIdSet.add(b.id);
      if (b.name) branchNameSet.add(b.name.trim());
    }
    return {
      unrestricted: true,
      allowedBranchIds: Array.from(branchIdSet),
      allowedBranchNames: Array.from(branchNameSet),
    };
  }

  return {
    unrestricted: false,
    allowedBranchIds: Array.from(branchIdSet),
    allowedBranchNames: Array.from(branchNameSet),
  };
}

export function isBranchNameAllowed(scope: TechBranchScope, branchName?: string | null): boolean {
  if (scope.unrestricted) return true;
  if (!branchName) return false;
  const target = branchName.trim().toLowerCase();
  return scope.allowedBranchNames.some((n) => n.toLowerCase() === target);
}

export function isBranchIdAllowed(scope: TechBranchScope, branchId?: string | null): boolean {
  if (scope.unrestricted) return true;
  if (!branchId) return false;
  return scope.allowedBranchIds.includes(branchId);
}
