import React from "react";
import { getSessionProfile } from "@/lib/auth-server";
import { ManagerMarketingDashboard } from "@/components/dashboard/ManagerMarketingDashboard";
import { ManagerSalesDashboard } from "@/components/dashboard/ManagerSalesDashboard";
import { SalesPersonalDashboard } from "@/components/dashboard/SalesPersonalDashboard";
import { ClassicSalesMarketingDashboard } from "@/components/dashboard/ClassicSalesMarketingDashboard";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const profile = await getSessionProfile();

  if (profile?.role === "MANAGER_MARKETING") {
    return <ManagerMarketingDashboard />;
  }

  if (profile?.role === "MANAGER_SALES") {
    return <ManagerSalesDashboard />;
  }

  if (profile?.role === "SALES") {
    return <SalesPersonalDashboard />;
  }

  return <ClassicSalesMarketingDashboard />;
}
