import { NextRequest, NextResponse } from "next/server";
import { ZodError } from "zod";
import { login } from "@/server/security/auth";
import { PortalError, assert } from "@/server/security/errors";
import { targetOrigin, verifyRequestOrigin } from "@/server/security/origin";

/** Native POST fallback for browsers that have not loaded JavaScript yet. */
export async function POST(request: NextRequest) {
  const origin = targetOrigin(request);
  try {
    verifyRequestOrigin(request, process.env.NEXT_PUBLIC_APP_URL);
    assert(
      request.headers.get("content-type")?.startsWith("application/x-www-form-urlencoded"),
      "Unsupported form submission",
      415,
    );
    assert(Number(request.headers.get("content-length") || 0) <= 4096, "Form is too large", 413);
    const text = await request.text();
    assert(text.length <= 4096, "Form is too large", 413);
    const form = new URLSearchParams(text);
    const result = await login(
      {
        email: form.get("email") ?? "",
        password: form.get("password") ?? "",
        remember: form.get("remember") === "on",
      },
      request.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local",
    );
    const response = NextResponse.redirect(new URL(result.redirect, origin), 303);
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  } catch (error) {
    // Only a fixed error code is redirected; credentials never enter the URL or logs.
    const code =
      error instanceof ZodError
        ? "validation"
        : error instanceof PortalError
          ? error.status === 429
            ? "limited"
            : error.status === 401
              ? "credentials"
              : error.code === "DEMO_DISABLED"
                ? "demo"
                : "unavailable"
          : "unavailable";
    const response = NextResponse.redirect(new URL(`/login?error=${code}`, origin), 303);
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  }
}
