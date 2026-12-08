import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getSessionProfile, hasRole } from "@/lib/auth-server";
import type { UserRole } from "@/types/database";

const ALLOWED_ROLES: UserRole[] = ["ADMIN", "OWNER", "SEKRETARIS_OWNER"];

function getAdminSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );
}

const PRIORITY_RANK: Record<string, number> = {
  Tinggi: 1,
  Sedang: 2,
  Rendah: 3,
};

export async function GET() {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, ALLOWED_ROLES)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const admin = getAdminSupabase();
  const todayIso = new Date().toISOString().slice(0, 10);

  const [agRes, insRes, fuRes, chkRes, usersRes] = await Promise.all([
    admin.from("owner_agendas").select("*").order("tanggal", { ascending: true }).order("jam", { ascending: true }).limit(500),
    admin.from("owner_instructions").select("*").order("deadline", { ascending: true, nullsFirst: false }).limit(500),
    admin.from("owner_followups").select("*").order("deadline", { ascending: true, nullsFirst: false }).limit(500),
    admin.from("owner_checklists").select("*").order("urutan", { ascending: true }).limit(200),
    admin.from("users").select("id, nip, full_name, role").eq("is_active", true).order("full_name", { ascending: true }).limit(500),
  ]);

  if (insRes.error) return NextResponse.json({ error: insRes.error.message }, { status: 500 });

  const agendas = agRes.data || [];
  const instructions = insRes.data || [];
  const followups = fuRes.data || [];
  const checklists = chkRes.data || [];

  const totalInstruksi = instructions.length;
  const instruksiSelesai = instructions.filter((i) => i.status === "Selesai").length;
  const instruksiSelesaiPct =
    totalInstruksi > 0 ? Math.round((instruksiSelesai / totalInstruksi) * 100) : 0;

  const activeFollowups = followups.filter((f) => f.status !== "Selesai");
  const todayAgendas = agendas.filter((a) => String(a.tanggal).slice(0, 10) === todayIso);

  // Distribusi Status Tugas (gabungan Instruksi + Follow-up)
  const statusList = [
    "Belum Dikerjakan",
    "Sedang Dikerjakan",
    "Menunggu",
    "Selesai",
    "Ditunda",
  ];
  const combinedTasks = [...instructions, ...followups];
  const statusDistribution = statusList
    .map((name) => ({
      name,
      value: combinedTasks.filter((t) => t.status === name).length,
    }))
    .filter((s) => s.value > 0);

  // Horizontal Bar Chart: Progres Follow-up Aktif (top 8)
  const followupProgressChart = activeFollowups.slice(0, 8).map((f) => ({
    id: f.id,
    name: f.tugas.length > 28 ? `${f.tugas.slice(0, 28)}...` : f.tugas,
    fullName: f.tugas,
    pic: f.pic || "-",
    progres: Number(f.progres || 0),
  }));

  // Checklist summary
  const checklistTotal = checklists.length;
  const checklistDone = checklists.filter((c) => c.status === "Selesai").length;
  const checklistPct =
    checklistTotal > 0 ? Math.round((checklistDone / checklistTotal) * 100) : 0;

  // Prioritas Hari Ini (instruksi belum selesai, urut Prioritas Tinggi lalu deadline terdekat)
  const priorityTasks = instructions
    .filter((i) => i.status !== "Selesai")
    .sort((a, b) => {
      const pa = PRIORITY_RANK[a.prioritas] ?? 9;
      const pb = PRIORITY_RANK[b.prioritas] ?? 9;
      if (pa !== pb) return pa - pb;
      const da = a.deadline ? new Date(a.deadline).getTime() : Number.MAX_SAFE_INTEGER;
      const db = b.deadline ? new Date(b.deadline).getTime() : Number.MAX_SAFE_INTEGER;
      return da - db;
    })
    .slice(0, 15);

  return NextResponse.json({
    today: todayIso,
    kpi: {
      totalInstruksi,
      instruksiSelesai,
      instruksiSelesaiPct,
      followupAktif: activeFollowups.length,
      agendaHariIni: todayAgendas.length,
    },
    statusDistribution,
    followupProgressChart,
    todayAgendas,
    checklistSummary: {
      total: checklistTotal,
      done: checklistDone,
      pct: checklistPct,
    },
    priorityTasks,
    internalUsers: usersRes.data || [],
  });
}
