import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { getSessionProfile, hasRole, logAudit } from "@/lib/auth-server";
import { getTechBranchScope, isBranchNameAllowed } from "@/lib/tech-branch-scope";
import { getArBranchScope, isArBranchAllowed } from "@/lib/ar-helpers";
import type { UserProfile, UserRole } from "@/types/database";

const ALLOWED_ROLES: UserRole[] = [
  "ADMIN",
  "MANAGER_TEKNISI",
  "KEPALA_TEKNISI",
  "TEKNISI",
  "MANAGER_AR",
  "STAFF_AR",
];
const UNRESTRICTED_ROLES: UserRole[] = ["ADMIN", "MANAGER_TEKNISI", "MANAGER_AR"];

const optStr = (max = 1500) =>
  z.preprocess((v) => (v === "" ? null : v), z.string().trim().max(max).nullable().optional());
const optUuid = z.preprocess((v) => (v === "" ? null : v), z.string().uuid().nullable().optional());
const optDate = z.preprocess(
  (v) => (v === "" ? null : v),
  z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional()
);

const patchDistSchema = z.object({
  invoice_id: optUuid,
  invoice_number: z.string().trim().min(2).max(100).optional(),
  client_name: z.string().trim().min(2).max(200).optional(),
  branch_name: z.string().trim().min(2).max(120).optional(),
  location: optStr(300),
  billing_period: optStr(20),
  assigned_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  delivered_date: optDate,
  assigned_user_id: optUuid,
  courier_name: optStr(160),
  recipient_name: optStr(160),
  pic_penerima: optStr(160),
  status: z.enum(["MENUNGGU_ANTAR", "DIANTAR", "DITERIMA_KLIEN", "GAGAL_ANTAR"]).optional(),
  proof_photo_url: optStr(1000),
  notes: optStr(1500),
});

function getAdminSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );
}

async function resolveScope(profile: UserProfile) {
  if (UNRESTRICTED_ROLES.includes(profile.role)) {
    return { unrestricted: true, allowedBranchNames: [] as string[] };
  }
  if (profile.role === "STAFF_AR") return getArBranchScope(profile);
  return getTechBranchScope(profile);
}

function checkBranchAllowed(
  scope: { unrestricted: boolean; allowedBranchNames: string[] },
  branchName?: string | null
) {
  if (scope.unrestricted) return true;
  return isBranchNameAllowed({ ...scope, allowedBranchIds: [] }, branchName) ||
    isArBranchAllowed({ ...scope, allowedBranchIds: [] }, branchName);
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, ALLOWED_ROLES)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Format JSON tidak valid." }, { status: 400 });
  }

  const parsed = patchDistSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Validasi update gagal." },
      { status: 400 }
    );
  }

  const admin = getAdminSupabase();
  const { data: existing } = await admin
    .from("tech_invoice_distributions")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (!existing) return NextResponse.json({ error: "Data distribusi tidak ditemukan." }, { status: 404 });

  const scope = await resolveScope(profile);
  if (!scope.unrestricted) {
    const isAssignedSelf = profile.role === "TEKNISI" && existing.assigned_user_id === profile.id;
    if (!isAssignedSelf && !checkBranchAllowed(scope, existing.branch_name)) {
      return NextResponse.json({ error: "Anda tidak memiliki izin mengubah data di luar cabang wilayah Anda." }, { status: 403 });
    }
    if (parsed.data.branch_name && !checkBranchAllowed(scope, parsed.data.branch_name)) {
      return NextResponse.json({ error: "Tidak dapat memindahkan tugas ke cabang di luar wilayah Anda." }, { status: 403 });
    }
  }

  const { pic_penerima, ...restData } = parsed.data;
  const updates: Record<string, unknown> = {
    ...restData,
    updated_at: new Date().toISOString(),
  };

  if (pic_penerima !== undefined) {
    updates.recipient_name = pic_penerima || null;
  }

  // Jika courier_name diubah manual tanpa assigned_user_id, cocokkan otomatis ke users atau simpan NULL
  if (parsed.data.courier_name !== undefined && parsed.data.assigned_user_id === undefined) {
    const cleanCourier = parsed.data.courier_name ? parsed.data.courier_name.trim() : "";
    if (!cleanCourier) {
      updates.assigned_user_id = null;
    } else {
      const { data: matchedUser } = await admin
        .from("users")
        .select("id")
        .in("role", ["TEKNISI", "KEPALA_TEKNISI"])
        .eq("is_active", true)
        .ilike("full_name", cleanCourier)
        .limit(1)
        .maybeSingle();
      updates.assigned_user_id = matchedUser?.id || null;
    }
  }

  if (parsed.data.status === "DITERIMA_KLIEN" && !parsed.data.delivered_date && !existing.delivered_date) {
    updates.delivered_date = new Date().toISOString().slice(0, 10);
  }

  const { data, error } = await admin
    .from("tech_invoice_distributions")
    .update(updates)
    .eq("id", id)
    .select("*")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  // Sinkronisasi ke AR: jika status menjadi DITERIMA_KLIEN dan invoice_id terisi, ubah DRAFT -> TERKIRIM
  if (data.status === "DITERIMA_KLIEN" && data.invoice_id) {
    try {
      const { data: inv } = await admin
        .from("ar_invoices")
        .select("id, status")
        .eq("id", data.invoice_id)
        .maybeSingle();
      if (inv && inv.status === "DRAFT") {
        await admin.from("ar_invoices").update({ status: "TERKIRIM" }).eq("id", data.invoice_id);
      }
    } catch {
      // Ignore sync error
    }
  }

  await logAudit({
    actor: profile,
    action: "UPDATE",
    entity_type: "tech_invoice_distributions",
    entity_id: id,
    old_data: existing,
    new_data: updates,
  });

  return NextResponse.json({ data });
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, ["ADMIN", "MANAGER_TEKNISI", "KEPALA_TEKNISI", "MANAGER_AR", "STAFF_AR"])) {
    return NextResponse.json({ error: "Anda tidak memiliki izin menghapus tugas distribusi." }, { status: 403 });
  }

  const admin = getAdminSupabase();
  const { data: existing } = await admin
    .from("tech_invoice_distributions")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (!existing) return NextResponse.json({ error: "Data distribusi tidak ditemukan." }, { status: 404 });

  const scope = await resolveScope(profile);
  if (!scope.unrestricted && !checkBranchAllowed(scope, existing.branch_name)) {
    return NextResponse.json({ error: "Anda tidak memiliki izin menghapus data di luar cabang wilayah Anda." }, { status: 403 });
  }

  const { error } = await admin.from("tech_invoice_distributions").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await logAudit({
    actor: profile,
    action: "DELETE",
    entity_type: "tech_invoice_distributions",
    entity_id: id,
    old_data: existing,
  });

  return NextResponse.json({ deleted: true });
}
