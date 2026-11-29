import { createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
export function hash(value: string) {
  return createHash("sha256").update(value).digest("hex");
}
export function passwordHash(password: string) {
  const salt = randomBytes(16).toString("hex");
  return `${salt}:${scryptSync(password, salt, 64).toString("hex")}`;
}
export function passwordMatches(password: string, stored: string) {
  const [salt, key] = stored.split(":");
  if (!salt || !key) return false;
  return safeEqual(scryptSync(password, salt, 64).toString("hex"), key);
}
export function safeEqual(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
export function signature(value: string, secret: string, encoding: "hex" | "base64" = "hex") {
  return createHmac("sha256", secret).update(value).digest(encoding);
}
