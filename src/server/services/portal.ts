import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Repository } from "@/server/repositories/contracts";
import type { Mutation } from "@/server/repositories/contracts";
import type {
  Profile,
  Service,
  Provider,
  ServiceRequest,
  DashboardData,
  Wallet,
  PaymentOrder,
  Row,
  Ticket,
  Announcement,
} from "@/types/portal";
import { appMode } from "@/server/repositories";
import { assert } from "@/server/security/errors";
import { hash } from "@/server/security/crypto";
import { mask } from "@/lib/utils";
import {
  requestSchema,
  paymentSchema,
  ticketSchema,
  replySchema,
  reasonSchema,
  serviceUpdateSchema,
} from "@/lib/validation/schemas";
import { documentProvider } from "@/server/providers/document-provider";
import { submitWithTimeout } from "@/server/providers/base-provider";
import {
  createPaymentOrder,
  confirmRazorpayCaptured,
  verifyRazorpayCheckout,
} from "@/server/providers/payment-provider";
import { storeDocument } from "./documents";

export class PortalService {
  constructor(
    public repo: Repository,
    private providerResolver = documentProvider,
  ) {}
  async audit(
    actor: Profile,
    action: string,
    target: string,
    reason: string,
    metadata: Record<string, unknown> = {},
  ) {
    return this.repo.insert("audit_logs", {
      id: randomUUID(),
      actor_id: actor.id,
      action,
      target_id: target,
      reason,
      metadata,
      created_at: new Date().toISOString(),
    });
  }
  async bootstrap(user: Profile): Promise<DashboardData> {
    const assignments =
      user.role === "admin"
        ? await this.repo.list("distributor_retailers")
        : user.role === "distributor"
          ? await this.repo.list("distributor_retailers", { distributor_id: user.id })
          : [];
    const permitted = new Set([user.id, ...assignments.map((a) => String(a.retailer_id))]);
    const scoped = async <T extends Row>(
      table: Parameters<Repository["list"]>[0],
    ): Promise<T[]> => {
      if (user.role === "admin") return this.repo.list<T>(table);
      const groups = await Promise.all(
        [...permitted].map((id) => this.repo.list<T>(table, { user_id: id })),
      );
      return groups.flat();
    };
    const [
      wallet,
      services,
      requests,
      payments,
      ledger,
      announcements,
      tickets,
      settings,
      commissions,
      notifications,
    ] = await Promise.all([
      this.repo.get<Wallet>("wallets", user.id),
      this.repo.list<Service>("services"),
      scoped<ServiceRequest>("service_requests"),
      scoped<PaymentOrder>("payment_orders"),
      scoped<Row>("wallet_ledger_entries"),
      this.repo.list<Announcement>("announcements", user.role === "admin" ? {} : { enabled: true }),
      user.role === "admin"
        ? this.repo.list<Ticket>("support_tickets")
        : this.repo.list<Ticket>("support_tickets", { user_id: user.id }),
      this.repo.get("application_settings", "portal"),
      user.role === "admin"
        ? this.repo.list("commissions")
        : user.role === "distributor"
          ? this.repo.list("commissions", { distributor_id: user.id })
          : Promise.resolve([]),
      this.repo.list("notifications", { user_id: user.id }),
    ]);
    assert(wallet, "Wallet not configured", 503);
    const users =
      user.role === "admin"
        ? await this.repo.list<Profile>("profiles")
        : user.role === "distributor"
          ? (
              await Promise.all([...permitted].map((id) => this.repo.get<Profile>("profiles", id)))
            ).filter((p): p is Profile => Boolean(p))
          : [];
    const messages = (
      await Promise.all(tickets.map((t) => this.repo.list("support_messages", { ticket_id: t.id })))
    ).flat();
    const allLedger = user.role === "admin" ? await this.repo.list("wallet_ledger_entries") : [];
    const allWallets =
      user.role === "admin"
        ? await this.repo.list<Wallet>("wallets")
        : (
            await Promise.all([...permitted].map((id) => this.repo.get<Wallet>("wallets", id)))
          ).filter((w): w is Wallet => Boolean(w));
    const accountKind = (entry: Row) =>
      String(entry.account_kind || String(entry.account_id).split(":").pop());
    const walletMismatches =
      user.role === "admin"
        ? allWallets.filter((w) =>
            ["available", "reserved"].some(
              (kind) =>
                allLedger
                  .filter((e) => e.user_id === w.user_id && accountKind(e) === kind)
                  .reduce((s, e) => s + Number(e.amount), 0) !== Number(w[kind]),
            ),
          ).length
        : 0;
    const paymentMismatches =
      user.role === "admin"
        ? payments.filter((p) => {
            const credit = allLedger
              .filter(
                (e) =>
                  e.reference === p.id && e.kind === "payment_credit" && e.user_id === p.user_id,
              )
              .reduce((s, e) => s + Number(e.amount), 0);
            return credit !== (p.status === "paid" ? p.amount : 0);
          }).length
        : 0;
    const journals = new Map<string, number>();
    for (const entry of allLedger)
      journals.set(
        String(entry.journal_id),
        (journals.get(String(entry.journal_id)) || 0) + Number(entry.amount),
      );
    const unbalancedJournals = [...journals.values()].filter((amount) => amount !== 0).length;
    const staleRequests = requests.filter(
      (r) =>
        ["processing", "pending", "manual_review"].includes(r.status) &&
        Date.now() - new Date(r.updated_at).getTime() > 15 * 60000,
    ).length;
    return {
      profile: user,
      mode: appMode(),
      wallet,
      wallets: allWallets,
      services: services.sort((a, b) => a.sort_order - b.sort_order),
      requests: requests.sort((a, b) => b.created_at.localeCompare(a.created_at)),
      payments: payments.sort((a, b) => b.created_at.localeCompare(a.created_at)),
      ledger: ledger.sort((a, b) => b.created_at.localeCompare(a.created_at)),
      announcements,
      tickets: tickets.sort((a, b) => b.created_at.localeCompare(a.created_at)),
      messages,
      settings: settings || {},
      users,
      assignments,
      providers: user.role === "admin" ? await this.repo.list<Provider>("api_providers") : [],
      commissions,
      notifications,
      audits:
        user.role === "admin"
          ? (await this.repo.list("audit_logs")).sort((a, b) =>
              b.created_at.localeCompare(a.created_at),
            )
          : [],
      reconciliation: {
        balanced: unbalancedJournals === 0 && walletMismatches === 0 && paymentMismatches === 0,
        walletMismatches,
        paymentMismatches,
        unbalancedJournals,
        staleRequests,
        ledgerTotal: allLedger.reduce((s, r) => s + Number(r.amount), 0),
        walletLiability: allWallets.reduce((s, w) => s + w.available + w.reserved, 0),
        paymentTotal: payments.filter((p) => p.status === "paid").reduce((s, p) => s + p.amount, 0),
      },
    };
  }
  async submit(user: Profile, input: unknown, key: string) {
    const value = requestSchema.parse(input);
    const service = await this.repo.get<Service>("services", value.service_id);
    assert(
      service && service.enabled && !service.maintenance,
      "Service temporarily unavailable.",
      503,
    );
    const settings = await this.repo.get("application_settings", "portal");
    assert(
      !settings?.maintenance_mode,
      "The portal is under maintenance. Please try again later.",
      503,
    );
    const provider = service.provider_id
      ? await this.repo.get<Provider>("api_providers", service.provider_id)
      : null;
    assert(
      provider?.enabled && provider.status === "operational",
      "Service temporarily unavailable.",
      503,
    );
    const adapter = this.providerResolver(provider);
    const shape: Record<string, z.ZodType> = {};
    for (const field of service.input_schema) {
      let validator = z
        .string()
        .trim()
        .min(field.required ? 1 : 0, `${field.label} is required`)
        .max(120);
      if (field.pattern)
        validator = validator.regex(
          new RegExp(field.pattern),
          `Enter a valid ${field.label.toLowerCase()}`,
        );
      if (field.options)
        validator = validator.refine(
          (v) => field.options!.includes(v),
          `Select a valid ${field.label.toLowerCase()}`,
        );
      shape[field.name] = field.required ? validator : validator.optional();
    }
    const fields = z.strictObject(shape).parse(value.fields) as Record<string, string>;
    assert(value.server === "main", "Backup server is not configured for this provider", 503);
    const requestId = randomUUID();
    const providerInput = {
      requestId,
      serviceCode: service.code,
      fields,
      scenario: value.scenario,
    };
    adapter.validateRequest(providerInput);
    const payloadHash = hash(
      JSON.stringify({
        service: service.id,
        fields: Object.fromEntries(Object.entries(fields).sort()),
        scenario: value.scenario,
      }),
    );
    const previous = (
      await this.repo.list<ServiceRequest>("service_requests", {
        user_id: user.id,
        idempotency_key: key,
      })
    )[0];
    if (previous) {
      assert(
        previous.payload_hash === payloadHash,
        "Idempotency key already used for another request",
        409,
      );
      return previous;
    }
    const consentId = randomUUID();
    await this.repo.insert("customer_authorizations", {
      id: consentId,
      user_id: user.id,
      service_id: service.id,
      consent_text: "Customer authorizes this service request and confirms ownership verification.",
      verification_method: "synthetic-demo-confirmation",
      consent_version: "1.0",
      created_at: new Date().toISOString(),
    });
    const request = (await this.repo.finance("reserve", {
      actor: user.id,
      service_id: service.id,
      request_id: requestId,
      consent_id: consentId,
      masked_reference: mask(fields.reference),
      key,
      payload_hash: payloadHash,
      demo: true,
    })) as ServiceRequest;
    if (request.replay) return request;
    let result;
    try {
      result = adapter.normalizeResponse(
        await submitWithTimeout(
          adapter,
          { ...providerInput, requestId: request.id },
          provider.timeout_ms,
        ),
      );
    } catch {
      result = {
        status: "manual_review",
        reference: "",
        error: "Provider result is not confirmed",
      } as const;
    }
    if (result.status === "success") {
      try {
        await storeDocument(
          this.repo,
          request,
          await adapter.getDocument(request.id, service.name),
        );
      } catch {
        return this.repo.finance("settle", {
          actor: user.id,
          request_id: request.id,
          status: "manual_review",
          provider_reference: result.reference,
        });
      }
    }
    return this.repo.finance("settle", {
      actor: user.id,
      request_id: request.id,
      status: result.status,
      provider_reference: result.reference,
    });
  }
  async payment(user: Profile, input: unknown, key: string) {
    const value = paymentSchema.parse(input);
    const settings = await this.repo.get("application_settings", "portal");
    assert(
      value.amount >= Number(settings?.minimum_recharge || 10000),
      "Recharge is below the portal minimum",
    );
    assert(
      appMode() === "demo" || value.provider !== "mock",
      "Mock payments are available only in local demo mode",
      403,
    );
    assert(
      value.provider === (process.env.PAYMENT_PROVIDER || "mock"),
      "This payment provider is not enabled",
      503,
    );
    const existing = (
      await this.repo.list<PaymentOrder>("payment_orders", {
        user_id: user.id,
        idempotency_key: key,
      })
    )[0];
    if (existing) {
      assert(
        existing.amount === value.amount && existing.provider === value.provider,
        "Idempotency conflict",
        409,
      );
      return { order: existing, checkout: { mode: "existing" } };
    }
    const id = randomUUID();
    const provider = await createPaymentOrder(value.provider, value.amount, id, user.id);
    const order = await this.repo.insert<PaymentOrder>("payment_orders", {
      id,
      user_id: user.id,
      amount: value.amount,
      status: "created",
      provider: value.provider,
      provider_order_id: provider.provider_order_id,
      idempotency_key: key,
      created_at: new Date().toISOString(),
    });
    return { order, checkout: provider.checkout };
  }
  async verifyPayment(user: Profile, input: Record<string, unknown>) {
    const id = z.uuid().parse(input.order_id);
    const order = await this.repo.get<PaymentOrder>("payment_orders", id);
    assert(order && order.user_id === user.id, "Payment order not found", 404);
    if (order.status === "paid") return order;
    if (order.provider === "mock") {
      assert(appMode() === "demo" && input.confirm === true, "Sandbox confirmation required", 403);
    } else if (order.provider === "razorpay") {
      const payment = z
        .string()
        .regex(/^pay_[a-zA-Z0-9]+$/)
        .parse(input.payment_id);
      const signed = z.string().parse(input.signature);
      const secret = process.env.RAZORPAY_KEY_SECRET;
      assert(
        secret && verifyRazorpayCheckout(order.provider_order_id, payment, signed, secret),
        "Payment signature is invalid",
        403,
      );
      await confirmRazorpayCaptured(payment, order.provider_order_id, order.amount);
    } else {
      assert(false, "Cashfree payment will be confirmed by a verified webhook", 409);
    }
    return this.repo.finance("credit_payment", {
      actor: user.id,
      order_id: order.id,
      verified: true,
      event_id: `${order.provider}:${order.id}`,
      payment_reference: String(input.payment_id || `DEMO-${order.id}`),
    });
  }
  async ticket(user: Profile, input: unknown) {
    const value = ticketSchema.parse(input);
    if (value.transaction_id) {
      const r = await this.repo.get("service_requests", value.transaction_id);
      assert(r && r.user_id === user.id, "Transaction not found", 404);
    }
    return this.repo.insert("support_tickets", {
      ...value,
      transaction_id: value.transaction_id || null,
      id: randomUUID(),
      user_id: user.id,
      status: "open",
      created_at: new Date().toISOString(),
    });
  }
  async reply(user: Profile, input: unknown) {
    const value = replySchema.parse(input);
    const ticket = await this.repo.get<Ticket>("support_tickets", value.ticket_id);
    assert(
      ticket && (user.role === "admin" || ticket.user_id === user.id),
      "Ticket not found",
      404,
    );
    assert(
      !value.status || user.role === "admin",
      "Only administrators can update ticket status",
      403,
    );
    const message = await this.repo.insert("support_messages", {
      id: randomUUID(),
      ticket_id: ticket.id,
      user_id: user.id,
      body: value.body,
      created_at: new Date().toISOString(),
    });
    if (value.status)
      await this.repo.update("support_tickets", ticket.id, { status: value.status });
    await this.repo.insert("notifications", {
      id: randomUUID(),
      user_id: ticket.user_id,
      title: `Ticket updated: ${ticket.subject}`,
      body: "A new reply has been added to your support ticket.",
      read: false,
      created_at: new Date().toISOString(),
    });
    return message;
  }
  async admin(user: Profile, action: string, input: Record<string, unknown>) {
    assert(user.role === "admin", "Administrator access required", 403);
    const reason = reasonSchema.parse(input.reason);
    const id = z
      .string()
      .min(1)
      .max(100)
      .parse(input.id || "portal");
    if (action === "user") {
      const target = await this.repo.get<Profile>("profiles", id);
      assert(target, "User not found", 404);
      assert(target.id !== user.id, "Use another administrator to change your own access", 409);
      const status = z.enum(["active", "pending", "suspended"]).parse(input.status);
      const role = z.enum(["retailer", "distributor", "admin"]).parse(input.role);
      // No auth metadata is trusted for authorization: role is checked in profiles on every request.
      const roles = await this.repo.list("user_roles", { user_id: id });
      return this.repo.manage(user.id, "user.update", id, reason, [
        ...roles.map((r) => ({ table: "user_roles", operation: "remove", id: r.id }) as Mutation),
        {
          table: "user_roles",
          operation: "insert",
          row: { id: randomUUID(), user_id: id, role, created_at: new Date().toISOString() },
        },
        { table: "profiles", operation: "update", id, patch: { status, role } },
      ]);
    }
    if (action === "service") {
      const value = serviceUpdateSchema.parse(input);
      const previous = await this.repo.get<Service>("services", id);
      assert(previous, "Service not found", 404);
      const providerId =
        input.provider_id === undefined
          ? previous.provider_id
          : z.uuid().nullable().parse(input.provider_id);
      if (providerId)
        assert(await this.repo.get("api_providers", providerId), "Provider not found", 404);
      return this.repo.manage(user.id, "service.update", id, reason, [
        {
          table: "service_pricing",
          operation: "insert",
          row: {
            id: randomUUID(),
            service_id: id,
            retailer_price: value.price,
            distributor_price: value.distributor_price,
            provider_cost: value.provider_cost,
            created_at: new Date().toISOString(),
          },
        },
        {
          table: "services",
          operation: "update",
          id,
          patch: { ...value, provider_id: providerId },
        },
      ]);
    }
    if (action === "service-create") {
      const pricing = serviceUpdateSchema.parse({
        ...input,
        enabled: false,
        maintenance: false,
        sort_order: 99,
      });
      const extra = z
        .object({
          code: z.string().regex(/^[a-z0-9-]{3,40}$/),
          category: z.enum(["Documents", "Utilities", "Recharge"]),
          icon: z.enum([
            "car",
            "id",
            "licence",
            "farmer",
            "voter",
            "fingerprint",
            "credit",
            "ration",
            "electricity",
            "mobile",
            "dth",
          ]),
          reference_label: z.string().trim().min(3).max(80),
        })
        .parse(input);
      const serviceId = randomUUID();
      const { reference_label, ...details } = extra;
      return this.repo.manage(user.id, "service.create", serviceId, reason, [
        {
          table: "services",
          operation: "insert",
          row: {
            ...pricing,
            ...details,
            id: serviceId,
            provider_id: null,
            input_schema: [
              {
                name: "reference",
                label: reference_label,
                placeholder: "DEMO-REF-0001",
                required: true,
              },
            ],
            requires_consent: true,
            requires_verification: true,
            created_at: new Date().toISOString(),
          },
        },
      ]);
    }
    if (action === "provider") {
      const provider = await this.repo.get<Provider>("api_providers", id);
      assert(provider, "Provider not found", 404);
      const enabled = z.boolean().parse(input.enabled);
      assert(
        !enabled || provider.code === "mock",
        "Live providers require a reviewed adapter and approved documentation",
        409,
      );
      const value = {
        enabled,
        priority: z.number().int().min(1).max(100).parse(input.priority),
        timeout_ms: z.number().int().min(1000).max(60000).parse(input.timeout_ms),
        status: enabled ? "operational" : "disabled",
      };
      return this.repo.manage(user.id, "provider.update", id, reason, [
        { table: "api_providers", operation: "update", id, patch: value },
      ]);
    }
    if (action === "provider-create") {
      const value = z
        .object({
          name: z.string().trim().min(3).max(100),
          code: z.string().regex(/^[a-z0-9-]{3,40}$/),
          credential_reference: z.string().regex(/^[A-Z_][A-Z0-9_]{2,80}$/),
        })
        .parse(input);
      assert(
        value.code !== "mock" &&
          !(await this.repo.list("api_providers", { code: value.code })).length,
        "Provider code is already registered",
        409,
      );
      const provider = {
        ...value,
        id: randomUUID(),
        enabled: false,
        mode: "live",
        priority: 10,
        timeout_ms: 15000,
        status: "disabled",
        created_at: new Date().toISOString(),
      };
      return this.repo.manage(user.id, "provider.create", provider.id, reason, [
        { table: "api_providers", operation: "insert", row: provider },
      ]);
    }
    if (action === "announcement") {
      const value = z
        .object({
          title: z.string().trim().min(3).max(150),
          body: z.string().trim().min(5).max(2000),
          enabled: z.boolean(),
          tone: z.enum(["info", "warning", "success"]),
        })
        .parse(input);
      const target = id === "new" ? randomUUID() : id;
      return this.repo.manage(user.id, "announcement.save", target, reason, [
        id === "new"
          ? {
              table: "announcements",
              operation: "insert",
              row: { ...value, id: target, created_at: new Date().toISOString() },
            }
          : { table: "announcements", operation: "update", id, patch: value },
      ]);
    }
    if (action === "assignment") {
      const distributor = await this.repo.get<Profile>(
        "profiles",
        z.uuid().parse(input.distributor_id),
      );
      const retailer = await this.repo.get<Profile>("profiles", z.uuid().parse(input.retailer_id));
      assert(
        distributor?.role === "distributor" && retailer?.role === "retailer",
        "Select a distributor and retailer",
      );
      const previous = await this.repo.list("distributor_retailers", { retailer_id: retailer.id });
      return this.repo.manage(user.id, "retailer.assign", retailer.id, reason, [
        ...previous.map(
          (row) =>
            ({ table: "distributor_retailers", operation: "remove", id: row.id }) as Mutation,
        ),
        {
          table: "distributor_retailers",
          operation: "insert",
          row: {
            id: randomUUID(),
            distributor_id: distributor.id,
            retailer_id: retailer.id,
            created_at: new Date().toISOString(),
          },
        },
      ]);
    }
    if (action === "settings") {
      const image = z
        .union([
          z.literal(""),
          z
            .string()
            .max(280000)
            .regex(/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/),
        ])
        .optional();
      const value = z
        .object({
          portal_name: z.string().min(2).max(60),
          support_email: z.email(),
          support_mobile: z.string().max(20),
          whatsapp_url: z.union([z.literal(""), z.url().regex(/^https:\/\/wa\.me\/[0-9]+$/)]),
          minimum_recharge: z.number().int().min(100).max(100000),
          maintenance_mode: z.boolean(),
          registration_enabled: z.boolean(),
          announcement_banner: z.string().max(500),
          primary_color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
          document_retention_hours: z.number().int().min(1).max(168),
          privacy_policy: z.string().max(20000).optional(),
          terms: z.string().max(20000).optional(),
          refund_policy: z.string().max(20000).optional(),
          logo_data: image,
          favicon_data: image,
        })
        .parse(input);
      for (const asset of [value.logo_data, value.favicon_data])
        if (asset) {
          const bytes = Buffer.from(asset.split(",")[1], "base64");
          assert(
            bytes.length <= 200000 &&
              ((asset.startsWith("data:image/png") &&
                bytes.subarray(0, 8).toString("hex") === "89504e470d0a1a0a") ||
                (asset.startsWith("data:image/jpeg") &&
                  bytes[0] === 255 &&
                  bytes[1] === 216 &&
                  bytes[2] === 255)),
            "Use a valid PNG or JPEG under 200 KB",
          );
        }
      return this.repo.manage(user.id, "settings.update", "portal", reason, [
        { table: "application_settings", operation: "update", id: "portal", patch: value },
      ]);
    }
    if (action === "refund")
      return this.repo.finance("refund", { actor: user.id, request_id: id, reason });
    if (action === "resolve") {
      const request = await this.repo.get<ServiceRequest>("service_requests", id);
      assert(
        request?.demo && ["pending", "manual_review", "processing"].includes(request.status),
        "Only unresolved synthetic demo requests can be resolved here",
        409,
      );
      const status = z.enum(["success", "failed"]).parse(input.status);
      if (status === "success") {
        const adapter = documentProvider(
          (await this.repo.list<Provider>("api_providers", { code: "mock" }))[0],
        );
        await storeDocument(
          this.repo,
          request,
          await adapter.getDocument(request.id, request.service_name),
        );
      }
      return this.repo.finance("settle", { actor: user.id, request_id: id, status, reason });
    }
    assert(false, "Unknown management action");
  }
}
