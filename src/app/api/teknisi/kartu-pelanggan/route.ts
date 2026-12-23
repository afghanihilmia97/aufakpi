import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { getSessionProfile, hasRole, logAudit } from "@/lib/auth-server";
import { getTechBranchScope, isBranchNameAllowed } from "@/lib/tech-branch-scope";
import { normalizeTimeInputValue } from "@/lib/time-utils";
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

const optZeroInt = z.preprocess((v) => {
  if (v === undefined) return undefined;
  if (v === "" || v === null) return 0;
  if (typeof v === "number") return Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0;
  const cleaned = String(v).replace(/[^\d-]/g, "");
  if (!cleaned || cleaned === "-") return 0;
  const n = Number(cleaned);
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : 0;
}, z.number().int().min(0).optional());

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
  counter_color_awal: optZeroInt.default(0),
  counter_color_akhir: optZeroInt.default(0),
  technician_name: optStr(160),
});

const patchEntrySchema = createEntrySchema.partial().extend({
  id: z.string().uuid("ID entri tidak valid"),
});

export interface MergedCardEntry {
  id: string;
  source: "PM" | "SERVICE" | "MANUAL";
  source_id: string;
  rental_machine_id: string | null;
  client_pt: string;
  sn: string;
  machine_type: string;
  branch_name: string;
  tanggal: string;
  masuk: string;
  keluar: string;
  kerusakan: string;
  perbaikan: string;
  suku_cadang: string;
  status: string;
  counter_1: number | null;
  counter_2: number | null;
  counter_color_awal: number;
  counter_color_akhir: number;
  technician_name: string;
  created_at: string;
}

interface RentalMachineRow {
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
  history_count?: number;
}

function normalizeSn(sn: unknown): string {
  return String(sn ?? "")
    .trim()
    .toUpperCase()
    .replace(/\s+/g, "");
}

