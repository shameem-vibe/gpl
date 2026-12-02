import "server-only";
import { assertSameOrigin, HttpError } from "@/lib/auth/guard";
import { enforceAppCheck } from "@/lib/security/app-check";
import { durableRateLimit } from "@/lib/security/durable-rate-limit";
import { clientIp, rateLimit } from "@/lib/security/rate-limit";
import { registrationSecret } from "@/lib/security/registration-secret";

/**
 * Gate for every unauthenticated registration endpoint, cheapest check first:
 *  1. registration must be configured (REGISTRATION_SECRET), otherwise fail closed,
 *  2. same-origin (CSRF / cross-site posting),
 *  3. Firebase App Check token (when REGISTRATION_REQUIRE_APPCHECK=true),
 *  4. in-memory burst limit, then the durable Firestore-backed limit shared by all serverless instances.
 */
export async function guardPublic(req: Request, scope: string, perHour: number): Promise<void> {
  if (!registrationSecret()) throw new HttpError(503, "Registration is temporarily unavailable. Please try again later.");
  assertSameOrigin(req);
  await enforceAppCheck(req);
  const ip = clientIp(req);
  const tooMany = new HttpError(429, "Too many attempts. Please wait a while and try again.");
  if (!rateLimit(`${scope}:${ip}`, Math.max(5, Math.ceil(perHour / 2)), 60_000)) throw tooMany;
  if (!(await durableRateLimit(scope, ip, perHour, 3600))) throw tooMany;
}
