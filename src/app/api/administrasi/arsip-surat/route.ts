import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { getSessionProfile, hasRole, logAudit } from "@/lib/auth-server";
import type { UserRole } from "@/types/database";

const ALLOWED_ROLES: UserRole[] = ["ADMIN", "ADMINISTRASI"];
const ROMAN_MONTHS = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];

const optStr = (max = 1500) =>
  z.preprocess((v) => (v === "" ? null : v), z.string().trim().max(max).nullable().optional());
const optDate = z.preprocess(
  (v) => (v === "" ? null : v),
  z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional()
);

const createLetterSchema = z.object({
  letter_number: optStr(100),
  letter_type: z.enum(["KONTRAK_SEWA", "SURAT_TUGAS", "SURAT_TEGURAN", "SURAT_KUASA", "LAINNYA"]).default("KONTRAK_SEWA"),
  subject: z.string().trim().min(3, "Perihal / Judul surat wajib diisi").max(300),
  client_or_target: optStr(200),
  branch_name: z.string().trim().min(2).max(120).default("Pusat"),
  issue_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  expiry_date: optDate,
  file_url: optStr(1000),
  notes: optStr(1500),
});

const patchLetterSchema = createLetterSchema.partial().extend({
  id: z.string().uuid("ID surat tidak valid"),
});

function getAdminSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );
}

async function generateNextLetterNumber(admin: ReturnType<typeof getAdminSupabase>, issueDate: string) {
  const [yearStr, monthStr] = issueDate.split("-");
  const roman = ROMAN_MONTHS[Math.max(0, Math.min(11, Number(monthStr) - 1))] || "I";
  const suffix = `/AJI-ADM/${roman}/${yearStr}`;
  const { data } = await admin
    .from("adm_letters")
    .select("letter_number")
    .ilike("letter_number", `%${suffix}`)
    .limit(100);
  let maxSeq = 0;
  for (const r of data || []) {
    const seqPart = String(r.letter_number || "").split("/")[0];
    const n = parseInt(seqPart, 10);
    if (!Number.isNaN(n) && n > maxSeq) maxSeq = n;
  }
  return `${String(maxSeq + 1).padStart(3, "0")}${suffix}`;
}

export async function GET() {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, ALLOWED_ROLES)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const todayIso = new Date().toISOString().slice(0, 10);
  const admin = getAdminSupabase();

  const [branchesRes, lettersRes, nextLetterNumber] = await Promise.all([
    admin.from("tech_branches").select("id, code, name").eq("is_active", true).order("name", { ascending: true }),
    admin.from("adm_letters").select("*").order("issue_date", { ascending: false }).order("created_at", { ascending: false }).limit(2000),
    generateNextLetterNumber(admin, todayIso),
  ]);

  if (lettersRes.error) return NextResponse.json({ error: lettersRes.error.message }, { status: 500 });

  return NextResponse.json({
    branches: branchesRes.data || [],
    letters: lettersRes.data || [],
    nextLetterNumber,
  });
}

export async function POST(request: Request) {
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

  const parsed = createLetterSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Validasi surat gagal." }, { status: 400 });
  }

  const todayIso = new Date().toISOString().slice(0, 10);
  const issueDate = parsed.data.issue_date || todayIso;
  const admin = getAdminSupabase();
  const letterNumber = parsed.data.letter_number || (await generateNextLetterNumber(admin, issueDate));

  const payload = {
    letter_number: letterNumber,
    letter_type: parsed.data.letter_type,
    subject: parsed.data.subject,
    client_or_target: parsed.data.client_or_target || null,
    branch_name: parsed.data.branch_name,
    issue_date: issueDate,
    expiry_date: parsed.data.expiry_date || null,
    file_url: parsed.data.file_url || null,
    notes: parsed.data.notes || null,
    created_by: profile.id,
  };

  const { data, error } = await admin.from("adm_letters").insert(payload).select("*").single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await logAudit({ actor: profile, action: "CREATE", entity_type: "adm_letters", entity_id: data.id, new_data: payload });
  return NextResponse.json({ data }, { status: 201 });
}

export async function PATCH(request: Request) {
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

  const parsed = patchLetterSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Validasi update gagal." }, { status: 400 });
  }

  const { id, ...updates } = parsed.data;
  const admin = getAdminSupabase();
  const { data, error } = await admin.from("adm_letters").update(updates).eq("id", id).select("*").single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await logAudit({ actor: profile, action: "UPDATE", entity_type: "adm_letters", entity_id: id, new_data: updates });
  return NextResponse.json({ data });
}

export async function DELETE(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, ALLOWED_ROLES)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  if (!id) return NextResponse.json({ error: "ID wajib diisi." }, { status: 400 });

  const admin = getAdminSupabase();
  const { error } = await admin.from("adm_letters").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await logAudit({ actor: profile, action: "DELETE", entity_type: "adm_letters", entity_id: id });
  return NextResponse.json({ deleted: true });
}
