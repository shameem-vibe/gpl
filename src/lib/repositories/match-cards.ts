import "server-only";
import { adminDb } from "@/lib/firebase/admin";
import { paths } from "@/lib/firebase/paths";
import type { CardImageType } from "@/domain/match-card-image";

export const matchCardRef = (matchId: string) => adminDb().collection(paths.matchCards).doc(matchId);

export interface StoredMatchCard { bytes: Buffer; contentType: CardImageType; version: number }

export async function getMatchCard(matchId: string): Promise<StoredMatchCard | null> {
  const x = (await matchCardRef(matchId).get()).data();
  if (!x || !x.data) return null;
  const raw = x.data as { toBuffer?: () => Buffer } | Uint8Array;
  const bytes = raw instanceof Uint8Array ? Buffer.from(raw) : typeof raw.toBuffer === "function" ? raw.toBuffer() : null;
  if (!bytes) return null;
  return { bytes, contentType: x.contentType === "image/png" ? "image/png" : "image/jpeg", version: typeof x.version === "number" ? x.version : 0 };
}
