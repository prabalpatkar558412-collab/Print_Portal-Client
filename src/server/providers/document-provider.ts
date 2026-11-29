import { MockProvider } from "./mock-provider";
import { PortalError } from "@/server/security/errors";
import type { Provider } from "@/types/portal";
import type { DocumentProvider } from "./base-provider";
export function documentProvider(provider: Provider): DocumentProvider {
  if (provider.code === "mock" && provider.mode === "demo" && provider.enabled)
    return new MockProvider();
  throw new PortalError(503, "Service temporarily unavailable.");
}
// Approved provider adapters must implement base-provider.ts. No undocumented endpoints are called.
