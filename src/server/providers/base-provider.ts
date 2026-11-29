export interface ProviderInput {
  requestId: string;
  serviceCode: string;
  fields: Record<string, string>;
  scenario?: "success" | "failed" | "pending";
}
export interface ProviderResult {
  status: "success" | "failed" | "pending" | "manual_review";
  reference: string;
  error?: string;
}
export interface DocumentProvider {
  validateRequest(input: ProviderInput): void;
  submitRequest(input: ProviderInput, signal?: AbortSignal): Promise<ProviderResult>;
  checkStatus(reference: string): Promise<ProviderResult>;
  verifyWebhook(payload: string, signature: string): boolean;
  getDocument(requestId: string, serviceName: string): Promise<Uint8Array>;
  normalizeResponse(response: unknown): ProviderResult;
}
export async function submitWithTimeout(
  provider: DocumentProvider,
  input: ProviderInput,
  timeoutMs: number,
): Promise<ProviderResult> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      provider.submitRequest(input, controller.signal),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          controller.abort();
          reject(new Error("Provider result is not confirmed within timeout"));
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}
