import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getSessionProfile, logAudit } from "@/lib/auth-server";
import type { UserProfile, UserRole } from "@/types/database";

function getAdminSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );
}

function getWibNow() {
  const nowUtc = new Date();
  const wibMs = nowUtc.getTime() + 7 * 60 * 60 * 1000;
  const wib = new Date(wibMs);
  const year = wib.getUTCFullYear();
  const month = String(wib.getUTCMonth() + 1).padStart(2, "0");
  const day = String(wib.getUTCDate()).padStart(2, "0");
  const hours = wib.getUTCHours();
  const minutes = wib.getUTCMinutes();
  const hh = String(hours).padStart(2, "0");
  const mm = String(minutes).padStart(2, "0");
  return {
    nowUtcIso: nowUtc.toISOString(),
    dateStr: `${year}-${month}-${day}`,
    yearMonth: `${year}-${month}`,
    timeStr: `${hh}:${mm}`,
    totalMinutes: hours * 60 + minutes,
    hours,
    minutes,
  };
}

function resolveDivisionFromRole(role: UserRole): string {
  switch (role) {
    case "SALES":
    case "MANAGER_SALES":
      return "Sales";
    case "MARKETING":
    case "MANAGER_MARKETING":
      return "Marketing";
    case "TEKNISI":
    case "KEPALA_TEKNISI":
    case "MANAGER_TEKNISI":
      return "Teknisi";
    case "STAFF_AR":
    case "MANAGER_AR":
      return "AR";
    case "STAFF_FINANCE":
    case "MANAGER_FINANCE":
      return "Finance";
    case "ADMINISTRASI":
      return "Administrasi";
    case "TAX":
      return "Tax";
    case "HRD":
      return "HRD";
    case "REGIONAL_1":
      return "Regional 1";
    case "REGIONAL_2":
      return "Regional 2";
    case "OWNER":
    case "SEKRETARIS_OWNER":
      return "Owner";
    default:
      return "Umum";
  }
}

async function resolveUserContext(
  admin: ReturnType<typeof getAdminSupabase>,
  profile: UserProfile
): Promise<{ branchName: string; division: string; employeeId: string | null }> {
  let branchName = "Pusat";
  let division = resolveDivisionFromRole(profile.role);
  let employeeId: string | null = null;

  if (profile.role === "REGIONAL_1") branchName = "Regional 1";
  else if (profile.role === "REGIONAL_2") branchName = "Regional 2";

  const [userRowRes, ubRes, empRes] = await Promise.all([
    admin.from("users").select("branch_id").eq("id", profile.id).maybeSingle(),
    admin.from("tech_user_branches").select("branch:branch_id(name)").eq("user_id", profile.id).limit(1).maybeSingle(),
    admin.from("hrd_employees").select("id, division, branch_name").ilike("full_name", profile.full_name).limit(1).maybeSingle(),
  ]);

  if (ubRes.data?.branch) {
    const bObj = Array.isArray(ubRes.data.branch)
      ? ubRes.data.branch[0]
      : (ubRes.data.branch as { name?: string });
    if (bObj?.name) branchName = bObj.name;
  } else if (userRowRes.data?.branch_id) {
    const { data: br } = await admin
      .from("tech_branches")
      .select("name")
      .eq("id", userRowRes.data.branch_id)
      .maybeSingle();
    if (br?.name) branchName = br.name;
  }

  if (empRes.data) {
    employeeId = empRes.data.id;
    if (empRes.data.branch_name && branchName === "Pusat") {
      branchName = empRes.data.branch_name;
    }
    if (empRes.data.division) {
      division = empRes.data.division;
    }
  }

  return { branchName, division, employeeId };
}

