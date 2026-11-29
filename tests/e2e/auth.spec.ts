import { expect, test } from "@playwright/test";
import { mkdirSync } from "node:fs";

const origin = "http://127.0.0.1:3100";
const credentialError =
  "Those details don't match. Check your email or mobile number and password.";

test("sign-in validation is friendly, required and connected to each field", async ({ page }) => {
  await page.goto("/login");
  const email = page.getByRole("textbox", { name: "Email or Mobile Number", exact: true });
  const password = page.getByLabel("Password", { exact: true });
  await page.getByRole("button", { name: "Sign In" }).click();
  await expect(page.getByText("Enter your email or mobile number", { exact: true })).toBeVisible();
  await expect(page.getByText("Enter your password", { exact: true })).toBeVisible();
  await expect(email).toHaveAttribute("required", "");
  await expect(password).toHaveAttribute("required", "");
  await expect(email).toHaveAttribute("aria-describedby", "login-email-error");
  await expect(password).toHaveAttribute("aria-describedby", "login-password-error");
  await expect(email).toHaveAttribute("aria-invalid", "true");
  await expect(password).toHaveAttribute("aria-invalid", "true");
  await expect(password).toHaveCSS("border-color", "rgb(180, 35, 54)");
  await email.fill("broken");
  await expect(
    page.getByText("Enter a valid email or 10-digit mobile number", { exact: true }),
  ).toBeVisible();
  await email.fill("person@example.test");
  await password.fill("example");
  await expect(email).toHaveAttribute("aria-invalid", "false");
  await expect(password).toHaveAttribute("aria-invalid", "false");
  await page.getByRole("button", { name: "Show password" }).click();
  await expect(password).toHaveAttribute("type", "text");
  await page.getByRole("button", { name: "Hide password" }).click();
  await expect(password).toHaveAttribute("type", "password");
});

test("Caps Lock is announced and pending sign-in prevents duplicate submissions", async ({
  page,
}) => {
  await page.goto("/login");
  const password = page.getByLabel("Password", { exact: true });
  await password.focus();
  await password.dispatchEvent("keydown", { key: "A", code: "KeyA", modifierCapsLock: true });
  await expect(page.getByRole("status")).toHaveText("Caps Lock is on.");
  await expect(password).toHaveAttribute("aria-describedby", "login-caps-lock");
  await page.getByLabel("Email or Mobile Number", { exact: true }).fill("person@example.test");
  await expect(page.getByText("Caps Lock is on.")).toHaveCount(0);
  await password.fill("Incorrect@12345");
  let attempts = 0;
  let release: () => void = () => {};
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/api/auth/login", async (route) => {
    attempts++;
    await pending;
    await route.fulfill({ status: 401, json: { error: credentialError } });
  });
  await page.getByRole("button", { name: "Sign In" }).click();
  await expect(page.getByRole("button", { name: "Signing in…" })).toBeDisabled();
  await password.press("Enter");
  expect(attempts).toBe(1);
  release();
  await expect(page.locator("main form").getByRole("alert")).toHaveText(credentialError);
  await expect(page.getByRole("button", { name: "Sign In" })).toBeEnabled();
});

test("sign-in works without JavaScript and keeps credentials out of every URL", async ({
  browser,
}) => {
  const context = await browser.newContext({ javaScriptEnabled: false, baseURL: origin });
  const page = await context.newPage();
  const documentRequests: { method: string; url: string }[] = [];
  page.on("request", (request) => {
    if (request.isNavigationRequest())
      documentRequests.push({ method: request.method(), url: request.url() });
  });
  await page.goto("/login");
  await page.getByLabel("Email or Mobile Number", { exact: true }).fill("missing@example.test");
  await page.getByLabel("Password", { exact: true }).fill("Wrong@12345");
  await page.getByRole("button", { name: "Sign In" }).click();
  await expect(page).toHaveURL(`${origin}/login?error=credentials`);
  await expect(page.locator("main form").getByRole("alert")).toHaveText(credentialError);
  await page.getByLabel("Email or Mobile Number", { exact: true }).fill("other@astech.demo");
  await page.getByLabel("Password", { exact: true }).fill("Demo@12345");
  await page.getByRole("button", { name: "Sign In" }).click();
  await expect(page).toHaveURL(`${origin}/retailer`);
  expect(
    documentRequests.some(
      (request) => request.method === "POST" && request.url.endsWith("/auth/sign-in"),
    ),
  ).toBe(true);
  expect(documentRequests.every((request) => !/[?&](email|password)=/i.test(request.url))).toBe(
    true,
  );
  const session = (await context.cookies()).find((cookie) => cookie.name === "ast_session");
  expect(session?.httpOnly).toBe(true);
  expect(session?.expires).toBe(-1);
  await context.close();
});

test("native sign-in enforces origin checks", async ({ request }) => {
  const response = await request.post("/auth/sign-in", {
    headers: { Origin: "https://attacker.example" },
    form: { email: "other@astech.demo", password: "Demo@12345" },
    maxRedirects: 0,
  });
  expect(response.status()).toBe(303);
  expect(response.headers().location).toBe(`${origin}/login?error=unavailable`);
  expect(response.headers()["set-cookie"]).toBeUndefined();
});

