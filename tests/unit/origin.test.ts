import { describe, expect, it } from "vitest";
import { targetOrigin, verifyRequestOrigin } from "@/server/security/origin";

function request(origin: string | null, extra: Record<string, string> = {}) {
  return new Request("http://localhost:3001/api/auth/login", {
    method: "POST",
    headers: {
      host: "127.0.0.1:3001",
      ...(origin === null ? {} : { origin }),
      ...extra,
    },
  });
}

describe("CSRF target origin", () => {
  it("uses the actual loopback Host when Next normalizes the request URL to localhost", () => {
    const input = request("http://127.0.0.1:3001");
    expect(targetOrigin(input)).toBe("http://127.0.0.1:3001");
    expect(() => verifyRequestOrigin(input)).not.toThrow();
  });

  it("allows a matching localhost request", () => {
    expect(() =>
      verifyRequestOrigin(request("http://localhost:3001", { host: "localhost:3001" })),
    ).not.toThrow();
  });

  it.each([
    "https://attacker.example",
    "http://127.0.0.1:3000",
    "https://127.0.0.1:3001",
    "http://localhost:3001",
    "null",
    null,
  ])("rejects an origin that is not the target: %s", (origin) => {
    expect(() => verifyRequestOrigin(request(origin))).toThrow("Request origin is not permitted");
  });

  it("ignores a spoofed forwarded Host", () => {
    expect(() =>
      verifyRequestOrigin(
        request("https://attacker.example", {
          "x-forwarded-host": "attacker.example",
          "x-forwarded-proto": "https",
        }),
      ),
    ).toThrow("Request origin is not permitted");
  });

  it("supports an explicitly configured HTTPS application origin behind a proxy", () => {
    expect(() =>
      verifyRequestOrigin(request("https://portal.example"), "https://portal.example"),
    ).not.toThrow();
  });

  it("falls back to the request URL when Host is absent", () => {
    const input = new Request("https://portal.example/api/auth/login", {
      method: "POST",
      headers: { origin: "https://portal.example" },
    });
    expect(() => verifyRequestOrigin(input)).not.toThrow();
  });

  it("handles IPv6 loopback without permitting a different port", () => {
    expect(() =>
      verifyRequestOrigin(request("http://[::1]:3001", { host: "[::1]:3001" })),
    ).not.toThrow();
    expect(() => verifyRequestOrigin(request("http://[::1]:3000", { host: "[::1]:3001" }))).toThrow(
      "Request origin is not permitted",
    );
  });

  it.each(["127.0.0.1:3001@attacker.example", "127.0.0.1:3001/path", "attacker.example#hash"])(
    "rejects a malformed Host: %s",
    (host) => {
      expect(() => targetOrigin(request("http://127.0.0.1:3001", { host }))).toThrow(
        "Request host is invalid",
      );
    },
  );
});
