import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getSessionProfile, hasRole } from "@/lib/auth-server";
import type { UserRole } from "@/types/database";

const ALLOWED_ROLES: UserRole[] = ["ADMIN", "ADMINISTRASI"];

function getAdminSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );
}

function diffDaysFromToday(targetIso: string): number {
  const now = new Date();
  const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const t = new Date(`${targetIso.slice(0, 10)}T00:00:00Z`).getTime();
  if (Number.isNaN(t)) return 9999;
  return Math.floor((t - todayUtc) / 86400000);
}

export async function GET() {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, ALLOWED_ROLES)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const admin = getAdminSupabase();
  const [closingsRes, ordersRes, lettersRes, assetsRes] = await Promise.all([
    admin
      .from("sales_transactions")
      .select("id, transaction_date, category, unit_count, customer_name, instansi, machine_type, sales:sales_id(name)")
      .order("transaction_date", { ascending: false })
      .limit(40),
    admin.from("adm_delivery_orders").select("*").order("issue_date", { ascending: false }).limit(500),
    admin.from("adm_letters").select("*").order("expiry_date", { ascending: true }).limit(500),
    admin.from("adm_ga_assets").select("*").order("expiry_date", { ascending: true }).limit(500),
  ]);

  if (ordersRes.error) return NextResponse.json({ error: ordersRes.error.message }, { status: 500 });

  const orders = ordersRes.data || [];
  const letters = lettersRes.data || [];
  const assets = assetsRes.data || [];
  const closings = closingsRes.data || [];

  const issuedClosingIds = new Set(orders.map((o) => o.closing_id).filter(Boolean));

  const poQueue = closings.slice(0, 15).map((c) => {
    const sRel = c.sales as unknown as { name?: string } | { name?: string }[] | null;
    const salesName = Array.isArray(sRel) ? sRel[0]?.name : sRel?.name;
    return {
      id: c.id,
      transaction_date: c.transaction_date,
      client_name: c.instansi || c.customer_name || "Klien",
      customer_name: c.customer_name || "-",
      machine_type: c.machine_type || c.category,
      unit_count: Number(c.unit_count || 1),
      sales_name: salesName || "-",
      has_sj: issuedClosingIds.has(c.id),
    };
  });

  const bastBelumKembali = orders.filter((o) => o.status !== "BAST_KEMBALI").length;

  const expiringContracts = letters.filter(
    (l) => l.expiry_date && diffDaysFromToday(l.expiry_date) <= 30
  );
  const expiringAssets = assets.filter(
    (a) => a.expiry_date && a.status === "AKTIF" && diffDaysFromToday(a.expiry_date) <= 30
  );

  const reminders = [
    ...expiringAssets.map((a) => ({
      id: `asset-${a.id}`,
      source: "GA_ASSET" as const,
      title: a.asset_name,
      subtitle: `${a.category} | ${a.branch_name}${a.plate_or_code ? ` (${a.plate_or_code})` : ""}`,
      expiry_date: a.expiry_date as string,
      days_left: diffDaysFromToday(a.expiry_date as string),
    })),
    ...expiringContracts.map((l) => ({
      id: `letter-${l.id}`,
      source: "CONTRACT" as const,
      title: l.subject,
      subtitle: `${l.letter_type} | ${l.client_or_target || l.branch_name}`,
      expiry_date: l.expiry_date as string,
      days_left: diffDaysFromToday(l.expiry_date as string),
    })),
  ].sort((a, b) => a.days_left - b.days_left);

  return NextResponse.json({
    kpi: {
      poMasukSales: closings.length,
      bastBelumKembali,
      kontrakHabisH30: expiringContracts.length,
      pengingatAsetGa: expiringAssets.length,
    },
    poQueue,
    reminders: reminders.slice(0, 15),
  });
}
