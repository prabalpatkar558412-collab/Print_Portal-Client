import { PDFDocument, StandardFonts, rgb, degrees } from "pdf-lib";
import { assert } from "@/server/security/errors";
import type { DocumentProvider, ProviderInput, ProviderResult } from "./base-provider";
export class MockProvider implements DocumentProvider {
  validateRequest(input: ProviderInput) {
    assert(
      input.fields.reference?.toUpperCase().startsWith("DEMO"),
      "Use a synthetic reference beginning with DEMO. Do not enter personal identifiers in the sandbox.",
    );
  }
  async submitRequest(input: ProviderInput): Promise<ProviderResult> {
    this.validateRequest(input);
    return { status: input.scenario || "success", reference: `MOCK-${input.requestId}` };
  }
  async checkStatus(reference: string): Promise<ProviderResult> {
    return { status: "pending", reference };
  }
  verifyWebhook(): boolean {
    return false;
  }
  normalizeResponse(response: unknown) {
    const result = response as ProviderResult;
    assert(
      ["success", "failed", "pending", "manual_review"].includes(result.status),
      "Invalid provider result",
    );
    return result;
  }
  async getDocument(requestId: string, serviceName: string): Promise<Uint8Array> {
    const doc = await PDFDocument.create();
    const page = doc.addPage([595, 842]);
    const bold = await doc.embedFont(StandardFonts.HelveticaBold);
    const regular = await doc.embedFont(StandardFonts.Helvetica);
    const purple = rgb(0.45, 0.4, 0.94);
    page.drawRectangle({ x: 0, y: 730, width: 595, height: 112, color: purple });
    page.drawText("AS TECHNOLOGY", { x: 42, y: 785, size: 24, font: bold, color: rgb(1, 1, 1) });
    page.drawText("SYNTHETIC SERVICE TEST RECEIPT", {
      x: 42,
      y: 758,
      size: 12,
      font: regular,
      color: rgb(1, 1, 1),
    });
    page.drawText("DEMO - NOT AN OFFICIAL DOCUMENT", {
      x: 42,
      y: 680,
      size: 20,
      font: bold,
      color: rgb(0.8, 0.16, 0.2),
    });
    const lines = [
      `Service: ${serviceName}`,
      `Request: ${requestId}`,
      "Environment: Synthetic sandbox",
      "This file demonstrates the authorized download workflow.",
      "It contains no government data, personal identifiers,",
      "official seals, identity details or valid credentials.",
      "It cannot be used as proof of identity or ownership.",
    ];
    lines.forEach((line, i) =>
      page.drawText(line, {
        x: 42,
        y: 620 - i * 31,
        size: 12,
        font: regular,
        color: rgb(0.2, 0.24, 0.3),
      }),
    );
    page.drawText("DEMO ONLY", {
      x: 90,
      y: 230,
      size: 66,
      font: bold,
      color: rgb(0.82, 0.81, 0.96),
      rotate: degrees(28),
      opacity: 0.5,
    });
    page.drawText("Private service platform. Not a government website.", {
      x: 42,
      y: 60,
      size: 11,
      font: regular,
    });
    return doc.save();
  }
}
