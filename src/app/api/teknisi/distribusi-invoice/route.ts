import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { getSessionProfile, hasRole, logAudit } from "@/lib/auth-server";
import { getTechBranchScope, isBranchNameAllowed } from "@/lib/tech-branch-scope";
import { getArBranchScope, isArBranchAllowed } from "@/lib/ar-helpers";
import { matchesYearMonth } from "@/lib/month-filter";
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
  z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal wajib YYYY-MM-DD").nullable().optional()
);

const createDistSchema = z.object({
  invoice_id: optUuid,
  invoice_number: z.string().trim().min(2, "Nomor invoice wajib diisi").max(100),
  client_name: z.string().trim().min(2, "Nama klien / PT wajib diisi").max(200),
  branch_name: z.string().trim().min(2, "Cabang wajib dipilih").max(120),
  location: optStr(300),
  billing_period: optStr(20),
  assigned_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal tugas wajib YYYY-MM-DD").optional(),
  delivered_date: optDate,
  assigned_user_id: optUuid,
  courier_name: optStr(160),
  recipient_name: optStr(160),
  pic_penerima: optStr(160),
  status: z.enum(["MENUNGGU_ANTAR", "DIANTAR", "DITERIMA_KLIEN", "GAGAL_ANTAR"]).default("MENUNGGU_ANTAR"),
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
    return { unrestricted: true, allowedBranchIds: [] as string[], allowedBranchNames: [] as string[] };
  }
  if (profile.role === "STAFF_AR") {
    return getArBranchScope(profile);
  }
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

async function syncArInvoiceSent(admin: ReturnType<typeof getAdminSupabase>, invoiceId?: string | null) {
  if (!invoiceId) return;
  try {
    const { data: inv } = await admin.from("ar_invoices").select("id, status").eq("id", invoiceId).maybeSingle();
    if (inv && inv.status === "DRAFT") {
      await admin.from("ar_invoices").update({ status: "TERKIRIM" }).eq("id", invoiceId);
    }
  } catch {
    // Jangan gagalkan operasi utama jika sync AR gagal
  }
}

export async function GET(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, ALLOWED_ROLES)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const branchParam = (searchParams.get("branch") || "ALL").trim();
  const yearParam = (searchParams.get("year") || "").trim();
  const monthParam = (searchParams.get("month") || searchParams.get("period") || "").trim();
  const statusParam = (searchParams.get("status") || "ALL").trim();

  const scope = await resolveScope(profile);
  const admin = getAdminSupabase();

  let distQuery = admin
    .from("tech_invoice_distributions")
    .select("*")
    .order("assigned_date", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(5000);

  if (statusParam !== "ALL") {
    distQuery = distQuery.eq("status", statusParam);
  }

  const [branchesRes, distRes, arInvRes, techUsersRes, ubRes, techMasterRes] = await Promise.all([
    admin.from("tech_branches").select("id, code, name, is_active").eq("is_active", true).order("name", { ascending: true }),
    distQuery,
    admin
      .from("ar_invoices")
      .select("id, invoice_number, client_name, branch_name, billing_period, status")
      .order("issue_date", { ascending: false })
      .limit(1000),
    admin
      .from("users")
      .select("id, full_name, role")
      .in("role", ["TEKNISI", "KEPALA_TEKNISI"])
      .eq("is_active", true)
      .order("full_name", { ascending: true }),
    admin.from("tech_user_branches").select("user_id, branch_id, branch:branch_id(name)"),
    admin
      .from("tech_technicians")
      .select("id, name, branch_id, branch:branch_id(name)")
      .eq("is_active", true)
      .order("name", { ascending: true }),
  ]);

  if (distRes.error) return NextResponse.json({ error: distRes.error.message }, { status: 500 });

  const rawBranches = branchesRes.data || [];
  const branches = scope.unrestricted
    ? rawBranches
    : rawBranches.filter((b) => scope.allowedBranchIds.includes(b.id) || checkBranchAllowed(scope, b.name));

  let rows = distRes.data || [];
  if (yearParam || monthParam) {
    rows = rows.filter(
      (r) =>
        matchesYearMonth(r.assigned_date, yearParam, monthParam) ||
        matchesYearMonth(r.billing_period, yearParam, monthParam)
    );
  }
  if (!scope.unrestricted) {
    rows = rows.filter((r) => {
      if (profile.role === "TEKNISI" && r.assigned_user_id === profile.id) return true;
      return checkBranchAllowed(scope, r.branch_name);
    });
  }
  if (branchParam !== "ALL") {
    rows = rows.filter((r) => String(r.branch_name || "").trim().toLowerCase() === branchParam.toLowerCase());
  }

  const arInvoices = (arInvRes.data || []).filter((inv) =>
    scope.unrestricted ? true : checkBranchAllowed(scope, inv.branch_name)
  );

  // Map branches for couriers so UI can display & scope them
  const branchNamesByUser = new Map<string, string[]>();
  for (const row of ubRes.data || []) {
    if (!row.user_id) continue;
    const rel = row.branch as unknown as { name?: string } | { name?: string }[] | null;
    const bObj = Array.isArray(rel) ? rel[0] : rel;
    if (bObj?.name) {
      const list = branchNamesByUser.get(row.user_id) || [];
      if (!list.includes(bObj.name)) list.push(bObj.name);
      branchNamesByUser.set(row.user_id, list);
    }
  }

  const userNameById = new Map<string, string>();
  for (const u of techUsersRes.data || []) {
    if (u.id && u.full_name) userNameById.set(u.id, u.full_name);
  }

  const couriers = (techUsersRes.data || [])
    .map((u) => ({
      id: u.id,
      full_name: u.full_name,
      role: u.role,
      branches: branchNamesByUser.get(u.id) || [],
    }))
    .filter((u) => {
      if (scope.unrestricted) return true;
      if (u.id === profile.id) return true;
      return u.branches.some((bn) => checkBranchAllowed(scope, bn));
    });

  // Gabungkan saran nama teknisi dari daftar akun & master data teknisi (deduplikasi)
  const suggestionSet = new Set<string>();
  const technicianSuggestions: string[] = [];
  for (const c of couriers) {
    const nm = String(c.full_name || "").trim();
    if (nm && !suggestionSet.has(nm.toLowerCase())) {
      suggestionSet.add(nm.toLowerCase());
      technicianSuggestions.push(nm);
    }
  }
  for (const t of techMasterRes.data || []) {
    const rel = t.branch as unknown as { name?: string } | { name?: string }[] | null;
    const bObj = Array.isArray(rel) ? rel[0] : rel;
    if (!scope.unrestricted && bObj?.name && !checkBranchAllowed(scope, bObj.name)) continue;
    const nm = String(t.name || "").trim();
    if (nm && !suggestionSet.has(nm.toLowerCase())) {
      suggestionSet.add(nm.toLowerCase());
      technicianSuggestions.push(nm);
    }
  }

  const enrichedRows = rows.map((r) => ({
    ...r,
    courier_name: r.courier_name || (r.assigned_user_id ? userNameById.get(r.assigned_user_id) || null : null),
    pic_penerima: r.recipient_name || null,
  }));

  return NextResponse.json({
    viewer: {
      id: profile.id,
      role: profile.role,
      full_name: profile.full_name,
      canDelete: profile.role !== "TEKNISI",
    },
    branches,
    arInvoices,
    couriers,
    technicianSuggestions,
    data: enrichedRows,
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

  const parsed = createDistSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Validasi tugas distribusi gagal." },
      { status: 400 }
    );
  }

  const scope = await resolveScope(profile);
  if (!scope.unrestricted) {
    if (scope.allowedBranchNames.length === 0) {
      return NextResponse.json(
        { error: "Wilayah cabang akun Anda belum diatur. Hubungi Manager untuk mengatur cabang." },
        { status: 403 }
      );
    }
    if (!checkBranchAllowed(scope, parsed.data.branch_name)) {
      return NextResponse.json(
        { error: "Anda tidak memiliki izin membuat tugas distribusi di luar cabang wilayah Anda." },
        { status: 403 }
      );
    }
  }

  const todayIso = new Date().toISOString().slice(0, 10);
  const admin = getAdminSupabase();

  const rawCourierName = parsed.data.courier_name ? parsed.data.courier_name.trim() : "";
  const courierName = rawCourierName || (profile.role === "TEKNISI" ? profile.full_name : null);

  let assignedUserId: string | null = parsed.data.assigned_user_id || null;
  if (!assignedUserId && courierName) {
    // Cocokkan otomatis dengan akun user (TEKNISI / KEPALA_TEKNISI) jika nama sama persis; jika manual -> NULL
    const { data: matchedUser } = await admin
      .from("users")
      .select("id")
      .in("role", ["TEKNISI", "KEPALA_TEKNISI"])
      .eq("is_active", true)
      .ilike("full_name", courierName)
      .limit(1)
      .maybeSingle();
    assignedUserId = matchedUser?.id || null;
  } else if (!assignedUserId && !rawCourierName && profile.role === "TEKNISI") {
    assignedUserId = profile.id;
  }

  const picPenerima = parsed.data.pic_penerima ?? parsed.data.recipient_name ?? null;

  const payload = {
    invoice_id: parsed.data.invoice_id || null,
    invoice_number: parsed.data.invoice_number,
    client_name: parsed.data.client_name,
    branch_name: parsed.data.branch_name,
    location: parsed.data.location || null,
    billing_period: parsed.data.billing_period || todayIso.slice(0, 7),
    assigned_date: parsed.data.assigned_date || todayIso,
    delivered_date: parsed.data.delivered_date || (parsed.data.status === "DITERIMA_KLIEN" ? todayIso : null),
    assigned_user_id: assignedUserId,
    courier_name: courierName,
    recipient_name: picPenerima,
    status: parsed.data.status,
    proof_photo_url: parsed.data.proof_photo_url || null,
    notes: parsed.data.notes || null,
    created_by: profile.id,
  };

  const { data, error } = await admin
    .from("tech_invoice_distributions")
    .insert(payload)
    .select("*")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  // Kirim notifikasi ke teknisi pengantar jika ditugaskan oleh orang lain
  if (assignedUserId && assignedUserId !== profile.id) {
    try {
      await admin.from("user_notifications").insert({
        user_id: assignedUserId,
        type: "INVOICE_DISTRIBUTION",
        title: `Tugas Distribusi Invoice: ${data.client_name}`,
        message: `Invoice ${data.invoice_number} (${data.branch_name}) ditugaskan untuk diantar.${data.location ? ` Lokasi: ${data.location}` : ""}`,
        reference_id: data.id,
        link_url: "/teknisi/distribusi-invoice",
        is_read: false,
        created_by: profile.id,
      });
    } catch {
      // Jangan gagalkan simpan tugas
    }
  }

  if (data.status === "DITERIMA_KLIEN" && data.invoice_id) {
    await syncArInvoiceSent(admin, data.invoice_id);
  }

  await logAudit({
    actor: profile,
    action: "CREATE",
    entity_type: "tech_invoice_distributions",
    entity_id: data.id,
    new_data: payload,
  });

  return NextResponse.json({ data }, { status: 201 });
}
