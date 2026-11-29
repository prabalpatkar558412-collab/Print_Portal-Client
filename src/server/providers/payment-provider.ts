import { randomUUID } from "node:crypto";
import { z } from "zod";
import { assert } from "@/server/security/errors";
import { safeEqual, signature } from "@/server/security/crypto";
export type PaymentProviderName = "mock" | "razorpay" | "cashfree";
export function normalizeCashfreeSuccess(input: unknown) {
  const value = z
    .object({
      type: z.literal("PAYMENT_SUCCESS_WEBHOOK"),
      data: z.object({
        order: z.object({
          order_id: z.string().min(1).max(100),
          order_currency: z.literal("INR"),
          order_amount: z.number().positive(),
        }),
        payment: z.object({
          cf_payment_id: z.union([z.string().min(1).max(100), z.number().int().positive()]),
          payment_status: z.literal("SUCCESS"),
          payment_amount: z.number().positive(),
          payment_currency: z.literal("INR"),
        }),
      }),
    })
    .parse(input);
  const amount = Math.round(value.data.payment.payment_amount * 100);
  assert(
    amount === Math.round(value.data.order.order_amount * 100),
    "Payment amount does not match order",
    409,
  );
  return {
    orderId: value.data.order.order_id,
    paymentId: String(value.data.payment.cf_payment_id),
    amount,
  };
}
export function verifyRazorpayCheckout(
  order: string,
  payment: string,
  signed: string,
  secret: string,
) {
  return safeEqual(signature(`${order}|${payment}`, secret), signed);
}
export function verifyRazorpayWebhook(raw: string, signed: string, secret: string) {
  return safeEqual(signature(raw, secret), signed);
}
export function verifyCashfreeWebhook(
  raw: string,
  timestamp: string,
  signed: string,
  secret: string,
  now = Date.now(),
) {
  const stamp = Number(timestamp);
  return (
    Number.isFinite(stamp) &&
    Math.abs(now - stamp) < 300000 &&
    safeEqual(signature(timestamp + raw, secret, "base64"), signed)
  );
}
export async function createPaymentOrder(
  provider: PaymentProviderName,
  amount: number,
  id: string,
  userId: string,
) {
  if (provider === "mock") return { provider_order_id: `mock_${id}`, checkout: { mode: "mock" } };
  if (provider === "razorpay") {
    const key = process.env.RAZORPAY_KEY_ID;
    const secret = process.env.RAZORPAY_KEY_SECRET;
    assert(
      key && secret && key.startsWith("rzp_test_"),
      "Razorpay test credentials are not configured",
      503,
    );
    const res = await fetch("https://api.razorpay.com/v1/orders", {
      method: "POST",
      headers: {
        Authorization: `Basic ${Buffer.from(`${key}:${secret}`).toString("base64")}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        amount,
        currency: "INR",
        receipt: id,
        notes: { portal_order_id: id },
      }),
      signal: AbortSignal.timeout(12000),
    });
    assert(res.ok, "Payment order could not be created", 502);
    const data = await res.json();
    return {
      provider_order_id: String(data.id),
      checkout: { mode: "razorpay", key, order_id: data.id, amount, currency: "INR" },
    };
  }
  const appId = process.env.CASHFREE_APP_ID;
  const secret = process.env.CASHFREE_SECRET_KEY;
  assert(
    appId && secret && process.env.CASHFREE_ENV !== "production",
    "Cashfree sandbox credentials are not configured",
    503,
  );
  const res = await fetch("https://sandbox.cashfree.com/pg/orders", {
    method: "POST",
    headers: {
      "x-client-id": appId,
      "x-client-secret": secret,
      "x-api-version": "2025-01-01",
      "x-idempotency-key": id,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      order_id: id,
      order_amount: amount / 100,
      order_currency: "INR",
      customer_details: { customer_id: userId, customer_phone: "9999999999" },
      order_meta: {
        return_url: `${process.env.NEXT_PUBLIC_APP_URL}/retailer/wallet?order_id=${id}`,
      },
    }),
    signal: AbortSignal.timeout(12000),
  });
  assert(res.ok, "Payment order could not be created", 502);
  const data = await res.json();
  return {
    provider_order_id: id,
    checkout: {
      mode: "cashfree",
      payment_session_id: data.payment_session_id,
      environment: "sandbox",
    },
  };
}
export async function confirmRazorpayCaptured(
  payment: string,
  expectedOrder: string,
  amount: number,
) {
  const key = process.env.RAZORPAY_KEY_ID;
  const secret = process.env.RAZORPAY_KEY_SECRET;
  assert(key && secret, "Payment provider is not configured", 503);
  const res = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(payment)}`, {
    headers: { Authorization: `Basic ${Buffer.from(`${key}:${secret}`).toString("base64")}` },
    signal: AbortSignal.timeout(12000),
  });
  assert(res.ok, "Payment verification is pending", 409);
  const data = await res.json();
  assert(
    data.status === "captured" &&
      data.order_id === expectedOrder &&
      data.currency === "INR" &&
      data.amount === amount,
    "Payment is not captured for this order",
    409,
  );
}
export function paymentEventId(provider: string, reference: string) {
  return `${provider}:${reference || randomUUID()}`;
}
