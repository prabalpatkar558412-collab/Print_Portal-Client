import { randomBytes, randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import type { Profile, Role } from "@/types/portal";
import { repository, appMode } from "@/server/repositories";
import { hash, passwordMatches, passwordHash } from "./crypto";
import { assert, PortalError } from "./errors";
import { authClient, serviceClient } from "@/lib/supabase/server";
import { loginSchema, registrationSchema } from "@/lib/validation/schemas";
import { throttle } from "./http";
import { rememberCookie, rememberedSessionSeconds } from "@/lib/auth-cookies";
import { loginErrors } from "@/lib/auth-messages";

export async function currentProfile(): Promise<Profile | null> {
  if (process.env.NODE_ENV === "production" && appMode() === "demo") return null;
  const repo = repository();
  if (appMode() === "supabase") {
    const client = await authClient();
    const { data, error } = await client.auth.getUser();
    if (error || !data.user) return null;
    return repo.get<Profile>("profiles", data.user.id);
  }
  const token = (await cookies()).get("ast_session")?.value;
  if (!token) return null;
  const session = await repo.get("sessions", hash(token));
  if (!session || Number(session.expires) < Date.now()) return null;
  return repo.get<Profile>("profiles", String(session.user_id));
}
export async function authorize(roles?: Role[]): Promise<Profile> {
  const profile = await currentProfile();
  assert(profile, "Please sign in to continue", 401);
  assert(
    profile.status === "active",
    profile.status === "pending" ? "Account approval pending" : "Account suspended",
    403,
  );
  if (roles) assert(roles.includes(profile.role), "You do not have access to this panel", 403);
  if (
    profile.role === "admin" &&
    appMode() === "supabase" &&
    process.env.REQUIRE_ADMIN_MFA !== "false"
  ) {
    const { data } = await (await authClient()).auth.mfa.getAuthenticatorAssuranceLevel();
    if (data?.currentLevel !== "aal2")
      throw new PortalError(403, "Administrator MFA verification required", "MFA_REQUIRED");
  }
  return profile;
}
export async function login(input: unknown, ip: string) {
  if (process.env.NODE_ENV === "production" && appMode() === "demo")
    throw new PortalError(403, loginErrors.demo, "DEMO_DISABLED");
  const value = loginSchema.parse(input);
  await throttle(`login:email:${value.email}`, 8, 900, loginErrors.limited);
  await throttle(`login:ip:${ip}`, 40, 900, loginErrors.limited);
  const repo = repository();
  let mobileUser: Profile | undefined;
  if (/^[6-9]\d{9}$/.test(value.email)) {
    const matches = await repo.list<Profile>("profiles", { mobile: value.email });
    // A shared or unknown mobile number must never select an arbitrary account.
    assert(matches.length === 1, loginErrors.credentials, 401);
    mobileUser = matches[0];
    // Email and mobile aliases share the same account limit.
    await throttle(`login:email:${mobileUser.email.toLowerCase()}`, 8, 900, loginErrors.limited);
  }
  if (appMode() === "supabase") {
    const { error } = await (
      await authClient(Boolean(value.remember))
    ).auth.signInWithPassword({
      email: mobileUser?.email || value.email,
      password: value.password,
    });
    assert(!error, loginErrors.credentials, 401);
    (await cookies()).set(rememberCookie, value.remember ? "1" : "0", {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      ...(value.remember ? { maxAge: rememberedSessionSeconds } : {}),
    });
  } else {
    const user = mobileUser || (await repo.list<Profile>("profiles", { email: value.email }))[0];
    const credentials = user ? await repo.get("auth_credentials", user.id) : null;
    assert(
      credentials && passwordMatches(value.password, String(credentials.password_hash)),
      loginErrors.credentials,
      401,
    );
    const token = randomBytes(32).toString("hex");
    const lifetime = value.remember ? rememberedSessionSeconds : 8 * 3600;
    await repo.insert("sessions", {
      id: hash(token),
      user_id: user.id,
      expires: Date.now() + lifetime * 1000,
      created_at: new Date().toISOString(),
    });
    (await cookies()).set("ast_session", token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      ...(value.remember ? { maxAge: lifetime } : {}),
    });
  }
  const profile = await currentProfile();
  assert(profile, "Account profile is unavailable", 403);
  let redirect =
    profile.status === "pending"
      ? "/account-pending"
      : profile.status === "suspended"
        ? "/account-suspended"
        : `/${profile.role}`;
  if (
    profile.role === "admin" &&
    appMode() === "supabase" &&
    process.env.REQUIRE_ADMIN_MFA !== "false"
  )
    redirect = "/mfa";
  return { profile, redirect };
}
export async function register(input: unknown, ip: string) {
  const value = registrationSchema.parse(input);
  await throttle(`registration:${ip}`, 5, 3600);
  const repo = repository();
  const settings = await repo.get("application_settings", "portal");
  assert(settings?.registration_enabled !== false, "Registration is currently closed", 403);
  const { password, confirm_password: _confirmation, invite, ...details } = value;
  void _confirmation;
  const invitation = invite ? await repo.get("application_settings", invite) : null;
  if (invite)
    assert(
      invitation?.type === "retailer_invitation" &&
        new Date(String(invitation.expires_at)).getTime() > Date.now(),
      "Invitation is invalid or expired",
    );
  if (appMode() === "supabase") {
    const { error } = await (
      await authClient()
    ).auth.signUp({
      email: value.email,
      password,
      options: {
        data: { ...details, invite },
        emailRedirectTo: `${process.env.NEXT_PUBLIC_APP_URL}/auth/callback`,
      },
    });
    assert(!error, "Registration could not be completed. Please check your details.");
    return { redirect: "/verify-email" };
  }
  assert(
    !(await repo.list("profiles", { email: value.email })).length,
    "An account with this email already exists",
    409,
  );
  const id = randomUUID();
  const now = new Date().toISOString();
  await repo.insert("profiles", {
    ...details,
    id,
    role: "retailer",
    status: "pending",
    created_at: now,
  });
  await repo.insert("auth_credentials", {
    id,
    password_hash: passwordHash(password),
    created_at: now,
  });
  await repo.insert("wallets", { id, user_id: id, available: 0, reserved: 0, created_at: now });
  await repo.insert("user_roles", {
    id: randomUUID(),
    user_id: id,
    role: "retailer",
    created_at: now,
  });
  if (invitation)
    await repo.insert("distributor_retailers", {
      id: randomUUID(),
      distributor_id: invitation.distributor_id,
      retailer_id: id,
      created_at: now,
    });
  return { redirect: "/account-pending" };
}
export async function logout() {
  if (appMode() === "supabase") await (await authClient()).auth.signOut();
  else {
    const jar = await cookies();
    const token = jar.get("ast_session")?.value;
    if (token) await repository().remove("sessions", hash(token));
    jar.delete("ast_session");
  }
  (await cookies()).delete(rememberCookie);
}
export async function changeDemoPassword(userId: string, current: string, password: string) {
  const repo = repository();
  const old = await repo.get("auth_credentials", userId);
  assert(
    old && passwordMatches(current, String(old.password_hash)),
    "Current password is incorrect",
    403,
  );
  await repo.update("auth_credentials", userId, { password_hash: passwordHash(password) });
  for (const session of await repo.list("sessions", { user_id: userId }))
    await repo.remove("sessions", session.id);
  (await cookies()).delete("ast_session");
}
export async function setUserRole(userId: string, role: Role) {
  if (appMode() === "supabase") {
    const { error } = await serviceClient().auth.admin.updateUserById(userId, {
      app_metadata: { role },
    });
    assert(!error, "Role update failed");
  }
}
