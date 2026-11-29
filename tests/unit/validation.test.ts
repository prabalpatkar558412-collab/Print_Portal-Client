import { describe, expect, it } from "vitest";
import {
  registrationSchema,
  loginSchema,
  passwordSchema,
  requestSchema,
  serviceUpdateSchema,
} from "@/lib/validation/schemas";
import { mask } from "@/lib/utils";
describe("input validation and masking", () => {
  const registration = {
    full_name: "Demo Person",
    shop_name: "Demo Shop",
    mobile: "9000000001",
    email: "person@example.test",
    state: "Tamil Nadu",
    district: "Demo district",
    pin_code: "600001",
    password: "Strong@12345",
    confirm_password: "Strong@12345",
  };
  it("validates registration without identity documents", () =>
    expect(registrationSchema.parse(registration).full_name).toBe("Demo Person"));
  it("rejects mismatched passwords", () =>
    expect(
      registrationSchema.safeParse({ ...registration, confirm_password: "Wrong@12345" }).success,
    ).toBe(false));
  it("rejects weak passwords", () =>
    expect(passwordSchema.safeParse("password").success).toBe(false));
  it("rejects invalid login email", () =>
    expect(loginSchema.safeParse({ email: "broken", password: "x" }).success).toBe(false));
  it.each([
    ["", "x", "email", "Enter your email or mobile number"],
    ["   ", "x", "email", "Enter your email or mobile number"],
    ["broken", "x", "email", "Enter a valid email or 10-digit mobile number"],
    ["person@example.test", "", "password", "Enter your password"],
  ])("gives a useful sign-in message for %s / %s", (email, password, field, message) => {
    const result = loginSchema.safeParse({ email, password });
    expect(result.success).toBe(false);
    if (!result.success)
      expect(result.error.issues).toContainEqual(
        expect.objectContaining({ path: [field], message }),
      );
  });
  it("normalizes email without changing a password", () => {
    const result = loginSchema.parse({ email: " Person@Example.test ", password: " secret " });
    expect(result.email).toBe("person@example.test");
    expect(result.password).toBe(" secret ");
  });
  it.each(["9000000003", "+91 90000 00003", "91-90000-00003"])(
    "accepts and normalizes a registered Indian mobile format: %s",
    (email) => {
      expect(loginSchema.parse({ email, password: "Synthetic@12345" }).email).toBe("9000000003");
    },
  );
  it.each(["12345", "1234567890", "+1 9000000003"])(
    "rejects an invalid mobile number: %s",
    (email) => {
      expect(loginSchema.safeParse({ email, password: "Synthetic@12345" }).success).toBe(false);
    },
  );
  it("requires explicit consent and verification", () =>
    expect(
      requestSchema.safeParse({
        service_id: crypto.randomUUID(),
        fields: { reference: "DEMO0001" },
        consent: false,
        verification: true,
      }).success,
    ).toBe(false));
  it("enforces pricing hierarchy", () =>
    expect(
      serviceUpdateSchema.safeParse({
        name: "Demo",
        description: "Demo",
        price: 100,
        distributor_price: 200,
        provider_cost: 10,
        enabled: true,
        maintenance: false,
        sort_order: 1,
      }).success,
    ).toBe(false));
  it("masks sensitive references", () => {
    expect(mask("DEMO123456")).toBe("DE••••••56");
    expect(mask("123")).toBe("••••");
  });
});
