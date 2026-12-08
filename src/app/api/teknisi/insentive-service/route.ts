import { NextResponse } from "next/server";
import { z } from "zod";
import { createServerSupabase } from "@/lib/supabase/server";
import { getSessionProfile, hasRole, logAudit } from "@/lib/auth-server";
import { matchesYearMonth } from "@/lib/month-filter";
import type { UserRole } from "@/types/database";

const ALLOWED_ROLES: UserRole[] = ["ADMIN", "MANAGER_TEKNISI"];

function getCurrentPeriod(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

function getPeriodRange(period: string): { startIso: string; endIso: string } {
  const match = period.match(/^(\d{4})-(\d{2})$/);
  const year = match ? Number(match[1]) : new Date().getFullYear();
  const month = match ? Number(match[2]) : new Date().getMonth() + 1;
  const start = new Date(Date.UTC(year, month - 1, 1, 0, 0, 0));
  const end = new Date(Date.UTC(year, month, 1, 0, 0, 0));
  return {
    startIso: start.toISOString(),
    endIso: end.toISOString(),
  };
}

const syncSchema = z.object({
  action: z.literal("SYNC"),
  period: z.string().regex(/^\d{4}-\d{2}$/, "Format periode wajib YYYY-MM"),
  branch: z.string().trim().optional().default("ALL"),
  rate_amount: z.coerce.number().min(0, "Tarif tidak boleh negatif").max(100000000),
  onlyDone: z.boolean().optional().default(true),
});

const createManualSchema = z.object({
  service_call_id: z.string().uuid().optional().nullable().or(z.literal("")),
  incentive_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal wajib format YYYY-MM-DD"),
  period_ym: z.string().regex(/^\d{4}-\d{2}$/).optional(),
  technician_name: z.string().trim().min(2, "Nama teknisi wajib diisi").max(120),
  branch_name: z.string().trim().min(2, "Cabang wajib diisi").max(80),
  client_name: z.string().trim().min(2, "Nama customer wajib diisi").max(200),
  machine_type: z.string().trim().max(120).optional().nullable().or(z.literal("")),
  rate_amount: z.coerce.number().min(0, "Tarif tidak boleh negatif").max(100000000),
  status: z.enum(["Pending", "Approved", "Rejected"]).optional().default("Pending"),
  notes: z.string().trim().max(1000).optional().nullable().or(z.literal("")),
});

const updateSchema = z.object({
  id: z.string().uuid("ID insentif tidak valid"),
  incentive_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  technician_name: z.string().trim().min(2).max(120).optional(),
  branch_name: z.string().trim().min(2).max(80).optional(),
  client_name: z.string().trim().min(2).max(200).optional(),
  machine_type: z.string().trim().max(120).optional().nullable().or(z.literal("")),
  rate_amount: z.coerce.number().min(0).max(100000000).optional(),
  status: z.enum(["Pending", "Approved", "Rejected"]).optional(),
  notes: z.string().trim().max(1000).optional().nullable().or(z.literal("")),
});

export async function GET(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, ALLOWED_ROLES)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const yearParam = (searchParams.get("year") || "").trim();
  const monthParam = (searchParams.get("month") || "").trim();
  const rawPeriod = (searchParams.get("period") || "").trim();
  const effectiveYear = yearParam || (/^\d{4}-\d{2}$/.test(rawPeriod) ? rawPeriod.slice(0, 4) : "");
  const effectiveMonth = monthParam || (/^\d{4}-\d{2}$/.test(rawPeriod) ? rawPeriod.slice(5, 7) : "");
  const period = effectiveYear && effectiveMonth ? `${effectiveYear}-${effectiveMonth}` : effectiveYear || "ALL";
  const branch = (searchParams.get("branch") || "ALL").trim();

  const supabase = await createServerSupabase();

  let incQuery = supabase
    .from("tech_service_incentives")
    .select("*")
    .order("incentive_date", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(5000);

  let scQuery = supabase
    .from("tech_service_calls")
    .select("id, client_name, issue, machine_type, technician_name, branch_name, status, created_at")
    .order("created_at", { ascending: false })
    .limit(5000);

  if (branch && branch !== "ALL") {
    incQuery = incQuery.eq("branch_name", branch);
    scQuery = scQuery.eq("branch_name", branch);
  }

  const [incRes, scRes, branchesRes, techRes] = await Promise.all([
    incQuery,
    scQuery,
    supabase.from("tech_branches").select("id, code, name, is_active").order("name", { ascending: true }),
    supabase
      .from("tech_technicians")
      .select("id, name, is_active, branch_id, branch:branch_id(id, name)")
      .order("name", { ascending: true }),
  ]);

  if (incRes.error) return NextResponse.json({ error: incRes.error.message }, { status: 500 });
  if (scRes.error) return NextResponse.json({ error: scRes.error.message }, { status: 500 });

  const filteredInc = (effectiveYear || effectiveMonth)
    ? (incRes.data || []).filter((r) =>
        matchesYearMonth(r.incentive_date || r.period_ym || r.created_at, effectiveYear, effectiveMonth)
      )
    : incRes.data || [];

  const filteredSc = (effectiveYear || effectiveMonth)
    ? (scRes.data || []).filter((r) => matchesYearMonth(r.created_at, effectiveYear, effectiveMonth))
    : scRes.data || [];

  return NextResponse.json({
    period,
    branch,
    incentives: filteredInc,
    service_calls: filteredSc,
    branches: branchesRes.data || [],
    technicians: techRes.data || [],
  });
}

export async function POST(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, ALLOWED_ROLES)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Format JSON tidak valid." }, { status: 400 });
  }

  const supabase = await createServerSupabase();

  // Mode 1: SYNC otomatis dari Service Call
  if (body.action === "SYNC") {
    const parsed = syncSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Parameter sync tidak valid." },
        { status: 400 }
      );
    }

    const { period, branch, rate_amount, onlyDone } = parsed.data;
    const { startIso, endIso } = getPeriodRange(period);

    let scQuery = supabase
      .from("tech_service_calls")
      .select("id, client_name, issue, machine_type, technician_name, branch_name, status, created_at")
      .gte("created_at", startIso)
      .lt("created_at", endIso)
      .limit(5000);

    if (branch && branch !== "ALL") {
      scQuery = scQuery.eq("branch_name", branch);
    }

    const { data: calls, error: scErr } = await scQuery;
    if (scErr) return NextResponse.json({ error: scErr.message }, { status: 500 });

    const eligibleCalls = (calls || []).filter((c) => {
      if (!onlyDone) return true;
      return /selesai|done|closed/i.test(String(c.status || ""));
    });

    if (eligibleCalls.length === 0) {
      return NextResponse.json({
        ok: true,
        synced: 0,
        skipped: 0,
        total_matched: 0,
        message: "Tidak ada tiket Service Call yang memenuhi kriteria pada periode ini.",
      });
    }

    // Cek service_call_id yang sudah tercatat agar dapat menghitung jumlah baru vs duplikat
    const callIds = eligibleCalls.map((c) => c.id);
    const { data: existingRows } = await supabase
      .from("tech_service_incentives")
      .select("service_call_id")
      .in("service_call_id", callIds);
    const existingSet = new Set((existingRows || []).map((r) => r.service_call_id).filter(Boolean));

    const toUpsert = eligibleCalls.map((c) => ({
      service_call_id: c.id,
      incentive_date: String(c.created_at || "").slice(0, 10) || `${period}-01`,
      period_ym: period,
      technician_name: String(c.technician_name || "").trim() || "Belum Ditugaskan",
      branch_name: String(c.branch_name || "").trim() || "-",
      client_name: String(c.client_name || "").trim() || "-",
      machine_type: c.machine_type ? String(c.machine_type).trim() : null,
      rate_amount,
      status: "Pending",
      notes: c.issue ? String(c.issue).trim().slice(0, 500) : null,
      created_by: profile.id,
    }));

    const { error: upsertErr } = await supabase
      .from("tech_service_incentives")
      .upsert(toUpsert, { onConflict: "service_call_id", ignoreDuplicates: true });

    if (upsertErr) return NextResponse.json({ error: upsertErr.message }, { status: 500 });

    const synced = eligibleCalls.filter((c) => !existingSet.has(c.id)).length;
    const skipped = eligibleCalls.length - synced;

    await logAudit({
      actor: profile,
      action: "SYNC",
      entity_type: "tech_service_incentives",
      new_data: { period, branch, rate_amount, onlyDone, synced, skipped },
    });

    return NextResponse.json({
      ok: true,
      synced,
      skipped,
      total_matched: eligibleCalls.length,
      message:
        synced > 0
          ? `Berhasil menyinkronkan ${synced} tiket Service Call baru (${skipped} sudah tercatat sebelumnya).`
          : `Semua ${skipped} tiket Service Call sudah tercatat di sistem.`,
    });
  }

  // Mode 2: Input manual / pilih 1 tiket SC
  const parsed = createManualSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Validasi data insentif gagal." },
      { status: 400 }
    );
  }

  const cleanScId = parsed.data.service_call_id || null;
  if (cleanScId) {
    const { data: dup } = await supabase
      .from("tech_service_incentives")
      .select("id")
      .eq("service_call_id", cleanScId)
      .maybeSingle();
    if (dup) {
      return NextResponse.json(
        { error: "Tiket Service Call ini sudah tercatat di daftar insentif." },
        { status: 409 }
      );
    }
  }

  const payload = {
    service_call_id: cleanScId,
    incentive_date: parsed.data.incentive_date,
    period_ym: parsed.data.period_ym || parsed.data.incentive_date.slice(0, 7),
    technician_name: parsed.data.technician_name,
    branch_name: parsed.data.branch_name,
    client_name: parsed.data.client_name,
    machine_type: parsed.data.machine_type || null,
    rate_amount: parsed.data.rate_amount,
    status: parsed.data.status,
    notes: parsed.data.notes || null,
    created_by: profile.id,
  };

  const { data, error } = await supabase
    .from("tech_service_incentives")
    .insert(payload)
    .select()
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await logAudit({
    actor: profile,
    action: "CREATE",
    entity_type: "tech_service_incentives",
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

  const parsed = updateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Validasi update gagal." },
      { status: 400 }
    );
  }

  const { id, ...rest } = parsed.data;
  const updatePayload: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };
  if (rest.incentive_date !== undefined) {
    updatePayload.incentive_date = rest.incentive_date;
    updatePayload.period_ym = rest.incentive_date.slice(0, 7);
  }
  if (rest.technician_name !== undefined) updatePayload.technician_name = rest.technician_name;
  if (rest.branch_name !== undefined) updatePayload.branch_name = rest.branch_name;
  if (rest.client_name !== undefined) updatePayload.client_name = rest.client_name;
  if (rest.machine_type !== undefined) updatePayload.machine_type = rest.machine_type || null;
  if (rest.rate_amount !== undefined) updatePayload.rate_amount = rest.rate_amount;
  if (rest.status !== undefined) updatePayload.status = rest.status;
  if (rest.notes !== undefined) updatePayload.notes = rest.notes || null;

  const supabase = await createServerSupabase();
  const { data, error } = await supabase
    .from("tech_service_incentives")
    .update(updatePayload)
    .eq("id", id)
    .select()
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await logAudit({
    actor: profile,
    action: "UPDATE",
    entity_type: "tech_service_incentives",
    entity_id: id,
    new_data: updatePayload,
  });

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

  const supabase = await createServerSupabase();
  const { error } = await supabase.from("tech_service_incentives").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await logAudit({
    actor: profile,
    action: "DELETE",
    entity_type: "tech_service_incentives",
    entity_id: id,
  });

  return NextResponse.json({ deleted: true });
}
