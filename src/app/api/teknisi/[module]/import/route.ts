import { NextResponse } from "next/server";
import { createServerSupabase } from "@/lib/supabase/server";
import { getSessionProfile, hasRole, logAudit } from "@/lib/auth-server";
import { TECH_MODULES } from "@/lib/teknisi-schemas";
import { getTechBranchScope, isBranchIdAllowed, isBranchNameAllowed } from "@/lib/tech-branch-scope";
import type { UserRole } from "@/types/database";

const READ_ROLES: UserRole[] = ["ADMIN", "MANAGER_TEKNISI", "KEPALA_TEKNISI", "TEKNISI"];
const MANAGER_ROLES: UserRole[] = ["ADMIN", "MANAGER_TEKNISI"];
const LEAD_ROLES: UserRole[] = ["ADMIN", "MANAGER_TEKNISI", "KEPALA_TEKNISI"];
const TEKNISI_OPERATIONAL_MODULES = new Set([
  "part-replacements",
  "service-calls",
  "service-reports",
  "pm-reports",
  "overtime-logs",
  "operational-claims",
]);
const SELF_ONLY_TEKNISI_MODULES = new Set(["overtime-logs", "operational-claims"]);

function getAllowedWriteRoles(moduleSlug: string, managerOnlyWrite?: boolean): UserRole[] {
  if (moduleSlug === "branches") return [...MANAGER_ROLES];
  if (moduleSlug === "technicians") return [...LEAD_ROLES];
  if (managerOnlyWrite) return [...MANAGER_ROLES];
  if (TEKNISI_OPERATIONAL_MODULES.has(moduleSlug)) return [...READ_ROLES];
  return [...LEAD_ROLES];
}

