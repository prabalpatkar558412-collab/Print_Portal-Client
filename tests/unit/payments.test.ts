import { describe, expect, it } from "vitest";
import { signature, passwordHash, passwordMatches } from "@/server/security/crypto";
import {
  verifyRazorpayCheckout,
  verifyRazorpayWebhook,
  verifyCashfreeWebhook,
  normalizeCashfreeSuccess,
} from "@/server/providers/payment-provider";
import { downloadToken, verifyDownloadToken } from "@/server/services/documents";
describe("payment and download signatures", () => {
  const cashfree = {
    type: "PAYMENT_SUCCESS_WEBHOOK",
    data: {
      order: { order_id: "order_demo", order_currency: "INR", order_amount: 100 },
      payment: {
        cf_payment_id: "12345",
        payment_status: "SUCCESS",
        payment_amount: 100,
        payment_currency: "INR",
      },
    },
  };
  it("normalizes only matching captured Cashfree amounts", () => {
    expect(normalizeCashfreeSuccess(cashfree)).toEqual({
      orderId: "order_demo",
      paymentId: "12345",
      amount: 10000,
    });
  });
  it("rejects a signed success event with an underpaid amount", () => {
    expect(() =>
      normalizeCashfreeSuccess({
        ...cashfree,
        data: { ...cashfree.data, payment: { ...cashfree.data.payment, payment_amount: 50 } },
      }),
    ).toThrow("does not match");
  });
  it("rejects Cashfree currency mismatches", () => {
    expect(() =>
      normalizeCashfreeSuccess({
        ...cashfree,
        data: { ...cashfree.data, payment: { ...cashfree.data.payment, payment_currency: "USD" } },
      }),
    ).toThrow();
  });
  it("checks Razorpay checkout against the server order", () => {
    const signed = signature("order_test|pay_test", "test-secret");
    expect(verifyRazorpayCheckout("order_test", "pay_test", signed, "test-secret")).toBe(true);
    expect(verifyRazorpayCheckout("order_other", "pay_test", signed, "test-secret")).toBe(false);
  });
  it("checks Razorpay's raw webhook bytes", () => {
    const raw = '{"event":"payment.captured"}';
    expect(verifyRazorpayWebhook(raw, signature(raw, "secret"), "secret")).toBe(true);
    expect(verifyRazorpayWebhook(raw + " ", signature(raw, "secret"), "secret")).toBe(false);
  });
  it("checks Cashfree base64 signature and timestamp", () => {
    const time = String(Date.now());
    const signed = signature(time + "{}", "secret", "base64");
    expect(verifyCashfreeWebhook("{}", time, signed, "secret")).toBe(true);
    expect(verifyCashfreeWebhook("{}", time, signed, "secret", Number(time) + 600000)).toBe(false);
  });
  it("binds download signatures to document, user and expiry", () => {
    process.env.APP_MODE = "demo";
    const signed = downloadToken("document", "owner");
    expect(verifyDownloadToken("document", "owner", signed.expires, signed.token)).toBe(true);
    expect(verifyDownloadToken("document", "attacker", signed.expires, signed.token)).toBe(false);
    expect(
      verifyDownloadToken("document", "owner", signed.expires, signed.token, signed.expires + 1),
    ).toBe(false);
  });
  it("hashes and checks demo passwords", () => {
    const stored = passwordHash("Strong@12345");
    expect(stored).not.toContain("Strong");
    expect(passwordMatches("Strong@12345", stored)).toBe(true);
    expect(passwordMatches("wrong", stored)).toBe(false);
  });
});