async function uploadAttendancePhoto(
  admin: ReturnType<typeof getAdminSupabase>,
  file: File,
  dateStr: string,
  userId: string,
  action: "check_in" | "check_out"
): Promise<string> {
  if (file.size > 3 * 1024 * 1024) {
    throw new Error("Ukuran foto selfie maksimal 3MB.");
  }
  const buffer = Buffer.from(await file.arrayBuffer());
  const bucket = "attendance-photos";
  const path = `${dateStr}/${userId}/${action}-${Date.now()}.jpg`;

  let uploadRes = await admin.storage.from(bucket).upload(path, buffer, {
    contentType: file.type || "image/jpeg",
    upsert: true,
  });

  if (uploadRes.error && /bucket.*not found/i.test(uploadRes.error.message)) {
    await admin.storage.createBucket(bucket, { public: true });
    uploadRes = await admin.storage.from(bucket).upload(path, buffer, {
      contentType: file.type || "image/jpeg",
      upsert: true,
    });
  }

  if (uploadRes.error) {
    throw new Error(`Gagal mengunggah foto selfie: ${uploadRes.error.message}`);
  }

  const { data } = admin.storage.from(bucket).getPublicUrl(path);
  return data.publicUrl;
}

export async function GET(req: NextRequest) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const admin = getAdminSupabase();
  const wib = getWibNow();
  const sp = req.nextUrl.searchParams;
  const monthParam = (sp.get("month") || wib.yearMonth).trim(); // YYYY-MM

  const startMonth = `${monthParam}-01`;
  const [y, m] = monthParam.split("-").map(Number);
  const lastDay = y && m ? new Date(y, m, 0).getDate() : 31;
  const endMonth = `${monthParam}-${String(lastDay).padStart(2, "0")}`;

  const attendanceCols =
    "id, user_id, employee_name, employee_role, division, branch_name, attendance_date, work_mode, check_in_at, check_in_time, check_in_photo_url, check_in_lat, check_in_lng, check_in_address, check_out_at, check_out_time, check_out_photo_url, check_out_lat, check_out_lng, check_out_address, late_minutes, early_leave_minutes, status, notes, source";

  const [todayRes, historyRes, ctx] = await Promise.all([
    admin
      .from("employee_attendances")
      .select(attendanceCols)
      .eq("user_id", profile.id)
      .eq("attendance_date", wib.dateStr)
      .maybeSingle(),
    admin
      .from("employee_attendances")
      .select(attendanceCols)
      .eq("user_id", profile.id)
      .gte("attendance_date", startMonth)
      .lte("attendance_date", endMonth)
      .order("attendance_date", { ascending: false })
      .limit(60),
    resolveUserContext(admin, profile),
  ]);

  if (todayRes.error) {
    return NextResponse.json({ error: todayRes.error.message }, { status: 500 });
  }

  const stripBase64Photo = (row: Record<string, unknown> | null) => {
    if (!row) return null;
    const inB64 = typeof row.check_in_photo_url === "string" && row.check_in_photo_url.startsWith("data:image");
    const outB64 = typeof row.check_out_photo_url === "string" && row.check_out_photo_url.startsWith("data:image");
    if (!inB64 && !outB64) return row;
    return {
      ...row,
      ...(inB64 ? { check_in_photo_url: null, has_photo_in: true } : {}),
      ...(outB64 ? { check_out_photo_url: null, has_photo_out: true } : {}),
    };
  };

  return NextResponse.json({
    serverNowIso: wib.nowUtcIso,
    todayDate: wib.dateStr,
    serverWibTime: wib.timeStr,
    todayRecord: stripBase64Photo(todayRes.data as unknown as Record<string, unknown> | null),
    history: (historyRes.data || []).map((r) => stripBase64Photo(r as unknown as Record<string, unknown>)),
    profileInfo: {
      id: profile.id,
      full_name: profile.full_name,
      role: profile.role,
      division: ctx.division,
      branch_name: ctx.branchName,
    },
  });
}

