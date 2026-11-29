export class PortalError extends Error {
  constructor(
    public status: number,
    message: string,
    public code = "VALIDATION_ERROR",
  ) {
    super(message);
    this.name = "PortalError";
  }
}
export function assert(condition: unknown, message: string, status = 400): asserts condition {
  if (!condition) throw new PortalError(status, message);
}
