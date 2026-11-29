"use client";
import { createContext, useContext, useState, useCallback, type ReactNode } from "react";
import { toast } from "sonner";
import type { DashboardData } from "@/types/portal";
interface PortalContextValue {
  data: DashboardData;
  refresh: () => Promise<void>;
  mutate: <T = Record<string, unknown>>(path: string, input: unknown, key?: string) => Promise<T>;
  busy: boolean;
}
const PortalContext = createContext<PortalContextValue | null>(null);
export async function api<T = Record<string, unknown>>(
  path: string,
  input?: unknown,
  key?: string,
): Promise<T> {
  const response = await fetch(
    `/api/${path}`,
    input === undefined
      ? { cache: "no-store" }
      : {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(key ? { "Idempotency-Key": key } : {}),
          },
          body: JSON.stringify(input),
        },
  );
  const data = await response.json();
  if (!response.ok) {
    if (data.code === "MFA_REQUIRED")
      window.location.assign(new URL("/mfa", window.location.origin).href);
    throw new Error(data.error || "Request failed");
  }
  return data as T;
}
export function PortalProvider({
  initialData,
  children,
}: {
  initialData: DashboardData;
  children: ReactNode;
}) {
  const [data, setData] = useState(initialData);
  const [busy, setBusy] = useState(false);
  const refresh = useCallback(async () => {
    setData(await api<DashboardData>("bootstrap"));
  }, []);
  async function mutate<T = Record<string, unknown>>(
    path: string,
    input: unknown,
    key?: string,
  ): Promise<T> {
    setBusy(true);
    try {
      const result = await api<T>(path, input, key);
      await refresh();
      return result;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Request failed");
      throw e;
    } finally {
      setBusy(false);
    }
  }
  return (
    <PortalContext.Provider value={{ data, refresh, mutate, busy }}>
      {children}
    </PortalContext.Provider>
  );
}
export function usePortal() {
  const value = useContext(PortalContext);
  if (!value) throw new Error("PortalProvider is required");
  return value;
}
