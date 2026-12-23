import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionProfile, hasRole, logAudit } from "@/lib/auth-server";
import {
  AR_ALL_ROLES,
  AR_MANAGER_ROLES,
  computeInvoiceStatus,
  getArAdminSupabase,
  getArBranchScope,
  getTodayIso,
  isArBranchAllowed,
} from "@/lib/ar-helpers";

const optStr = (max = 500) =>
  z.preprocess((v) => (v === "" ? null : v), z.string().trim().max(max).nullable().optional());
const optUuid = z.preprocess((v) => (v === "" ? null : v), z.string().uuid().nullable().optional());

const createInvoiceSchema = z.object({
  invoice_number: optStr(80),
  contract_id: optUuid,
  pm_report_id: optUuid,
  client_name: z.string().trim().min(1, "Nama klien wajib diisi").max(200),
  branch_name: z.string().trim().min(2, "Cabang wajib dipilih").max(120),
  category: z.enum(["SEWA", "JUAL_MESIN", "SPAREPART"]).default("SEWA"),
  billing_period: optStr(20),
  issue_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal terbit wajib YYYY-MM-DD"),
  due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal jatuh tempo wajib YYYY-MM-DD"),
  subtotal: z.coerce.number().min(0, "Subtotal tidak boleh negatif"),
  include_ppn: z.boolean().optional().default(true),
  ppn_amount: z.coerce.number().min(0).optional(),
  total_amount: z.coerce.number().min(0).optional(),
  paid_amount: z.coerce.number().min(0).optional().default(0),
  faktur_pajak_no: optStr(100),
  status: z.enum(["DRAFT", "TERKIRIM", "PARSIAL", "LUNAS", "JATUH_TEMPO"]).optional().default("TERKIRIM"),
  notes: optStr(1500),
});

const patchInvoiceSchema = z.object({
  id: z.string().uuid("ID invoice tidak valid"),
  invoice_number: z.string().trim().min(3).max(80).optional(),
  client_name: z.string().trim().min(2).max(200).optional(),
  branch_name: z.string().trim().min(2).max(120).optional(),
  category: z.enum(["SEWA", "JUAL_MESIN", "SPAREPART"]).optional(),
  billing_period: optStr(20),
  issue_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  subtotal: z.coerce.number().min(0).optional(),
  include_ppn: z.boolean().optional(),
  ppn_amount: z.coerce.number().min(0).optional(),
  faktur_pajak_no: optStr(100),
  status: z.enum(["DRAFT", "TERKIRIM", "PARSIAL", "LUNAS", "JATUH_TEMPO"]).optional(),
  notes: optStr(1500),
});

async function generateNextInvoiceNumber(
  admin: ReturnType<typeof getArAdminSupabase>,
  issueDate: string
): Promise<string> {
  const ym = issueDate.slice(0, 7).replace("-", "");
  const prefix = `INV/AJI/${ym}/`;
  const { data } = await admin
    .from("ar_invoices")
    .select("invoice_number")
    .ilike("invoice_number", `${prefix}%`)
    .order("invoice_number", { ascending: false })
    .limit(50);

  let maxSeq = 0;
  for (const row of data || []) {
    const suffix = String(row.invoice_number || "").replace(prefix, "");
    const n = parseInt(suffix, 10);
    if (!Number.isNaN(n) && n > maxSeq) maxSeq = n;
  }
  return `${prefix}${String(maxSeq + 1).padStart(3, "0")}`;
}

