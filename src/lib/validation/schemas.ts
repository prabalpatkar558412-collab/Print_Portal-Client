import { z } from "zod";
export const passwordSchema = z
  .string()
  .min(10, "Use at least 10 characters")
  .max(128)
  .regex(/[a-z]/, "Add a lowercase letter")
  .regex(/[A-Z]/, "Add an uppercase letter")
  .regex(/[0-9]/, "Add a number")
  .regex(/[^A-Za-z0-9]/, "Add a symbol");
export const loginSchema = z.object({
  // Retain the existing API key while accepting an email or registered mobile number.
  email: z
    .string({ error: "Enter your email or mobile number" })
    .trim()
    .min(1, "Enter your email or mobile number")
    .max(254, "Use 254 characters or fewer")
    .transform((value) => {
      const phone = value.replace(/[\s()-]/g, "");
      return /^(?:\+?91)?[6-9]\d{9}$/.test(phone) ? phone.slice(-10) : value.toLowerCase();
    })
    .refine(
      (value) => /^[6-9]\d{9}$/.test(value) || z.email().safeParse(value).success,
      "Enter a valid email or 10-digit mobile number",
    ),
  password: z
    .string({ error: "Enter your password" })
    .min(1, "Enter your password")
    .max(128, "Use a password with 128 characters or fewer"),
  remember: z.boolean().optional(),
});
export const registrationSchema = z
  .object({
    full_name: z.string().trim().min(2).max(100),
    shop_name: z.string().trim().min(2).max(150),
    mobile: z.string().regex(/^[6-9]\d{9}$/, "Enter a valid 10-digit Indian mobile number"),
    email: z
      .email()
      .max(254)
      .transform((s) => s.toLowerCase().trim()),
    state: z.string().min(2).max(60),
    district: z.string().min(2).max(60),
    pin_code: z.string().regex(/^[1-9]\d{5}$/, "Enter a valid PIN code"),
    password: passwordSchema,
    confirm_password: z.string(),
    invite: z.uuid().optional(),
  })
  .refine((v) => v.password === v.confirm_password, {
    path: ["confirm_password"],
    message: "Passwords do not match",
  });
export const requestSchema = z.object({
  service_id: z.uuid(),
  fields: z.record(z.string(), z.string().max(120)),
  consent: z.literal(true, { error: "Customer authorization is required" }),
  verification: z.literal(true, { error: "Ownership verification is required" }),
  server: z.enum(["main", "backup"]).default("main"),
  card_type: z.literal("demo-pdf").optional(),
  scenario: z.enum(["success", "failed", "pending"]).default("success"),
});
export const paymentSchema = z.object({
  amount: z.number().int().min(100).max(1000000),
  provider: z.enum(["mock", "razorpay", "cashfree"]).default("mock"),
});
export const ticketSchema = z.object({
  subject: z.string().trim().min(5).max(150),
  category: z.enum(["General", "Payment", "Service", "Account", "Technical"]),
  description: z.string().trim().min(10).max(4000),
  transaction_id: z.uuid().nullable().optional(),
});
export const replySchema = z.object({
  ticket_id: z.uuid(),
  body: z.string().trim().min(2).max(4000),
  status: z.enum(["open", "in_progress", "resolved", "closed"]).optional(),
});
export const reasonSchema = z.string().trim().min(5).max(500);
export const serviceUpdateSchema = z
  .object({
    name: z.string().min(2).max(100),
    description: z.string().max(250),
    price: z.number().int().min(1).max(1000000),
    distributor_price: z.number().int().min(1),
    provider_cost: z.number().int().min(0),
    enabled: z.boolean(),
    maintenance: z.boolean(),
    sort_order: z.number().int().min(1).max(1000),
  })
  .refine((s) => s.distributor_price <= s.price && s.provider_cost <= s.distributor_price, {
    message:
      "Provider cost must be at most distributor price, which must be at most retailer price",
  });
