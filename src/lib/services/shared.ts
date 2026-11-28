import "server-only";
import type { CollectionReference, Transaction } from "@/lib/firebase/admin";
import { HttpError } from "@/lib/auth/guard";
import type { AdminUser } from "@/lib/auth/session";
import { buildAudit, type AuditActor, type AuditInput } from "@/lib/repositories/audit";
import { randomSuffix } from "@/lib/utils/random";

export const actorOf = (a: AdminUser): AuditActor => ({ uid: a.uid, email: a.email, role: a.role });

/** Queues an audit entry inside the same transaction as the change it describes (all or nothing). */
export function auditIn(tx: Transaction, input: AuditInput): void {
  const { ref, data } = buildAudit(input);
  tx.create(ref, data);
}

type Changes = NonNullable<AuditInput["changes"]>;
const show = (v: unknown): string | null => {
  if (v === null || v === undefined) return null;
  const s = typeof v === "string" ? v : JSON.stringify(v);
  return s.length > 120 ? `${s.slice(0, 117)}...` : s;
};

/** Small before/after map for the audit log. `hidden` keys record THAT they changed, never the value (private data). */
export function diffChanges(before: Record<string, unknown>, after: Record<string, unknown>, keys: readonly string[], hidden: readonly string[] = []): Changes {
  const out: Changes = {};
  for (const k of keys) {
    if (JSON.stringify(before[k] ?? null) === JSON.stringify(after[k] ?? null)) continue;
    out[k] = hidden.includes(k) ? { from: "(private)", to: "(private)" } : { from: show(before[k]), to: show(after[k]) };
  }
  return out;
}

/** Picks a free document id inside a transaction: the slug, then slug-xxxx on collision. Reads only, so call before any write. */
export async function allocateRef(tx: Transaction, col: CollectionReference, base: string, alwaysSuffix = false) {
  for (let i = 0; i < 6; i++) {
    const id = i === 0 && !alwaysSuffix ? base : `${base}-${randomSuffix(4)}`;
    const ref = col.doc(id);
    if (!(await tx.get(ref)).exists) return ref;
  }
  throw new HttpError(409, "Could not create a unique id. Try a different name.");
}

export const notFound = (what: string) => new HttpError(404, `${what} not found.`);
