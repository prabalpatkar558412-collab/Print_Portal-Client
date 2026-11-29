import { test, expect, type APIRequestContext } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { demoIds } from "../../src/config/catalog";
const origin = "http://127.0.0.1:3100";
async function login(request: APIRequestContext, role = "retailer") {
  const res = await request.post("/api/auth/login", {
    headers: { Origin: origin },
    data: { email: `${role}@astech.demo`, password: "Demo@12345" },
  });
  expect(res.ok(), await res.text()).toBe(true);
  return res.json();
}
async function post(request: APIRequestContext, path: string, data: unknown, key?: string) {
  return request.post(`/api/${path}`, {
    headers: { Origin: origin, ...(key ? { "Idempotency-Key": key } : {}) },
    data,
  });
}
async function bootstrap(request: APIRequestContext) {
  const res = await request.get("/api/bootstrap");
  expect(res.ok()).toBe(true);
  return res.json();
}

test("login, service request, PDF and sandbox wallet recharge work in the UI", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/login?demo=1");
  await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
  await page.getByText("Local demo accounts", { exact: true }).click();
  await page.getByRole("button", { name: "Retailer", exact: true }).click();
  await expect(page).toHaveURL(/\/retailer$/);
  await expect(page.getByRole("heading", { name: /Welcome back, Aarav/ })).toBeVisible();
  await page.goto("/retailer/services/rc-pdf");
  await expect(page.getByRole("heading", { name: "RC PDF Auto Fetch" })).toBeVisible();
  await page.getByRole("textbox", { name: "Vehicle Registration Number" }).fill("DEMO0001");
  await page.getByRole("checkbox").nth(0).check();
  await page.getByRole("checkbox").nth(1).check();
  await page.getByRole("button", { name: "Fetch & Download PDF" }).click();
  await expect(page.getByText("Your demo PDF is ready to download", { exact: true })).toBeVisible();
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download demo PDF", exact: true }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toContain("AS-TECH-DEMO");
  expect(await download.failure()).toBeNull();
  await page.goto("/retailer/wallet/add");
  await page.getByRole("button", { name: "₹100", exact: true }).click();
  await page.getByRole("button", { name: "Add balance", exact: true }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByRole("button", { name: "Confirm demo payment" }).click();
  await expect(page.getByRole("dialog")).not.toBeVisible();
  await expect(page.getByRole("cell", { name: "paid", exact: true }).first()).toBeVisible();
  expect(errors).toEqual([]);
});

test("API enforces sessions, origin checks, roles and ownership", async ({ playwright }) => {
  const anon = await playwright.request.newContext({ baseURL: origin });
  expect((await anon.get("/api/bootstrap")).status()).toBe(401);
  const retailer = await playwright.request.newContext({ baseURL: origin });
  await login(retailer);
  expect(
    (
      await retailer.post("/api/profile", {
        headers: { Origin: "https://attacker.example" },
        data: {},
      })
    ).status(),
  ).toBe(403);
  expect(
    (
      await post(retailer, "admin/user", {
        id: demoIds.other,
        status: "active",
        role: "admin",
        reason: "Unauthorized escalation",
      })
    ).status(),
  ).toBe(403);
  const data = await bootstrap(retailer);
  expect(data.requests.every((r: { user_id: string }) => r.user_id === demoIds.retailer)).toBe(
    true,
  );
  expect(data.users).toHaveLength(0);
  const visibleReference = `AST-${String(data.requests[0].id).replaceAll("-", "").slice(0, 8).toUpperCase()}`;
  const csv = await retailer.get(`/api/transactions/export?search=${visibleReference}`);
  expect(csv.ok()).toBe(true);
  expect(await csv.text()).toContain(data.requests[0].id);
  const foreign = await retailer.get(`/api/documents/link?request_id=${crypto.randomUUID()}`);
  expect(foreign.status()).toBe(404);
  const invalid = await retailer.get(
    `/api/documents/download?id=${crypto.randomUUID()}&expires=0&token=bad`,
  );
  expect(invalid.status()).toBe(410);
  expect((await post(anon, "webhooks/razorpay", { event: "payment.captured" })).status()).toBe(403);
  await anon.dispose();
  await retailer.dispose();
});

