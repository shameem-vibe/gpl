import "server-only";
import type { DocumentData, DocumentReference, DocumentSnapshot, Query, Transaction } from "firebase-admin/firestore";
import { classifyMatch, type Identity } from "@/domain/registration-rules";
import { HttpError } from "@/lib/auth/guard";
import { adminDb } from "@/lib/firebase/admin";
import { getAllChunked, str } from "@/lib/repositories/shared";
import { playerPrivateRef, playerRef, playersCol } from "@/lib/repositories/players";
import type { PlayerMatch } from "@/types/registration";

/** Lets the same matching code run inside a transaction (approval) and outside one (the admin's preview). */
export interface MatchReader {
  query(q: Query): Promise<DocumentSnapshot<DocumentData>[]>;
  getAll(refs: DocumentReference[]): Promise<DocumentSnapshot<DocumentData>[]>;
}
export const directReader: MatchReader = {
  query: async (q) => (await q.get()).docs,
  getAll: (refs) => getAllChunked(refs),
};
export const txReader = (tx: Transaction): MatchReader => ({
  query: async (q) => (await tx.get(q)).docs,
  getAll: async (refs) => (refs.length ? tx.getAll(...refs) : []),
});

export const MISSING_INDEX_MESSAGE =
  "The duplicate-player check needs a Firestore index that has not been deployed yet, so applications cannot be approved for now. " +
  "Deploy it with: npx firebase-tools deploy --only firestore:indexes (then wait until Firestore -> Indexes shows it as Enabled).";

/** Firestore reports a missing index as gRPC code 9 FAILED_PRECONDITION ("The query requires ... index"). */
export const isMissingIndexError = (e: unknown): boolean =>
  (e as { code?: unknown })?.code === 9 || /FAILED_PRECONDITION|requires (an? )?.*index/i.test(e instanceof Error ? e.message : String(e));

export const PRIVATE_PROFILE_PATH = /^players\/([^/]+)\/private\/profile$/;

export interface MatchResult { matches: PlayerMatch[]; strong: PlayerMatch[] }

/**
 * Finds existing players who may be the same person as an application.
 * Candidates come from two cheap lookups: same mobile number (collection-group query on the private profile, needs the
 * field override in firestore.indexes.json) and same lower-cased name. Each candidate is then compared in full.
 * Discovery is best effort (a person who changed both phone and spelling will not be found); the approval flow
 * therefore also lets an administrator link explicitly, and verifies that link against the player's private profile.
 */
export async function findMatches(app: Identity, reader: MatchReader = directReader): Promise<MatchResult> {
  const nameLower = app.fullName.toLowerCase();
  let byPhone: DocumentSnapshot<DocumentData>[];
  let byName: DocumentSnapshot<DocumentData>[];
  try {
    [byPhone, byName] = await Promise.all([
      reader.query(adminDb().collectionGroup("private").where("phoneNumber", "==", app.phoneNumber).limit(20)),
      reader.query(playersCol().where("nameLower", "==", nameLower).limit(20)),
    ]);
  } catch (e) {
    // Never fall back to "no matches": approving without the duplicate check could create a duplicate player.
    if (isMissingIndexError(e)) {
      console.error("[player-matching] missing Firestore index:", e instanceof Error ? e.message : e);
      throw new HttpError(503, MISSING_INDEX_MESSAGE);
    }
    throw e;
  }
  const ids = new Set<string>();
  for (const d of byPhone) { const m = PRIVATE_PROFILE_PATH.exec(d.ref.path); if (m?.[1]) ids.add(m[1]); }
  for (const d of byName) ids.add(d.id);
  const list = [...ids].slice(0, 20);
  if (!list.length) return { matches: [], strong: [] };

  const snaps = await reader.getAll(list.flatMap((id) => [playerRef(id), playerPrivateRef(id)]));
  const matches: PlayerMatch[] = [];
  list.forEach((id, i) => {
    const pub = snaps[i * 2]?.data(), priv = snaps[i * 2 + 1]?.data();
    if (!pub || !priv) return;
    const hit = classifyMatch(app, { fullName: str(pub.fullName), dateOfBirth: str(priv.dateOfBirth), phoneNumber: str(priv.phoneNumber) });
    if (hit) matches.push({ playerId: id, fullName: str(pub.fullName), village: str(pub.village), strength: hit.strength, reasons: hit.reasons });
  });
  matches.sort((a, b) => Number(b.strength === "strong") - Number(a.strength === "strong") || a.fullName.localeCompare(b.fullName));
  return { matches, strong: matches.filter((m) => m.strength === "strong") };
}

/** Reads one specific player's identity (used to verify an explicit link). Null when the player does not exist. */
export async function readPlayerIdentity(reader: MatchReader, playerId: string): Promise<(Identity & { village: string }) | null> {
  const [pub, priv] = await reader.getAll([playerRef(playerId), playerPrivateRef(playerId)]);
  const p = pub?.data(), q = priv?.data();
  if (!p || !q) return null;
  return { fullName: str(p.fullName), dateOfBirth: str(q.dateOfBirth), phoneNumber: str(q.phoneNumber), village: str(p.village) };
}
