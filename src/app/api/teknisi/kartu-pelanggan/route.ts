import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { getSessionProfile, hasRole, logAudit } from "@/lib/auth-server";
import { getTechBranchScope, isBranchNameAllowed } from "@/lib/tech-branch-scope";
import type { UserRole } from "@/types/database";

const ALLOWED_ROLES: UserRole[] = ["ADMIN", "MANAGER_TEKNISI", "KEPALA_TEKNISI", "TEKNISI"];

function getAdminSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );
}

const optStr = (max = 1500) =>
  z.preprocess((v) => (v === "" ? null : v), z.string().trim().max(max).nullable().optional());

const optNullableInt = z.preprocess((v) => {
  if (v === undefined) return undefined;
  if (v === "" || v === null) return null;
  const n = typeof v === "string" ? Number(v.replace(/[^\d-]/g, "")) : Number(v);
  return Number.isFinite(n) ? Math.round(n) : null;
}, z.number().int().min(0).nullable().optional());

const createEntrySchema = z.object({
  rental_machine_id: z.string().uuid("Mesin wajib dipilih"),
  sn: z.string().trim().min(1, "SN mesin wajib diisi").max(120),
  client_pt: optStr(300),
  branch_name: z.string().trim().min(1, "Cabang wajib diisi").max(120),
  entry_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal wajib format YYYY-MM-DD"),
  time_in: optStr(30),
  time_out: optStr(30),
  kerusakan: optStr(1500),
  perbaikan: optStr(1500),
  suku_cadang: optStr(1000),
  status: z.enum(["PM", "CR", "Instalasi"]).default("PM"),
  counter_1: optNullableInt,
  counter_2: optNullableInt,
  technician_name: optStr(160),
});

const patchEntrySchema = createEntrySchema.partial().extend({
  id: z.string().uuid("ID entri tidak valid"),
});

export interface MergedCardEntry {
  id: string;
  source: "PM" | "SERVICE" | "MANUAL";
  source_id: string;
  tanggal: string;
  masuk: string;
  keluar: string;
  kerusakan: string;
  perbaikan: string;
  suku_cadang: string;
  status: string;
  counter_1: number | null;
  counter_2: number | null;
  technician_name: string;
  created_at: string;
}