test("duplicate requests, pending outcomes and verified recharge events preserve balances", async ({
  playwright,
}) => {
  const request = await playwright.request.newContext({ baseURL: origin });
  await login(request);
  const data = await bootstrap(request);
  const rc = data.services.find((s: { code: string }) => s.code === "rc-pdf");
  const input = {
    service_id: rc.id,
    fields: { reference: "DEMOE2E01" },
    consent: true,
    verification: true,
    scenario: "pending",
  };
  const key = crypto.randomUUID();
  const results = await Promise.all([
    post(request, "requests", input, key),
    post(request, "requests", input, key),
  ]);
  const records = await Promise.all(results.map((r) => r.json()));
  expect(new Set(records.map((r) => r.id)).size).toBe(1);
  expect(records.every((r) => r.status === "pending")).toBe(true);
  const after = await bootstrap(request);
  expect(after.wallet.available).toBe(data.wallet.available - rc.price);
  expect(after.wallet.reserved).toBe(data.wallet.reserved + rc.price);
  const fail = await post(
    request,
    "requests",
    { ...input, scenario: "failed" },
    crypto.randomUUID(),
  );
  expect((await fail.json()).status).toBe("failed");
  expect((await bootstrap(request)).wallet.available).toBe(after.wallet.available);
  const payment = await (
    await post(request, "payments", { amount: 10000, provider: "mock" }, crypto.randomUUID())
  ).json();
  await Promise.all(
    Array.from({ length: 4 }, () =>
      post(request, "payments/verify", { order_id: payment.order.id, confirm: true }),
    ),
  );
  expect((await bootstrap(request)).wallet.available).toBe(after.wallet.available + 10000);
  await request.dispose();
});

test("retailer registration, administrator approval and suspension are enforced", async ({
  playwright,
}) => {
  const request = await playwright.request.newContext({ baseURL: origin });
  const email = `synthetic-${Date.now()}@example.test`;
  const registration = await post(request, "auth/register", {
    full_name: "Synthetic Test Retailer",
    shop_name: "Synthetic Test Shop",
    mobile: "9000000001",
    email,
    state: "Tamil Nadu",
    district: "Demo district",
    pin_code: "600001",
    password: "Synthetic@12345",
    confirm_password: "Synthetic@12345",
  });
  expect(registration.status()).toBe(201);
  const signin = await post(request, "auth/login", { email, password: "Synthetic@12345" });
  expect((await signin.json()).redirect).toBe("/account-pending");
  expect((await request.get("/api/bootstrap")).status()).toBe(403);
  const administrator = await playwright.request.newContext({ baseURL: origin });
  await login(administrator, "admin");
  const data = await bootstrap(administrator);
  const target = data.users.find((u: { email: string }) => u.email === email);
  expect(
    (
      await post(administrator, "admin/user", {
        id: target.id,
        status: "active",
        role: "retailer",
        reason: "Approve synthetic test retailer",
      })
    ).ok(),
  ).toBe(true);
  expect((await request.get("/api/bootstrap")).ok()).toBe(true);
  expect(
    (
      await post(administrator, "admin/user", {
        id: target.id,
        status: "suspended",
        role: "retailer",
        reason: "Test synthetic account suspension",
      })
    ).ok(),
  ).toBe(true);
  expect((await request.get("/api/bootstrap")).status()).toBe(403);
  await request.dispose();
  await administrator.dispose();
});

