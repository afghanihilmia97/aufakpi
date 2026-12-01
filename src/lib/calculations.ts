import type {
  DailyActivity,
  Marketing,
  MarketingPerformanceRow,
  MonthlyTarget,
  PointSetting,
  SalesPerformanceRow,
  SalesPerson,
  SalesTransaction,
} from "@/types/database";

export function buildPointMap(settings: PointSetting[]): Record<string, number> {
  const map: Record<string, number> = {};
  for (const s of settings) {
    map[s.setting_key] = Number(s.point_value) || 0;
  }
  return map;
}

export function calculateSalesPerformance(params: {
  salesList: SalesPerson[];
  activities: DailyActivity[];
  transactions: SalesTransaction[];
  targets: MonthlyTarget[];
  pointSettings: PointSetting[];
}): SalesPerformanceRow[] {
  const { salesList, activities, transactions, targets, pointSettings } = params;
  const pts = buildPointMap(pointSettings);

  const rawRows = salesList.map((s) => {
    const myAct = activities.filter((a) => a.sales_id === s.id);
    const myTx = transactions.filter((t) => t.sales_id === s.id);
    const targetObj = targets.find((t) => t.sales_id === s.id);
    const targetPoint = targetObj ? Number(targetObj.target_point) : Number(s.default_monthly_target || 100);

    const callProspek = myAct.reduce((sum, a) => sum + Number(a.call_prospek || 0), 0);
    const callNonProspek = myAct.reduce((sum, a) => sum + Number(a.call_non_prospek || 0), 0);

    const sumCat = (cat: string) =>
      myTx.filter((t) => t.category === cat).reduce((sum, t) => sum + Number(t.unit_count || 0), 0);

    const jualBaru = sumCat("JUAL_BARU");
    const jualRekondisi = sumCat("JUAL_REKONDISI");
    const exKantor = sumCat("EX_KANTOR");
    const sewaBw = sumCat("SEWA_BW");
    const sewaColour = sumCat("SEWA_COLOUR");
    const jualHighspeed = sumCat("JUAL_HIGHSPEED");

    const totalUnit = jualBaru + jualRekondisi + exKantor + sewaBw + sewaColour + jualHighspeed;
    const totalJual = jualBaru + jualRekondisi + exKantor;

    // Rumus Point dinamis berdasarkan konfigurasi Admin (point_settings)
    const totalPoint = Number(
      (
        callProspek * (pts.CALL_PROSPEK ?? 0) +
        callNonProspek * (pts.CALL_NON_PROSPEK ?? 0) +
        jualBaru * (pts.JUAL_BARU ?? 0) +
        jualRekondisi * (pts.JUAL_REKONDISI ?? 0) +
        exKantor * (pts.EX_KANTOR ?? 0) +
        sewaBw * (pts.SEWA_BW ?? 0) +
        sewaColour * (pts.SEWA_COLOUR ?? 0) +
        jualHighspeed * (pts.JUAL_HIGHSPEED ?? 0)
      ).toFixed(2)
    );

    const persentaseJual = totalUnit > 0 ? Number(((totalJual / totalUnit) * 100).toFixed(1)) : 0;
    const persentaseSewaBw = totalUnit > 0 ? Number(((sewaBw / totalUnit) * 100).toFixed(1)) : 0;
    const persentasePencapaian = targetPoint > 0 ? Number(((totalPoint / targetPoint) * 100).toFixed(1)) : 0;

    return {
      rank: 0,
      sales_id: s.id,
      sales_code: s.sales_code,
      sales_name: s.name,
      regional_id: s.regional_id,
      regional_name: s.regional_name || `Regional ${s.regional_id}`,
      marketing_id: s.marketing_id,
      marketing_name: s.marketing_name || "-",
      call_prospek: callProspek,
      call_non_prospek: callNonProspek,
      unit: totalUnit,
      persentase_unit: 0,
      point: totalPoint,
      persentase_point: 0,
      jual_baru: jualBaru,
      jual_rekondisi: jualRekondisi,
      ex_kantor: exKantor,
      persentase_jual: persentaseJual,
      sewa_bw: sewaBw,
      persentase_sewa_bw: persentaseSewaBw,
      sewa_colour: sewaColour,
      jual_highspeed: jualHighspeed,
      target_point: targetPoint,
      persentase_pencapaian: persentasePencapaian,
      total_transactions: myTx.length,
    };
  });

  const grandUnit = rawRows.reduce((s, r) => s + r.unit, 0);
  const grandPoint = rawRows.reduce((s, r) => s + r.point, 0);

  const enriched = rawRows.map((r) => ({
    ...r,
    persentase_unit: grandUnit > 0 ? Number(((r.unit / grandUnit) * 100).toFixed(1)) : 0,
    persentase_point: grandPoint > 0 ? Number(((r.point / grandPoint) * 100).toFixed(1)) : 0,
  }));

  // Urutkan otomatis berdasarkan Point tertinggi -> Unit -> Call Prospek
  enriched.sort((a, b) => b.point - a.point || b.unit - a.unit || b.call_prospek - a.call_prospek);
  enriched.forEach((r, idx) => {
    r.rank = idx + 1;
  });

  return enriched;
}

export function calculateMarketingPerformance(
  marketingList: Marketing[],
  salesPerf: SalesPerformanceRow[]
): MarketingPerformanceRow[] {
  const grandPoint = salesPerf.reduce((s, r) => s + r.point, 0);

  const rows: MarketingPerformanceRow[] = marketingList.map((m) => {
    const team = salesPerf.filter((s) => s.marketing_id === m.id);
    const totalCallProspek = team.reduce((s, r) => s + r.call_prospek, 0);
    const totalUnit = team.reduce((s, r) => s + r.unit, 0);
    const totalPoint = Number(team.reduce((s, r) => s + r.point, 0).toFixed(2));
    const totalPenjualan = team.reduce((s, r) => s + r.jual_baru + r.jual_rekondisi + r.ex_kantor + r.jual_highspeed, 0);
    const totalTarget = team.reduce((s, r) => s + r.target_point, 0);

    return {
      rank: 0,
      marketing_id: m.id,
      marketing_name: m.name,
      regional_id: m.regional_id,
      sales_count: team.length,
      total_call_prospek: totalCallProspek,
      total_unit: totalUnit,
      total_point: totalPoint,
      total_penjualan: totalPenjualan,
      avg_call_per_sales: team.length > 0 ? Number((totalCallProspek / team.length).toFixed(2)) : 0,
      persentase_pencapaian: totalTarget > 0 ? Number(((totalPoint / totalTarget) * 100).toFixed(1)) : 0,
      persentase_kontribusi: grandPoint > 0 ? Number(((totalPoint / grandPoint) * 100).toFixed(1)) : 0,
    };
  });

  // Ranking Marketing: Jumlah Call Prospek dibagi Jumlah Sales yang dipegang
  rows.sort((a, b) => {
    const avgA = a.sales_count > 0 ? a.total_call_prospek / a.sales_count : 0;
    const avgB = b.sales_count > 0 ? b.total_call_prospek / b.sales_count : 0;
    return avgB - avgA || b.total_call_prospek - a.total_call_prospek;
  });
  rows.forEach((r, idx) => {
    r.rank = idx + 1;
  });

  return rows;
}
