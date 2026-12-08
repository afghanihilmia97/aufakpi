"use client";

import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";

export interface RegionalDashboardPayload {
  regional: "Regional 1" | "Regional 2";
  regionalId: number;
  viewerRole?: string;
  canSwitchRegional?: boolean;
  availableYears: string[];
  branches: { id: string; code: string; name: string }[];
  kpi: {
    omset: number;
    cashInAr: number;
    totalPengeluaran: number;
    pengeluaranFin: number;
    pengeluaranClaim: number;
    pengeluaranAds: number;
    labaRugi: number;
    marginPersen: number;
    piutangMacet: number;
    piutangMacetCount: number;
    totalKaryawan: number;
    activeTechs: number;
    activeSales: number;
    activeMarketings: number;
    activeOtherStaff: number;
    activeBranches: number;
    totalBranches: number;
    tarikMesin: number;
    openServiceCalls: number;
    totalServiceCalls: number;
    laporanService: number;
    laporanPm: number;
    allLeads: number;
    prospek: number;
    nonProspek: number;
    cpcAllIklan: number;
    totalAdsClicks: number;
    prospekRate: number;
    closingRate: number;
    allClosing: number;
    closingSewa: number;
    closingJual: number;
    closingDatabase: number;
    closingSosmed: number;
    repeatOrder: number;
    totalMesinSewa: number;
    totalBw: number;
    totalColor: number;
  };
  branchMachines: {
    branch: string;
    code: string;
    total: number;
    bw: number;
    color: number;
  }[];
  financeByBranch: {
    branch: string;
    code: string;
    omset: number;
    cashIn: number;
    pengeluaranFin: number;
    pengeluaranClaim: number;
    totalPengeluaran: number;
    labaRugi: number;
    marginPersen: number;
    piutangMacet: number;
    piutangMacetCount: number;
  }[];
  salesPerformance: {
    id: string;
    name: string;
    salesCode: string;
    is_active: boolean;
    allLeads: number;
    prospek: number;
    nonProspek: number;
    closingSewa: number;
    closingJual: number;
    totalClosing: number;
    prospekRate: number;
    closingRate: number;
  }[];
  armadaByBranch: {
    branch: string;
    code: string;
    totalMesin: number;
    bw: number;
    color: number;
    tarikMesin: number;
    serviceCalls: number;
    openServiceCalls: number;
    laporanService: number;
    laporanPm: number;
  }[];
  recentWithdrawals: {
    id: string;
    withdrawal_date: string;
    sn: string;
    machine_type: string;
    client_pt: string;
    branch_name: string;
    reason: string;
  }[];
  branchSummary: {
    id: string;
    code: string;
    name: string;
    pic: string;
    is_active: boolean;
    totalMesin: number;
    bw: number;
    color: number;
    totalKaryawan: number;
  }[];
  employees: {
    id: string;
    name: string;
    roleLabel: string;
    division: string;
    branch_name: string;
    is_active: boolean;
  }[];
}

export function useRegionalDashboard() {
  const searchParams = useSearchParams();
  const initialReg = searchParams.get("reg") === "2" ? "Regional 2" : "Regional 1";

  const [regional, setRegional] = useState<"Regional 1" | "Regional 2">(initialReg);
  const [year, setYear] = useState("");
  const [month, setMonth] = useState("");
  const [data, setData] = useState<RegionalDashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const regParam = searchParams.get("reg");
    if (regParam === "2") setRegional("Regional 2");
    else if (regParam === "1") setRegional("Regional 1");
  }, [searchParams]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const qs = new URLSearchParams({ regional });
      if (year) qs.set("year", year);
      if (month) qs.set("month", month);
      const res = await fetch(`/api/regional/dashboard?${qs.toString()}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal memuat data Regional.");
      setData(json);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Terjadi kesalahan jaringan.");
    } finally {
      setLoading(false);
    }
  }, [regional, year, month]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const activeRegional = data?.regional || regional;
  const canSwitch = data?.canSwitchRegional === true;

  return {
    regional,
    setRegional,
    activeRegional,
    canSwitch,
    year,
    setYear,
    month,
    setMonth,
    data,
    loading,
    error,
    loadData,
  };
}

