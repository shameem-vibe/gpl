import "server-only";
import { decodeCardImage } from "@/domain/match-card-image";
import { HttpError } from "@/lib/auth/guard";
import type { AdminUser } from "@/lib/auth/session";
import { adminDb, serverTimestamp } from "@/lib/firebase/admin";
import { contentRef } from "@/lib/repositories/content";
import { matchCardRef } from "@/lib/repositories/match-cards";
import { matchRef, toMatch } from "@/lib/repositories/matches";
import { actorOf, auditIn, notFound } from "@/lib/services/shared";
import type { MatchNewsInput } from "@/lib/validation/match-news";

/** One report per match: the article id is derived from the match id, so pressing the button twice updates instead of duplicating. */
export const matchNewsId = (matchId: string) => `match-${matchId}`;

/**
 * Creates (or updates) the post-match news article and stores its image. Everything is re-checked here: the match must be
 * finalized, the image is validated by its bytes, and the article text is already validated by the schema. The result is
 * written atomically, so a news article can never point to a missing image.
 */
export async function postMatchNews(actor: AdminUser, matchId: string, input: MatchNewsInput): Promise<{ id: string; created: boolean }> {
  const { bytes, contentType } = decodeCardImage(input.image);
  const id = matchNewsId(matchId);
  const version = Date.now();
  return adminDb().runTransaction(async (tx) => {
    const match = toMatch(await tx.get(matchRef(matchId)));
    if (!match) throw notFound("Match");
    if (!match.finalized || !match.result) throw new HttpError(409, "The match report can only be posted after the match result is finalized.");
    const ref = contentRef("news", id);
    const cur = await tx.get(ref);
    const publishing = input.status === "published";
    const wasPublished = cur.exists && cur.data()?.status === "published";
    const fields = {
      title: input.title, excerpt: input.excerpt, body: input.body, category: "results", coverImageUrl: null,
      cardImageUrl: `/api/match-card/${matchId}?v=${version}`, matchId, status: input.status,
    };
    tx.set(matchCardRef(matchId), { data: bytes, contentType, size: bytes.length, version, matchId, updatedAt: serverTimestamp(), updatedBy: actor.uid });
    if (!cur.exists) {
      tx.create(ref, { ...fields, publishedAt: publishing ? serverTimestamp() : null, createdAt: serverTimestamp(), createdBy: actor.uid, updatedAt: serverTimestamp(), updatedBy: actor.uid, schemaVersion: 1 });
      auditIn(tx, { actor: actorOf(actor), action: "content.create", targetType: "news", targetId: id, summary: `Created match report for match ${match.matchNumber}: ${input.title}` });
    } else {
      tx.update(ref, { ...fields, ...(publishing && !cur.data()?.publishedAt ? { publishedAt: serverTimestamp() } : {}), updatedAt: serverTimestamp(), updatedBy: actor.uid });
      auditIn(tx, { actor: actorOf(actor), action: "content.update", targetType: "news", targetId: id, summary: `Updated match report for match ${match.matchNumber}: ${input.title}` });
    }
    if (publishing && !wasPublished) auditIn(tx, { actor: actorOf(actor), action: "content.publish", targetType: "news", targetId: id, summary: `Published match report: ${input.title}` });
    if (!publishing && wasPublished) auditIn(tx, { actor: actorOf(actor), action: "content.unpublish", targetType: "news", targetId: id, summary: `Unpublished match report: ${input.title}` });
    return { id, created: !cur.exists };
  });
}