export async function POST(request: Request, { params }: { params: Promise<{ module: string }> }) {
  const { module: moduleSlug } = await params;
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const mod = TECH_MODULES[moduleSlug];
  if (!mod) return NextResponse.json({ error: "Modul tidak ditemukan." }, { status: 404 });

  const allowedWriteRoles = getAllowedWriteRoles(moduleSlug, mod.managerOnlyWrite);
  if (!hasRole(profile, allowedWriteRoles)) {
    return NextResponse.json({ error: "Anda tidak memiliki izin mengimpor data pada modul ini." }, { status: 403 });
  }

  let body: { rows?: unknown };
  try {
    body = (await request.json()) as { rows?: unknown };
  } catch {
    return NextResponse.json({ error: "Format JSON tidak valid." }, { status: 400 });
  }

  if (!Array.isArray(body.rows) || body.rows.length === 0) {
    return NextResponse.json({ error: "Daftar baris import kosong." }, { status: 400 });
  }
  if (body.rows.length > 5000) {
    return NextResponse.json({ error: "Maksimal 5.000 baris per sekali import." }, { status: 400 });
  }

  const scope = await getTechBranchScope(profile);
  if (!scope.unrestricted && scope.allowedBranchIds.length === 0 && scope.allowedBranchNames.length === 0) {
    return NextResponse.json(
      { error: "Wilayah cabang akun Anda belum diatur. Hubungi Manager Teknisi untuk mengatur cabang di menu Users & Akses." },
      { status: 403 }
    );
  }

  const supabase = await createServerSupabase();

  // Muat master cabang untuk normalisasi nama/kode cabang -> nama baku / UUID
  const { data: branchRows } = await supabase.from("tech_branches").select("id, code, name");
  const branchByNameOrCode = new Map<string, { id: string; code: string; name: string }>();
  for (const b of branchRows || []) {
    branchByNameOrCode.set(b.name.trim().toLowerCase(), b);
    branchByNameOrCode.set(b.code.trim().toLowerCase(), b);
    branchByNameOrCode.set(b.id.trim().toLowerCase(), b);
  }

  const validPayloads: Record<string, unknown>[] = [];
  const errors: { row: number; error: string }[] = [];

  for (let i = 0; i < body.rows.length; i++) {
    const raw = (body.rows[i] || {}) as Record<string, unknown>;
    const normalized: Record<string, unknown> = { ...raw };

    // Normalisasi cabang
    if (mod.branchColumn && typeof normalized[mod.branchColumn] === "string") {
      const key = String(normalized[mod.branchColumn]).trim().toLowerCase();
      const matched = branchByNameOrCode.get(key);
      if (matched) {
        normalized[mod.branchColumn] = matched.name;
      }
    }
    if (moduleSlug === "technicians" && normalized.branch_id) {
      const key = String(normalized.branch_id).trim().toLowerCase();
      const matched = branchByNameOrCode.get(key);
      if (matched) {
        normalized.branch_id = matched.id;
      }
    }

    // Pastikan kolom generated tidak dikirim
    delete normalized.total_amount;
    delete normalized.id;
    delete normalized.created_at;

    const parsed = mod.createSchema.safeParse(normalized);
    if (!parsed.success) {
      errors.push({
        row: i + 1,
        error: parsed.error.issues[0]?.message || "Validasi gagal",
      });
      continue;
    }

    const payload: Record<string, unknown> = { ...parsed.data };
    if (!scope.unrestricted) {
      if (mod.branchColumn && !isBranchNameAllowed(scope, payload[mod.branchColumn] ? String(payload[mod.branchColumn]) : null)) {
        errors.push({
          row: i + 1,
          error: "Cabang berada di luar wilayah akses Anda",
        });
        continue;
      }
      if (moduleSlug === "technicians" && !isBranchIdAllowed(scope, payload.branch_id ? String(payload.branch_id) : null)) {
        errors.push({
          row: i + 1,
          error: "Cabang teknisi berada di luar wilayah akses Anda",
        });
        continue;
      }
    }
    if (moduleSlug === "part-replacements") {
      const cStart = payload.counter_awal;
      const cEnd = payload.counter_akhir;
      if (typeof cStart === "number" && typeof cEnd === "number" && cEnd >= cStart) {
        payload.lifetime_part = cEnd - cStart;
      } else {
        payload.lifetime_part = null;
      }
    }
    if (mod.hasCreatedBy) {
      payload.created_by = profile.id;
    }
    if (profile.role === "TEKNISI" && SELF_ONLY_TEKNISI_MODULES.has(moduleSlug)) {
      payload.technician_name = profile.full_name;
      payload.status = "Pending";
    }
    validPayloads.push(payload);
  }

  if (validPayloads.length === 0) {
    return NextResponse.json(
      {
        error: "Tidak ada baris valid untuk diimpor.",
        inserted: 0,
        updated: 0,
        skipped: 0,
        failed: errors.length,
        errors: errors.slice(0, 30),
      },
      { status: 400 }
    );
  }

  let inserted = 0;
  let updated = 0;
  let skipped = 0;

  // Anti-duplikat spesifik per modul
  if (moduleSlug === "branches") {
    const dedupMap = new Map<string, Record<string, unknown>>();
    for (const p of validPayloads) {
      dedupMap.set(String(p.code).toUpperCase(), p);
    }
    const uniqueRows = Array.from(dedupMap.values());
    skipped = validPayloads.length - uniqueRows.length;

    const { error } = await supabase.from("tech_branches").upsert(uniqueRows, { onConflict: "code" });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    inserted = uniqueRows.length;
  } else if (moduleSlug === "rental-machines") {
    // Anti-duplikat berdasarkan Serial Number (sn) + clamp panjang varchar sesuai skema DB
    const dedupMap = new Map<string, Record<string, unknown>>();
    for (const p of validPayloads) {
      const cleanSn = String(p.sn || "").replace(/\s+/g, " ").trim().slice(0, 80);
      const snKey = cleanSn.toUpperCase();
      dedupMap.set(snKey, {
        ...p,
        sn: cleanSn,
        machine_type: String(p.machine_type || "").trim().slice(0, 120),
        client_pt: String(p.client_pt || "").trim().slice(0, 200),
        branch_name: String(p.branch_name || "").trim().slice(0, 80),
        start_date: p.start_date ? String(p.start_date).trim().slice(0, 40) : null,
      });
    }
    const uniqueRows = Array.from(dedupMap.values());
    skipped = validPayloads.length - uniqueRows.length;

    const existingBySn = new Map<string, string>();
    for (let from = 0; from < 10000; from += 1000) {
      const { data: existingRows, error: fetchErr } = await supabase
        .from("tech_rental_machines")
        .select("id, sn")
        .range(from, from + 999);
      if (fetchErr || !existingRows || existingRows.length === 0) break;
      for (const r of existingRows) {
        if (r.sn) existingBySn.set(String(r.sn).trim().toUpperCase(), r.id);
      }
      if (existingRows.length < 1000) break;
    }

    const toInsert: Record<string, unknown>[] = [];
    const toUpdate: { id: string; data: Record<string, unknown> }[] = [];

    for (const row of uniqueRows) {
      const existingId = existingBySn.get(String(row.sn).trim().toUpperCase());
      if (existingId) {
        toUpdate.push({ id: existingId, data: row });
      } else {
        toInsert.push(row);
      }
    }

    for (let i = 0; i < toInsert.length; i += 200) {
      const chunk = toInsert.slice(i, i + 200);
      const { error } = await supabase.from("tech_rental_machines").insert(chunk);
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      inserted += chunk.length;
    }

    for (const item of toUpdate) {
      const { error } = await supabase
        .from("tech_rental_machines")
        .update(item.data)
        .eq("id", item.id);
      if (!error) updated++;
    }
  } else if (moduleSlug === "technicians") {
    // Anti-duplikat berdasarkan nama teknisi (case-insensitive)
    const dedupMap = new Map<string, Record<string, unknown>>();
    for (const p of validPayloads) {
      dedupMap.set(String(p.name || "").trim().toLowerCase(), p);
    }
    const uniqueRows = Array.from(dedupMap.values());
    skipped = validPayloads.length - uniqueRows.length;

    const { data: existingRows } = await supabase.from("tech_technicians").select("id, name").limit(2000);
    const existingByName = new Map<string, string>();
    for (const r of existingRows || []) {
      if (r.name) existingByName.set(String(r.name).trim().toLowerCase(), r.id);
    }

    const toInsert: Record<string, unknown>[] = [];
    const toUpdate: { id: string; data: Record<string, unknown> }[] = [];

    for (const row of uniqueRows) {
      const existingId = existingByName.get(String(row.name).trim().toLowerCase());
      if (existingId) toUpdate.push({ id: existingId, data: row });
      else toInsert.push(row);
    }

    for (let i = 0; i < toInsert.length; i += 200) {
      const chunk = toInsert.slice(i, i + 200);
      const { error } = await supabase.from("tech_technicians").insert(chunk);
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      inserted += chunk.length;
    }

    for (const item of toUpdate) {
      const { error } = await supabase.from("tech_technicians").update(item.data).eq("id", item.id);
      if (!error) updated++;
    }
  } else {
    // Batch insert untuk modul transaksional (service calls, laporan service/PM, part replacements, lembur, claim, tarik mesin)
    const seenKeys = new Set<string>();
    const uniqueRows: Record<string, unknown>[] = [];
    for (const p of validPayloads) {
      const sig = JSON.stringify(p);
      if (seenKeys.has(sig)) {
        skipped++;
        continue;
      }
      seenKeys.add(sig);
      uniqueRows.push(p);
    }

    for (let i = 0; i < uniqueRows.length; i += 200) {
      const chunk = uniqueRows.slice(i, i + 200);
      const { error } = await supabase.from(mod.table).insert(chunk);
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      inserted += chunk.length;
    }
  }

  await logAudit({
    actor: profile,
    action: "IMPORT",
    entity_type: mod.table,
    entity_id: moduleSlug,
    new_data: { inserted, updated, skipped, failed: errors.length },
  });

  return NextResponse.json({
    inserted,
    updated,
    skipped,
    failed: errors.length,
    errors: errors.slice(0, 30),
  });
}
