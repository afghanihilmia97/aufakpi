import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { getSessionProfile, hasRole, logAudit } from "@/lib/auth-server";
import { getTechBranchScope, isBranchNameAllowed } from "@/lib/tech-branch-scope";
import type { UserRole } from "@/types/database";

const ALLOWED_ROLES: UserRole[] = ["ADMIN", "MANAGER_TEKNISI", "KEPALA_TEKNISI"];

const optStr = (max = 2000) =>
  z.preprocess((v) => (v === "" ? null : v), z.string().trim().max(max).nullable().optional());
const optUuid = z.preprocess((v) => (v === "" ? null : v), z.string().uuid().nullable().optional());

const patchCustomerVisitSchema = z.object({
  visit_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  rental_machine_id: optUuid,
  client_name: z.string().trim().min(2).max(200).optional(),
  branch_name: z.string().trim().min(2).max(120).optional(),
  location: optStr(300),
  machine_type: optStr(120),
  sn: optStr(100),
  pic_name: optStr(120),
  pic_phone: optStr(60),
  visitor_name: z.string().trim().min(2).max(160).optional(),
  visit_purpose: z.string().trim().min(2).max(160).optional(),
  satisfaction_level: z.enum(["PUAS", "CUKUP", "KELUHAN"]).optional(),
  status: z.enum(["TERJADWAL", "SELESAI", "DIBATALKAN"]).optional(),
  notes: optStr(3000),
  photo_url: optStr(1000),
});

function getAdminSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );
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

  const parsed = patchCustomerVisitSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Validasi update gagal." },
      { status: 400 }
    );
  }

  const admin = getAdminSupabase();
  const { data: existing } = await admin
    .from("tech_customer_visits")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (!existing) return NextResponse.json({ error: "Data visit customer tidak ditemukan." }, { status: 404 });

  const scope = await getTechBranchScope(profile);
  if (!scope.unrestricted) {
    if (!isBranchNameAllowed(scope, existing.branch_name)) {
      return NextResponse.json({ error: "Anda tidak memiliki izin mengubah data di luar cabang wilayah Anda." }, { status: 403 });
    }
    if (parsed.data.branch_name && !isBranchNameAllowed(scope, parsed.data.branch_name)) {
      return NextResponse.json({ error: "Anda tidak dapat memindahkan data ke cabang di luar wilayah Anda." }, { status: 403 });
    }
  }

  const updates = {
    ...parsed.data,
    updated_at: new Date().toISOString(),
  };

  const { data, error } = await admin
    .from("tech_customer_visits")
    .update(updates)
    .eq("id", id)
    .select("*")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  // Kirim notifikasi ke Manager Teknisi jika status kepuasan baru diubah menjadi KELUHAN
  if (parsed.data.satisfaction_level === "KELUHAN" && existing.satisfaction_level !== "KELUHAN") {
    try {
      const { data: managers } = await admin
        .from("users")
        .select("id")
        .eq("role", "MANAGER_TEKNISI")
        .eq("is_active", true);
      const targets = (managers || []).map((m) => m.id).filter((id) => id !== profile.id);
      if (targets.length > 0) {
        const notePreview = data.notes ? ` Catatan: ${String(data.notes).slice(0, 140)}` : "";
        await admin.from("user_notifications").insert(
          targets.map((uid) => ({
            user_id: uid,
            type: "CUSTOMER_COMPLAINT",
            title: `Keluhan Customer Existing: ${data.client_name}`,
            message: `${data.visitor_name} (${data.branch_name}) menandai keluhan pada visit customer.${notePreview}`,
            reference_id: data.id,
            link_url: "/teknisi/visit-customer",
            is_read: false,
            created_by: profile.id,
          }))
        );
      }
    } catch {
      // Ignore notification error
    }
  }

  await logAudit({
    actor: profile,
    action: "UPDATE",
    entity_type: "tech_customer_visits",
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
  if (!hasRole(profile, ALLOWED_ROLES)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const admin = getAdminSupabase();
  const { data: existing } = await admin
    .from("tech_customer_visits")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (!existing) return NextResponse.json({ error: "Data visit customer tidak ditemukan." }, { status: 404 });

  const scope = await getTechBranchScope(profile);
  if (!scope.unrestricted && !isBranchNameAllowed(scope, existing.branch_name)) {
    return NextResponse.json({ error: "Anda tidak memiliki izin menghapus data di luar cabang wilayah Anda." }, { status: 403 });
  }

  const { error } = await admin.from("tech_customer_visits").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await logAudit({
    actor: profile,
    action: "DELETE",
    entity_type: "tech_customer_visits",
    entity_id: id,
    old_data: existing,
  });

  return NextResponse.json({ deleted: true });
}
