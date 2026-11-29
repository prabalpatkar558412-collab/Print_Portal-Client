import type { CookieOptions } from "@supabase/ssr";

export const rememberCookie = "ast_remember";
export const rememberedSessionSeconds = 30 * 24 * 60 * 60;

/** Keep the preference when Supabase refreshes or replaces an authentication cookie. */
export function authCookieOptions(options: CookieOptions, remember: boolean): CookieOptions {
  if (options.maxAge === 0 || (options.expires && options.expires.getTime() <= Date.now()))
    return options;
  if (remember)
    return {
      ...options,
      maxAge: Math.min(options.maxAge ?? rememberedSessionSeconds, rememberedSessionSeconds),
    };
  return { ...options, maxAge: undefined, expires: undefined };
}
