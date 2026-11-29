import { PortalError } from "@/server/security/errors";
export class RechargeProvider {
  async submitRequest(): Promise<never> {
    throw new PortalError(503, "Service temporarily unavailable.");
  }
}