test("remembered sign-in is optional and rate limits explain the wait", async ({ playwright }) => {
  const request = await playwright.request.newContext({ baseURL: origin });
  for (const remember of [false, true]) {
    const response = await request.post("/api/auth/login", {
      headers: { Origin: origin },
      data: { email: "other@astech.demo", password: "Demo@12345", remember },
    });
    expect(response.ok(), await response.text()).toBe(true);
    const cookie = (await request.storageState()).cookies.find(
      (value) => value.name === "ast_session",
    )!;
    expect(cookie.httpOnly).toBe(true);
    if (remember) expect(cookie.expires).toBeGreaterThan(Date.now() / 1000 + 29 * 86400);
    else expect(cookie.expires).toBe(-1);
  }
  const email = `limited-${Date.now()}@example.test`;
  for (let attempt = 0; attempt < 9; attempt++) {
    const response = await request.post("/api/auth/login", {
      headers: { Origin: origin },
      data: { email, password: "Incorrect@12345" },
    });
    expect(response.status()).toBe(attempt < 8 ? 401 : 429);
    if (attempt === 8)
      expect((await response.json()).error).toBe(
        "Too many sign-in attempts. Please wait 15 minutes and try again.",
      );
  }
  await request.dispose();
});

test("auth and policy pages have distinct titles and visible primary headings", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 900 });
  for (const [path, title] of [
    ["/login", "Sign in"],
    ["/register", "Create an account"],
    ["/forgot-password", "Forgot password"],
    ["/reset-password", "Reset password"],
    ["/policies/terms", "Terms of service"],
    ["/policies/privacy", "Privacy policy"],
  ]) {
    await page.goto(path);
    await expect(page).toHaveTitle(`${title} | AS TECHNOLOGY`);
    await expect(page.locator("h1")).toHaveCount(1);
    await expect(page.locator("h1")).toBeVisible();
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
  }
});

test("the login form accepts a registered mobile number", async ({ page }) => {
  const email = `mobile-${Date.now()}@example.test`;
  const response = await page.request.post("/api/auth/register", {
    headers: { Origin: origin },
    data: {
      full_name: "Synthetic Mobile Retailer",
      shop_name: "Synthetic Mobile Shop",
      mobile: "9000000098",
      email,
      state: "Tamil Nadu",
      district: "Demo district",
      pin_code: "600001",
      password: "Mobile@12345",
      confirm_password: "Mobile@12345",
    },
  });
  expect(response.status()).toBe(201);
  await page.goto("/login");
  await page.getByLabel("Email or Mobile Number", { exact: true }).fill("+91 90000 00098");
  await page.getByLabel("Password", { exact: true }).fill("Mobile@12345");
  await page.getByRole("button", { name: "Sign In", exact: true }).click();
  await expect(page).toHaveURL(`${origin}/account-pending`);
});

test("Contact Support opens accessible help and returns focus when closed", async ({ page }) => {
  await page.goto("/login");
  const contact = page.getByRole("link", { name: "Contact Support", exact: true });
  await contact.click();
  await expect(page.getByRole("dialog", { name: "Contact Support" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Reset your password" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).not.toBeVisible();
  await expect(contact).toBeFocused();
});

test("login is readable and has one logo and usable targets at desktop, tablet and phone widths", async ({
  page,
}) => {
  mkdirSync(".data/qa", { recursive: true });
  for (const width of [375, 800, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/login");
    await expect(page.locator(".brand:visible")).toHaveCount(1);
    await expect(page.getByRole("heading", { level: 1, name: "Welcome Back" })).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    expect(
      await page
        .locator("[data-login-screen]")
        .evaluate((element) => getComputedStyle(element).fontFamily.toLowerCase()),
    ).toContain("inter");
    if (width === 1440)
      expect(
        await page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight),
      ).toBe(true);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
    for (const target of [
      page.getByRole("button", { name: "Show password" }),
      page.getByRole("link", { name: "Forgot Password?" }),
      page.getByRole("link", { name: "Register Now" }),
      page.getByRole("link", { name: "Terms & Conditions" }),
      page.getByRole("link", { name: "Privacy Policy" }),
    ]) {
      const box = await target.boundingBox();
      expect(box?.height).toBeGreaterThanOrEqual(44);
      expect(box?.width).toBeGreaterThanOrEqual(44);
    }
    if (width >= 960) {
      await expect(
        page.getByRole("list", { name: "Platform features" }).getByRole("listitem"),
      ).toHaveCount(3);
    }
    const failures = await page.evaluate(() => {
      const rgb = (value: string) => value.match(/[\d.]+/g)!.map(Number);
      const luminance = (channels: number[]) =>
        channels
          .slice(0, 3)
          .map((value) => {
            const s = value / 255;
            return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
          })
          .reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0);
      const failures: { text: string; contrast: number }[] = [];
      const walker = document.createTreeWalker(
        document.querySelector("[data-login-screen]")!,
        NodeFilter.SHOW_TEXT,
      );
      let node;
      while ((node = walker.nextNode())) {
        const element = node.parentElement!;
        if (!node.textContent?.trim() || !element.checkVisibility()) continue;
        const style = getComputedStyle(element);
        let background: Element | null = element;
        while (background && rgb(getComputedStyle(background).backgroundColor)[3] === 0)
          background = background.parentElement;
        const light = luminance(
          rgb(background ? getComputedStyle(background).backgroundColor : "rgb(255, 255, 255)"),
        );
        const dark = luminance(rgb(style.color));
        const contrast = (Math.max(light, dark) + 0.05) / (Math.min(light, dark) + 0.05);
        const large =
          parseFloat(style.fontSize) >= 24 ||
          (parseFloat(style.fontSize) >= 18.66 && Number(style.fontWeight) >= 700);
        if (contrast < (large ? 3 : 4.5))
          failures.push({ text: node.textContent.trim(), contrast });
      }
      return failures;
    });
    expect(failures).toEqual([]);
    await page.screenshot({ path: `.data/qa/login-${width}.png`, fullPage: true });
  }
});