function normalizeClient(name: unknown): string {
  return String(name ?? "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

function toNullableNumber(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

async function fetchScopedRows(
  admin: ReturnType<typeof getAdminSupabase>,
  table: string,
  selectCols: string,
  scope: Awaited<ReturnType<typeof getTechBranchScope>>,
  orderBy: { column: string; ascending: boolean }[],
  maxRows = 10000
): Promise<{ data: Record<string, unknown>[]; error: { message?: string } | null }> {
  if (!scope.unrestricted && scope.allowedBranchNames.length === 0) {
    return { data: [], error: null };
  }

  const rows: Record<string, unknown>[] = [];
  for (let from = 0; from < maxRows; from += 1000) {
    let q = admin.from(table).select(selectCols);
    if (!scope.unrestricted) {
      q = q.in("branch_name", scope.allowedBranchNames);
    }
    for (const ord of orderBy) {
      q = q.order(ord.column, { ascending: ord.ascending });
    }
    q = q.range(from, from + 999);
    const { data, error } = await q;
    if (error) {
      return { data: rows, error };
    }
    if (!data || data.length === 0) break;
    rows.push(...(data as unknown as Record<string, unknown>[]));
    if (data.length < 1000) break;
  }

  return { data: rows, error: null };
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
  const clientParam = (searchParams.get("client") || "").trim();
  const includeMachines = searchParams.get("includeMachines") !== "0";
  const normClientParam = normalizeClient(clientParam);

  const scope = await getTechBranchScope(profile);
  const admin = getAdminSupabase();

  // Muat seluruh mesin sewa + seluruh riwayat (PM, Service, Part, Manual) dengan kolom minimal (bukan SELECT *)
  const [machinesRes, techRes, pmRes, srvRes, partsRes, manualRes] = await Promise.all([
    fetchScopedRows(
      admin,
      "tech_rental_machines",
      "id, sn, machine_type, category, client_pt, branch_name, no_bukti, keterangan",
      scope,
      [{ column: "client_pt", ascending: true }],
      10000
    ),
    includeMachines
      ? admin
          .from("tech_technicians")
          .select("name")
          .eq("is_active", true)
          .order("name", { ascending: true })
          .limit(500)
      : Promise.resolve({ data: [] as { name: string }[], error: null }),
    fetchScopedRows(
      admin,
      "tech_pm_reports",
      "id, tanggal, client_pt, machine_type, sn, counter_start, counter_end, counter_color_awal, counter_color_akhir, technician_name, time_in, time_out, branch_name, notes, created_at",
      scope,
      [{ column: "created_at", ascending: false }],
      10000
    ),
    fetchScopedRows(
      admin,
      "tech_service_reports",
      "id, report_date, client_name, machine_type, sn, counter_awal, counter_akhir, counter_color_awal, counter_color_akhir, jam_masuk, jam_keluar, issue, action_taken, technician_name, branch_name, created_at",
      scope,
      [
        { column: "report_date", ascending: false },
        { column: "created_at", ascending: false },
      ],
      10000
    ),
    fetchScopedRows(
      admin,
      "tech_part_replacements",
      "id, client_name, sn, part_name, qty, created_at, branch_name",
      scope,
      [{ column: "created_at", ascending: false }],
      10000
    ),
    fetchScopedRows(
      admin,
      "tech_customer_card_entries",
      "id, rental_machine_id, sn, client_pt, branch_name, entry_date, time_in, time_out, kerusakan, perbaikan, suku_cadang, status, counter_1, counter_2, counter_color_awal, counter_color_akhir, technician_name, created_at",
      scope,
      [
        { column: "entry_date", ascending: false },
        { column: "created_at", ascending: false },
      ],
      10000
    ),
  ]);

  const allMachines = (machinesRes.data || []) as unknown as RentalMachineRow[];
  const technicians = Array.from(
    new Set((techRes.data || []).map((t) => String(t.name || "").trim()).filter(Boolean))
  );

  const migrationRequired = Boolean(
    manualRes.error && /does not exist|relation/i.test(manualRes.error.message || "")
  );

  // Indeks mesin sewa untuk pencocokan cepat (ID, normalized SN, dan case-insensitive client_pt)
  const machineById = new Map<string, RentalMachineRow>();
  const machinesByNormSn = new Map<string, RentalMachineRow[]>();
  const machinesByNormClient = new Map<string, RentalMachineRow[]>();

  for (const m of allMachines) {
    machineById.set(m.id, m);
    const nSn = normalizeSn(m.sn);
    if (nSn) {
      const list = machinesByNormSn.get(nSn) || [];
      list.push(m);
      machinesByNormSn.set(nSn, list);
    }
    const nClient = normalizeClient(m.client_pt);
    if (nClient) {
      const list = machinesByNormClient.get(nClient) || [];
      list.push(m);
      machinesByNormClient.set(nClient, list);
    }
  }

  const selectedMachine = machineId
    ? machineById.get(machineId) || null
    : snParam
      ? machinesByNormSn.get(normalizeSn(snParam))?.[0] || null
      : null;

  // Jika mode modal histori per klien (?client=...), kumpulkan seluruh mesin & SN milik klien tersebut
  const clientMachineIdSet = new Set<string>();
  const clientSnSet = new Set<string>();
  const clientMachines: RentalMachineRow[] = [];
  if (normClientParam) {
    for (const m of allMachines) {
      if (normalizeClient(m.client_pt) === normClientParam) {
        clientMachines.push(m);
        clientMachineIdSet.add(m.id);
        const nSn = normalizeSn(m.sn);
        if (nSn) clientSnSet.add(nSn);
      }
    }
  }

  function matchesClientModal(
    recClient: unknown,
    recSn: unknown,
    matchedIds: Set<string>
  ): boolean {
    if (!normClientParam) return true;
    if (normalizeClient(recClient) === normClientParam) return true;
    const nSn = normalizeSn(recSn);
    if (nSn && clientSnSet.has(nSn)) return true;
    for (const id of matchedIds) {
      if (clientMachineIdSet.has(id)) return true;
    }
    return false;
  }

  // Indeks pergantian part per (normalized SN + tanggal) dan fallback (normalized client + tanggal)
  const partsBySnDate = new Map<string, string[]>();
  const partsByClientDate = new Map<string, string[]>();
  for (const p of partsRes.data || []) {
    const dt = String(p.created_at || "").slice(0, 10);
    if (!dt) continue;
    const partName = String(p.part_name || "").trim();
    if (!partName) continue;
    const label = Number(p.qty || 1) > 1 ? `${partName} (${p.qty})` : partName;
    const nSn = normalizeSn(p.sn);
    if (nSn) {
      const key = `${nSn}::${dt}`;
      const list = partsBySnDate.get(key) || [];
      list.push(label);
      partsBySnDate.set(key, list);
    } else {
      const nClient = normalizeClient(p.client_name);
      if (nClient) {
        const key = `${nClient}::${dt}`;
        const list = partsByClientDate.get(key) || [];
        list.push(label);
        partsByClientDate.set(key, list);
      }
    }
  }

  function findParts(snVal: unknown, clientVal: unknown, dt: string): string {
    if (!dt) return "";
    const nSn = normalizeSn(snVal);
    if (nSn) {
      const bySn = partsBySnDate.get(`${nSn}::${dt}`);
      if (bySn && bySn.length > 0) return bySn.join(", ");
    }
    const nClient = normalizeClient(clientVal);
    if (nClient) {
      const byClient = partsByClientDate.get(`${nClient}::${dt}`);
      if (byClient && byClient.length > 0) return byClient.join(", ");
    }
    return "";
  }

  // Kriteria pencocokan:
  // a. rental_machine_id === machine.id, ATAU
  // b. serial_number cocok (normalized: trim + uppercase + abaikan spasi), ATAU
  // c. nama klien/PT cocok case-insensitive (jika serial_number pada record PM/Service lama kosong)
  function resolveMatches(
    recMachineId: unknown,
    recSn: unknown,
    recClient: unknown
  ): { matchedIds: Set<string>; primary: RentalMachineRow | null } {
    const matchedIds = new Set<string>();
    const mIdStr = String(recMachineId ?? "").trim();
    const nSn = normalizeSn(recSn);
    const nClient = normalizeClient(recClient);

    let primary: RentalMachineRow | null = null;

    if (mIdStr && machineById.has(mIdStr)) {
      matchedIds.add(mIdStr);
      primary = machineById.get(mIdStr) || null;
    }

    if (nSn) {
      const snMatches = machinesByNormSn.get(nSn) || [];
      for (const m of snMatches) {
        matchedIds.add(m.id);
        if (!primary) primary = m;
      }
    } else if (nClient) {
      const clientMatches = machinesByNormClient.get(nClient) || [];
      for (const m of clientMatches) {
        matchedIds.add(m.id);
        if (!primary) primary = m;
      }
    }

    return { matchedIds, primary };
  }

  const historyCountByMachineId = new Map<string, number>();
  const merged: MergedCardEntry[] = [];

  for (const pm of pmRes.data || []) {
    const recSn = pm.sn ?? pm.serial_number ?? "";
    const recClient = pm.client_pt ?? pm.client_name ?? "";
    const { matchedIds, primary } = resolveMatches(pm.rental_machine_id, recSn, recClient);
    for (const id of matchedIds) {
      historyCountByMachineId.set(id, (historyCountByMachineId.get(id) || 0) + 1);
    }

    if (
      (!selectedMachine && (!normClientParam || matchesClientModal(recClient, recSn, matchedIds))) ||
      (selectedMachine && matchedIds.has(selectedMachine.id))
    ) {
      const dt = String(pm.tanggal || (pm.created_at ? String(pm.created_at).slice(0, 10) : "")).trim();
      const counter1 = toNullableNumber(pm.counter_awal ?? pm.counter_start);
      const counter2 = toNullableNumber(pm.counter_akhir ?? pm.counter_end);
      merged.push({
        id: `pm-${pm.id}`,
        source: "PM",
        source_id: String(pm.id || ""),
        rental_machine_id: primary?.id || (pm.rental_machine_id ? String(pm.rental_machine_id) : null),
        client_pt: String(recClient || primary?.client_pt || "").trim(),
        sn: String(recSn || primary?.sn || "").trim(),
        machine_type: String(pm.machine_type || primary?.machine_type || "").trim(),
        branch_name: String(pm.branch_name || primary?.branch_name || "").trim(),
        tanggal: dt,
        masuk: normalizeTimeInputValue(pm.time_in as string | number | null),
        keluar: normalizeTimeInputValue(pm.time_out as string | number | null),
        kerusakan: "",
        perbaikan: String(pm.notes || "Preventive Maintenance (PM)"),
        suku_cadang: findParts(recSn || primary?.sn, recClient || primary?.client_pt, dt),
        status: "PM",
        counter_1: counter1,
        counter_2: counter2,
        counter_color_awal: toNullableNumber(pm.counter_color_awal) ?? 0,
        counter_color_akhir: toNullableNumber(pm.counter_color_akhir) ?? 0,
        technician_name: String(pm.technician_name || ""),
        created_at: String(pm.created_at || ""),
      });
    }
  }

  for (const sr of srvRes.data || []) {
    const recSn = sr.sn ?? sr.serial_number ?? "";
    const recClient = sr.client_name ?? sr.client_pt ?? "";
    const { matchedIds, primary } = resolveMatches(sr.rental_machine_id, recSn, recClient);
    for (const id of matchedIds) {
      historyCountByMachineId.set(id, (historyCountByMachineId.get(id) || 0) + 1);
    }

    if (
      (!selectedMachine && (!normClientParam || matchesClientModal(recClient, recSn, matchedIds))) ||
      (selectedMachine && matchedIds.has(selectedMachine.id))
    ) {
      const dt = String(sr.report_date || (sr.created_at ? String(sr.created_at).slice(0, 10) : "")).trim();
      const counter1 = toNullableNumber(sr.counter_awal ?? sr.counter_start);
      const counter2 = toNullableNumber(sr.counter_akhir ?? sr.counter_end);
      merged.push({
        id: `srv-${sr.id}`,
        source: "SERVICE",
        source_id: String(sr.id || ""),
        rental_machine_id: primary?.id || (sr.rental_machine_id ? String(sr.rental_machine_id) : null),
        client_pt: String(recClient || primary?.client_pt || "").trim(),
        sn: String(recSn || primary?.sn || "").trim(),
        machine_type: String(sr.machine_type || primary?.machine_type || "").trim(),
        branch_name: String(sr.branch_name || primary?.branch_name || "").trim(),
        tanggal: dt,
        masuk: normalizeTimeInputValue((sr.jam_masuk ?? sr.time_in) as string | number | null),
        keluar: normalizeTimeInputValue((sr.jam_keluar ?? sr.time_out) as string | number | null),
        kerusakan: String(sr.issue || ""),
        perbaikan: String(sr.action_taken || ""),
        suku_cadang: findParts(recSn || primary?.sn, recClient || primary?.client_pt, dt),
        status: "CR",
        counter_1: counter1,
        counter_2: counter2,
        counter_color_awal: toNullableNumber(sr.counter_color_awal) ?? 0,
        counter_color_akhir: toNullableNumber(sr.counter_color_akhir) ?? 0,
        technician_name: String(sr.technician_name || ""),
        created_at: String(sr.created_at || ""),
      });
    }
  }

  if (!manualRes.error) {
    for (const m of manualRes.data || []) {
      const recSn = m.sn ?? m.serial_number ?? "";
      const recClient = m.client_pt ?? m.client_name ?? "";
      const { matchedIds, primary } = resolveMatches(m.rental_machine_id, recSn, recClient);
      for (const id of matchedIds) {
        historyCountByMachineId.set(id, (historyCountByMachineId.get(id) || 0) + 1);
      }

      if (
        (!selectedMachine && (!normClientParam || matchesClientModal(recClient, recSn, matchedIds))) ||
        (selectedMachine && matchedIds.has(selectedMachine.id))
      ) {
        merged.push({
          id: `manual-${m.id}`,
          source: "MANUAL",
          source_id: String(m.id || ""),
          rental_machine_id: primary?.id || (m.rental_machine_id ? String(m.rental_machine_id) : null),
          client_pt: String(recClient || primary?.client_pt || "").trim(),
          sn: String(recSn || primary?.sn || "").trim(),
          machine_type: String(primary?.machine_type || "").trim(),
          branch_name: String(m.branch_name || primary?.branch_name || "").trim(),
          tanggal: String(m.entry_date || ""),
          masuk: normalizeTimeInputValue(m.time_in as string | number | null),
          keluar: normalizeTimeInputValue(m.time_out as string | number | null),
          kerusakan: String(m.kerusakan || ""),
          perbaikan: String(m.perbaikan || ""),
          suku_cadang: String(m.suku_cadang || ""),
          status: String(m.status || "PM"),
          counter_1: toNullableNumber(m.counter_1),
          counter_2: toNullableNumber(m.counter_2),
          counter_color_awal: toNullableNumber(m.counter_color_awal) ?? 0,
          counter_color_akhir: toNullableNumber(m.counter_color_akhir) ?? 0,
          technician_name: String(m.technician_name || ""),
          created_at: String(m.created_at || ""),
        });
      }
    }
  }

  // Sematkan jumlah riwayat ke setiap unit mesin dan urutkan unit yang punya riwayat di paling atas
  const machinesWithCount: RentalMachineRow[] = allMachines
    .map((m) => ({
      ...m,
      history_count: historyCountByMachineId.get(m.id) || 0,
    }))
    .sort((a, b) => {
      const diff = (b.history_count || 0) - (a.history_count || 0);
      if (diff !== 0) return diff;
      const clientCmp = (a.client_pt || "").localeCompare(b.client_pt || "", "id-ID");
      if (clientCmp !== 0) return clientCmp;
      return (a.sn || "").localeCompare(b.sn || "", "id-ID");
    });

  const selectedMachineWithCount = selectedMachine
    ? {
        ...selectedMachine,
        history_count: historyCountByMachineId.get(selectedMachine.id) || 0,
      }
    : null;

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
    ...(includeMachines ? { machines: machinesWithCount, technicians } : {}),
    clientMachines,
    selectedMachine: selectedMachineWithCount,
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

  const admin = getAdminSupabase();
  const scope = await getTechBranchScope(profile);

  // Dukungan batch import untuk Modal Histori Kartu Pelanggan ({ rows: [...] })
  if (body && typeof body === "object" && Array.isArray((body as { rows?: unknown }).rows)) {
    const rawRows = (body as { rows: Record<string, unknown>[] }).rows;
    if (rawRows.length === 0) {
      return NextResponse.json({ error: "Daftar baris import kosong." }, { status: 400 });
    }
    if (rawRows.length > 2000) {
      return NextResponse.json({ error: "Maksimal 2.000 baris per sekali import." }, { status: 400 });
    }

    // Muat indeks mesin sewa untuk auto-resolve rental_machine_id dari SN atau klien
    const machineRes = await fetchScopedRows(
      admin,
      "tech_rental_machines",
      "id, sn, client_pt, branch_name",
      scope,
      [{ column: "client_pt", ascending: true }],
      10000
    );
    const bySn = new Map<string, { id: string; sn: string; client_pt: string; branch_name: string }>();
    const byClient = new Map<string, { id: string; sn: string; client_pt: string; branch_name: string }>();
    for (const m of machineRes.data || []) {
      const item = {
        id: String(m.id || ""),
        sn: String(m.sn || "").trim(),
        client_pt: String(m.client_pt || "").trim(),
        branch_name: String(m.branch_name || "").trim(),
      };
      const nSn = normalizeSn(item.sn);
      if (nSn && !bySn.has(nSn)) bySn.set(nSn, item);
      const nCl = normalizeClient(item.client_pt);
      if (nCl && !byClient.has(nCl)) byClient.set(nCl, item);
    }

    const batchItemSchema = createEntrySchema.extend({
      rental_machine_id: z.string().uuid().nullable().optional(),
      sn: z.string().trim().max(120).optional().default(""),
      branch_name: z.string().trim().max(120).optional().default(""),
    });

    const validPayloads: Record<string, unknown>[] = [];
    const errors: { row: number; error: string }[] = [];

    for (let i = 0; i < rawRows.length; i++) {
      const r = rawRows[i] || {};
      const parsedItem = batchItemSchema.safeParse({
        ...r,
        time_in: normalizeTimeInputValue(r.time_in as string | number | null) || null,
        time_out: normalizeTimeInputValue(r.time_out as string | number | null) || null,
      });
      if (!parsedItem.success) {
        errors.push({ row: i + 1, error: parsedItem.error.issues[0]?.message || "Validasi gagal" });
        continue;
      }

      const d = parsedItem.data;
      const matched =
        (d.sn ? bySn.get(normalizeSn(d.sn)) : undefined) ||
        (d.client_pt ? byClient.get(normalizeClient(d.client_pt)) : undefined);

      const resolvedBranch =
        d.branch_name || matched?.branch_name || scope.allowedBranchNames[0] || "Jakarta";

      if (!scope.unrestricted && !isBranchNameAllowed(scope, resolvedBranch)) {
        errors.push({ row: i + 1, error: "Cabang berada di luar wilayah akses Anda." });
        continue;
      }

      validPayloads.push({
        rental_machine_id: d.rental_machine_id || matched?.id || null,
        sn: d.sn || matched?.sn || "",
        client_pt: d.client_pt || matched?.client_pt || null,
        branch_name: resolvedBranch,
        entry_date: d.entry_date,
        time_in: d.time_in || null,
        time_out: d.time_out || null,
        kerusakan: d.kerusakan || null,
        perbaikan: d.perbaikan || null,
        suku_cadang: d.suku_cadang || null,
        status: d.status,
        counter_1: d.counter_1 ?? null,
        counter_2: d.counter_2 ?? null,
        counter_color_awal: d.counter_color_awal ?? 0,
        counter_color_akhir: d.counter_color_akhir ?? 0,
        technician_name: d.technician_name || (profile.role === "TEKNISI" ? profile.full_name : null),
        created_by: profile.id,
      });
    }

    if (validPayloads.length === 0) {
      return NextResponse.json(
        { error: "Tidak ada baris valid untuk diimpor.", inserted: 0, failed: errors.length, errors: errors.slice(0, 20) },
        { status: 400 }
      );
    }

    const { error: insErr } = await admin
      .from("tech_customer_card_entries")
      .insert(validPayloads);

    if (insErr) return NextResponse.json({ error: insErr.message }, { status: 500 });

    await logAudit({
      actor: profile,
      action: "IMPORT",
      entity_type: "tech_customer_card_entries",
      new_data: { inserted: validPayloads.length, failed: errors.length },
    });

    return NextResponse.json(
      { inserted: validPayloads.length, failed: errors.length, errors: errors.slice(0, 20) },
      { status: 201 }
    );
  }

  const parsed = createEntrySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Validasi entri kartu pelanggan gagal." },
      { status: 400 }
    );
  }

  if (!scope.unrestricted && !isBranchNameAllowed(scope, parsed.data.branch_name)) {
    return NextResponse.json(
      { error: "Anda tidak memiliki izin menambah entri di luar cabang wilayah Anda." },
      { status: 403 }
    );
  }

  const payload = {
    ...parsed.data,
    time_in: normalizeTimeInputValue(parsed.data.time_in) || null,
    time_out: normalizeTimeInputValue(parsed.data.time_out) || null,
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

  const updates = {
    ...rest,
    ...(rest.time_in !== undefined ? { time_in: normalizeTimeInputValue(rest.time_in) || null } : {}),
    ...(rest.time_out !== undefined ? { time_out: normalizeTimeInputValue(rest.time_out) || null } : {}),
    updated_at: new Date().toISOString(),
  };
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
