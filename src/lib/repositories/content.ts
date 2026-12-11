import "server-only";
import type { DocumentData, DocumentSnapshot } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/admin";
import { CONTENT_CONFIG } from "@/domain/content-rules";
import { iso, oneOf, str, strOrNull } from "@/lib/repositories/shared";
import {
  CONTENT_STATUSES, NEWS_CATEGORIES, SPONSOR_TIERS,
  type ContentKind, type NewsArticle, type SponsorEntry, type StreamLink, type VideoEntry,
} from "@/types/content";

export const contentCol = (kind: ContentKind) => adminDb().collection(CONTENT_CONFIG[kind].collection);
export const contentRef = (kind: ContentKind, id: string) => contentCol(kind).doc(id);

/** Only our own card route is accepted, so a bad stored value can never become an arbitrary image address. */
const CARD_PATH = /^\/api\/match-card\/[A-Za-z0-9_-]{1,100}(\?v=\d{1,16})?$/;
const safeCardPath = (v: unknown): string | null => (typeof v === "string" && CARD_PATH.test(v) ? v : null);

const status = (v: unknown) => oneOf(CONTENT_STATUSES, v, "draft");

export function toNews(d: DocumentSnapshot<DocumentData>): NewsArticle | null {
  const x = d.data();
  if (!d.exists || !x) return null;
  return {
    id: d.id, title: str(x.title), excerpt: str(x.excerpt), body: str(x.body), category: oneOf(NEWS_CATEGORIES, x.category, "general"),
    coverImageUrl: strOrNull(x.coverImageUrl), cardImageUrl: safeCardPath(x.cardImageUrl), matchId: strOrNull(x.matchId), status: status(x.status), publishedAt: iso(x.publishedAt), createdAt: iso(x.createdAt), updatedAt: iso(x.updatedAt),
  };
}
export function toVideo(d: DocumentSnapshot<DocumentData>): VideoEntry | null {
  const x = d.data();
  if (!d.exists || !x) return null;
  return {
    id: d.id, title: str(x.title), description: str(x.description), youtubeId: str(x.youtubeId), matchId: strOrNull(x.matchId),
    status: status(x.status), publishedAt: iso(x.publishedAt), createdAt: iso(x.createdAt), updatedAt: iso(x.updatedAt),
  };
}
export function toSponsor(d: DocumentSnapshot<DocumentData>): SponsorEntry | null {
  const x = d.data();
  if (!d.exists || !x) return null;
  return {
    id: d.id, name: str(x.name), tier: oneOf(SPONSOR_TIERS, x.tier, "partner"), logoUrl: strOrNull(x.logoUrl), websiteUrl: strOrNull(x.websiteUrl),
    displayOrder: typeof x.displayOrder === "number" ? x.displayOrder : 100, status: status(x.status), createdAt: iso(x.createdAt), updatedAt: iso(x.updatedAt),
  };
}
export function toStream(d: DocumentSnapshot<DocumentData>): StreamLink | null {
  const x = d.data();
  if (!d.exists || !x) return null;
  return { id: d.id, title: str(x.title), youtubeId: str(x.youtubeId), matchId: strOrNull(x.matchId), isLive: x.isLive === true, createdAt: iso(x.createdAt), updatedAt: iso(x.updatedAt) };
}

const MAPPERS = { news: toNews, videos: toVideo, sponsors: toSponsor, streams: toStream } as const;

/** Admin lists. Bounded (200) and ordered by creation date; no composite index needed. */
export async function listContent<K extends ContentKind>(kind: K): Promise<NonNullable<ReturnType<(typeof MAPPERS)[K]>>[]> {
  const snap = await contentCol(kind).orderBy("createdAt", "desc").limit(200).get();
  return snap.docs.map((d) => MAPPERS[kind](d)).filter((x) => x !== null) as NonNullable<ReturnType<(typeof MAPPERS)[K]>>[];
}

/** Published items, newest first. */
async function publishedList<T>(col: ContentKind, map: (d: DocumentSnapshot<DocumentData>) => T | null, limit: number): Promise<T[]> {
  // Equality filter only (no composite index needed); sorted newest-first in memory. Bounded to the newest 200 published items.
  const snap = await contentCol(col).where("status", "==", "published").limit(200).get();
  const items = snap.docs.map((d) => ({ d, at: String((d.data() as { publishedAt?: { toDate?: () => Date } }).publishedAt?.toDate?.().toISOString() ?? "") }));
  return items.sort((a, b) => b.at.localeCompare(a.at)).map((x) => map(x.d)).filter((x): x is T => x !== null).slice(0, limit);
}
export const listPublishedNews = (limit: number) => publishedList("news", toNews, limit);
export const listPublishedVideos = (limit: number) => publishedList("videos", toVideo, limit);
export async function getPublishedNews(id: string): Promise<NewsArticle | null> { const n = toNews(await contentRef("news", id).get()); return n && n.status === "published" ? n : null; }
export async function getPublishedVideo(id: string): Promise<VideoEntry | null> { const v = toVideo(await contentRef("videos", id).get()); return v && v.status === "published" ? v : null; }

export async function listPublishedSponsors(): Promise<SponsorEntry[]> {
  const snap = await contentCol("sponsors").where("status", "==", "published").limit(100).get();
  return snap.docs.map(toSponsor).filter((x): x is SponsorEntry => x !== null)
    .sort((a, b) => SPONSOR_TIERS.indexOf(a.tier) - SPONSOR_TIERS.indexOf(b.tier) || a.displayOrder - b.displayOrder || a.name.localeCompare(b.name));
}

/** The stream attached to a match, if it is switched on. Equality filter only: no composite index. */
export async function getLiveStreamForMatch(matchId: string): Promise<StreamLink | null> {
  const snap = await contentCol("streams").where("matchId", "==", matchId).limit(10).get();
  return snap.docs.map(toStream).find((s): s is StreamLink => s !== null && s.isLive) ?? null;
}