export async function GET(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, [...AR_ALL_ROLES, "ADMINISTRASI"])) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const branchParam = (searchParams.get("branch") || "ALL").trim();
  const statusParam = (searchParams.get("status") || "ALL").trim();

  const scope =
    profile.role === "ADMINISTRASI"
      ? { unrestricted: true, allowedBranchIds: [] as string[], allowedBranchNames: [] as string[] }
      : await getArBranchScope(profile);
  const admin = getArAdminSupabase();
  const todayIso = getTodayIso();

  const [branchesRes, invoicesRes, contractsRes, nextInvoiceNumber] = await Promise.all([
    admin.from("tech_branches").select("id, code, name, is_active").eq("is_active", true).order("name", { ascending: true }),
    admin
      .from("ar_invoices")
      .select(
        "id, invoice_number, contract_id, pm_report_id, client_name, branch_name, category, billing_period, issue_date, due_date, subtotal, ppn_amount, total_amount, paid_amount, pph23_amount, faktur_pajak_no, faktur_pajak_file_url, status, paid_at, notes, created_at"
      )
      .order("issue_date", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(5000),
    admin.from("ar_contracts").select("id, client_name, branch_name, machine_type, sn, monthly_fee, top_days, pic_finance_name, pic_finance_phone, npwp").order("client_name", { ascending: true }).limit(5000),
    generateNextInvoiceNumber(admin, todayIso),
  ]);

  if (invoicesRes.error) return NextResponse.json({ error: invoicesRes.error.message }, { status: 500 });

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

  const contractById = new Map((contractsRes.data || []).map((c) => [c.id, c]));

  let invoices = (invoicesRes.data || [])
    .filter((inv) => matchBranch(inv.branch_name))
    .map((inv) => {
      const comp = computeInvoiceStatus(inv, todayIso);
      const c = inv.contract_id ? contractById.get(inv.contract_id) : null;
      return {
        ...inv,
        ...comp,
        pic_finance_name: c?.pic_finance_name || null,
        pic_finance_phone: c?.pic_finance_phone || null,
        npwp: c?.npwp || null,
        machine_type: c?.machine_type || null,
        sn: c?.sn || null,
      };
    });

  if (statusParam !== "ALL") {
    invoices = invoices.filter((inv) => inv.effective_status === statusParam);
  }

  const contracts = (contractsRes.data || []).filter((c) =>
    scope.unrestricted ? true : isArBranchAllowed(scope, c.branch_name)
  );

  return NextResponse.json({
    viewer: {
      role: profile.role,
      full_name: profile.full_name,
      allowed_branches: scope.unrestricted ? null : scope.allowedBranchNames,
    },
    branches,
    contracts,
    invoices,
    nextInvoiceNumber,
  });
}

