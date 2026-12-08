import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getSessionProfile, hasRole } from "@/lib/auth-server";
import type { UserRole } from "@/types/database";

const ALLOWED_ROLES: UserRole[] = ["ADMIN", "OWNER", "SEKRETARIS_OWNER"];

type ResourceKey =
  | "agendas"
  | "instructions"
  | "followups"
  | "communications"
  | "contacts"
  | "documents"
  | "reports"
  | "checklists";

const TABLE_MAP: Record<ResourceKey, string> = {
  agendas: "owner_agendas",
  instructions: "owner_instructions",
  followups: "owner_followups",
  communications: "owner_communications",
  contacts: "owner_contacts",
  documents: "owner_documents",
  reports: "owner_reports",
  checklists: "owner_checklists",
};

const ALLOWED_FIELDS: Record<ResourceKey, string[]> = {
  agendas: ["tanggal", "jam", "agenda", "lokasi", "peserta", "persiapan", "status", "catatan"],
  instructions: [
    "tanggal",
    "instruksi",
    "pic",
    "pic_user_id",
    "deadline",
    "prioritas",
    "status",
    "update_terakhir",
    "catatan",
  ],
  followups: [
    "tugas",
    "pic",
    "pic_user_id",
    "deadline",
    "followup_terakhir",
    "status",
    "progres",
    "tindak_lanjut",
    "catatan",
  ],
  communications: ["tanggal", "nama", "perusahaan", "keperluan", "prioritas", "tindakan", "status", "catatan"],
  contacts: ["nama", "jabatan", "perusahaan", "nomor_hp", "email", "kategori", "prioritas", "catatan"],
  documents: ["nama_dokumen", "kategori", "tanggal", "lokasi_file", "status", "keterangan"],
  reports: ["jenis", "tanggal", "periode", "isi", "ringkasan_wa"],
  checklists: ["waktu", "aktivitas", "frekuensi", "status", "catatan", "urutan"],
};

function getAdminSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );
}

function isValidResource(r: string | null): r is ResourceKey {
  return Boolean(r && r in TABLE_MAP);
}

function pickFields(resource: ResourceKey, body: Record<string, unknown>) {
  const out: Record<string, unknown> = {};
  for (const key of ALLOWED_FIELDS[resource]) {
    if (body[key] !== undefined) {
      out[key] = body[key] === "" ? null : body[key];
    }
  }
  return out;
}

