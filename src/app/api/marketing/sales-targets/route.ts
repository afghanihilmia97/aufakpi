import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getSessionProfile, hasRole, logAudit } from "@/lib/auth-server";

export const dynamic = "force-dynamic";

const READ_ROLES = [
  "ADMIN",
  "MANAGER_MARKETING",
  "MANAGER_SALES",
  "MARKETING",
  "SALES",
  "REGIONAL_1",
  "REGIONAL_2",
  "SEKRETARIS_OWNER",
] as const;

const WRITE_ROLES = ["ADMIN", "MANAGER_MARKETING", "MANAGER_SALES"] as const;

function getAdminDb() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Konfigurasi Supabase Service Role belum lengkap.");
  return createClient(url, key, { auth: { persistSession: false } });
}

export async function GET(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, [...READ_ROLES])) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const year = Number(searchParams.get("year") || new Date().getFullYear());
  const month = Number(searchParams.get("month") || 0);

  if (!Number.isFinite(year) || year < 2020 || year > 2100) {
    return NextResponse.json({ error: "Parameter year tidak valid." }, { status: 400 });
  }

  try {
    const db = getAdminDb();
    let q = db
      .from("marketing_sales_targets")
      .select("id, sales_id, sales_name, year, month, target_google_ads, updated_by_name, updated_at")
      .eq("year", year)
      .order("sales_name", { ascending: true });

    if (month >= 1 && month <= 12) {
      q = q.eq("month", month);
    }

    const { data, error } = await q;
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    return NextResponse.json({
      data: data || [],
      canEdit: hasRole(profile, [...WRITE_ROLES]),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal memuat target sales." },
      { status: 500 }
    );
  }
}

async function handleUpsert(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, [...WRITE_ROLES])) {
    return NextResponse.json(
      { error: "Hanya Admin, Manager Marketing, atau Manager Sales yang dapat mengatur target." },
      { status: 403 }
    );
  }

  let body: {
    year?: number;
    month?: number;
    targets?: Array<{ sales_id?: string | null; sales_name?: string; target_google_ads?: number | string }>;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Format JSON tidak valid." }, { status: 400 });
  }

  const year = Math.round(Number(body.year || 0));
  const month = Math.round(Number(body.month || 0));
  if (year < 2020 || year > 2100 || month < 1 || month > 12) {
    return NextResponse.json({ error: "Tahun dan bulan (1-12) wajib valid." }, { status: 400 });
  }

  if (!Array.isArray(body.targets) || body.targets.length === 0) {
    return NextResponse.json({ error: "Daftar target sales kosong." }, { status: 400 });
  }

  const nowIso = new Date().toISOString();
  const rowsToUpsert = body.targets
    .map((t) => {
      const name = String(t.sales_name || "").trim();
      if (!name) return null;
      const val = Math.max(0, Math.round(Number(t.target_google_ads || 0) || 0));
      return {
        sales_id: t.sales_id ? String(t.sales_id) : null,
        sales_name: name,
        year,
        month,
        target_google_ads: val,
        updated_by_id: profile.id,
        updated_by_name: profile.full_name,
        updated_at: nowIso,
      };
    })
    .filter((row): row is NonNullable<typeof row> => row !== null);

  if (rowsToUpsert.length === 0) {
    return NextResponse.json({ error: "Tidak ada baris target valid." }, { status: 400 });
  }

  try {
    const db = getAdminDb();
    const { data, error } = await db
      .from("marketing_sales_targets")
      .upsert(rowsToUpsert, { onConflict: "sales_name,year,month" })
      .select("id, sales_id, sales_name, year, month, target_google_ads, updated_by_name, updated_at");

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    await logAudit({
      actor: profile,
      action: "UPDATE",
      entity_type: "marketing_sales_targets",
      entity_id: `${year}-${String(month).padStart(2, "0")}`,
      new_data: { count: rowsToUpsert.length, year, month },
    });

    return NextResponse.json({ data: data || [] });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal menyimpan target sales." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  return handleUpsert(request);
}

export async function PUT(request: Request) {
  return handleUpsert(request);
}
