import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getSessionProfile } from "@/lib/auth-server";

function getAdminSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );
}

const DIVISION_READ_GROUPS: Record<string, string[]> = {
  hrd: ["ADMIN", "HRD"],
  tax: ["ADMIN", "MANAGER_FINANCE", "TAX"],
  manager_finance: ["ADMIN", "MANAGER_FINANCE", "STAFF_FINANCE", "TAX"],
  staff_finance: ["ADMIN", "MANAGER_FINANCE", "STAFF_FINANCE"],
  manager_ar: ["ADMIN", "MANAGER_AR", "STAFF_AR", "MANAGER_FINANCE"],
  staff_ar: ["ADMIN", "MANAGER_AR", "STAFF_AR", "MANAGER_FINANCE"],
  administrasi: ["ADMIN", "ADMINISTRASI"],
  owner: ["ADMIN", "OWNER", "SEKRETARIS_OWNER"],
  sekretaris_owner: ["ADMIN", "OWNER", "SEKRETARIS_OWNER"],
};

export async function GET(req: NextRequest) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const rawPath = (req.nextUrl.searchParams.get("path") || "").trim();
  if (!rawPath || rawPath.includes("..") || rawPath.startsWith("/") || rawPath.includes("\\")) {
    return NextResponse.json({ error: "Path dokumen tidak valid." }, { status: 400 });
  }

  const segments = rawPath.split("/");
  const folder = (segments[0] || "").toLowerCase();
  const ownerUserId = segments[1] || "";

  const allowedRoles = DIVISION_READ_GROUPS[folder];
  const isAllowed =
    profile.role === "ADMIN" ||
    profile.role === "OWNER" ||
    ownerUserId === profile.id ||
    (Array.isArray(allowedRoles) && allowedRoles.includes(profile.role));

  if (!isAllowed) {
    return NextResponse.json({ error: "Forbidden: Anda tidak berhak mengakses dokumen ini." }, { status: 403 });
  }

  const admin = getAdminSupabase();
  const { data, error } = await admin.storage
    .from("private-documents")
    .createSignedUrl(rawPath, 300);

  if (error || !data?.signedUrl) {
    return NextResponse.json({ error: error?.message || "Dokumen tidak ditemukan." }, { status: 404 });
  }

  return NextResponse.redirect(data.signedUrl, {
    status: 302,
    headers: { "Cache-Control": "private, no-store" },
  });
}