export async function GET(req: NextRequest) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, ALLOWED_ROLES)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const sp = req.nextUrl.searchParams;
  const resource = sp.get("resource");
  const action = sp.get("action");
  const admin = getAdminSupabase();

  // Auto-pull live data untuk Laporan Harian / Mingguan
  if (action === "auto_pull") {
    const jenis = sp.get("jenis") === "Mingguan" ? "Mingguan" : "Harian";
    const today = new Date();
    const todayIso = today.toISOString().slice(0, 10);
    const tomorrow = new Date(today.getTime() + 86400000).toISOString().slice(0, 10);
    const nextWeek = new Date(today.getTime() + 7 * 86400000).toISOString().slice(0, 10);

    const [insRes, fuRes, agRes, commRes] = await Promise.all([
      admin.from("owner_instructions").select("*").order("deadline", { ascending: true, nullsFirst: false }).limit(200),
      admin.from("owner_followups").select("*").order("deadline", { ascending: true, nullsFirst: false }).limit(200),
      admin.from("owner_agendas").select("*").order("tanggal", { ascending: true }).order("jam", { ascending: true }).limit(200),
      admin.from("owner_communications").select("*").order("tanggal", { ascending: false }).limit(200),
    ]);

    const instructions = insRes.data || [];
    const followups = fuRes.data || [];
    const agendas = agRes.data || [];
    const comms = commRes.data || [];

    const doneItems = [
      ...instructions.filter((i) => i.status === "Selesai").map((i) => `- [Instruksi] ${i.instruksi}${i.pic ? ` (PIC: ${i.pic})` : ""}`),
      ...followups.filter((f) => f.status === "Selesai").map((f) => `- [Follow-up] ${f.tugas}${f.pic ? ` (PIC: ${f.pic})` : ""}`),
    ];

    const inProgressItems = [
      ...instructions
        .filter((i) => i.status !== "Selesai")
        .map((i) => `- [Instruksi - ${i.status}] ${i.instruksi}${i.pic ? ` (PIC: ${i.pic})` : ""}${i.deadline ? ` | DL: ${i.deadline}` : ""}`),
      ...followups
        .filter((f) => f.status !== "Selesai")
        .map((f) => `- [Follow-up ${f.progres}%] ${f.tugas}${f.pic ? ` (PIC: ${f.pic})` : ""}${f.deadline ? ` | DL: ${f.deadline}` : ""}`),
    ];

    const issueItems = [
      ...comms
        .filter((c) => c.prioritas === "Tinggi" && c.status !== "Selesai")
        .map((c) => `- [Komunikasi Prioritas Tinggi] ${c.nama}${c.perusahaan ? ` (${c.perusahaan})` : ""}: ${c.keperluan}`),
      ...instructions
        .filter((i) => i.status === "Ditunda" || (i.deadline && i.deadline < todayIso && i.status !== "Selesai"))
        .map((i) => `- [Perhatian/Terlambat] ${i.instruksi} (Status: ${i.status}, DL: ${i.deadline || "-"})`),
    ];

    if (jenis === "Harian") {
      const tomorrowAgendas = agendas
        .filter((a) => String(a.tanggal).slice(0, 10) === tomorrow)
        .map((a) => `- ${a.jam || "Tentatif"} | ${a.agenda}${a.lokasi ? ` @ ${a.lokasi}` : ""}`);

      return NextResponse.json({
        jenis: "Harian",
        tanggal: todayIso,
        isi: {
          tugas_selesai: doneItems.slice(0, 15).join("\n") || "- Belum ada tugas selesai tercatat.",
          tugas_proses: inProgressItems.slice(0, 15).join("\n") || "- Tidak ada tugas aktif dalam proses.",
          permasalahan: issueItems.slice(0, 10).join("\n") || "- Tidak ada eskalasi atau keterlambatan.",
          agenda_besok: tomorrowAgendas.join("\n") || "- Belum ada agenda terjadwal untuk besok.",
        },
      });
    }

    const nextWeekPriorities = [
      ...instructions
        .filter((i) => i.status !== "Selesai" && i.deadline && i.deadline >= todayIso && i.deadline <= nextWeek)
        .map((i) => `- [${i.prioritas}] ${i.instruksi} (DL: ${i.deadline})`),
      ...agendas
        .filter((a) => a.tanggal >= todayIso && a.tanggal <= nextWeek && a.status !== "Selesai")
        .map((a) => `- [Agenda ${a.tanggal}] ${a.agenda}`),
    ];

    return NextResponse.json({
      jenis: "Mingguan",
      periode: `${todayIso} s/d ${nextWeek}`,
      isi: {
        pencapaian_utama: doneItems.slice(0, 20).join("\n") || "- Belum ada pencapaian selesai tercatat.",
        tugas_belum_selesai: inProgressItems.slice(0, 20).join("\n") || "- Seluruh tugas minggu ini telah selesai.",
        risiko_permasalahan: issueItems.slice(0, 15).join("\n") || "- Tidak ada risiko kritis tercatat.",
        prioritas_minggu_depan: nextWeekPriorities.slice(0, 15).join("\n") || "- Belum ada prioritas terjadwal minggu depan.",
      },
    });
  }

  if (!isValidResource(resource)) {
    return NextResponse.json({ error: "Resource tidak valid" }, { status: 400 });
  }

  const table = TABLE_MAP[resource];
  let query = admin.from(table).select("*").limit(1000);

  if (resource === "checklists") {
    query = query.order("urutan", { ascending: true }).order("created_at", { ascending: true });
  } else if (resource === "agendas" || resource === "communications") {
    query = query.order("tanggal", { ascending: false }).order("created_at", { ascending: false });
  } else if (resource === "instructions" || resource === "followups") {
    query = query.order("deadline", { ascending: true, nullsFirst: false }).order("created_at", { ascending: false });
  } else {
    query = query.order("created_at", { ascending: false });
  }

  const { data, error } = await query;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  // Sertakan daftar user internal untuk dropdown PIC pada Instruksi & Follow-up
  if (resource === "instructions" || resource === "followups") {
    const { data: users } = await admin
      .from("users")
      .select("id, nip, full_name, role")
      .eq("is_active", true)
      .order("full_name", { ascending: true })
      .limit(500);
    return NextResponse.json({ data: data || [], internalUsers: users || [] });
  }

  return NextResponse.json({ data: data || [] });
}

