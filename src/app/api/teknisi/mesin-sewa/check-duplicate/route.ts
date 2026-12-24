import { NextRequest, NextResponse } from "next/server";
import { getSessionProfile, hasRole } from "@/lib/auth-server";
import { checkRentalDuplicates } from "@/lib/rental-duplicate-check";
import type { UserRole } from "@/types/database";

export const dynamic = "force-dynamic";

const ALLOWED_ROLES: UserRole[] = [
  "ADMIN",
  "MANAGER_TEKNISI",
  "KEPALA_TEKNISI",
  "TEKNISI",
];

export async function GET(request: NextRequest) {
  try {
    const profile = await getSessionProfile();
    if (!profile) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!hasRole(profile, ALLOWED_ROLES)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const sn = searchParams.get("sn") || "";
    const noBukti = searchParams.get("no_bukti") || "";
    const excludeId = searchParams.get("exclude_id") || "";

    const result = await checkRentalDuplicates({
      sn,
      noBukti,
      excludeId,
    });

    return NextResponse.json(result, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    console.error("[GET /api/teknisi/mesin-sewa/check-duplicate]", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal memeriksa duplikat." },
      { status: 500 }
    );
  }
}
