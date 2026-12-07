import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionProfile, hasRole, logAudit } from "@/lib/auth-server";
import {
  AR_ALL_ROLES,
  AR_MANAGER_ROLES,
  getArAdminSupabase,
  getArBranchScope,
  isArBranchAllowed,
} from "@/lib/ar-helpers";

const optStr = (max = 200) =>
  z.preprocess((v) => (v === "" ? null : v), z.string().trim().max(max).nullable().optional());
const optUuid = z.preprocess((v) => (v === "" ? null : v), z.string().uuid().nullable().optional());

const createContractSchema = z.object({
  rental_machine_id: optUuid,
  client_name: z.string().trim().min(2, "Nama klien wajib diisi").max(200),
  branch_name: z.string().trim().min(2, "Cabang wajib dipilih").max(120),
  machine_type: optStr(120),
  sn: optStr(100),
  contract_type: z.enum(["SEWA", "BELI", "PART"]).default("SEWA"),
  monthly_fee: z.coerce.number().min(0).default(0),
  free_copy: z.coerce.number().int().min(0).default(0),
  over_copy_rate: z.coerce.number().int().min(0).default(0),
  top_days: z.coerce.number().int().min(0).max(365).default(30),
  pic_finance_name: optStr(120),
  pic_finance_phone: optStr(60),
  npwp: optStr(60),
  status: z.enum(["AKTIF", "NONAKTIF", "SELESAI"]).default("AKTIF"),
});

const patchContractSchema = createContractSchema.partial().extend({
  id: z.string().uuid("ID kontrak tidak valid"),
});

export async function GET(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, AR_ALL_ROLES)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const branchParam = (searchParams.get("branch") || "ALL").trim();
  const pmMonth = (searchParams.get("pmMonth") || "").trim();

  const scope = await getArBranchScope(profile);
  const admin = getArAdminSupabase();

  const [branchesRes, contractsRes, machinesRes] = await Promise.all([
    admin.from("tech_branches").select("id, code, name, is_active").eq("is_active", true).order("name", { ascending: true }),
    admin.from("ar_contracts").select("*").order("created_at", { ascending: false }).limit(5000),
    admin.from("tech_rental_machines").select("id, sn, machine_type, client_pt, branch_name").order("client_pt", { ascending: true }).limit(5000),
  ]);

  if (contractsRes.error) return NextResponse.json({ error: contractsRes.error.message }, { status: 500 });

  const rawBranches = branchesRes.data || [];
  const branches = scope.unrestricted
    ? rawBranches
    : rawBranches.filter((b) => scope.allowedBranchIds.includes(b.id) || isArBranchAllowed(scope, b.name));

  const isFiltered = branchParam !== "ALL";
  const matchBranch = (b?: string | null) => {
    if (!scope.unrestricted && !isArBranchAllowed(scope, b)) return false;
    if (!isFiltered) return true;
    return (b || "").trim().toLowerCase() === branchParam.toLowerCase();
  };

  const contracts = (contractsRes.data || []).filter((c) => matchBranch(c.branch_name));
  const rentalMachines = (machinesRes.data || []).filter((m) =>
    scope.unrestricted ? true : isArBranchAllowed(scope, m.branch_name)
  );

  // Opsional: Billing Counter dari Laporan PM untuk bulan tertentu (YYYY-MM)
  let pmBillingRows: unknown[] = [];
  if (/^\d{4}-\d{2}$/.test(pmMonth)) {
    const [yStr, mStr] = pmMonth.split("-");
    const startIso = `${yStr}-${mStr}-01T00:00:00.000Z`;
    const nextDate = new Date(Date.UTC(Number(yStr), Number(mStr), 1));
    const endIso = nextDate.toISOString();

    const [pmRes, existingInvRes] = await Promise.all([
      admin
        .from("tech_pm_reports")
        .select("id, client_name, machine_type, sn, branch_name, counter_start, counter_end, technician_name, created_at")
        .gte("created_at", startIso)
        .lt("created_at", endIso)
        .order("created_at", { ascending: false })
        .limit(3000),
      admin
        .from("ar_invoices")
        .select("id, pm_report_id, contract_id, billing_period, invoice_number")
        .eq("billing_period", pmMonth),
    ]);

    const invoicedPmIds = new Set((existingInvRes.data || []).map((i) => i.pm_report_id).filter(Boolean));
    const invoicedContractIds = new Set((existingInvRes.data || []).map((i) => i.contract_id).filter(Boolean));

    const activeContracts = contracts.filter((c) => c.status === "AKTIF");
    const contractBySn = new Map<string, (typeof activeContracts)[number]>();
    const contractByClient = new Map<string, (typeof activeContracts)[number]>();
    for (const c of activeContracts) {
      if (c.sn) contractBySn.set(c.sn.trim().toUpperCase(), c);
      if (c.client_name) contractByClient.set(c.client_name.trim().toLowerCase(), c);
    }

    pmBillingRows = (pmRes.data || [])
      .filter((pm) => matchBranch(pm.branch_name))
      .map((pm) => {
        const snKey = String(pm.sn || "").trim().toUpperCase();
        const clientKey = String(pm.client_name || "").trim().toLowerCase();
        const contract = (snKey ? contractBySn.get(snKey) : undefined) || contractByClient.get(clientKey) || null;
        if (!contract) return null;

        const cStart = Number(pm.counter_start || 0);
        const cEnd = Number(pm.counter_end || 0);
        const usageCopy = Math.max(0, cEnd - cStart);
        const freeCopy = Number(contract.free_copy || 0);
        const overCopy = Math.max(0, usageCopy - freeCopy);
        const overCopyRate = Number(contract.over_copy_rate || 0);
        const overCopyCharge = overCopy * overCopyRate;
        const monthlyFee = Number(contract.monthly_fee || 0);
        const subtotal = monthlyFee + overCopyCharge;
        const ppnAmount = Math.round(subtotal * 0.11);
        const totalAmount = subtotal + ppnAmount;

        return {
          pm_report_id: pm.id,
          pm_date: String(pm.created_at || "").slice(0, 10),
          contract_id: contract.id,
          client_name: contract.client_name,
          branch_name: contract.branch_name,
          machine_type: pm.machine_type || contract.machine_type,
          sn: pm.sn || contract.sn,
          technician_name: pm.technician_name || "-",
          counter_start: cStart,
          counter_end: cEnd,
          usage_copy: usageCopy,
          free_copy: freeCopy,
          over_copy: overCopy,
          over_copy_rate: overCopyRate,
          monthly_fee: monthlyFee,
          over_copy_charge: overCopyCharge,
          subtotal,
          ppn_amount: ppnAmount,
          total_amount: totalAmount,
          top_days: Number(contract.top_days || 30),
          already_invoiced: invoicedPmIds.has(pm.id) || invoicedContractIds.has(contract.id),
        };
      })
      .filter(Boolean);
  }

  return NextResponse.json({
    viewer: {
      role: profile.role,
      full_name: profile.full_name,
      allowed_branches: scope.unrestricted ? null : scope.allowedBranchNames,
    },
    branches,
    contracts,
    rentalMachines,
    pmBillingRows,
  });
}

