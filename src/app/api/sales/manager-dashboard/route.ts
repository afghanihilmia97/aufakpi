import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getSessionProfile, hasRole } from "@/lib/auth-server";
import { classifyCallSource } from "@/lib/call-source-utils";
import {
  DEFAULT_RANKING_CRITERIA,
  normalizeRankingCriteria,
  sortSalesByRankingConfig,
  type RankingCriterionConfig,
} from "@/lib/sales-ranking-utils";

export const dynamic = "force-dynamic";

const ALLOWED_ROLES = [
  "ADMIN",
  "MANAGER_SALES",
  "MANAGER_MARKETING",
  "MARKETING",
  "SALES",
  "REGIONAL_1",
  "REGIONAL_2",
  "SEKRETARIS_OWNER",
] as const;

const SHORT_MONTHS = ["", "Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
const FULL_MONTHS = [
  "",
  "JANUARI",
  "FEBRUARI",
  "MARET",
  "APRIL",
  "MEI",
  "JUNI",
  "JULI",
  "AGUSTUS",
  "SEPTEMBER",
  "OKTOBER",
  "NOVEMBER",
  "DESEMBER",
];

function getAdminDb() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Konfigurasi Supabase Service Role belum lengkap.");
  return createClient(url, key, { auth: { persistSession: false } });
}

function monthRange(year: number, month: number): { start: string; end: string; days: number } {
  if (month >= 1 && month <= 12) {
    const days = new Date(year, month, 0).getDate();
    return {
      start: `${year}-${String(month).padStart(2, "0")}-01`,
      end: `${year}-${String(month).padStart(2, "0")}-${String(days).padStart(2, "0")}`,
      days,
    };
  }
  return { start: `${year}-01-01`, end: `${year}-12-31`, days: 31 };
}

function calcGrowthPct(curr: number, prev: number): number {
  if (prev === 0 && curr === 0) return 0;
  if (prev === 0 && curr > 0) return 100;
  return Number((((curr - prev) / prev) * 100).toFixed(1));
}

function getDefaultPointRate(category: string, pointMap: Map<string, number>): number {
  const key = String(category || "").trim().toUpperCase();
  const mapped = pointMap.get(key);
  if (mapped !== undefined) return mapped;
  switch (key) {
    case "JUAL_BARU":
      return 3;
    case "JUAL_REKONDISI":
      return 2;
    case "EX_KANTOR":
      return 1.5;
    case "SEWA_BW":
      return 1.5;
    case "SEWA_COLOUR":
      return 2.5;
    case "JUAL_HIGHSPEED":
      return 4;
    default:
      return 1;
  }
}