export async function POST(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, AR_ALL_ROLES)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Format JSON tidak valid." }, { status: 400 });
  }

  const scope = await getArBranchScope(profile);
  const admin = getArAdminSupabase();

  if (!scope.unrestricted && scope.allowedBranchNames.length === 0) {
    return NextResponse.json(
      { error: "Wilayah cabang akun Anda belum diatur. Hubungi Manager AR." },
      { status: 403 }
    );
  }

  // Mode Bulk Import CSV/Excel (Batch + Anti-Duplikat berdasarkan invoice_number)
  if (body.action === "BULK_IMPORT" && Array.isArray(body.rows)) {
    const rawRows = body.rows as Record<string, unknown>[];
    if (rawRows.length === 0) {
      return NextResponse.json({ error: "Daftar baris import kosong." }, { status: 400 });
    }
    const validPayloads: Record<string, unknown>[] = [];
    const errors: { row: number; error: string }[] = [];

    for (let i = 0; i < rawRows.length; i++) {
      const parsed = createInvoiceSchema.safeParse(rawRows[i]);
      if (!parsed.success) {
        errors.push({ row: i + 1, error: parsed.error.issues[0]?.message || "Validasi gagal" });
        continue;
      }
      if (!scope.unrestricted && !isArBranchAllowed(scope, parsed.data.branch_name)) {
        errors.push({ row: i + 1, error: "Cabang di luar wilayah akses Anda" });
        continue;
      }
      const subtotal = Math.round(parsed.data.subtotal);
      const ppnAmount =
        parsed.data.ppn_amount !== undefined
          ? Math.round(parsed.data.ppn_amount)
          : parsed.data.include_ppn
            ? Math.round(subtotal * 0.11)
            : 0;
      const totalAmount =
        parsed.data.total_amount !== undefined
          ? Math.round(parsed.data.total_amount)
          : subtotal + ppnAmount;
      const paidAmount = Math.max(0, Math.round(parsed.data.paid_amount ?? 0));
      const invNum = parsed.data.invoice_number || (await generateNextInvoiceNumber(admin, parsed.data.issue_date));
      validPayloads.push({
        invoice_number: invNum,
        contract_id: parsed.data.contract_id || null,
        pm_report_id: parsed.data.pm_report_id || null,
        client_name: parsed.data.client_name,
        branch_name: parsed.data.branch_name,
        category: parsed.data.category,
        billing_period: parsed.data.billing_period || parsed.data.issue_date.slice(0, 7),
        issue_date: parsed.data.issue_date,
        due_date: parsed.data.due_date,
        subtotal,
        ppn_amount: ppnAmount,
        total_amount: totalAmount,
        paid_amount: paidAmount,
        pph23_amount: 0,
        faktur_pajak_no: parsed.data.faktur_pajak_no || null,
        status: parsed.data.status || "TERKIRIM",
        notes: parsed.data.notes || null,
        created_by: profile.id,
      });
    }

    if (validPayloads.length === 0) {
      return NextResponse.json(
        { inserted: 0, updated: 0, failed: errors.length, errors: errors.slice(0, 20) },
        { status: 200 }
      );
    }

    // Deduplikasi internal dalam batch yang sama berdasarkan invoice_number
    const dedupMap = new Map<string, Record<string, unknown>>();
    for (const p of validPayloads) {
      dedupMap.set(String(p.invoice_number).trim().toUpperCase(), p);
    }
    const dedupedList = Array.from(dedupMap.values());
    const batchInvNums = dedupedList.map((p) => String(p.invoice_number));

    // Cek invoice yang sudah ada di database agar tidak duplikat
    const { data: existingRows, error: exErr } = await admin
      .from("ar_invoices")
      .select("id, invoice_number")
      .in("invoice_number", batchInvNums);

    if (exErr) return NextResponse.json({ error: exErr.message }, { status: 500 });

    const existingMap = new Map<string, string>();
    for (const row of existingRows || []) {
      existingMap.set(String(row.invoice_number).trim().toUpperCase(), row.id);
    }

    const toInsert: Record<string, unknown>[] = [];
    const toUpdate: { id: string; payload: Record<string, unknown> }[] = [];

    for (const p of dedupedList) {
      const key = String(p.invoice_number).trim().toUpperCase();
      const existingId = existingMap.get(key);
      if (existingId) {
        toUpdate.push({
          id: existingId,
          payload: {
            client_name: p.client_name,
            branch_name: p.branch_name,
            category: p.category,
            billing_period: p.billing_period,
            issue_date: p.issue_date,
            due_date: p.due_date,
            subtotal: p.subtotal,
            ppn_amount: p.ppn_amount,
            total_amount: p.total_amount,
            paid_amount: p.paid_amount,
            status: p.status,
            notes: p.notes,
          },
        });
      } else {
        toInsert.push(p);
      }
    }

    if (toInsert.length > 0) {
      const { error: insErr } = await admin.from("ar_invoices").insert(toInsert);
      if (insErr) return NextResponse.json({ error: insErr.message }, { status: 500 });
    }

    let updatedCount = 0;
    if (toUpdate.length > 0) {
      const results = await Promise.all(
        toUpdate.map((u) => admin.from("ar_invoices").update(u.payload).eq("id", u.id))
      );
      updatedCount = results.filter((r) => !r.error).length;
    }

    await logAudit({
      actor: profile,
      action: "IMPORT",
      entity_type: "ar_invoices",
      new_data: { inserted: toInsert.length, updated: updatedCount, failed: errors.length },
    });

    return NextResponse.json(
      { inserted: toInsert.length, updated: updatedCount, failed: errors.length, errors: errors.slice(0, 20) },
      { status: 201 }
    );
  }

  // Mode Single Create
  const parsed = createInvoiceSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Validasi invoice gagal." },
      { status: 400 }
    );
  }

  if (!scope.unrestricted && !isArBranchAllowed(scope, parsed.data.branch_name)) {
    return NextResponse.json(
      { error: "Anda tidak memiliki izin membuat invoice di luar cabang wilayah Anda." },
      { status: 403 }
    );
  }

  const subtotal = Math.round(parsed.data.subtotal);
  const ppnAmount =
    parsed.data.ppn_amount !== undefined
      ? Math.round(parsed.data.ppn_amount)
      : parsed.data.include_ppn
        ? Math.round(subtotal * 0.11)
        : 0;
  const totalAmount = subtotal + ppnAmount;
  const invoiceNumber =
    parsed.data.invoice_number || (await generateNextInvoiceNumber(admin, parsed.data.issue_date));

  const payload = {
    invoice_number: invoiceNumber,
    contract_id: parsed.data.contract_id || null,
    pm_report_id: parsed.data.pm_report_id || null,
    client_name: parsed.data.client_name,
    branch_name: parsed.data.branch_name,
    category: parsed.data.category,
    billing_period: parsed.data.billing_period || parsed.data.issue_date.slice(0, 7),
    issue_date: parsed.data.issue_date,
    due_date: parsed.data.due_date,
    subtotal,
    ppn_amount: ppnAmount,
    total_amount: totalAmount,
    paid_amount: 0,
    pph23_amount: 0,
    faktur_pajak_no: parsed.data.faktur_pajak_no || null,
    status: parsed.data.status || "TERKIRIM",
    notes: parsed.data.notes || null,
    created_by: profile.id,
  };

  const { data, error } = await admin.from("ar_invoices").insert(payload).select("*").single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await logAudit({
    actor: profile,
    action: "CREATE",
    entity_type: "ar_invoices",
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

  const parsed = patchInvoiceSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Validasi update gagal." },
      { status: 400 }
    );
  }

  const { id, include_ppn, ...rest } = parsed.data;
  const admin = getArAdminSupabase();
  const { data: existing } = await admin.from("ar_invoices").select("*").eq("id", id).maybeSingle();
  if (!existing) return NextResponse.json({ error: "Invoice tidak ditemukan." }, { status: 404 });

  const scope = await getArBranchScope(profile);
  if (!scope.unrestricted) {
    if (!isArBranchAllowed(scope, existing.branch_name)) {
      return NextResponse.json({ error: "Forbidden: cabang di luar wilayah Anda." }, { status: 403 });
    }
    if (rest.branch_name && !isArBranchAllowed(scope, rest.branch_name)) {
      return NextResponse.json({ error: "Forbidden: tidak dapat memindahkan ke cabang luar wilayah." }, { status: 403 });
    }
  }

  const updates: Record<string, unknown> = { ...rest };
  if (rest.subtotal !== undefined || include_ppn !== undefined || rest.ppn_amount !== undefined) {
    const effSub = rest.subtotal !== undefined ? Math.round(rest.subtotal) : Number(existing.subtotal || 0);
    const effPpn =
      rest.ppn_amount !== undefined
        ? Math.round(rest.ppn_amount)
        : include_ppn !== undefined
          ? include_ppn
            ? Math.round(effSub * 0.11)
            : 0
          : Number(existing.ppn_amount || 0);
    updates.subtotal = effSub;
    updates.ppn_amount = effPpn;
    updates.total_amount = effSub + effPpn;
  }

  const { data, error } = await admin.from("ar_invoices").update(updates).eq("id", id).select("*").single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await logAudit({
    actor: profile,
    action: "UPDATE",
    entity_type: "ar_invoices",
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
    return NextResponse.json({ error: "Hanya Admin atau Manager AR yang dapat menghapus invoice." }, { status: 403 });
  }

  const admin = getArAdminSupabase();
  const { searchParams } = new URL(request.url);

  let body: { deleteAll?: boolean; ids?: string[] } = {};
  try {
    const text = await request.text();
    if (text) body = JSON.parse(text) as { deleteAll?: boolean; ids?: string[] };
  } catch {
    // Request DELETE tanpa body JSON tetap valid
  }

  // Mode 1: Hapus Semua Data Invoice AR
  const deleteAll = searchParams.get("deleteAll") === "true" || body.deleteAll === true;
  if (deleteAll) {
    const { count } = await admin.from("ar_invoices").select("id", { count: "exact", head: true });
    const { error } = await admin
      .from("ar_invoices")
      .delete()
      .neq("id", "00000000-0000-0000-0000-000000000000");
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    await logAudit({
      actor: profile,
      action: "DELETE_ALL",
      entity_type: "ar_invoices",
      new_data: { deletedCount: count || 0 },
    });
    return NextResponse.json({ deletedAll: true, deletedCount: count || 0 });
  }

  // Mode 2: Hapus Banyak ID Terpilih (Bulk Delete)
  const idsQuery = searchParams.get("ids");
  const ids = Array.isArray(body.ids)
    ? body.ids.filter((v): v is string => typeof v === "string" && v.trim().length > 0)
    : idsQuery
      ? idsQuery.split(",").map((s) => s.trim()).filter(Boolean)
      : [];

  if (ids.length > 0) {
    // Hapus dalam chunk 200 ID per query agar aman terhadap batas PostgREST
    for (let i = 0; i < ids.length; i += 200) {
      const chunk = ids.slice(i, i + 200);
      const { error } = await admin.from("ar_invoices").delete().in("id", chunk);
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    }
    await logAudit({
      actor: profile,
      action: "DELETE_BULK",
      entity_type: "ar_invoices",
      new_data: { deletedCount: ids.length, ids: ids.slice(0, 50) },
    });
    return NextResponse.json({ deletedCount: ids.length });
  }

  // Mode 3: Hapus 1 ID
  const id = searchParams.get("id");
  if (!id) return NextResponse.json({ error: "ID wajib diisi." }, { status: 400 });

  const { data: existing } = await admin.from("ar_invoices").select("*").eq("id", id).maybeSingle();
  if (!existing) return NextResponse.json({ error: "Invoice tidak ditemukan." }, { status: 404 });

  const { error } = await admin.from("ar_invoices").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await logAudit({
    actor: profile,
    action: "DELETE",
    entity_type: "ar_invoices",
    entity_id: id,
    old_data: existing,
  });

  return NextResponse.json({ deleted: true });
}
