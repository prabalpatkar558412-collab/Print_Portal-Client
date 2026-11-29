import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hash, passwordHash } from "@/server/security/crypto";
import { authCookieOptions, rememberedSessionSeconds } from "@/lib/auth-cookies";

const mocks = vi.hoisted(() => ({
  jar: { get: vi.fn(), set: vi.fn(), delete: vi.fn() },
  repo: { get: vi.fn(), list: vi.fn(), insert: vi.fn(), rateLimit: vi.fn() },
  signIn: vi.fn(),
}));
vi.mock("next/headers", () => ({ cookies: async () => mocks.jar }));
vi.mock("@/server/repositories", () => ({
  repository: () => mocks.repo,
  appMode: () => (process.env.APP_MODE === "demo" ? "demo" : "supabase"),
}));
vi.mock("@/lib/supabase/server", () => ({
  authClient: async () => ({
    auth: {
      signInWithPassword: mocks.signIn,
      getUser: async () => ({ data: { user: { id: "test-retailer" } }, error: null }),
    },
  }),
  serviceClient: vi.fn(),
}));
import { currentProfile, login } from "@/server/security/auth";

describe("sign-in session security", () => {
  const profile = {
    id: "test-retailer",
    role: "retailer",
    status: "active",
    email: "retailer@example.test",
    mobile: "9000000003",
  };
  const credentials = { email: "retailer@example.test", password: "Synthetic@12345" };
  const password_hash = passwordHash(credentials.password);
  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("APP_MODE", "demo");
    mocks.jar.get.mockReturnValue({ value: "test-session" });
    mocks.repo.rateLimit.mockResolvedValue(true);
    mocks.signIn.mockResolvedValue({ error: null });
    mocks.repo.list.mockResolvedValue([profile]);
    mocks.repo.get.mockImplementation(async (table: string) =>
      table === "auth_credentials"
        ? { password_hash }
        : table === "sessions"
          ? { user_id: profile.id, expires: Date.now() + 60000 }
          : profile,
    );
  });
  afterEach(() => vi.unstubAllEnvs());
  it("blocks demo sign-in and existing demo sessions in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    await expect(login(credentials, "test")).rejects.toMatchObject({
      status: 403,
      code: "DEMO_DISABLED",
    });
    expect(await currentProfile()).toBeNull();
    expect(mocks.repo.insert).not.toHaveBeenCalled();
    expect(mocks.jar.set).not.toHaveBeenCalled();
  });
  it.each([false, true])(
    "sets the requested browser persistence when remember=%s",
    async (remember) => {
      const before = Date.now();
      const result = await login({ ...credentials, remember }, "test");
      expect(result.redirect).toBe("/retailer");
      const cookie = mocks.jar.set.mock.calls.find(([name]) => name === "ast_session")!;
      expect(cookie[2]).toMatchObject({ httpOnly: true, sameSite: "lax", path: "/" });
      if (remember) expect(cookie[2].maxAge).toBe(rememberedSessionSeconds);
      else expect(cookie[2]).not.toHaveProperty("maxAge");
      const session = mocks.repo.insert.mock.calls.find(([table]) => table === "sessions")![1];
      const lifetime = remember ? rememberedSessionSeconds : 8 * 3600;
      expect(session.expires).toBeGreaterThanOrEqual(before + lifetime * 1000);
      expect(session.expires).toBeLessThanOrEqual(Date.now() + lifetime * 1000);
    },
  );
  it("gives the same useful error for an unknown account", async () => {
    mocks.repo.list.mockResolvedValue([]);
    await expect(login(credentials, "test")).rejects.toMatchObject({
      status: 401,
      message: "Those details don't match. Check your email or mobile number and password.",
    });
  });
  it("explains how long to wait when sign-in is limited", async () => {
    mocks.repo.rateLimit.mockResolvedValue(false);
    await expect(login(credentials, "test")).rejects.toMatchObject({
      status: 429,
      message: "Too many sign-in attempts. Please wait 15 minutes and try again.",
    });
    expect(mocks.jar.set).not.toHaveBeenCalled();
  });
  it("signs in with a uniquely registered mobile number", async () => {
    expect(
      (await login({ email: "+91 90000 00003", password: credentials.password }, "test")).redirect,
    ).toBe("/retailer");
    expect(mocks.repo.list).toHaveBeenCalledWith("profiles", { mobile: profile.mobile });
  });
  it("uses the matching email account for Supabase mobile password sign-in", async () => {
    vi.stubEnv("APP_MODE", "supabase");
    await login({ email: profile.mobile, password: credentials.password }, "test");
    expect(mocks.signIn).toHaveBeenCalledWith(credentials);
  });
  it.each([0, 2])(
    "rejects mobile numbers matching %s accounts without selecting one",
    async (count) => {
      mocks.repo.list.mockResolvedValue(
        Array.from({ length: count }, (_, index) => ({ ...profile, id: `account-${index}` })),
      );
      await expect(
        login({ email: profile.mobile, password: credentials.password }, "test"),
      ).rejects.toMatchObject({ status: 401 });
      expect(mocks.jar.set).not.toHaveBeenCalled();
      expect(mocks.signIn).not.toHaveBeenCalled();
    },
  );
  it("applies one account limit across email and mobile sign-in attempts", async () => {
    const attempts = new Map<string, number>();
    mocks.repo.rateLimit.mockImplementation(async (key: string, limit: number) => {
      const count = (attempts.get(key) || 0) + 1;
      attempts.set(key, count);
      return count <= limit;
    });
    for (let index = 0; index < 8; index++)
      await expect(
        login(
          { email: index % 2 ? profile.mobile : profile.email, password: "Incorrect@12345" },
          "test",
        ),
      ).rejects.toMatchObject({ status: 401 });
    await expect(login(credentials, "test")).rejects.toMatchObject({ status: 429 });
    expect(attempts.get(hash(`login:email:${profile.email}`))).toBe(9);
    expect(mocks.jar.set).not.toHaveBeenCalled();
  });
});

describe("Supabase refreshed cookie persistence", () => {
  it("keeps a non-remembered cookie scoped to the browser session", () => {
    const options = authCookieOptions(
      { path: "/", maxAge: 34560000, expires: new Date(Date.now() + 34560000000) },
      false,
    );
    expect(options.path).toBe("/");
    expect(options.maxAge).toBeUndefined();
    expect(options.expires).toBeUndefined();
  });
  it("caps a remembered cookie at thirty days and preserves shorter provider limits", () => {
    expect(authCookieOptions({ maxAge: 34560000 }, true).maxAge).toBe(rememberedSessionSeconds);
    expect(authCookieOptions({ maxAge: 60 }, true).maxAge).toBe(60);
  });
  it.each([false, true])("preserves deletion when remember=%s", (remember) => {
    const options = { maxAge: 0, expires: new Date(0), path: "/" };
    expect(authCookieOptions(options, remember)).toEqual(options);
  });
});
