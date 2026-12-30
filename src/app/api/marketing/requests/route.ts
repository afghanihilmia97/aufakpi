import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { getSessionProfile, hasRole } from "@/lib/auth-server";
import {
  getTodayWibDate,
  normalizeCategory,
  normalizePriority,
  normalizeStatus,
  type MarketingRequestItem,
  type MarketingRequestsResponse,
} from "@/lib/marketing-requests";
import {
  analyzeRequestPriority,
  isValidHttpOrDomainUrl,
} from "@/lib/request-priority-analyzer";
import type { UserRole } from "@/types/database";

export const dynamic = "force-dynamic";

const ALL_ROLES: UserRole[] = [
  "ADMIN",
  "MARKETING",
  "MANAGER_MARKETING",
  "SALES",
  "MANAGER_SALES",
];

const MARKETING_ROLES: UserRole[] = ["ADMIN", "MARKETING", "MANAGER_MARKETING"];
const SALES_ROLES: UserRole[] = ["SALES", "MANAGER_SALES"];

const SELECT_COLS =
  "id, request_date, pic_sales_id, pic_sales_name, website_url, category, detail_request, priority, evidence_link, evidence_screenshot_url, status, pic_marketing_id, pic_marketing_name, target_date, completed_date, marketing_action_result, sales_verification, sales_verified_at, created_at, updated_at";

const optStr = (max = 1000) =>
  z.preprocess(
    (v) => (v === "" ? null : v),
    z.string().trim().max(max).nullable().optional()
  );

const optDate = () =>
  z.preprocess(
    (v) => (v === "" ? null : v),
    z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal wajib YYYY-MM-DD")
      .nullable()
      .optional()
  );

const createRequestSchema = z.object({
  request_date: optDate(),
  pic_sales_name: optStr(160),
  website_url: z.string().trim().min(2, "Website / URL wajib diisi").max(500),
  category: z.string().trim().min(1).max(100),
  detail_request: z.string().trim().min(3, "Detail Temuan / Request wajib diisi").max(3000),
  priority: z.enum(["Critical", "High", "Medium", "Low"]).optional().default("Medium"),
  evidence_link: optStr(1000),
  evidence_screenshot_url: optStr(1000),
  status: z
    .enum(["Open", "Checking", "On Progress", "Waiting for Sales", "Completed", "Rejected"])
    .optional(),
  pic_marketing_name: optStr(160),
  target_date: optDate(),
  completed_date: optDate(),
  marketing_action_result: optStr(2000),
  sales_verification: optStr(1000),
});

function getAdminSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );
}

