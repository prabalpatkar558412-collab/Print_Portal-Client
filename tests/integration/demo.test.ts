import { beforeEach, afterEach, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { DemoRepository } from "@/server/repositories/demo";
import { PortalService } from "@/server/services/portal";
import { authorizeDocument, purgeExpiredDocuments } from "@/server/services/documents";
import { demoIds } from "@/config/catalog";
import type { Profile, Service, ServiceRequest, Wallet } from "@/types/portal";
import { MockProvider } from "@/server/providers/mock-provider";
describe("persistent demo domain and atomic ledger", () => {
  let repo: DemoRepository;
  let service: PortalService;
  let retailer: Profile;
  let admin: Profile;
  let distributor: Profile;
  let rc: Service;
  beforeEach(async () => {
    process.env.APP_MODE = "demo";
    process.env.PAYMENT_PROVIDER = "mock";
    repo = new DemoRepository(":memory:");
    service = new PortalService(repo);
    retailer = (await repo.get<Profile>("profiles", demoIds.retailer))!;
    admin = (await repo.get<Profile>("profiles", demoIds.admin))!;
    distributor = (await repo.get<Profile>("profiles", demoIds.distributor))!;
    rc = (await repo.list<Service>("services", { code: "rc-pdf" }))[0];
  });
  afterEach(() => repo.db.close());
  const payload = (id: string, scenario = "success") => ({
    service_id: id,
    fields: { reference: "DEMO0001" },
    consent: true,
    verification: true,
    scenario,
  });
  async function wallet() {
    return (await repo.get<Wallet>("wallets", retailer.id))!;
  }
  function assertBalanced() {
    const entries = repo.all("wallet_ledger_entries");
    expect(entries.reduce((s, e) => s + Number(e.amount), 0)).toBe(0);
    const journals = new Set(entries.map((e) => e.journal_id));
    for (const journal of journals)
      expect(
        entries.filter((e) => e.journal_id === journal).reduce((s, e) => s + Number(e.amount), 0),
      ).toBe(0);
  }
  it("fulfills requests with a marked private PDF and debit", async () => {
    const before = await wallet();
    const result = (await service.submit(retailer, payload(rc.id), randomUUID())) as ServiceRequest;
    expect(result.status).toBe("success");
    expect((await wallet()).available).toBe(before.available - rc.price);
    expect((await wallet()).reserved).toBe(0);
    const file = await authorizeDocument(repo, retailer, result.id);
    expect(Buffer.from(String(file.content_base64), "base64").subarray(0, 5).toString()).toBe(
      "%PDF-",
    );
    assertBalanced();
  });
  it("releases reserved amounts on confirmed failure", async () => {
    const before = await wallet();
    const result = await service.submit(retailer, payload(rc.id, "failed"), randomUUID());
    expect(result.status).toBe("failed");
    expect((await wallet()).available).toBe(before.available);
    expect((await wallet()).reserved).toBe(0);
    assertBalanced();
  });
  it("keeps ambiguous outcomes reserved", async () => {
    const before = await wallet();
    const result = await service.submit(retailer, payload(rc.id, "pending"), randomUUID());
    expect(result.status).toBe("pending");
    expect((await wallet()).available).toBe(before.available - rc.price);
    expect((await wallet()).reserved).toBe(rc.price);
    assertBalanced();
  });
  it("keeps provider timeouts in manual review without resubmission", async () => {
    await repo.update("api_providers", demoIds.provider, { timeout_ms: 10 });
    const mock = new MockProvider();
    let calls = 0;
    mock.submitRequest = async () => {
      calls++;
      return new Promise(() => {});
    };
    const before = await wallet();
    const pendingService = new PortalService(repo, () => mock);
    const request = await pendingService.submit(retailer, payload(rc.id), randomUUID());
    expect(request.status).toBe("manual_review");
    expect(calls).toBe(1);
    expect((await wallet()).available).toBe(before.available - rc.price);
    expect((await wallet()).reserved).toBe(rc.price);
    assertBalanced();
  });
  it("deduplicates simultaneous requests", async () => {
    const key = randomUUID();
    const before = await wallet();
    const results = await Promise.all(
      Array.from({ length: 8 }, () => service.submit(retailer, payload(rc.id), key)),
    );
    expect(new Set(results.map((r) => r.id)).size).toBe(1);
    expect((await wallet()).available).toBe(before.available - rc.price);
    assertBalanced();
  });
  it("rejects changed payloads with reused keys", async () => {
    const key = randomUUID();
    await service.submit(retailer, payload(rc.id), key);
    await expect(service.submit(retailer, payload(rc.id, "failed"), key)).rejects.toThrow(
      "Idempotency",
    );
  });
  it("cannot overspend under concurrent requests", async () => {
    await repo.update("wallets", retailer.id, { available: rc.price, reserved: 0 });
    const results = await Promise.allSettled(
      Array.from({ length: 6 }, () =>
        service.submit(retailer, payload(rc.id, "pending"), randomUUID()),
      ),
    );
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect((await wallet()).available).toBe(0);
    expect((await wallet()).reserved).toBe(rc.price);
  });
  it("rejects insufficient balances", async () => {
    await repo.update("wallets", retailer.id, { available: 1 });
    await expect(service.submit(retailer, payload(rc.id), randomUUID())).rejects.toThrow(
      "Insufficient",
    );
  });
  it("credits duplicate verified events exactly once", async () => {
    const before = await wallet();
    const { order } = await service.payment(
      retailer,
      { amount: 10000, provider: "mock" },
      randomUUID(),
    );
    await Promise.all(
      Array.from({ length: 5 }, () =>
        service.verifyPayment(retailer, { order_id: order.id, confirm: true }),
      ),
    );
    expect((await wallet()).available).toBe(before.available + 10000);
    expect(await repo.list("payment_events", { order_id: order.id })).toHaveLength(1);
    assertBalanced();
  });
  it("rejects unconfirmed demo payments and foreign orders", async () => {
    const { order } = await service.payment(retailer, { amount: 10000 }, randomUUID());
    await expect(service.verifyPayment(retailer, { order_id: order.id })).rejects.toThrow(
      "confirmation",
    );
    await expect(
      service.verifyPayment(distributor, { order_id: order.id, confirm: true }),
    ).rejects.toThrow("not found");
  });
  it("refunds success exactly once and reverses commission", async () => {
    const before = await wallet();
    const request = await service.submit(retailer, payload(rc.id), randomUUID());
    await service.admin(admin, "refund", { id: request.id, reason: "Synthetic refund test" });
    await service.admin(admin, "refund", { id: request.id, reason: "Duplicate test refund" });
    expect((await wallet()).available).toBe(before.available);
    expect(await repo.list("refunds", { request_id: request.id })).toHaveLength(1);
    expect((await repo.list("commissions", { request_id: request.id }))[0].status).toBe("reversed");
    assertBalanced();
  });
  it("denies cross-account and expired document access", async () => {
    const request = await service.submit(retailer, payload(rc.id), randomUUID());
    await expect(authorizeDocument(repo, distributor, request.id)).rejects.toThrow("not found");
    const doc = await authorizeDocument(repo, retailer, request.id);
    await repo.update("document_files", doc.id, {
      expires_at: new Date(Date.now() - 1000).toISOString(),
    });
    await expect(authorizeDocument(repo, retailer, request.id)).rejects.toThrow("expired");
    expect(await purgeExpiredDocuments(repo)).toBe(1);
    expect((await repo.get("document_files", doc.id))?.content_base64).toBeNull();
  });
  it("isolates retailer and distributor bootstrap data", async () => {
    const retail = await service.bootstrap(retailer);
    expect(retail.users).toHaveLength(0);
    expect(retail.requests.every((r) => r.user_id === retailer.id)).toBe(true);
    const dist = await service.bootstrap(distributor);
    expect(dist.users.some((u) => u.id === demoIds.other)).toBe(false);
    expect(dist.wallets.some((w) => w.user_id === demoIds.other)).toBe(false);
    expect(dist.tickets.some((t) => t.user_id !== distributor.id)).toBe(false);
    expect(dist.messages).toHaveLength(0);
    expect(dist.audits).toHaveLength(0);
  });
  it("restricts credit allocations to assigned retailers", async () => {
    await expect(
      repo.finance("allocate", {
        actor: distributor.id,
        user_id: demoIds.other,
        amount: 100,
        reason: "Allocation test",
        key: randomUUID(),
      }),
    ).rejects.toThrow("not assigned");
    const before = await wallet();
    await repo.finance("allocate", {
      actor: distributor.id,
      user_id: retailer.id,
      amount: 10000,
      reason: "Allocated service credits",
      key: randomUUID(),
    });
    expect((await wallet()).available).toBe(before.available + 10000);
    assertBalanced();
  });
  it("authorizes admin approval, service CRUD and provider configuration", async () => {
    await expect(
      service.admin(retailer, "user", { id: distributor.id, reason: "Unauthorized" }),
    ).rejects.toThrow("Administrator");
    await service.admin(admin, "user", {
      id: demoIds.other,
      status: "suspended",
      role: "retailer",
      reason: "Demo suspension test",
    });
    expect((await repo.get("profiles", demoIds.other))?.status).toBe("suspended");
    await service.admin(admin, "service", {
      ...rc,
      price: 3500,
      id: rc.id,
      reason: "Pricing adjustment test",
    });
    expect((await repo.get("services", rc.id))?.price).toBe(3500);
    await service.admin(admin, "provider-create", {
      name: "Approved provider",
      code: "approved-test",
      credential_reference: "PROVIDER_TEST_KEY",
      reason: "Register future adapter",
    });
    expect((await repo.list("api_providers", { code: "approved-test" }))[0].enabled).toBe(false);
    expect((await repo.list("audit_logs")).length).toBeGreaterThanOrEqual(3);
  });
  it("stores tickets, restricts replies and records conversation", async () => {
    const ticket = await service.ticket(retailer, {
      subject: "A synthetic test",
      category: "General",
      description: "This is a test support request.",
    });
    await expect(
      service.reply(distributor, { ticket_id: ticket.id, body: "Unauthorized reply" }),
    ).rejects.toThrow("not found");
    await service.reply(admin, { ticket_id: ticket.id, body: "Test response", status: "resolved" });
    expect((await repo.get("support_tickets", ticket.id))?.status).toBe("resolved");
    expect(await repo.list("support_messages", { ticket_id: ticket.id })).toHaveLength(1);
  });
  it("refuses real identifiers in the mock provider", async () => {
    await expect(
      service.submit(
        retailer,
        { ...payload(rc.id), fields: { reference: "TN01AB1234" } },
        randomUUID(),
      ),
    ).rejects.toThrow("synthetic reference");
  });
  it("never permits ledger mutations", async () => {
    const entry = (await repo.list("wallet_ledger_entries"))[0];
    await expect(repo.update("wallet_ledger_entries", entry.id, { amount: 0 })).rejects.toThrow(
      "immutable",
    );
    await expect(repo.remove("wallet_ledger_entries", entry.id)).rejects.toThrow("immutable");
  });
  it("rolls back failed management changes and reconciles wallet caches", async () => {
    await expect(
      repo.manage(admin.id, "test", rc.id, "Synthetic rollback test", [
        { table: "services", operation: "update", id: rc.id, patch: { name: "Should rollback" } },
        { table: "services", operation: "insert", row: { ...rc, id: randomUUID() } },
      ]),
    ).rejects.toThrow();
    expect((await repo.get<Service>("services", rc.id))?.name).toBe("RC PDF");
    expect((await service.bootstrap(admin)).reconciliation.balanced).toBe(true);
    await repo.update("wallets", retailer.id, { available: (await wallet()).available + 1 });
    expect((await service.bootstrap(admin)).reconciliation.walletMismatches).toBe(1);
  });
});