export async function GET(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, [...ALLOWED_ROLES])) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const now = new Date();
  const year = Number(searchParams.get("year") || now.getFullYear());
  const monthRaw = searchParams.get("month");
  const month = monthRaw === null ? now.getMonth() + 1 : Number(monthRaw);
  let regionalId = searchParams.get("regionalId") ? Number(searchParams.get("regionalId")) : null;
  if (profile.role === "REGIONAL_1") regionalId = 1;
  if (profile.role === "REGIONAL_2") regionalId = 2;

  const isSpecificMonth = month >= 1 && month <= 12;
  const currRange = monthRange(year, month);
  const prevMonth = isSpecificMonth ? (month === 1 ? 12 : month - 1) : 0;
  const prevYearForMoM = isSpecificMonth ? (month === 1 ? year - 1 : year) : year - 1;
  const prevRange = monthRange(prevYearForMoM, prevMonth);
  const yoyRange = monthRange(year - 1, month);

  // Tentukan rentang tanggal terluas yang perlu di-fetch
  const minStart = [currRange.start, prevRange.start, yoyRange.start].sort()[0];
  const maxEnd = [currRange.end, prevRange.end, yoyRange.end].sort().reverse()[0];

  try {
    const db = getAdminDb();

    const [salesRes, pointRes, rankCfgRes, txRes, pipeRes] = await Promise.all([
      db
        .from("sales")
        .select("id, name, sales_code, regional_id, marketing_id, marketing:marketing_id(name), regional:regional_id(name)")
        .eq("is_active", true)
        .order("name", { ascending: true }),
      db.from("point_settings").select("setting_key, point_value"),
      db
        .from("sales_ranking_config")
        .select("criteria_order")
        .eq("id", "default")
        .maybeSingle(),
      db
        .from("sales_transactions")
        .select(
          "id, sales_id, pipeline_id, transaction_date, category, jenis_transaksi, unit_count, jumlah_poin, customer_name, instansi, machine_type, nilai_transaksi, notes"
        )
        .eq("is_dummy", false)
        .gte("transaction_date", minStart)
        .lte("transaction_date", maxEnd)
        .limit(10000),
      db
        .from("sales_pipeline")
        .select("id, sales_id, tanggal_masuk, sumber_lead, account_name, prospektif, nurturing, closing_category, closing_unit, nama, instansi")
        .eq("is_dummy", false)
        .gte("tanggal_masuk", `${year - 1}-01-01`)
        .lte("tanggal_masuk", maxEnd)
        .limit(15000),
    ]);

    const pointMap = new Map<string, number>();
    for (const p of (pointRes.data || []) as Array<{ setting_key?: string; point_value?: number }>) {
      if (p.setting_key) pointMap.set(String(p.setting_key).toUpperCase(), Number(p.point_value || 0));
    }

    const rankingConfig: RankingCriterionConfig[] = rankCfgRes.data?.criteria_order
      ? normalizeRankingCriteria(rankCfgRes.data.criteria_order)
      : DEFAULT_RANKING_CRITERIA;

    interface SalesInfo {
      id: string;
      name: string;
      regional_id: number;
      regional_name: string;
      marketing_name: string;
    }

    const allSales: SalesInfo[] = ((salesRes.data || []) as Array<Record<string, unknown>>)
      .map((s) => ({
        id: String(s.id || ""),
        name: String(s.name || "-"),
        regional_id: Number(s.regional_id || 1),
        regional_name: (s.regional as { name?: string } | null)?.name || `Regional ${s.regional_id || 1}`,
        marketing_name: (s.marketing as { name?: string } | null)?.name || "-",
      }))
      .filter((s) => !regionalId || s.regional_id === regionalId);

    const salesById = new Map(allSales.map((s) => [s.id, s]));

    const pipeById = new Map<
      string,
      {
        id: string;
        tanggal_masuk: string;
        sumber_lead: string | null;
        account_name: string | null;
      }
    >();
    const allPipelines = (pipeRes.data || []) as Array<Record<string, unknown>>;
    for (const p of allPipelines) {
      const pid = String(p.id || "");
      if (!pid) continue;
      pipeById.set(pid, {
        id: pid,
        tanggal_masuk: String(p.tanggal_masuk || "").slice(0, 10),
        sumber_lead: p.sumber_lead ? String(p.sumber_lead) : null,
        account_name: p.account_name ? String(p.account_name) : null,
      });
    }

    interface TxNorm {
      id: string;
      sales_id: string;
      regional_id: number;
      transaction_date: string;
      category: string;
      jenis: "SEWA" | "JUAL";
      unit: number;
      poin: number;
      customer_name: string;
      instansi: string;
      machine_type: string;
      pipeline_id: string | null;
      incoming_date: string;
      source_label: string;
      source_channel: string;
    }

    const allTx: TxNorm[] = [];
    for (const row of (txRes.data || []) as Array<Record<string, unknown>>) {
      const sid = String(row.sales_id || "");
      const sInfo = salesById.get(sid);
      if (!sInfo) continue;

      const cat = String(row.category || "JUAL_BARU").toUpperCase();
      const jenis: "SEWA" | "JUAL" =
        String(row.jenis_transaksi || "").toUpperCase() === "SEWA" || cat.startsWith("SEWA")
          ? "SEWA"
          : "JUAL";
      const unit = Math.max(1, Math.trunc(Number(row.unit_count || 1)));
      const explicitPoin =
        row.jumlah_poin !== null && row.jumlah_poin !== undefined
          ? Number(row.jumlah_poin)
          : null;
      const poin =
        explicitPoin !== null && Number.isFinite(explicitPoin)
          ? Number(explicitPoin.toFixed(2))
          : Number((unit * getDefaultPointRate(cat, pointMap)).toFixed(2));

      const pid = row.pipeline_id ? String(row.pipeline_id) : null;
      const linkedPipe = pid ? pipeById.get(pid) : null;
      const txDate = String(row.transaction_date || "").slice(0, 10);
      const incomingDate = linkedPipe?.tanggal_masuk || txDate;

      let sourceLabel = "Direct / Lainnya";
      let sourceChannel = "Lainnya / Direct";
      if (linkedPipe) {
        const cls = classifyCallSource(linkedPipe.sumber_lead, linkedPipe.account_name);
        sourceChannel = cls.channel;
        if (cls.channel === "Website") sourceLabel = "Website";
        else if (cls.socialGroup === "Meta") sourceLabel = "Meta Ads";
        else if (cls.socialGroup === "TikTok") sourceLabel = "TikTok";
        else sourceLabel = cls.sourceLabel;
      }

      allTx.push({
        id: String(row.id || ""),
        sales_id: sid,
        regional_id: sInfo.regional_id,
        transaction_date: txDate,
        category: cat,
        jenis,
        unit,
        poin,
        customer_name: String(row.customer_name || "-"),
        instansi: String(row.instansi || "-"),
        machine_type: String(row.machine_type || "Lainnya").trim() || "Lainnya",
        pipeline_id: pid,
        incoming_date: incomingDate,
        source_label: sourceLabel,
        source_channel: sourceChannel,
      });
    }

    const inRange = (d: string, r: { start: string; end: string }) => d >= r.start && d <= r.end;

    const currTx = allTx.filter((t) => inRange(t.transaction_date, currRange));
    const prevTx = allTx.filter((t) => inRange(t.transaction_date, prevRange));
    const yoyTx = allTx.filter((t) => inRange(t.transaction_date, yoyRange));

    // Pipeline calls per sales untuk curr & prev
    const currCallsBySales = new Map<string, { total: number; prospek: number }>();
    const prevCallsBySales = new Map<string, { total: number; prospek: number }>();
    const currProspekByReg = new Map<number, number>([[1, 0], [2, 0]]);
    const prevProspekByReg = new Map<number, number>([[1, 0], [2, 0]]);

    for (const p of allPipelines) {
      const sid = String(p.sales_id || "");
      const sInfo = salesById.get(sid);
      if (!sInfo) continue;
      const dt = String(p.tanggal_masuk || "").slice(0, 10);
      const isP = String(p.prospektif || "").trim().toLowerCase() === "prospek";

      if (inRange(dt, currRange)) {
        const b = currCallsBySales.get(sid) || { total: 0, prospek: 0 };
        b.total += 1;
        if (isP) {
          b.prospek += 1;
          currProspekByReg.set(sInfo.regional_id, (currProspekByReg.get(sInfo.regional_id) || 0) + 1);
        }
        currCallsBySales.set(sid, b);
      } else if (inRange(dt, prevRange)) {
        const b = prevCallsBySales.get(sid) || { total: 0, prospek: 0 };
        b.total += 1;
        if (isP) {
          b.prospek += 1;
          prevProspekByReg.set(sInfo.regional_id, (prevProspekByReg.get(sInfo.regional_id) || 0) + 1);
        }
        prevCallsBySales.set(sid, b);
      }
    }

    // 1. Performance Regional 1 & Regional 2
    const buildRegSummary = (regId: number) => {
      const cList = currTx.filter((t) => t.regional_id === regId);
      const pList = prevTx.filter((t) => t.regional_id === regId);
      const unit = cList.reduce((a, b) => a + b.unit, 0);
      const prevUnit = pList.reduce((a, b) => a + b.unit, 0);
      const poin = Number(cList.reduce((a, b) => a + b.poin, 0).toFixed(2));
      const prevPoin = Number(pList.reduce((a, b) => a + b.poin, 0).toFixed(2));
      const prospek = currProspekByReg.get(regId) || 0;
      const prevProspek = prevProspekByReg.get(regId) || 0;
      return {
        regional_id: regId,
        label: regId === 1 ? "Regional 1" : "Regional 2",
        branches:
          regId === 1
            ? "Jakarta, Tangerang, Bogor"
            : "Bandung, Cikarang, Cirebon, Purwakarta, Purwokerto, Semarang, Solo, Surabaya",
        unit,
        prev_unit: prevUnit,
        unit_growth_pct: calcGrowthPct(unit, prevUnit),
        poin,
        prev_poin: prevPoin,
        poin_growth_pct: calcGrowthPct(poin, prevPoin),
        prospek,
        prev_prospek: prevProspek,
        prospek_growth_pct: calcGrowthPct(prospek, prevProspek),
      };
    };

    const regionalPerformance = {
      regional1: buildRegSummary(1),
      regional2: buildRegSummary(2),
    };

    // 2. Sumber Closing Mesin
    const totalCurrUnits = currTx.reduce((a, b) => a + b.unit, 0);
    const srcMap = new Map<string, { label: string; closings: number; units: number }>();
    for (const t of currTx) {
      const cur = srcMap.get(t.source_label) || { label: t.source_label, closings: 0, units: 0 };
      cur.closings += 1;
      cur.units += t.unit;
      srcMap.set(t.source_label, cur);
    }
    const closingSources = Array.from(srcMap.values())
      .map((s) => ({
        ...s,
        share_pct: totalCurrUnits > 0 ? Number(((s.units / totalCurrUnits) * 100).toFixed(1)) : 0,
      }))
      .sort((a, b) => b.units - a.units);

    // 3. Performance Produk (Jual vs Sewa) & Tipe Mesin
    let jualUnits = 0;
    let jualTx = 0;
    let sewaUnits = 0;
    let sewaTx = 0;
    const machineMap = new Map<string, { machine_type: string; sewa_unit: number; jual_unit: number; total_unit: number }>();

    for (const t of currTx) {
      if (t.jenis === "SEWA") {
        sewaUnits += t.unit;
        sewaTx += 1;
      } else {
        jualUnits += t.unit;
        jualTx += 1;
      }
      const mKey = t.machine_type.toUpperCase();
      const mCur = machineMap.get(mKey) || {
        machine_type: t.machine_type,
        sewa_unit: 0,
        jual_unit: 0,
        total_unit: 0,
      };
      if (t.jenis === "SEWA") mCur.sewa_unit += t.unit;
      else mCur.jual_unit += t.unit;
      mCur.total_unit += t.unit;
      machineMap.set(mKey, mCur);
    }

    const productPerformance = {
      jual: {
        units: jualUnits,
        transactions: jualTx,
        share_pct: totalCurrUnits > 0 ? Number(((jualUnits / totalCurrUnits) * 100).toFixed(1)) : 0,
      },
      sewa: {
        units: sewaUnits,
        transactions: sewaTx,
        share_pct: totalCurrUnits > 0 ? Number(((sewaUnits / totalCurrUnits) * 100).toFixed(1)) : 0,
      },
    };

    const machineTypePerformance = Array.from(machineMap.values())
      .map((m) => ({
        ...m,
        share_pct: totalCurrUnits > 0 ? Number(((m.total_unit / totalCurrUnits) * 100).toFixed(1)) : 0,
      }))
      .sort((a, b) => b.total_unit - a.total_unit)
      .slice(0, 12);

    // 4. Tren Closing (Fresh vs Carry Over, Regional 1 vs 2, Total Aktif vs Pembanding, Jual vs Sewa)
    const maxSlots = isSpecificMonth ? currRange.days : 12;
    const trendPoints = Array.from({ length: maxSlots }, (_, idx) => {
      const slot = idx + 1;
      const label = isSpecificMonth
        ? `${String(slot).padStart(2, "0")} ${SHORT_MONTHS[month]}`
        : SHORT_MONTHS[slot];
      return {
        slot,
        label,
        fresh_curr: 0,
        carry_curr: 0,
        fresh_prev: 0,
        carry_prev: 0,
        reg1_curr: 0,
        reg2_curr: 0,
        jual_curr: 0,
        sewa_curr: 0,
        total_curr: 0,
        total_prev: 0,
      };
    });

    for (const t of currTx) {
      const slotIdx = isSpecificMonth
        ? Number(t.transaction_date.slice(8, 10)) - 1
        : Number(t.transaction_date.slice(5, 7)) - 1;
      const pt = trendPoints[slotIdx];
      if (!pt) continue;
      const isFresh = t.incoming_date >= currRange.start;
      if (isFresh) pt.fresh_curr += t.unit;
      else pt.carry_curr += t.unit;
      if (t.regional_id === 1) pt.reg1_curr += t.unit;
      else pt.reg2_curr += t.unit;
      if (t.jenis === "SEWA") pt.sewa_curr += t.unit;
      else pt.jual_curr += t.unit;
      pt.total_curr += t.unit;
    }

    for (const t of prevTx) {
      const slotIdx = isSpecificMonth
        ? Math.min(trendPoints.length - 1, Number(t.transaction_date.slice(8, 10)) - 1)
        : Number(t.transaction_date.slice(5, 7)) - 1;
      const pt = trendPoints[slotIdx];
      if (!pt) continue;
      const isFresh = t.incoming_date >= prevRange.start;
      if (isFresh) pt.fresh_prev += t.unit;
      else pt.carry_prev += t.unit;
      pt.total_prev += t.unit;
    }

    const fmtPeriodBadge = (r: { start: string; end: string }) => {
      const sy = r.start.slice(2, 4);
      const sm = Number(r.start.slice(5, 7));
      const sd = r.start.slice(8, 10);
      const ed = r.end.slice(8, 10);
      const em = Number(r.end.slice(5, 7));
      const ey = r.end.slice(2, 4);
      return `${sd} ${SHORT_MONTHS[sm]} ${sy} – ${ed} ${SHORT_MONTHS[em]} ${ey}`;
    };

    // 5. Ranking Perolehan Sementara (Regional 1 & Regional 2) + Growth Sales
    const buildRawSalesMetric = (s: SalesInfo) => {
      const cTx = currTx.filter((t) => t.sales_id === s.id);
      const pTx = prevTx.filter((t) => t.sales_id === s.id);
      const yTx = yoyTx.filter((t) => t.sales_id === s.id);
      const cCalls = currCallsBySales.get(s.id) || { total: 0, prospek: 0 };
      const pCalls = prevCallsBySales.get(s.id) || { total: 0, prospek: 0 };

      let jual_baru = 0;
      let jual_rekond = 0;
      let jual_ex_kantor = 0;
      let sewa_bw = 0;
      let sewa_colour = 0;
      let jual_highspeed = 0;
      let total_unit = 0;
      let total_poin = 0;

      for (const t of cTx) {
        total_unit += t.unit;
        total_poin += t.poin;
        if (t.category === "JUAL_BARU") jual_baru += t.unit;
        else if (t.category === "JUAL_REKONDISI") jual_rekond += t.unit;
        else if (t.category === "EX_KANTOR") jual_ex_kantor += t.unit;
        else if (t.category === "SEWA_BW") sewa_bw += t.unit;
        else if (t.category === "SEWA_COLOUR") sewa_colour += t.unit;
        else if (t.category === "JUAL_HIGHSPEED") jual_highspeed += t.unit;
      }

      total_poin = Number(total_poin.toFixed(2));
      const total_sewa = sewa_bw + sewa_colour;
      const total_jual = jual_baru + jual_rekond + jual_ex_kantor + jual_highspeed;

      const prev_unit = pTx.reduce((a, b) => a + b.unit, 0);
      const prev_poin = Number(pTx.reduce((a, b) => a + b.poin, 0).toFixed(2));
      const prev_sewa = pTx.filter((t) => t.jenis === "SEWA").reduce((a, b) => a + b.unit, 0);
      const prev_jual = pTx.filter((t) => t.jenis === "JUAL").reduce((a, b) => a + b.unit, 0);

      const yoy_prev_unit = yTx.reduce((a, b) => a + b.unit, 0);
      const yoy_prev_poin = Number(yTx.reduce((a, b) => a + b.poin, 0).toFixed(2));

      return {
        sales_id: s.id,
        sales_name: s.name,
        marketing_name: s.marketing_name,
        regional_id: s.regional_id,
        regional_name: s.regional_name,
        call_prospek: cCalls.prospek,
        total_calls: cCalls.total,
        total_unit,
        total_poin,
        jual_baru,
        jual_rekond,
        jual_ex_kantor,
        sewa_bw,
        sewa_colour,
        jual_highspeed,
        total_sewa,
        total_jual,
        prev_total_calls: pCalls.total,
        prev_call_prospek: pCalls.prospek,
        prev_unit,
        prev_poin,
        prev_sewa,
        prev_jual,
        yoy_prev_unit,
        yoy_prev_poin,
        closings: cTx.map((t) => ({
          id: t.id,
          transaction_date: t.transaction_date,
          customer_name: t.customer_name,
          instansi: t.instansi,
          machine_type: t.machine_type,
          category: t.category,
          jenis: t.jenis,
          unit: t.unit,
          poin: t.poin,
          source_label: t.source_label,
        })),
      };
    };

    const allMetrics = allSales.map(buildRawSalesMetric);

    const finalizeRegionalTable = (regId: number) => {
      const regItems = allMetrics.filter((m) => m.regional_id === regId);
      const sorted = sortSalesByRankingConfig(regItems, rankingConfig);
      const sumUnit = sorted.reduce((a, b) => a + b.total_unit, 0);
      const sumPoin = Number(sorted.reduce((a, b) => a + b.total_poin, 0).toFixed(2));
      const sumJual3 = sorted.reduce((a, b) => a + b.jual_baru + b.jual_rekond + b.jual_ex_kantor, 0);
      const sumSewaBw = sorted.reduce((a, b) => a + b.sewa_bw, 0);
      const sumHighspeed = sorted.reduce((a, b) => a + b.jual_highspeed, 0);

      const rows = sorted.map((r, idx) => {
        const j3 = r.jual_baru + r.jual_rekond + r.jual_ex_kantor;
        return {
          ...r,
          rank: idx + 1,
          unit_pct: sumUnit > 0 ? Math.round((r.total_unit / sumUnit) * 100) : 0,
          poin_pct: sumPoin > 0 ? Math.round((r.total_poin / sumPoin) * 100) : 0,
          jual_pct: sumJual3 > 0 ? Math.round((j3 / sumJual3) * 100) : 0,
          sewa_bw_pct: sumSewaBw > 0 ? Math.round((r.sewa_bw / sumSewaBw) * 100) : 0,
          jual_highspeed_pct: sumHighspeed > 0 ? Math.round((r.jual_highspeed / sumHighspeed) * 100) : 0,
        };
      });

      const totals = {
        call_prospek: rows.reduce((a, b) => a + b.call_prospek, 0),
        total_unit: sumUnit,
        total_poin: sumPoin,
        jual_baru: rows.reduce((a, b) => a + b.jual_baru, 0),
        jual_rekond: rows.reduce((a, b) => a + b.jual_rekond, 0),
        jual_ex_kantor: rows.reduce((a, b) => a + b.jual_ex_kantor, 0),
        sewa_bw: sumSewaBw,
        sewa_colour: rows.reduce((a, b) => a + b.sewa_colour, 0),
        jual_highspeed: sumHighspeed,
      };

      return { rows, totals };
    };

    const reg1Table = finalizeRegionalTable(1);
    const reg2Table = finalizeRegionalTable(2);

    const grandTotal = {
      call_prospek: reg1Table.totals.call_prospek + reg2Table.totals.call_prospek,
      total_unit: reg1Table.totals.total_unit + reg2Table.totals.total_unit,
      total_poin: Number((reg1Table.totals.total_poin + reg2Table.totals.total_poin).toFixed(2)),
      jual_baru: reg1Table.totals.jual_baru + reg2Table.totals.jual_baru,
      jual_rekond: reg1Table.totals.jual_rekond + reg2Table.totals.jual_rekond,
      jual_ex_kantor: reg1Table.totals.jual_ex_kantor + reg2Table.totals.jual_ex_kantor,
      sewa_bw: reg1Table.totals.sewa_bw + reg2Table.totals.sewa_bw,
      sewa_colour: reg1Table.totals.sewa_colour + reg2Table.totals.sewa_colour,
      jual_highspeed: reg1Table.totals.jual_highspeed + reg2Table.totals.jual_highspeed,
    };

    const growthRows = sortSalesByRankingConfig(allMetrics, rankingConfig).map((r) => ({
      sales_id: r.sales_id,
      sales_name: r.sales_name,
      regional_name: r.regional_name,
      curr_unit: r.total_unit,
      curr_poin: r.total_poin,
      mom_prev_unit: r.prev_unit,
      mom_prev_poin: r.prev_poin,
      mom_diff_unit: r.total_unit - r.prev_unit,
      mom_growth_pct: calcGrowthPct(r.total_unit, r.prev_unit),
      yoy_prev_unit: r.yoy_prev_unit,
      yoy_prev_poin: r.yoy_prev_poin,
      yoy_diff_unit: r.total_unit - r.yoy_prev_unit,
      yoy_growth_pct: calcGrowthPct(r.total_unit, r.yoy_prev_unit),
    }));

    return NextResponse.json({
      period: {
        year,
        month,
        month_title: isSpecificMonth ? `${FULL_MONTHS[month]} ${year}` : `TAHUN ${year}`,
        curr_range_label: fmtPeriodBadge(currRange),
        prev_range_label: fmtPeriodBadge(prevRange),
        updated_label: new Date().toLocaleDateString("id-ID", {
          day: "2-digit",
          month: "short",
          year: "numeric",
        }),
      },
      ranking_config: rankingConfig,
      regional_performance: regionalPerformance,
      closing_sources: closingSources,
      product_performance: productPerformance,
      machine_type_performance: machineTypePerformance,
      tren_closing: trendPoints,
      ranking_tables: {
        regional1: reg1Table,
        regional2: reg2Table,
        grand_total: grandTotal,
      },
      growth_rows: growthRows,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal memuat Dashboard Manager Sales." },
      { status: 500 }
    );
  }
}