export async function POST(req: NextRequest) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, ALLOWED_ROLES)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await req.json();
  const resource = body.resource as string | null;
  if (!isValidResource(resource)) {
    return NextResponse.json({ error: "Resource tidak valid" }, { status: 400 });
  }

  const admin = getAdminSupabase();
  const table = TABLE_MAP[resource];

  // Aksi khusus: Reset Checklist Harian
  if (resource === "checklists" && body.action === "reset_daily") {
    const { error } = await admin
      .from("owner_checklists")
      .update({ status: "Belum", updated_at: new Date().toISOString() })
      .eq("frekuensi", "Harian");
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ success: true, message: "Checklist harian berhasil direset ke Belum." });
  }

  const payload = pickFields(resource, body);
  payload.created_by = profile.id;

  if (resource === "followups") {
    const prog = Math.max(0, Math.min(100, Number(payload.progres ?? 0)));
    payload.progres = prog;
    if (prog === 100) payload.status = "Selesai";
  }

  const { data, error } = await admin.from(table).insert(payload).select("*").single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ data }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, ALLOWED_ROLES)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await req.json();
  const resource = body.resource as string | null;
  const id = String(body.id || "").trim();
  if (!isValidResource(resource) || !id) {
    return NextResponse.json({ error: "Resource dan ID wajib diisi" }, { status: 400 });
  }

  const updates = pickFields(resource, body);
  updates.updated_at = new Date().toISOString();
  const todayIso = new Date().toISOString().slice(0, 10);

  if (resource === "instructions" && body.status !== undefined) {
    updates.update_terakhir = todayIso;
  }

  if (resource === "followups") {
    if (body.progres !== undefined) {
      const prog = Math.max(0, Math.min(100, Number(body.progres)));
      updates.progres = prog;
      updates.followup_terakhir = todayIso;
      if (prog === 100) {
        updates.status = "Selesai";
      } else if (body.status === undefined && prog > 0) {
        updates.status = "Sedang Dikerjakan";
      }
    } else if (body.status !== undefined) {
      updates.followup_terakhir = todayIso;
      if (body.status === "Selesai") updates.progres = 100;
    }
  }

  const admin = getAdminSupabase();
  const { data, error } = await admin
    .from(TABLE_MAP[resource])
    .update(updates)
    .eq("id", id)
    .select("*")
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ data });
}

export async function DELETE(req: NextRequest) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasRole(profile, ALLOWED_ROLES)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const sp = req.nextUrl.searchParams;
  const resource = sp.get("resource");
  const id = sp.get("id");
  if (!isValidResource(resource) || !id) {
    return NextResponse.json({ error: "Resource dan ID wajib diisi" }, { status: 400 });
  }

  const admin = getAdminSupabase();
  const { error } = await admin.from(TABLE_MAP[resource]).delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ success: true });
}
