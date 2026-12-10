/**
 * Canonical mapping cabang untuk Regional 1 (3 cabang) & Regional 2 (8 cabang).
 * - Regional 1: Jakarta (JKT), Tangerang (TNG), Bogor (BGR)
 * - Regional 2: Bandung (BDG), Cikarang (CKR), Cirebon (CRB), Purwakarta (PWK),
 *               Purwokerto (PWT/PWO), Semarang (SMG), Solo (SLO), Surabaya (SBY)
 */

export const REGIONAL_1_BRANCH_NAMES = ["Jakarta", "Tangerang", "Bogor"] as const;
export const REGIONAL_2_BRANCH_NAMES = [
  "Bandung",
  "Cikarang",
  "Cirebon",
  "Purwakarta",
  "Purwokerto",
  "Semarang",
  "Solo",
  "Surabaya",
] as const;

const REGIONAL_1_SET = new Set(["jakarta", "tangerang", "bogor", "jkt", "tng", "bgr"]);
const REGIONAL_2_SET = new Set([
  "bandung",
  "cikarang",
  "cirebon",
  "purwakarta",
  "purwokerto",
  "semarang",
  "solo",
  "surabaya",
  "bdg",
  "ckr",
  "crb",
  "pwk",
  "pwt",
  "pwo",
  "smg",
  "slo",
  "sby",
]);

export function getRegionalByBranch(
  branchName?: string | null,
  branchCode?: string | null,
  dbRegional?: string | null
): "Regional 1" | "Regional 2" {
  const nameKey = String(branchName || "").trim().toLowerCase();
  const codeKey = String(branchCode || "").trim().toLowerCase();

  if (REGIONAL_1_SET.has(nameKey) || REGIONAL_1_SET.has(codeKey)) {
    return "Regional 1";
  }
  if (REGIONAL_2_SET.has(nameKey) || REGIONAL_2_SET.has(codeKey)) {
    return "Regional 2";
  }

  const raw = String(dbRegional || "").trim();
  if (raw === "Regional 2" || raw === "REGIONAL_2") return "Regional 2";
  if (raw === "Regional 1" || raw === "REGIONAL_1") return "Regional 1";

  return "Regional 1";
}

export function getRegionalRoleByBranch(
  branchName?: string | null,
  branchCode?: string | null,
  dbRegional?: string | null
): "REGIONAL_1" | "REGIONAL_2" {
  return getRegionalByBranch(branchName, branchCode, dbRegional) === "Regional 2"
    ? "REGIONAL_2"
    : "REGIONAL_1";
}
