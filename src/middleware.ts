import { NextResponse, type NextRequest } from "next/server";
import { createServerClient, type CookieOptions } from "@supabase/ssr";

const PUBLIC_PATHS = ["/login", "/api/auth/login", "/api/whatsapp/webhook", "/api/pipeline/sheet-sync"];

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Skip static assets, public paths, root landing page, and API routes (all API routes enforce strict getSessionProfile() directly)
  if (
    pathname === "/" ||
    PUBLIC_PATHS.some((p) => pathname.startsWith(p)) ||
    pathname.startsWith("/_next") ||
    pathname.startsWith("/api/") ||
    /\.(?:png|jpg|jpeg|gif|webp|svg|ico)$/i.test(pathname)
  ) {
    return NextResponse.next();
  }

  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet: { name: string; value: string; options?: CookieOptions }[]) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  // Gunakan getUser() agar access token yang hampir/baru kadaluarsa otomatis di-refresh ke cookie
  // sehingga Server Component (ErpLayout) selalu menerima sesi valid saat pindah menu.
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (!user) {
    // Fallback ke getSession() bila terjadi gangguan jaringan sesaat ke Supabase Auth
    const {
      data: { session },
    } = await supabase.auth.getSession();

    if (!session) {
      // Jangan redirect prefetch RSC agar Next.js Router Cache tidak menyimpan redirect /login secara keliru
      const isPrefetch =
        request.headers.get("next-router-prefetch") === "1" ||
        request.headers.get("purpose") === "prefetch";
      if (isPrefetch) {
        return new NextResponse(null, { status: 204 });
      }
      return NextResponse.redirect(new URL("/login", request.url));
    }

    // Jika error auth bukan network flake tetapi sesi lokal masih ada, biarkan lanjut ke ErpLayout
    if (error) {
      return response;
    }
  }

  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|jpeg|gif|webp|svg|ico)$).*)"],
};