export async function POST(req: NextRequest) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const contentType = (req.headers.get("content-type") || "").toLowerCase();
  let action = "" as "check_in" | "check_out";
  let workMode: "KANTOR" | "DINAS_LUAR" = "KANTOR";
  let notesRaw = "";
  let lat: number | null = null;
  let lng: number | null = null;
  let photoFile: File | null = null;
  let directPhotoUrl = "";

  if (contentType.includes("application/json")) {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    action = String(body.action || "").trim() as "check_in" | "check_out";
    const workModeRaw = String(body.work_mode || "KANTOR").trim().toUpperCase();
    workMode = workModeRaw === "DINAS_LUAR" ? "DINAS_LUAR" : "KANTOR";
    notesRaw = String(body.notes || "").trim().slice(0, 1000);
    lat = body.lat !== undefined && body.lat !== null && !Number.isNaN(Number(body.lat)) ? Number(body.lat) : null;
    lng = body.lng !== undefined && body.lng !== null && !Number.isNaN(Number(body.lng)) ? Number(body.lng) : null;
    directPhotoUrl = String(body.photo_url || "").trim();
  } else {
    const formData = await req.formData();
    action = String(formData.get("action") || "").trim() as "check_in" | "check_out";
    const workModeRaw = String(formData.get("work_mode") || "KANTOR").trim().toUpperCase();
    workMode = workModeRaw === "DINAS_LUAR" ? "DINAS_LUAR" : "KANTOR";
    notesRaw = String(formData.get("notes") || "").trim().slice(0, 1000);
    const latStr = String(formData.get("lat") || "").trim();
    const lngStr = String(formData.get("lng") || "").trim();
    lat = latStr !== "" && !Number.isNaN(Number(latStr)) ? Number(latStr) : null;
    lng = lngStr !== "" && !Number.isNaN(Number(lngStr)) ? Number(lngStr) : null;
    photoFile = formData.get("photo") as File | null;
    directPhotoUrl = String(formData.get("photo_url") || "").trim();
  }

  if (action !== "check_in" && action !== "check_out") {
    return NextResponse.json({ error: "Action absensi tidak valid (check_in / check_out)." }, { status: 400 });
  }

  const hasValidDirectUrl =
    directPhotoUrl.startsWith("https://") && !directPhotoUrl.startsWith("data:image");

  if (!hasValidDirectUrl && (!photoFile || photoFile.size === 0)) {
    return NextResponse.json({ error: "Foto selfie wajib diambil sebelum absen." }, { status: 400 });
  }

  const admin = getAdminSupabase();
  const wib = getWibNow();

  const { data: existing, error: existErr } = await admin
    .from("employee_attendances")
    .select("*")
    .eq("user_id", profile.id)
    .eq("attendance_date", wib.dateStr)
    .maybeSingle();

  if (existErr) {
    return NextResponse.json({ error: existErr.message }, { status: 500 });
  }

  if (action === "check_in") {
    if (existing?.check_in) {
      return NextResponse.json(
        { error: `Anda sudah melakukan Absen Masuk hari ini pada pukul ${existing.check_in} WIB.` },
        { status: 400 }
      );
    }

    let photoUrl: string;
    if (hasValidDirectUrl) {
      photoUrl = directPhotoUrl;
    } else {
      try {
        photoUrl = await uploadAttendancePhoto(admin, photoFile!, wib.dateStr, profile.id, "check_in");
      } catch (err) {
        return NextResponse.json(
          { error: err instanceof Error ? err.message : "Gagal unggah foto selfie." },
          { status: 500 }
        );
      }
    }

    const ctx = await resolveUserContext(admin, profile);

    // Aturan jam kerja standar 08:00 WIB (480 menit)
    const lateMinutes = Math.max(0, wib.totalMinutes - 8 * 60);
    let status: "HADIR" | "TERLAMBAT" | "DINAS_LUAR" = "HADIR";
    if (workMode === "DINAS_LUAR") {
      status = "DINAS_LUAR";
    } else if (wib.totalMinutes > 8 * 60) {
      status = "TERLAMBAT";
    } else {
      status = "HADIR";
    }

    const gpsNote = lat === null || lng === null ? "GPS tidak aktif" : null;
    const finalNotes = [notesRaw, gpsNote].filter(Boolean).join(" • ") || null;

    if (existing) {
      const { data, error } = await admin
        .from("employee_attendances")
        .update({
          work_mode: workMode,
          check_in: wib.timeStr,
          check_in_at: wib.nowUtcIso,
          check_in_photo_url: photoUrl,
          check_in_lat: lat,
          check_in_lng: lng,
          late_minutes: lateMinutes,
          status,
          source: "SELFIE_APP",
          notes: finalNotes || existing.notes,
          updated_at: wib.nowUtcIso,
        })
        .eq("id", existing.id)
        .select("*")
        .single();

      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      await logAudit({
        actor: profile,
        action: "ATTENDANCE_CHECK_IN",
        entity_type: "employee_attendances",
        entity_id: data.id,
        new_data: {
          date: wib.dateStr,
          time: wib.timeStr,
          status,
          late_minutes: lateMinutes,
        },
      });
      return NextResponse.json({ data, serverWibTime: wib.timeStr }, { status: 201 });
    }

    const { data, error } = await admin
      .from("employee_attendances")
      .insert({
        user_id: profile.id,
        employee_id: ctx.employeeId,
        employee_name: profile.full_name,
        employee_role: profile.role,
        division: ctx.division,
        branch_name: ctx.branchName,
        attendance_date: wib.dateStr,
        work_mode: workMode,
        check_in: wib.timeStr,
        check_in_at: wib.nowUtcIso,
        check_in_photo_url: photoUrl,
        check_in_lat: lat,
        check_in_lng: lng,
        late_minutes: lateMinutes,
        early_leave_minutes: 0,
        status,
        source: "SELFIE_APP",
        notes: finalNotes,
        created_by: profile.id,
      })
      .select("*")
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    await logAudit({
      actor: profile,
      action: "ATTENDANCE_CHECK_IN",
      entity_type: "employee_attendances",
      entity_id: data.id,
      new_data: {
        date: wib.dateStr,
        time: wib.timeStr,
        status,
        late_minutes: lateMinutes,
      },
    });

    return NextResponse.json({ data, serverWibTime: wib.timeStr }, { status: 201 });
  }

  // action === "check_out"
  if (!existing || !existing.check_in) {
    return NextResponse.json(
      { error: "Anda belum melakukan Absen Masuk hari ini. Silakan Absen Masuk terlebih dahulu." },
      { status: 400 }
    );
  }
  if (existing.check_out) {
    return NextResponse.json(
      { error: `Anda sudah melakukan Absen Pulang hari ini pada pukul ${existing.check_out} WIB.` },
      { status: 400 }
    );
  }

  let photoUrl: string;
  if (hasValidDirectUrl) {
    photoUrl = directPhotoUrl;
  } else {
    try {
      photoUrl = await uploadAttendancePhoto(admin, photoFile!, wib.dateStr, profile.id, "check_out");
    } catch (err) {
      return NextResponse.json(
        { error: err instanceof Error ? err.message : "Gagal unggah foto selfie pulang." },
        { status: 500 }
      );
    }
  }

  // Batas jam pulang 17:00 WIB (1020 menit)
  const earlyLeaveMinutes = Math.max(0, 17 * 60 - wib.totalMinutes);
  const mergedNotes = [existing.notes, notesRaw ? `Pulang: ${notesRaw}` : null]
    .filter(Boolean)
    .join(" | ") || null;

  const { data, error } = await admin
    .from("employee_attendances")
    .update({
      check_out: wib.timeStr,
      check_out_at: wib.nowUtcIso,
      check_out_photo_url: photoUrl,
      check_out_lat: lat,
      check_out_lng: lng,
      early_leave_minutes: earlyLeaveMinutes,
      notes: mergedNotes,
      updated_at: wib.nowUtcIso,
    })
    .eq("id", existing.id)
    .select("*")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await logAudit({
    actor: profile,
    action: "ATTENDANCE_CHECK_OUT",
    entity_type: "employee_attendances",
    entity_id: data.id,
    new_data: {
      date: wib.dateStr,
      time: wib.timeStr,
      early_leave_minutes: earlyLeaveMinutes,
    },
  });

  return NextResponse.json({ data, serverWibTime: wib.timeStr });
}