test("admin service management, audit trail, announcements and reports are functional", async ({
  page,
}) => {
  await login(page.request, "admin");
  await page.goto("/admin/services");
  await page.getByRole("button", { name: "Edit service" }).first().click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page
    .getByRole("textbox", { name: "Reason for this change" })
    .fill("Verify synthetic service configuration");
  await page.getByRole("checkbox", { name: /I have reviewed/ }).check();
  await page.getByRole("button", { name: "Confirm service changes" }).click();
  await expect(page.getByRole("dialog")).not.toBeVisible();
  await page.goto("/admin/audit");
  await expect(
    page.getByRole("cell", { name: "service.update", exact: true }).first(),
  ).toBeVisible();
  await page.goto("/admin/announcements");
  await page.getByRole("button", { name: "New announcement" }).click();
  await page
    .getByRole("textbox", { name: "Title", exact: true })
    .fill("Synthetic e2e announcement");
  await page
    .getByRole("textbox", { name: "Message", exact: true })
    .fill("This announcement tests portal publishing without external delivery.");
  await page
    .getByRole("textbox", { name: "Reason for this change" })
    .fill("Test portal announcements");
  await page.getByRole("checkbox", { name: /I have reviewed/ }).check();
  await page.getByRole("button", { name: "Save announcement" }).click();
  await expect(page.getByRole("heading", { name: "Synthetic e2e announcement" })).toBeVisible();
  await page.goto("/admin/reports");
  await expect(page.getByRole("heading", { name: "Reconciliation", exact: true })).toBeVisible();
});