export async function GET(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, ALLOWED_ROLES)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const machineId = (searchParams.get("machineId") || "").trim();
  const snParam = (searchParams.get("sn") || "").trim();

  const scope = await getTechBranchScope(profile);
  const admin = getAdminSupabase();

  // Muat seluruh mesin sewa sesuai isolasi cabang (paginasi sampai 10.000 baris)
  const allMachines: {
    id: string;
    sn: string;
    machine_type: string;
    category: string;
    client_pt: string;
    address?: string | null;
    branch_name: string;
    start_date?: string | null;
    no_bukti?: string | null;
    keterangan?: string | null;
  }[] = [];

  for (let from = 0; from < 10000; from += 1000) {
    let q = admin
      .from("tech_rental_machines")
      .select("*")
      .order("client_pt", { ascending: true })
      .range(from, from + 999);
    if (!scope.unrestricted) {
      if (scope.allowedBranchNames.length === 0) break;
      q = q.in("branch_name", scope.allowedBranchNames);
    }
    const { data, error } = await q;
    if (error || !data || data.length === 0) break;
    allMachines.push(...data);
    if (data.length < 1000) break;
  }

  // Ambil daftar nama teknisi untuk saran input
  const { data: techRows } = await admin
    .from("tech_technicians")
    .select("name")
    .eq("is_active", true)
    .order("name", { ascending: true })
    .limit(500);
  const technicians = Array.from(
    new Set((techRows || []).map((t) => String(t.name || "").trim()).filter(Boolean))
  );

  const selectedMachine = machineId
    ? allMachines.find((m) => m.id === machineId) || null
    : snParam
      ? allMachines.find((m) => m.sn.trim().toLowerCase() === snParam.toLowerCase()) || null
      : null;

  if (!selectedMachine) {
    return NextResponse.json({
      viewer: {
        id: profile.id,
        role: profile.role,
        full_name: profile.full_name,
        canDelete: profile.role !== "TEKNISI",
      },
      machines: allMachines,
      technicians,
      selectedMachine: null,
      entries: [],
      migrationRequired: false,
    });
  }

  const snClean = selectedMachine.sn.trim();

  const [pmRes, srvRes, partsRes, manualRes] = await Promise.all([
    admin
      .from("tech_pm_reports")
      .select("*")
      .ilike("sn", snClean)
      .order("created_at", { ascending: false })
      .limit(1000),
    admin
      .from("tech_service_reports")
      .select("*")
      .ilike("sn", snClean)
      .order("report_date", { ascending: false })
      .limit(1000),
    admin
      .from("tech_part_replacements")
      .select("id, part_name, qty, created_at")
      .ilike("sn", snClean)
      .limit(2000),
    admin
      .from("tech_customer_card_entries")
      .select("*")
      .or(`rental_machine_id.eq.${selectedMachine.id},sn.ilike.${snClean}`)
      .order("entry_date", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(1000),
  ]);

  const migrationRequired = Boolean(
    manualRes.error && /does not exist|relation/i.test(manualRes.error.message || "")
  );

  // Indeks pergantian part per tanggal (YYYY-MM-DD) agar otomatis tampil pada kolom Suku Cadang PM & CR
  const partsByDate = new Map<string, string[]>();
  for (const p of partsRes.data || []) {
    const dt = String(p.created_at || "").slice(0, 10);
    if (!dt) continue;
    const label = Number(p.qty || 1) > 1 ? `${p.part_name} (${p.qty})` : String(p.part_name || "");
    if (!label.trim()) continue;
    const list = partsByDate.get(dt) || [];
    list.push(label.trim());
    partsByDate.set(dt, list);
  }

  const merged: MergedCardEntry[] = [];

  for (const pm of pmRes.data || []) {
    const dt = String(pm.tanggal || (pm.created_at ? String(pm.created_at).slice(0, 10) : "")).trim();
    const parts = partsByDate.get(dt) || [];
    merged.push({
      id: `pm-${pm.id}`,
      source: "PM",
      source_id: pm.id,
      tanggal: dt,
      masuk: String(pm.time_in || ""),
      keluar: String(pm.time_out || ""),
      kerusakan: "",
      perbaikan: String(pm.notes || "Preventive Maintenance (PM)"),
      suku_cadang: parts.join(", "),
      status: "PM",
      counter_1: pm.counter_start != null ? Number(pm.counter_start) : null,
      counter_2: pm.counter_end != null ? Number(pm.counter_end) : null,
      technician_name: String(pm.technician_name || ""),
      created_at: String(pm.created_at || ""),
    });
  }

  for (const sr of srvRes.data || []) {
    const dt = String(sr.report_date || (sr.created_at ? String(sr.created_at).slice(0, 10) : "")).trim();
    const parts = partsByDate.get(dt) || [];
    merged.push({
      id: `srv-${sr.id}`,
      source: "SERVICE",
      source_id: sr.id,
      tanggal: dt,
      masuk: "",
      keluar: "",
      kerusakan: String(sr.issue || ""),
      perbaikan: String(sr.action_taken || ""),
      suku_cadang: parts.join(", "),
      status: "CR",
      counter_1: sr.counter_awal != null ? Number(sr.counter_awal) : null,
      counter_2: sr.counter_akhir != null ? Number(sr.counter_akhir) : null,
      technician_name: String(sr.technician_name || ""),
      created_at: String(sr.created_at || ""),
    });
  }

  if (!manualRes.error) {
    for (const m of manualRes.data || []) {
      merged.push({
        id: `manual-${m.id}`,
        source: "MANUAL",
        source_id: m.id,
        tanggal: String(m.entry_date || ""),
        masuk: String(m.time_in || ""),
        keluar: String(m.time_out || ""),
        kerusakan: String(m.kerusakan || ""),
        perbaikan: String(m.perbaikan || ""),
        suku_cadang: String(m.suku_cadang || ""),
        status: String(m.status || "PM"),
        counter_1: m.counter_1 != null ? Number(m.counter_1) : null,
        counter_2: m.counter_2 != null ? Number(m.counter_2) : null,
        technician_name: String(m.technician_name || ""),
        created_at: String(m.created_at || ""),
      });
    }
  }

  merged.sort((a, b) => {
    const cmp = (b.tanggal || "").localeCompare(a.tanggal || "");
    if (cmp !== 0) return cmp;
    return (b.created_at || "").localeCompare(a.created_at || "");
  });

  return NextResponse.json({
    viewer: {
      id: profile.id,
      role: profile.role,
      full_name: profile.full_name,
      canDelete: profile.role !== "TEKNISI",
    },
    machines: allMachines,
    technicians,
    selectedMachine,
    entries: merged,
    migrationRequired,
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

  const parsed = createEntrySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Validasi entri kartu pelanggan gagal." },
      { status: 400 }
    );
  }

  const scope = await getTechBranchScope(profile);
  if (!scope.unrestricted && !isBranchNameAllowed(scope, parsed.data.branch_name)) {
    return NextResponse.json(
      { error: "Anda tidak memiliki izin menambah entri di luar cabang wilayah Anda." },
      { status: 403 }
    );
  }

  const admin = getAdminSupabase();
  const payload = {
    ...parsed.data,
    technician_name: parsed.data.technician_name || (profile.role === "TEKNISI" ? profile.full_name : null),
    created_by: profile.id,
  };

  const { data, error } = await admin
    .from("tech_customer_card_entries")
    .insert(payload)
    .select("*")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await logAudit({
    actor: profile,
    action: "CREATE",
    entity_type: "tech_customer_card_entries",
    entity_id: data.id,
    new_data: payload,
  });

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

  const parsed = patchEntrySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Validasi ubah entri gagal." },
      { status: 400 }
    );
  }

  const { id, ...rest } = parsed.data;
  const admin = getAdminSupabase();
  const { data: existing } = await admin
    .from("tech_customer_card_entries")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (!existing) return NextResponse.json({ error: "Entri tidak ditemukan." }, { status: 404 });

  const scope = await getTechBranchScope(profile);
  if (!scope.unrestricted && !isBranchNameAllowed(scope, existing.branch_name)) {
    return NextResponse.json(
      { error: "Anda tidak memiliki izin mengubah entri di luar cabang wilayah Anda." },
      { status: 403 }
    );
  }

  const updates = { ...rest, updated_at: new Date().toISOString() };
  const { data, error } = await admin
    .from("tech_customer_card_entries")
    .update(updates)
    .eq("id", id)
    .select("*")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await logAudit({
    actor: profile,
    action: "UPDATE",
    entity_type: "tech_customer_card_entries",
    entity_id: id,
    old_data: existing,
    new_data: updates,
  });

  return NextResponse.json({ data });
}

export async function DELETE(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, ["ADMIN", "MANAGER_TEKNISI", "KEPALA_TEKNISI"])) {
    return NextResponse.json({ error: "Hanya Admin / Manager / Kepala Teknisi yang dapat menghapus entri." }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const id = (searchParams.get("id") || "").trim();
  if (!id) return NextResponse.json({ error: "ID entri wajib disertakan." }, { status: 400 });

  const admin = getAdminSupabase();
  const { data: existing } = await admin
    .from("tech_customer_card_entries")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (!existing) return NextResponse.json({ error: "Entri tidak ditemukan." }, { status: 404 });

  const scope = await getTechBranchScope(profile);
  if (!scope.unrestricted && !isBranchNameAllowed(scope, existing.branch_name)) {
    return NextResponse.json(
      { error: "Anda tidak memiliki izin menghapus entri di luar cabang wilayah Anda." },
      { status: 403 }
    );
  }

  const { error } = await admin.from("tech_customer_card_entries").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await logAudit({
    actor: profile,
    action: "DELETE",
    entity_type: "tech_customer_card_entries",
    entity_id: id,
    old_data: existing,
  });

  return NextResponse.json({ deleted: true });
}