export async function GET() {
  try {
    const profile = await getSessionProfile();
    if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (!hasRole(profile, ALL_ROLES)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const admin = getAdminSupabase();
    const { data, error } = await admin
      .from("marketing_requests")
      .select(SELECT_COLS)
      .order("request_date", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(1000);

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    const payload: MarketingRequestsResponse = {
      requests: (data || []) as MarketingRequestItem[],
      viewer: {
        id: profile.id,
        full_name: profile.full_name || profile.email || "User",
        role: profile.role,
        isMarketing: hasRole(profile, MARKETING_ROLES),
        isSales: hasRole(profile, SALES_ROLES),
      },
    };

    return NextResponse.json(payload, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    console.error("[GET /api/marketing/requests]", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal memuat Request Marketing." },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const profile = await getSessionProfile();
    if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (!hasRole(profile, ALL_ROLES)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const admin = getAdminSupabase();
    const isMarketing = hasRole(profile, MARKETING_ROLES);
    const todayWib = getTodayWibDate();
    const actorName = profile.full_name || profile.email || "User";

    // Import batch dari Excel (khusus MARKETING, MANAGER_MARKETING, ADMIN)
    if (body.action === "import_batch") {
      if (!isMarketing) {
        return NextResponse.json(
          { error: "Forbidden: Hanya Marketing dan Admin yang dapat melakukan Import Excel." },
          { status: 403 }
        );
      }

      const rawRows = Array.isArray(body.rows) ? (body.rows as Record<string, unknown>[]) : [];
      if (rawRows.length === 0) {
        return NextResponse.json({ error: "Tidak ada baris valid untuk di-import." }, { status: 400 });
      }

      const toInsert = rawRows
        .map((r) => {
          const detail = String(r.detail_request || "").trim();
          if (!detail) return null;
          const status = normalizeStatus(String(r.status || "Open"));
          return {
            request_date:
              typeof r.request_date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(r.request_date)
                ? r.request_date
                : todayWib,
            pic_sales_id: null,
            pic_sales_name: String(r.pic_sales_name || actorName).trim() || actorName,
            website_url: String(r.website_url || "-").trim() || "-",
            category: normalizeCategory(String(r.category || "Other")),
            detail_request: detail.slice(0, 3000),
            priority: normalizePriority(String(r.priority || "Medium")),
            evidence_link: r.evidence_link ? String(r.evidence_link).trim().slice(0, 1000) : null,
            evidence_screenshot_url: null,
            status,
            pic_marketing_id: null,
            pic_marketing_name: r.pic_marketing_name
              ? String(r.pic_marketing_name).trim().slice(0, 160)
              : null,
            target_date:
              typeof r.target_date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(r.target_date)
                ? r.target_date
                : null,
            completed_date:
              typeof r.completed_date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(r.completed_date)
                ? r.completed_date
                : null,
            marketing_action_result: r.marketing_action_result
              ? String(r.marketing_action_result).trim().slice(0, 2000)
              : null,
            sales_verification: r.sales_verification
              ? String(r.sales_verification).trim().slice(0, 1000)
              : null,
            sales_verified_at: r.sales_verification ? new Date().toISOString() : null,
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);

      if (toInsert.length === 0) {
        return NextResponse.json(
          { error: "Tidak ada baris dengan Detail Temuan / Request yang terisi." },
          { status: 400 }
        );
      }

      const { data: inserted, error: insErr } = await admin
        .from("marketing_requests")
        .insert(toInsert)
        .select("id");

      if (insErr) return NextResponse.json({ error: insErr.message }, { status: 500 });

      return NextResponse.json(
        { status: true, importedCount: (inserted || []).length },
        { status: 201 }
      );
    }

    const parsed = createRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Data request tidak valid." },
        { status: 400 }
      );
    }

    const d = parsed.data;
    if (!isValidHttpOrDomainUrl(d.website_url)) {
      return NextResponse.json(
        { error: "Website / URL tidak valid. Gunakan domain atau URL (contoh: https://fotocopy.id)." },
        { status: 400 }
      );
    }
    const evidenceLinkClean = String(d.evidence_link || "").trim();
    if (!evidenceLinkClean || !isValidHttpOrDomainUrl(evidenceLinkClean)) {
      return NextResponse.json(
        { error: "Bukti Link / URL wajib diisi dengan format URL atau domain yang valid." },
        { status: 400 }
      );
    }

    const isSalesOnly = profile.role === "SALES";
    const resolvedStatus = isMarketing ? d.status || "Open" : "Open";
    const normalizedCat = normalizeCategory(d.category);
    const analyzed = analyzeRequestPriority(d.detail_request, normalizedCat);
    const resolvedPriority = isMarketing
      ? d.priority || analyzed.priority
      : analyzed.priority;

    if (resolvedStatus === "Rejected" && !d.marketing_action_result) {
      return NextResponse.json(
        { error: "Alasan penolakan (Hasil Tindakan Marketing) wajib diisi untuk status Rejected." },
        { status: 400 }
      );
    }

    const picSalesName = isSalesOnly
      ? actorName
      : d.pic_sales_name || actorName;

    const picMarketingName = isMarketing
      ? d.pic_marketing_name || (resolvedStatus !== "Open" ? actorName : null)
      : null;

    const completedDate =
      isMarketing && resolvedStatus === "Completed"
        ? d.completed_date || todayWib
        : isMarketing
          ? d.completed_date || null
          : null;

    const { data: created, error } = await admin
      .from("marketing_requests")
      .insert({
        request_date: d.request_date || todayWib,
        pic_sales_id: profile.id,
        pic_sales_name: picSalesName,
        website_url: d.website_url,
        category: normalizedCat,
        detail_request: d.detail_request,
        priority: resolvedPriority,
        evidence_link: evidenceLinkClean,
        evidence_screenshot_url: d.evidence_screenshot_url || null,
        status: resolvedStatus,
        pic_marketing_id: isMarketing && picMarketingName ? profile.id : null,
        pic_marketing_name: picMarketingName,
        target_date: isMarketing ? d.target_date || null : null,
        completed_date: completedDate,
        marketing_action_result: isMarketing ? d.marketing_action_result || null : null,
        sales_verification: isMarketing ? d.sales_verification || null : null,
        sales_verified_at: isMarketing && d.sales_verification ? new Date().toISOString() : null,
      })
      .select(SELECT_COLS)
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ data: created }, { status: 201 });
  } catch (err) {
    console.error("[POST /api/marketing/requests]", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal membuat request." },
      { status: 500 }
    );
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const profile = await getSessionProfile();
    if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (!hasRole(profile, ALL_ROLES)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const id = String(body.id || "").trim();
    if (!id) return NextResponse.json({ error: "ID request wajib diisi." }, { status: 400 });

    const admin = getAdminSupabase();
    const { data: existing, error: exErr } = await admin
      .from("marketing_requests")
      .select(SELECT_COLS)
      .eq("id", id)
      .maybeSingle();

    if (exErr) return NextResponse.json({ error: exErr.message }, { status: 500 });
    if (!existing) return NextResponse.json({ error: "Request tidak ditemukan." }, { status: 404 });

    const isMarketing = hasRole(profile, MARKETING_ROLES);
    const isSales = hasRole(profile, SALES_ROLES);
    const actorName = profile.full_name || profile.email || "User";
    const nowIso = new Date().toISOString();
    const todayWib = getTodayWibDate();

    // Aksi Verifikasi Sales (SALES, MANAGER_SALES, atau ADMIN/MARKETING jika diperlukan)
    if (body.action === "verify_sales") {
      if (existing.status !== "Completed" && existing.status !== "Waiting for Sales") {
        return NextResponse.json(
          { error: "Verifikasi Sales hanya tersedia saat status Completed atau Waiting for Sales." },
          { status: 400 }
        );
      }
      const verifText = String(body.sales_verification || "").trim().slice(0, 1000);
      if (!verifText) {
        return NextResponse.json(
          { error: "Catatan / hasil Verifikasi Sales wajib diisi." },
          { status: 400 }
        );
      }

      const { data: updated, error: updErr } = await admin
        .from("marketing_requests")
        .update({
          sales_verification: verifText,
          sales_verified_at: nowIso,
          updated_at: nowIso,
        })
        .eq("id", id)
        .select(SELECT_COLS)
        .single();

      if (updErr) return NextResponse.json({ error: updErr.message }, { status: 500 });
      return NextResponse.json({ data: updated });
    }

    // Edit oleh SALES / MANAGER_SALES (dibatasi ketat)
    if (isSales && !isMarketing) {
      if (existing.status !== "Open" && existing.status !== "Waiting for Sales") {
        return NextResponse.json(
          { error: "Request yang sedang diproses / selesai oleh Marketing tidak dapat diedit lagi." },
          { status: 403 }
        );
      }
      if (profile.role === "SALES") {
        const ownsById = existing.pic_sales_id && existing.pic_sales_id === profile.id;
        const ownsByName =
          String(existing.pic_sales_name || "").trim().toLowerCase() ===
          actorName.trim().toLowerCase();
        if (!ownsById && !ownsByName) {
          return NextResponse.json(
            { error: "Anda hanya dapat mengedit request milik Anda sendiri." },
            { status: 403 }
          );
        }
      }

      const salesUpdates: Record<string, unknown> = { updated_at: nowIso };
      if (body.request_date !== undefined && /^\d{4}-\d{2}-\d{2}$/.test(String(body.request_date))) {
        salesUpdates.request_date = String(body.request_date);
      }
      if (profile.role === "MANAGER_SALES" && body.pic_sales_name !== undefined) {
        salesUpdates.pic_sales_name = String(body.pic_sales_name || actorName).trim().slice(0, 160);
      }
      if (body.website_url !== undefined) {
        const u = String(body.website_url || "").trim();
        if (!isValidHttpOrDomainUrl(u)) {
          return NextResponse.json(
            { error: "Website / URL wajib diisi dengan format URL atau domain yang valid." },
            { status: 400 }
          );
        }
        salesUpdates.website_url = u.slice(0, 500);
      }
      if (body.category !== undefined) {
        salesUpdates.category = normalizeCategory(String(body.category));
      }
      if (body.detail_request !== undefined) {
        const d = String(body.detail_request || "").trim();
        if (d.length < 3) return NextResponse.json({ error: "Detail Temuan wajib diisi." }, { status: 400 });
        salesUpdates.detail_request = d.slice(0, 3000);
      }
      // Prioritas dihitung otomatis oleh sistem dari kategori & detail temuan untuk Sales
      const effectiveDetail = String(salesUpdates.detail_request ?? existing.detail_request ?? "");
      const effectiveCat = String(salesUpdates.category ?? existing.category ?? "Other");
      salesUpdates.priority = analyzeRequestPriority(effectiveDetail, effectiveCat).priority;

      if (body.evidence_link !== undefined) {
        const ev = String(body.evidence_link || "").trim();
        if (!ev || !isValidHttpOrDomainUrl(ev)) {
          return NextResponse.json(
            { error: "Bukti Link / URL wajib diisi dengan format URL atau domain yang valid." },
            { status: 400 }
          );
        }
        salesUpdates.evidence_link = ev.slice(0, 1000);
      }
      if (body.evidence_screenshot_url !== undefined) {
        salesUpdates.evidence_screenshot_url = body.evidence_screenshot_url
          ? String(body.evidence_screenshot_url).trim().slice(0, 1000)
          : null;
      }

      const { data: updated, error: updErr } = await admin
        .from("marketing_requests")
        .update(salesUpdates)
        .eq("id", id)
        .select(SELECT_COLS)
        .single();

      if (updErr) return NextResponse.json({ error: updErr.message }, { status: 500 });
      return NextResponse.json({ data: updated });
    }

    // Update penuh oleh MARKETING, MANAGER_MARKETING, ADMIN
    const nextStatus =
      body.status !== undefined ? normalizeStatus(String(body.status)) : existing.status;
    const nextActionResult =
      body.marketing_action_result !== undefined
        ? body.marketing_action_result
          ? String(body.marketing_action_result).trim().slice(0, 2000)
          : null
        : existing.marketing_action_result;

    if (nextStatus === "Rejected" && !nextActionResult) {
      return NextResponse.json(
        { error: "Alasan penolakan (Hasil Tindakan Marketing) wajib diisi jika status Rejected." },
        { status: 400 }
      );
    }

    let nextPicMarketing =
      body.pic_marketing_name !== undefined
        ? body.pic_marketing_name
          ? String(body.pic_marketing_name).trim().slice(0, 160)
          : null
        : existing.pic_marketing_name;

    if (nextStatus !== "Open" && !nextPicMarketing) {
      nextPicMarketing = actorName;
    }

    let nextCompletedDate =
      body.completed_date !== undefined
        ? body.completed_date && /^\d{4}-\d{2}-\d{2}$/.test(String(body.completed_date))
          ? String(body.completed_date)
          : null
        : existing.completed_date;

    if (nextStatus === "Completed" && !nextCompletedDate) {
      nextCompletedDate = todayWib;
    }

    const mktUpdates: Record<string, unknown> = {
      status: nextStatus,
      pic_marketing_name: nextPicMarketing,
      pic_marketing_id: nextPicMarketing ? existing.pic_marketing_id || profile.id : null,
      completed_date: nextCompletedDate,
      marketing_action_result: nextActionResult,
      updated_at: nowIso,
    };

    if (body.request_date !== undefined && /^\d{4}-\d{2}-\d{2}$/.test(String(body.request_date))) {
      mktUpdates.request_date = String(body.request_date);
    }
    if (body.pic_sales_name !== undefined && String(body.pic_sales_name).trim()) {
      mktUpdates.pic_sales_name = String(body.pic_sales_name).trim().slice(0, 160);
    }
    if (body.website_url !== undefined && String(body.website_url).trim()) {
      mktUpdates.website_url = String(body.website_url).trim().slice(0, 500);
    }
    if (body.category !== undefined) {
      mktUpdates.category = normalizeCategory(String(body.category));
    }
    if (body.detail_request !== undefined && String(body.detail_request).trim()) {
      mktUpdates.detail_request = String(body.detail_request).trim().slice(0, 3000);
    }
    if (body.priority !== undefined) {
      mktUpdates.priority = normalizePriority(String(body.priority));
    }
    if (body.evidence_link !== undefined) {
      mktUpdates.evidence_link = body.evidence_link ? String(body.evidence_link).trim().slice(0, 1000) : null;
    }
    if (body.evidence_screenshot_url !== undefined) {
      mktUpdates.evidence_screenshot_url = body.evidence_screenshot_url
        ? String(body.evidence_screenshot_url).trim().slice(0, 1000)
        : null;
    }
    if (body.target_date !== undefined) {
      mktUpdates.target_date =
        body.target_date && /^\d{4}-\d{2}-\d{2}$/.test(String(body.target_date))
          ? String(body.target_date)
          : null;
    }
    if (body.sales_verification !== undefined) {
      const sv = body.sales_verification ? String(body.sales_verification).trim().slice(0, 1000) : null;
      mktUpdates.sales_verification = sv;
      if (sv && !existing.sales_verified_at) {
        mktUpdates.sales_verified_at = nowIso;
      }
    }

    const { data: updated, error: updErr } = await admin
      .from("marketing_requests")
      .update(mktUpdates)
      .eq("id", id)
      .select(SELECT_COLS)
      .single();

    if (updErr) return NextResponse.json({ error: updErr.message }, { status: 500 });
    return NextResponse.json({ data: updated });
  } catch (err) {
    console.error("[PATCH /api/marketing/requests]", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal memperbarui request." },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const profile = await getSessionProfile();
    if (!profile) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (!hasRole(profile, MARKETING_ROLES)) {
      return NextResponse.json(
        { error: "Forbidden: Hanya Marketing dan Admin yang dapat menghapus request." },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(request.url);
    const id = (searchParams.get("id") || "").trim();
    if (!id) return NextResponse.json({ error: "Parameter id wajib diisi." }, { status: 400 });

    const admin = getAdminSupabase();
    const { error } = await admin.from("marketing_requests").delete().eq("id", id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    return NextResponse.json({ deleted: true, id });
  } catch (err) {
    console.error("[DELETE /api/marketing/requests]", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal menghapus request." },
      { status: 500 }
    );
  }
}
