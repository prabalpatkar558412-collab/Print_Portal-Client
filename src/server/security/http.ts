import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { PortalError, assert } from "./errors";
import { hash } from "./crypto";
import { repository } from "@/server/repositories";
import { verifyRequestOrigin } from "./origin";
export function json(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store", Pragma: "no-cache" },
  });
}
export async function endpoint(fn: () => Promise<Response>) {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof ZodError)
      return json(
        { error: e.issues[0]?.message || "Invalid input", code: "VALIDATION_ERROR" },
        400,
      );
    if (e instanceof PortalError) return json({ error: e.message, code: e.code }, e.status);
    // Do not log request bodies, auth errors, or provider payloads.
    console.error("Portal request failed", e instanceof Error ? e.name : "UnknownError");
    return json(
      {
        error: "Something went wrong. Please try again or contact support.",
        code: "INTERNAL_ERROR",
      },
      500,
    );
  }
}
export function csrf(request: Request) {
  verifyRequestOrigin(request, process.env.NEXT_PUBLIC_APP_URL);
  assert(
    request.headers.get("content-type")?.startsWith("application/json"),
    "JSON content type is required",
    415,
  );
  const length = Number(request.headers.get("content-length") || 0);
  assert(length <= 4000000, "Request is too large", 413);
}
export async function body(request: Request): Promise<Record<string, unknown>> {
  const text = await request.text();
  assert(text.length <= 4000000, "Request is too large", 413);
  try {
    const value: unknown = JSON.parse(text);
    assert(
      value !== null && typeof value === "object" && !Array.isArray(value),
      "Invalid request body",
    );
    return value as Record<string, unknown>;
  } catch (e) {
    if (e instanceof PortalError) throw e;
    throw new PortalError(400, "Invalid JSON");
  }
}
export async function throttle(
  key: string,
  limit = 30,
  window = 60,
  message = "Too many requests. Please try again later.",
) {
  assert(await repository().rateLimit(hash(key), limit, window), message, 429);
}
export function idempotency(request: Request) {
  const key = request.headers.get("idempotency-key");
  assert(key && /^[a-zA-Z0-9_-]{8,100}$/.test(key), "A valid idempotency key is required");
  return key;
}
