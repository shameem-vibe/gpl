import "server-only";
import { adminDb, serverTimestamp } from "@/lib/firebase/admin";
import { paths } from "@/lib/firebase/paths";
import { hmac } from "@/lib/security/registration-secret";

/**
 * Fixed-window counter stored in Firestore, so the limit holds across serverless instances (the in-memory limiter in
 * rate-limit.ts cannot promise that). The client IP is HMAC-hashed first: no raw IP is ever stored.
 * Cost: one read and one write per call. Documents carry `expiresAt`; enable a Firestore TTL policy on that field
 * (docs/SETUP.md) so old counters are deleted automatically.
 *
 * Returns true when the call is allowed.
 */
export async function durableRateLimit(scope: string, identity: string, limit: number, windowSeconds: number, now = Date.now()): Promise<boolean> {
  const bucket = Math.floor(now / (windowSeconds * 1000));
  const ref = adminDb().collection(paths.rateLimits).doc(hmac(`rl:${scope}`, `${identity}|${bucket}`));
  return adminDb().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const count = snap.exists ? Number(snap.data()?.count ?? 0) : 0;
    if (count >= limit) return false;
    tx.set(ref, { scope, count: count + 1, expiresAt: new Date((bucket + 2) * windowSeconds * 1000), updatedAt: serverTimestamp() });
    return true;
  });
}
