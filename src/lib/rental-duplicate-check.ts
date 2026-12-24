import { createClient } from "@supabase/supabase-js";
import { createServerSupabase } from "@/lib/supabase/server";

export interface RentalDuplicateMatch {
  id: string;
  sn: string;
  no_bukti: string | null;
  client_pt: string;
  machine_type: string;
  branch_name: string;
}

export interface RentalDuplicateCheckResult {
  duplicateSn: RentalDuplicateMatch | null;
  duplicateNoBukti: RentalDuplicateMatch[];
  totalNoBuktiMatches: number;
}

function escapeLikePattern(val: string): string {
  return val.replace(/[\\%_]/g, (m) => `\\${m}`);
}

async function getDb() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (url && serviceKey) {
    return createClient(url, serviceKey, { auth: { persistSession: false } });
  }
  return await createServerSupabase();
}

export async function checkRentalDuplicates(params: {
  sn?: string | null;
  noBukti?: string | null;
  excludeId?: string | null;
}): Promise<RentalDuplicateCheckResult> {
  const snTrimmed = String(params.sn ?? "").trim();
  const noBuktiTrimmed = String(params.noBukti ?? "").trim();
  const excludeId = String(params.excludeId ?? "").trim();

  if (!snTrimmed && !noBuktiTrimmed) {
    return {
      duplicateSn: null,
      duplicateNoBukti: [],
      totalNoBuktiMatches: 0,
    };
  }

  const db = await getDb();
  const selectCols = "id, sn, no_bukti, client_pt, machine_type, branch_name";

  const [snRes, nbRes] = await Promise.all([
    snTrimmed
      ? db
          .from("tech_rental_machines")
          .select(selectCols)
          .ilike("sn", escapeLikePattern(snTrimmed))
          .limit(20)
      : Promise.resolve({ data: null, error: null }),
    noBuktiTrimmed
      ? db
          .from("tech_rental_machines")
          .select(selectCols)
          .ilike("no_bukti", escapeLikePattern(noBuktiTrimmed))
          .limit(50)
      : Promise.resolve({ data: null, error: null }),
  ]);

  let duplicateSn: RentalDuplicateMatch | null = null;
  if (snTrimmed && !snRes.error && Array.isArray(snRes.data)) {
    const snNorm = snTrimmed.toUpperCase();
    const match = snRes.data.find(
      (r) =>
        String(r.id) !== excludeId &&
        String(r.sn ?? "").trim().toUpperCase() === snNorm
    );
    if (match) {
      duplicateSn = {
        id: String(match.id),
        sn: String(match.sn ?? "").trim(),
        no_bukti: match.no_bukti ? String(match.no_bukti).trim() : null,
        client_pt: String(match.client_pt ?? "-").trim(),
        machine_type: String(match.machine_type ?? "-").trim(),
        branch_name: String(match.branch_name ?? "-").trim(),
      };
    }
  }

  let duplicateNoBukti: RentalDuplicateMatch[] = [];
  let totalNoBuktiMatches = 0;
  if (noBuktiTrimmed && !nbRes.error && Array.isArray(nbRes.data)) {
    const nbNorm = noBuktiTrimmed.toUpperCase();
    const allMatches = nbRes.data
      .filter(
        (r) =>
          String(r.id) !== excludeId &&
          String(r.no_bukti ?? "").trim().toUpperCase() === nbNorm
      )
      .map((r) => ({
        id: String(r.id),
        sn: String(r.sn ?? "-").trim(),
        no_bukti: r.no_bukti ? String(r.no_bukti).trim() : null,
        client_pt: String(r.client_pt ?? "-").trim(),
        machine_type: String(r.machine_type ?? "-").trim(),
        branch_name: String(r.branch_name ?? "-").trim(),
      }));
    totalNoBuktiMatches = allMatches.length;
    duplicateNoBukti = allMatches.slice(0, 5);
  }

  return {
    duplicateSn,
    duplicateNoBukti,
    totalNoBuktiMatches,
  };
}
