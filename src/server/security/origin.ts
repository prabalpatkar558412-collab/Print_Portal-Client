import { assert } from "./errors";

/** Use the incoming Host rather than Next's internally normalized request URL. */
export function targetOrigin(request: Pick<Request, "url" | "headers">): string {
  const url = new URL(request.url);
  const host = request.headers.get("host");
  if (!host) return url.origin;

  assert(
    /^(?:\[[0-9a-f:]+\]|[a-z0-9.-]+)(?::\d{1,5})?$/i.test(host),
    "Request host is invalid",
    400,
  );
  // Forwarded host headers are not trusted: they may be supplied by a caller.
  return new URL(`${url.protocol}//${host}`).origin;
}

export function verifyRequestOrigin(request: Pick<Request, "url" | "headers">, appUrl?: string) {
  const origin = request.headers.get("origin");
  const allowed = new Set([targetOrigin(request)]);
  if (appUrl) allowed.add(new URL(appUrl).origin);
  assert(origin && allowed.has(origin), "Request origin is not permitted", 403);
}
