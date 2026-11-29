import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { authCookieOptions, rememberCookie } from "@/lib/auth-cookies";
export function serviceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key)
    throw new Error("Supabase server configuration is missing. Follow docs/DEPLOYMENT.md.");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
export async function authClient(remember?: boolean) {
  const jar = await cookies();
  const persistent = remember ?? jar.get(rememberCookie)?.value === "1";
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error("Supabase authentication is not configured.");
  return createServerClient(url, key, {
    cookies: {
      getAll() {
        return jar.getAll();
      },
      setAll(values) {
        for (const { name, value, options } of values) {
          try {
            jar.set(name, value, {
              ...authCookieOptions(options, persistent),
              sameSite: "lax",
              secure: process.env.NODE_ENV === "production",
            });
          } catch {
            /* Server components refresh in proxy instead. */
          }
        }
      },
    },
  });
}
