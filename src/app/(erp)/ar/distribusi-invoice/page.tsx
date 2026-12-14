import { redirect } from "next/navigation";
import { getSessionProfile } from "@/lib/auth-server";

export default async function ArDistribusiInvoiceRedirectPage() {
  const profile = await getSessionProfile();
  if (!profile) {
    redirect("/login");
  }

  if (profile.role === "ADMIN" || profile.role === "ADMINISTRASI") {
    redirect("/administrasi/distribusi-invoice");
  }

  if (
    profile.role === "MANAGER_TEKNISI" ||
    profile.role === "KEPALA_TEKNISI" ||
    profile.role === "TEKNISI"
  ) {
    redirect("/teknisi/distribusi-invoice");
  }

  redirect("/ar/dashboard");
}