export async function POST(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, AR_ALL_ROLES)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Format JSON tidak valid." }, { status: 400 });
  }

  const parsed = createContractSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Validasi kontrak gagal." },
      { status: 400 }
    );
  }

  const scope = await getArBranchScope(profile);
  if (!scope.unrestricted) {
    if (scope.allowedBranchNames.length === 0) {
      return NextResponse.json(
        { error: "Wilayah cabang akun Anda belum diatur. Hubungi Manager AR." },
        { status: 403 }
      );
    }
    if (!isArBranchAllowed(scope, parsed.data.branch_name)) {
      return NextResponse.json(
        { error: "Anda tidak memiliki izin menambah kontrak di luar cabang wilayah Anda." },
        { status: 403 }
      );
    }
  }

  const admin = getArAdminSupabase();
  const payload = { ...parsed.data, created_by: profile.id };
  const { data, error } = await admin.from("ar_contracts").insert(payload).select("*").single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await logAudit({
    actor: profile,
    action: "CREATE",
    entity_type: "ar_contracts",
    entity_id: data.id,
    new_data: payload,
  });

  return NextResponse.json({ data }, { status: 201 });
}

export async function PATCH(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, AR_ALL_ROLES)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Format JSON tidak valid." }, { status: 400 });
  }

  const parsed = patchContractSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Validasi update gagal." },
      { status: 400 }
    );
  }

  const { id, ...updates } = parsed.data;
  const admin = getArAdminSupabase();
  const { data: existing } = await admin.from("ar_contracts").select("*").eq("id", id).maybeSingle();
  if (!existing) return NextResponse.json({ error: "Kontrak tidak ditemukan." }, { status: 404 });

  const scope = await getArBranchScope(profile);
  if (!scope.unrestricted) {
    if (!isArBranchAllowed(scope, existing.branch_name)) {
      return NextResponse.json({ error: "Forbidden: cabang di luar wilayah Anda." }, { status: 403 });
    }
    if (updates.branch_name && !isArBranchAllowed(scope, updates.branch_name)) {
      return NextResponse.json({ error: "Forbidden: tidak dapat memindahkan ke cabang luar wilayah." }, { status: 403 });
    }
  }

  const { data, error } = await admin.from("ar_contracts").update(updates).eq("id", id).select("*").single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await logAudit({
    actor: profile,
    action: "UPDATE",
    entity_type: "ar_contracts",
    entity_id: id,
    old_data: existing,
    new_data: updates,
  });

  return NextResponse.json({ data });
}

export async function DELETE(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, AR_MANAGER_ROLES)) {
    return NextResponse.json({ error: "Hanya Admin atau Manager AR yang dapat menghapus kontrak." }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  if (!id) return NextResponse.json({ error: "ID wajib diisi." }, { status: 400 });

  const admin = getArAdminSupabase();
  const { data: existing } = await admin.from("ar_contracts").select("*").eq("id", id).maybeSingle();
  if (!existing) return NextResponse.json({ error: "Kontrak tidak ditemukan." }, { status: 404 });

  const { error } = await admin.from("ar_contracts").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await logAudit({
    actor: profile,
    action: "DELETE",
    entity_type: "ar_contracts",
    entity_id: id,
    old_data: existing,
  });

  return NextResponse.json({ deleted: true });
}
