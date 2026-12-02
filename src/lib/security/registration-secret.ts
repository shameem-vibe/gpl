import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Secret pepper for registration. It never leaves the server and is used to
 *  - hash client IPs before they are stored in rate-limit counters (no raw IPs in the database),
 *  - build the duplicate-application key from (season, phone, date of birth) so that key reveals nothing by itself.
 * In production the secret is REQUIRED: without it registration is switched off (fail closed) rather than weakened.
 */
export function registrationSecret(): string | null {
  const s = process.env.REGISTRATION_SECRET;
  if (s && s.length >= 32) return s;
  if (process.env.NODE_ENV !== "production") return "development-only-registration-secret-not-for-production";
  return null;
}

export function hmac(scope: string, value: string): string {
  const secret = registrationSecret();
  if (!secret) throw new Error("REGISTRATION_SECRET is not configured");
  return createHmac("sha256", secret).update(`${scope}\u0000${value}`).digest("hex");
}

/** Constant-time string comparison (equal lengths required, so hash first when lengths may differ). */
export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
