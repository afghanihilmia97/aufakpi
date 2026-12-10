import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { getSessionProfile, hasRole, logAudit } from "@/lib/auth-server";
import type { UserRole } from "@/types/database";

const MANAGE_ROLES: UserRole[] = ["ADMIN", "MANAGER_MARKETING", "MANAGER_SALES"];
const TARGET_ROLE_VALUES = ["SALES", "MARKETING", "MANAGER_SALES", "MANAGER_MARKETING"] as const;

const patchAnnouncementSchema = z.object({
  title: z.string().trim().min(3, "Judul minimal 3 karakter").max(200).optional(),
  content: z.string().trim().min(3, "Isi pengumuman minimal 3 karakter").max(4000).optional(),
  category: z.enum(["INFO", "WARNING", "URGENT"]).optional(),
  target_roles: z.array(z.enum(TARGET_ROLE_VALUES)).min(1, "Pilih minimal 1 target penerima").optional(),
  is_active: z.boolean().optional(),
  expires_at: z
    .preprocess((v) => (v === "" ? null : v), z.string().nullable().optional())
    .transform((v) => {
      if (v === undefined) return undefined;
      if (v === null) return null;
      if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return `${v}T23:59:59+07:00`;
      const d = new Date(v);
      return Number.isNaN(d.getTime()) ? null : d.toISOString();
    }),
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
  if (!hasRole(profile, MANAGE_ROLES)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  if (!id) return NextResponse.json({ error: "ID wajib diisi." }, { status: 400 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Format JSON tidak valid." }, { status: 400 });
  }

  const parsed = patchAnnouncementSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Validasi update gagal." },
      { status: 400 }
    );
  }

  const updatePayload: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };
  if (parsed.data.title !== undefined) updatePayload.title = parsed.data.title;
  if (parsed.data.content !== undefined) updatePayload.content = parsed.data.content;
  if (parsed.data.category !== undefined) updatePayload.category = parsed.data.category;
  if (parsed.data.target_roles !== undefined) {
    updatePayload.target_roles = Array.from(new Set(parsed.data.target_roles));
  }
  if (typeof parsed.data.is_active === "boolean") updatePayload.is_active = parsed.data.is_active;
  if (parsed.data.expires_at !== undefined) updatePayload.expires_at = parsed.data.expires_at;

  const admin = getAdminSupabase();
  const { data, error } = await admin
    .from("announcements")
    .update(updatePayload)
    .eq("id", id)
    .select("*")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await logAudit({
    actor: profile,
    action: "UPDATE",
    entity_type: "announcements",
    entity_id: id,
    new_data: updatePayload,
  });

  return NextResponse.json({ data });
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, MANAGE_ROLES)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  if (!id) return NextResponse.json({ error: "ID wajib diisi." }, { status: 400 });

  const admin = getAdminSupabase();
  const { error } = await admin.from("announcements").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await logAudit({
    actor: profile,
    action: "DELETE",
    entity_type: "announcements",
    entity_id: id,
  });

  return NextResponse.json({ deleted: true });
}