test("distributor scope, invitations and allocations are functional", async ({ page }) => {
  await login(page.request, "distributor");
  const data = await bootstrap(page.request);
  expect(data.users.some((u: { id: string }) => u.id === demoIds.other)).toBe(false);
  expect(
    (
      await post(
        page.request,
        "wallet/allocate",
        { user_id: demoIds.other, amount: 100, reason: "Forbidden unassigned allocation" },
        crypto.randomUUID(),
      )
    ).status(),
  ).toBe(403);
  await page.goto("/distributor/retailers");
  await expect(page.getByText("Aarav Digital Services", { exact: true })).toBeVisible();
  await expect(page.getByText("Unassigned Demo Shop", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Invite retailer" }).click();
  await page.getByRole("textbox", { name: "Retailer / shop name" }).fill("Synthetic invited shop");
  await page.getByRole("button", { name: "Create invitation link" }).click();
  await expect(page.getByRole("textbox", { name: "Invitation link" })).toHaveValue(
    /\/register\?invite=/,
  );
  await page.goto("/distributor/allocations");
  await page.getByRole("button", { name: "Allocate credits", exact: true }).first().click();
  await page.getByRole("spinbutton", { name: "Amount (INR)" }).fill("1");
  await page
    .getByRole("textbox", { name: "Reason for this change" })
    .fill("Synthetic retailer allocation");
  await page.getByRole("checkbox", { name: /I have reviewed/ }).check();
  await page.getByRole("button", { name: "Confirm allocation" }).click();
  await expect(page.getByRole("dialog")).not.toBeVisible();
});

test("support conversations persist and unauthorized replies are rejected", async ({
  playwright,
}) => {
  const retailer = await playwright.request.newContext({ baseURL: origin });
  await login(retailer);
  const ticket = await (
    await post(retailer, "support/tickets", {
      subject: "Synthetic integration ticket",
      category: "General",
      description: "Please confirm the synthetic support conversation works.",
    })
  ).json();
  const admin = await playwright.request.newContext({ baseURL: origin });
  await login(admin, "admin");
  expect(
    (
      await post(admin, "support/reply", {
        ticket_id: ticket.id,
        body: "Synthetic support reply",
        status: "resolved",
      })
    ).ok(),
  ).toBe(true);
  const data = await bootstrap(retailer);
  expect(data.tickets.find((t: { id: string }) => t.id === ticket.id).status).toBe("resolved");
  expect(data.messages.some((m: { body: string }) => m.body === "Synthetic support reply")).toBe(
    true,
  );
  await retailer.dispose();
  await admin.dispose();
});

test("responsive retailer layouts at 375, 768, 1024, 1440 and 1920 pixels", async ({ page }) => {
  await login(page.request);
  mkdirSync(".data/qa", { recursive: true });
  for (const width of [375, 768, 1024, 1440, 1920]) {
    await page.setViewportSize({ width, height: 1000 });
    await page.goto("/retailer");
    await expect(page.getByRole("heading", { name: /Welcome back, Aarav/ })).toBeVisible();
    await expect
      .poll(async () =>
        page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
      )
      .toBe(true);
    await page.screenshot({ path: `.data/qa/dashboard-${width}.png`, fullPage: true });
    if (width < 1024) {
      await page.getByRole("button", { name: "Open navigation" }).click();
      await expect(
        page.getByRole("link", { name: "All Services", exact: false }).first(),
      ).toBeVisible();
      await page.getByRole("button", { name: "Close menu" }).click();
    }
    await page.goto("/retailer/services/rc-pdf");
    await expect(page.getByRole("button", { name: "Fetch & Download PDF" })).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
    ).toBe(true);
    await page.screenshot({ path: `.data/qa/service-${width}.png`, fullPage: true });
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/retailer");
  await page.getByRole("button", { name: "Toggle color theme" }).click();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await page.screenshot({ path: ".data/qa/dashboard-dark.png", fullPage: true });
});

test("admin can create a disabled service and persist branding settings", async ({
  playwright,
}) => {
  const request = await playwright.request.newContext({ baseURL: origin });
  await login(request, "admin");
  const code = `demo-service-${Date.now()}`;
  const created = await post(request, "admin/service-create", {
    name: "Synthetic additional service",
    code,
    description: "Synthetic provider integration test",
    category: "Documents",
    icon: "id",
    price: 3500,
    distributor_price: 3300,
    provider_cost: 3000,
    reference_label: "Approved reference",
    reason: "Test creation of a disabled service",
  });
  expect(created.ok(), await created.text()).toBe(true);
  const row = await created.json();
  expect(row.enabled).toBe(false);
  expect(row.provider_id).toBeNull();
  const data = await bootstrap(request);
  expect(data.services.some((s: { code: string }) => s.code === code)).toBe(true);
  const png =
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jr1sAAAAASUVORK5CYII=";
  const saved = await post(request, "admin/settings", {
    ...data.settings,
    logo_data: png,
    favicon_data: png,
    reason: "Test portal logo and favicon settings",
  });
  expect(saved.ok(), await saved.text()).toBe(true);
  expect((await bootstrap(request)).settings.logo_data).toBe(png);
  const restored = await post(request, "admin/settings", {
    ...data.settings,
    logo_data: "",
    favicon_data: "",
    reason: "Restore default branding after test",
  });
  expect(restored.ok()).toBe(true);
  await request.dispose();
});

test("support attachments are private and MIME-checked", async ({ playwright }) => {
  const retailer = await playwright.request.newContext({ baseURL: origin });
  await login(retailer);
  const created = await post(retailer, "support/tickets", {
    subject: "Synthetic attachment test",
    category: "Technical",
    description: "Check private support attachments in the local sandbox.",
  });
  const ticket = await created.json();
  const content =
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jr1sAAAAASUVORK5CYII=";
  const uploaded = await post(retailer, "support/upload", {
    ticket_id: ticket.id,
    content,
    mime_type: "image/png",
  });
  expect(uploaded.ok()).toBe(true);
  const file = await uploaded.json();
  const download = await retailer.get(`/api/support/attachment?id=${file.id}`);
  expect(download.ok()).toBe(true);
  expect(download.headers()["content-type"]).toBe("image/png");
  const invalid = await post(retailer, "support/upload", {
    ticket_id: ticket.id,
    content,
    mime_type: "application/pdf",
  });
  expect(invalid.status()).toBe(400);
  const other = await playwright.request.newContext({ baseURL: origin });
  await login(other, "other");
  expect((await other.get(`/api/support/attachment?id=${file.id}`)).status()).toBe(404);
  expect(
    (
      await post(other, "support/reply", { ticket_id: ticket.id, body: "Unauthorized reply" })
    ).status(),
  ).toBe(404);
  await retailer.dispose();
  await other.dispose();
});
