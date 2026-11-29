import { NextRequest, NextResponse } from "next/server";
import { authClient } from "@/lib/supabase/server";
export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  if (code) {
    const { error } = await (await authClient()).auth.exchangeCodeForSession(code);
    if (!error) {
      const next = request.nextUrl.searchParams.get("next");
      return NextResponse.redirect(
        new URL(next === "/reset-password" ? next : "/retailer", request.url),
      );
    }
  }
  return NextResponse.redirect(new URL("/login?error=verification", request.url));
}
