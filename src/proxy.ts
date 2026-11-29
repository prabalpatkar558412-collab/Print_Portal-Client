import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { authCookieOptions, rememberCookie } from "@/lib/auth-cookies";
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  if (
    process.env.APP_MODE !== "demo" &&
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  ) {
    const remember = request.cookies.get(rememberCookie)?.value === "1";
    const client = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
      {
        cookies: {
          getAll: () => request.cookies.getAll(),
          setAll(values) {
            for (const { name, value } of values) request.cookies.set(name, value);
            // Forward refreshed cookies to this render as well as the browser's next request.
            response = NextResponse.next({ request });
            for (const { name, value, options } of values) {
              response.cookies.set(name, value, {
                ...authCookieOptions(options, remember),
                sameSite: "lax",
                secure: process.env.NODE_ENV === "production",
              });
            }
          },
        },
      },
    );
    await client.auth.getUser();
  }
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
export const config = {
  matcher: [
    "/retailer/:path*",
    "/distributor/:path*",
    "/admin/:path*",
    "/api/:path*",
    "/mfa",
    "/reset-password",
  ],
};
