import type { Repository } from "./contracts";
import { DemoRepository } from "./demo";
import { SupabaseRepository } from "./supabase";
export function appMode(): "demo" | "supabase" {
  return process.env.APP_MODE === "demo" ||
    (process.env.NODE_ENV !== "production" && process.env.APP_MODE !== "supabase")
    ? "demo"
    : "supabase";
}
let cached: Repository | undefined;
export function repository(): Repository {
  if (!cached) cached = appMode() === "demo" ? new DemoRepository() : new SupabaseRepository();
  return cached;
}
