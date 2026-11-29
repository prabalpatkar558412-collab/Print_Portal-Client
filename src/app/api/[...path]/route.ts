import { NextRequest } from "next/server";
import { z } from "zod";
import { randomUUID } from "node:crypto";
import { endpoint, json, csrf, body, idempotency, throttle } from "@/server/security/http";
import {
  authorize,
  currentProfile,
  login,
  logout,
  register,
  changeDemoPassword,
} from "@/server/security/auth";
import { assert } from "@/server/security/errors";
import { repository, appMode } from "@/server/repositories";
import { PortalService } from "@/server/services/portal";
import { authClient, serviceClient } from "@/lib/supabase/server";
import { passwordSchema, reasonSchema } from "@/lib/validation/schemas";
import {
  authorizeDocument,
  downloadToken,
  verifyDownloadToken,
  purgeExpiredDocuments,
} from "@/server/services/documents";
import type { PaymentOrder } from "@/types/portal";
import {
  verifyRazorpayWebhook,
  verifyCashfreeWebhook,
  confirmRazorpayCaptured,
  normalizeCashfreeSuccess,
} from "@/server/providers/payment-provider";
import { hash, safeEqual } from "@/server/security/crypto";
import { shortId } from "@/lib/utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ path: string[] }> };

export async function GET(request: NextRequest, context: Context) {
  return endpoint(async () => {
    const path = (await context.params).path.join("/");
    if (path === "health") return json({ status: "ok", mode: appMode() });
    const repo = repository();
    if (path === "cron/retention") {
      const token = request.headers.get("authorization") || "";
      assert(
        process.env.CRON_SECRET && safeEqual(token, `Bearer ${process.env.CRON_SECRET}`),
        "Unauthorized",
        401,
      );
      return json({ deleted: await purgeExpiredDocuments(repo) });
    }
    const user = await authorize();
    const service = new PortalService(repo);
    if (path === "bootstrap") return json(await service.bootstrap(user));
    if (path === "documents/link") {
      const document = await authorizeDocument(
        repo,
        user,
        z.uuid().parse(request.nextUrl.searchParams.get("request_id")),
      );
      const signed = downloadToken(document.id, user.id);
      return json({
        url: `/api/documents/download?id=${document.id}&expires=${signed.expires}&token=${signed.token}`,
        expires_at: new Date(signed.expires).toISOString(),
      });
    }
    if (path === "documents/download") {
      const id = z.uuid().parse(request.nextUrl.searchParams.get("id"));
      const expires = Number(request.nextUrl.searchParams.get("expires"));
      const token = request.nextUrl.searchParams.get("token") || "";
      assert(
        verifyDownloadToken(id, user.id, expires, token),
        "Download link is invalid or expired",
        410,
      );
      const file = await repo.get("document_files", id);
      assert(file, "Document not found", 404);
      await authorizeDocument(repo, user, String(file.request_id));
      if (appMode() === "supabase") {
        const { data, error } = await serviceClient()
          .storage.from("documents")
          .createSignedUrl(String(file.storage_path), 30, { download: `AS-TECH-DEMO-${id}.pdf` });
        assert(!error && data, "Download could not be prepared", 503);
        return Response.redirect(data.signedUrl, 302);
      }
      const bytes = Buffer.from(String(file.content_base64), "base64");
      return new Response(bytes, {
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `attachment; filename="AS-TECH-DEMO-${id}.pdf"`,
          "Cache-Control": "private, no-store",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }
    if (path === "support/attachment") {
      const file = await repo.get(
        "document_files",
        z.uuid().parse(request.nextUrl.searchParams.get("id")),
      );
      assert(file?.ticket_id && !file.deleted_at, "Attachment not found", 404);
      const ticket = await repo.get("support_tickets", String(file.ticket_id));
      assert(
        ticket && (ticket.user_id === user.id || user.role === "admin"),
        "Attachment not found",
        404,
      );
      assert(new Date(String(file.expires_at)).getTime() > Date.now(), "Attachment expired", 410);
      if (appMode() === "supabase") {
        const { data, error } = await serviceClient()
          .storage.from("documents")
          .createSignedUrl(String(file.storage_path), 30, { download: true });
        assert(!error && data, "Download unavailable", 503);
        return Response.redirect(data.signedUrl, 302);
      }
      return new Response(Buffer.from(String(file.content_base64), "base64"), {
        headers: {
          "Content-Type": String(file.mime_type),
          "Content-Disposition": 'attachment; filename="support-attachment"',
          "Cache-Control": "no-store",
        },
      });
    }
    if (path === "transactions/export") {
      const data = await service.bootstrap(user);
      let rows = data.requests;
      const status = request.nextUrl.searchParams.get("status");
      const serviceId = request.nextUrl.searchParams.get("service");
      const from = request.nextUrl.searchParams.get("from");
      const to = request.nextUrl.searchParams.get("to");
      const search = request.nextUrl.searchParams.get("search")?.toLowerCase();
      if (status && status !== "all") rows = rows.filter((r) => r.status === status);
      if (serviceId && serviceId !== "all") rows = rows.filter((r) => r.service_id === serviceId);
      if (from) rows = rows.filter((r) => r.created_at >= from);
      if (to) rows = rows.filter((r) => r.created_at.slice(0, 10) <= to);
      if (search)
        rows = rows.filter((r) =>
          `${r.id} ${shortId(r.id)} ${r.masked_reference} ${r.service_name}`
            .toLowerCase()
            .includes(search),
        );
      const cell = (value: unknown) =>
        `"${String(value)
          .replace(/^[=+@-]/, "'$&")
          .replaceAll('"', '""')}"`;
      const csv = [
        ["Request ID", "Service", "Masked reference", "Amount (paise)", "Status", "Created (UTC)"],
        ...rows.map((r) => [
          r.id,
          r.service_name,
          r.masked_reference,
          r.amount,
          r.status,
          r.created_at,
        ]),
      ]
        .map((row) => row.map(cell).join(","))
        .join("\r\n");
      return new Response(csv, {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": 'attachment; filename="as-technology-transactions.csv"',
          "Cache-Control": "private, no-store",
        },
      });
    }
    assert(false, "Route not found", 404);
  });
}

export async function POST(request: NextRequest, context: Context) {
  return endpoint(async () => {
    const path = (await context.params).path.join("/");
    if (path.startsWith("webhooks/")) return webhook(request, path.split("/")[1]);
    csrf(request);
    const input = await body(request);
    const ip = request.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
    if (path === "auth/login") return json(await login(input, ip));
    if (path === "auth/register") return json(await register(input, ip), 201);
    if (path === "auth/logout") {
      await logout();
      return json({ ok: true });
    }
    if (path === "auth/recover") {
      const email = z.email().parse(input.email);
      await throttle(`recover:${hash(email)}:${ip}`, 4, 900);
      if (appMode() === "supabase")
        await (
          await authClient()
        ).auth.resetPasswordForEmail(email, {
          redirectTo: `${process.env.NEXT_PUBLIC_APP_URL}/auth/callback?next=/reset-password`,
        });
      return json({
        message:
          appMode() === "demo"
            ? "Demo mode does not send email. Use the demo credentials or change your password from your profile."
            : "If the address is registered, a recovery email has been sent.",
      });
    }
    if (path === "auth/mfa-enroll" || path === "auth/mfa-verify" || path === "auth/mfa-factors") {
      const profile = await currentProfile();
      assert(
        profile?.role === "admin" && profile.status === "active",
        "Active administrator session required",
        403,
      );
      assert(appMode() === "supabase", "MFA is available with Supabase authentication", 409);
      const client = await authClient();
      if (path === "auth/mfa-factors") {
        const { data, error } = await client.auth.mfa.listFactors();
        assert(!error && data, "Could not load factors");
        return json({ factors: data.totp });
      }
      if (path === "auth/mfa-enroll") {
        const { data, error } = await client.auth.mfa.enroll({
          factorType: "totp",
          friendlyName: `AS Technology ${Date.now()}`,
        });
        assert(!error && data, "Could not enroll authenticator");
        return json(data);
      }
      const factorId = z.uuid().parse(input.factor_id);
      const code = z
        .string()
        .regex(/^\d{6}$/)
        .parse(input.code);
      const { data: challenge, error } = await client.auth.mfa.challenge({ factorId });
      assert(!error && challenge, "MFA challenge failed");
      const { error: verifyError } = await client.auth.mfa.verify({
        factorId,
        challengeId: challenge.id,
        code,
      });
      assert(!verifyError, "Authenticator code is invalid", 403);
      return json({ redirect: "/admin" });
    }
    if (path === "auth/reset") {
      assert(appMode() === "supabase", "Use profile settings to change a demo password", 409);
      const user = await currentProfile();
      assert(user, "A valid recovery session is required", 401);
      const password = passwordSchema.parse(input.password);
      const { error } = await (await authClient()).auth.updateUser({ password });
      assert(!error, "Password could not be reset");
      await logout();
      return json({ redirect: "/login" });
    }
    const user = await authorize();
    await throttle(`mutation:${user.id}`, process.env.E2E_TEST === "true" ? 1000 : 80, 60);
    const repo = repository();
    const service = new PortalService(repo);
    if (path === "requests") {
      await throttle(`requests:${user.id}`, 20, 60);
      return json(await service.submit(user, input, idempotency(request)), 201);
    }
    if (path === "payments")
      return json(await service.payment(user, input, idempotency(request)), 201);
    if (path === "payments/verify") return json(await service.verifyPayment(user, input));
    if (path === "support/tickets") return json(await service.ticket(user, input), 201);
    if (path === "support/reply") return json(await service.reply(user, input), 201);
    if (path === "support/upload") {
      const ticketId = z.uuid().parse(input.ticket_id);
      const ticket = await repo.get("support_tickets", ticketId);
      assert(
        ticket && (ticket.user_id === user.id || user.role === "admin"),
        "Ticket not found",
        404,
      );
      const base64 = z.string().max(2800000).parse(input.content);
      const mime = z.enum(["application/pdf", "image/png", "image/jpeg"]).parse(input.mime_type);
      const bytes = Buffer.from(base64, "base64");
      assert(bytes.length > 0 && bytes.length <= 2000000, "Attachment must be under 2 MB");
      assert(
        (mime === "application/pdf" && bytes.subarray(0, 5).toString() === "%PDF-") ||
          (mime === "image/png" && bytes.subarray(0, 8).toString("hex") === "89504e470d0a1a0a") ||
          (mime === "image/jpeg" && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255),
        "Attachment content does not match its type",
      );
      const id = randomUUID();
      const storagePath = `${ticket.user_id}/support/${id}`;
      if (appMode() === "supabase") {
        const { error } = await serviceClient()
          .storage.from("documents")
          .upload(storagePath, bytes, { contentType: mime });
        assert(!error, "Upload failed", 503);
      }
      const file = await repo.insert("document_files", {
        id,
        user_id: ticket.user_id,
        request_id: null,
        ticket_id: ticketId,
        storage_path: storagePath,
        mime_type: mime,
        content_hash: hash(base64),
        expires_at: new Date(Date.now() + 86400000).toISOString(),
        deleted_at: null,
        ...(appMode() === "demo" ? { content_base64: base64 } : {}),
        created_at: new Date().toISOString(),
      });
      await repo.insert("support_messages", {
        id: randomUUID(),
        ticket_id: ticketId,
        user_id: user.id,
        body: "Attachment uploaded (expires after 24 hours)",
        attachment_id: file.id,
        created_at: new Date().toISOString(),
      });
      return json({ id: file.id }, 201);
    }
    if (path === "profile") {
      const value = z
        .object({
          full_name: z.string().trim().min(2).max(100),
          shop_name: z.string().min(2).max(150),
          mobile: z.string().regex(/^(?:[6-9]\d{9}|0000000000)$/),
          state: z.string().min(2).max(60),
          district: z.string().min(2).max(60),
          pin_code: z.string().regex(/^[1-9]\d{5}$/),
        })
        .parse(input);
      return json(await repo.update("profiles", user.id, value));
    }
    if (path === "profile/password") {
      const password = passwordSchema.parse(input.password);
      const current = z.string().min(1).parse(input.current_password);
      if (appMode() === "demo") await changeDemoPassword(user.id, current, password);
      else {
        const client = await authClient();
        const { error: loginError } = await client.auth.signInWithPassword({
          email: user.email,
          password: current,
        });
        assert(!loginError, "Current password is incorrect", 403);
        const { error } = await client.auth.updateUser({ password });
        assert(!error, "Password could not be updated");
        await client.auth.signOut({ scope: "global" });
      }
      return json({ redirect: "/login", message: "Password updated. Sign in again." });
    }
    if (path === "notifications/read") {
      for (const n of await repo.list("notifications", { user_id: user.id }))
        await repo.update("notifications", n.id, { read: true });
      return json({ ok: true });
    }
    if (path === "wallet/adjust" || path === "wallet/allocate") {
      const operation = path.endsWith("allocate") ? "allocate" : "adjust";
      await authorize(operation === "allocate" ? ["distributor"] : ["admin"]);
      const userId = z.uuid().parse(input.user_id);
      const amount = z
        .number()
        .int()
        .refine((v) => v !== 0 && Math.abs(v) <= 10000000)
        .parse(input.amount);
      const reason = reasonSchema.parse(input.reason);
      return json(
        await repo.finance(operation, {
          actor: user.id,
          user_id: userId,
          amount,
          reason,
          key: idempotency(request),
          payload_hash: hash(JSON.stringify({ userId, amount, reason })),
        }),
      );
    }
    if (path === "distributor/invite") {
      await authorize(["distributor"]);
      const name = z.string().min(2).max(100).parse(input.name);
      const token = randomUUID();
      await repo.insert("application_settings", {
        id: token,
        type: "retailer_invitation",
        distributor_id: user.id,
        name,
        expires_at: new Date(Date.now() + 7 * 86400000).toISOString(),
        created_at: new Date().toISOString(),
      });
      await service.audit(user, "retailer.invite", token, "Retailer invitation link created");
      return json({ url: `${request.nextUrl.origin}/register?invite=${token}` });
    }
    if (path.startsWith("admin/")) {
      await authorize(["admin"]);
      return json(await service.admin(user, path.split("/")[1], input));
    }
    assert(false, "Route not found", 404);
  });
}

async function webhook(request: NextRequest, provider: string) {
  assert(provider === "razorpay" || provider === "cashfree", "Webhook provider not found", 404);
  const raw = await request.text();
  assert(raw.length < 1000000, "Payload too large", 413);
  if (provider === "razorpay") {
    const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
    assert(
      secret &&
        verifyRazorpayWebhook(raw, request.headers.get("x-razorpay-signature") || "", secret),
      "Invalid webhook signature",
      403,
    );
  } else {
    const secret = process.env.CASHFREE_SECRET_KEY;
    assert(
      secret &&
        verifyCashfreeWebhook(
          raw,
          request.headers.get("x-webhook-timestamp") || "",
          request.headers.get("x-webhook-signature") || "",
          secret,
        ),
      "Invalid webhook signature",
      403,
    );
  }
  let data: Record<string, unknown>;
  try {
    data = JSON.parse(raw);
  } catch {
    assert(false, "Invalid JSON");
  }
  const repo = repository();
  let providerOrder = "";
  let paymentRef = "";
  let amount = 0;
  if (provider === "razorpay") {
    if (data.event !== "payment.captured") return json({ received: true, ignored: true });
    const payload = data.payload as {
      payment?: {
        entity?: { id: string; order_id: string; amount: number; currency: string; status: string };
      };
    };
    const entity = payload?.payment?.entity;
    assert(entity?.currency === "INR" && entity.status === "captured", "Invalid payment entity");
    providerOrder = entity.order_id;
    paymentRef = entity.id;
    amount = entity.amount;
  } else {
    if (data.type !== "PAYMENT_SUCCESS_WEBHOOK") return json({ received: true, ignored: true });
    const payment = normalizeCashfreeSuccess(data);
    providerOrder = payment.orderId;
    paymentRef = payment.paymentId;
    amount = payment.amount;
  }
  const order = (
    await repo.list<PaymentOrder>("payment_orders", { provider_order_id: providerOrder, provider })
  )[0];
  assert(order && order.amount === amount, "Payment order or amount mismatch", 409);
  if (provider === "razorpay") await confirmRazorpayCaptured(paymentRef, providerOrder, amount);
  const eventId = hash(`${provider}:${paymentRef}`);
  if (await repo.get("webhook_events", eventId)) return json({ received: true, duplicate: true });
  await repo.finance("credit_payment", {
    actor: order.user_id,
    order_id: order.id,
    verified: true,
    event_id: `${provider}:${paymentRef}`,
    payment_reference: paymentRef,
  });
  try {
    await repo.insert("webhook_events", {
      id: eventId,
      provider,
      reference: paymentRef,
      order_id: order.id,
      payload_hash: hash(raw),
      created_at: new Date().toISOString(),
    });
  } catch {
    /* Payment credit is already protected by the locked order. */
  }
  return json({ received: true });
}
