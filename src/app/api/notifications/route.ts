import { NextResponse } from "next/server";
import { createServerSupabase } from "@/lib/supabase/server";
import { getSessionProfile } from "@/lib/auth-server";

export async function GET() {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const supabase = await createServerSupabase();
  const [listRes, countRes] = await Promise.all([
    supabase
      .from("user_notifications")
      .select("id, user_id, type, title, message, reference_id, link_url, is_read, created_at")
      .eq("user_id", profile.id)
      .order("created_at", { ascending: false })
      .limit(20),
    supabase
      .from("user_notifications")
      .select("id", { count: "exact", head: true })
      .eq("user_id", profile.id)
      .eq("is_read", false),
  ]);

  if (listRes.error) {
    // Jika tabel belum dimigrasi, kembalikan kosong tanpa error 500 di UI header
    return NextResponse.json({ data: [], unreadCount: 0 });
  }

  return NextResponse.json({
    data: listRes.data || [],
    unreadCount: countRes.count ?? (listRes.data || []).filter((n) => !n.is_read).length,
  });
}

export async function PATCH(request: Request) {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let body: { id?: string; markAllRead?: boolean };
  try {
    body = (await request.json()) as { id?: string; markAllRead?: boolean };
  } catch {
    return NextResponse.json({ error: "Format JSON tidak valid." }, { status: 400 });
  }

  const supabase = await createServerSupabase();

  if (body.markAllRead) {
    const { error } = await supabase
      .from("user_notifications")
      .update({ is_read: true })
      .eq("user_id", profile.id)
      .eq("is_read", false);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true, markAllRead: true });
  }

  if (!body.id) {
    return NextResponse.json({ error: "ID notifikasi wajib diisi." }, { status: 400 });
  }

  const { error } = await supabase
    .from("user_notifications")
    .update({ is_read: true })
    .eq("id", body.id)
    .eq("user_id", profile.id);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, id: body.id });
}
