import { redirect } from "next/navigation";
import { getSessionProfile } from "@/lib/auth-server";
import { ErpShell } from "@/components/layout/ErpShell";

export default async function ErpLayout({ children }: { children: React.ReactNode }) {
  const profile = await getSessionProfile();
  if (!profile) redirect("/login");
  return <ErpShell profile={profile}>{children}</ErpShell>;
}
