import "server-only";
import { unstable_cache } from "next/cache";
import { CONTENT_TAG, PUBLIC_REVALIDATE_SECONDS } from "@/lib/constants/cache";
import { isAdminConfigured } from "@/lib/firebase/admin";
import {
  getLiveStreamForMatch, getPublishedNews, getPublishedVideo, listPublishedNews, listPublishedSponsors, listPublishedVideos,
} from "@/lib/repositories/content";
import { getSiteSettings } from "@/lib/repositories/settings";
import type { NewsCategory, SponsorTier } from "@/types/content";
import type { PublicSettings } from "@/types/settings";

/**
 * Public editorial content. Same rules as public-league: explicit whitelists, published only, cached 60 s and
 * invalidated by the content mutation routes (tag "content"). Never returns drafts or audit metadata.
 */
const cached = <A extends unknown[], R>(name: string, fn: (...a: A) => Promise<R>) =>
  unstable_cache(fn, ["public-content", name], { revalidate: PUBLIC_REVALIDATE_SECONDS, tags: [CONTENT_TAG] });

export interface PublicNews { id: string; title: string; excerpt: string; body: string; category: NewsCategory; coverImageUrl: string | null; cardImageUrl: string | null; publishedAt: string }
export interface PublicVideo { id: string; title: string; description: string; youtubeId: string; matchId: string | null; publishedAt: string }
export interface PublicSponsor { id: string; name: string; tier: SponsorTier; logoUrl: string | null; websiteUrl: string | null }
export interface PublicStream { id: string; title: string; youtubeId: string }

export const getPublicNewsList = cached("news-list", async (limit: number): Promise<PublicNews[]> =>
  !isAdminConfigured() ? [] : (await listPublishedNews(limit)).map((n) => ({ id: n.id, title: n.title, excerpt: n.excerpt, body: "", category: n.category, coverImageUrl: n.coverImageUrl, cardImageUrl: n.cardImageUrl ?? null, publishedAt: n.publishedAt ?? "" })));

export const getPublicNews = cached("news", async (id: string): Promise<PublicNews | null> => {
  if (!isAdminConfigured()) return null;
  const n = await getPublishedNews(id);
  return n ? { id: n.id, title: n.title, excerpt: n.excerpt, body: n.body, category: n.category, coverImageUrl: n.coverImageUrl, cardImageUrl: n.cardImageUrl ?? null, publishedAt: n.publishedAt ?? "" } : null;
});

export const getPublicVideoList = cached("video-list", async (limit: number): Promise<PublicVideo[]> =>
  !isAdminConfigured() ? [] : (await listPublishedVideos(limit)).map((v) => ({ id: v.id, title: v.title, description: v.description, youtubeId: v.youtubeId, matchId: v.matchId, publishedAt: v.publishedAt ?? "" })));

export const getPublicVideo = cached("video", async (id: string): Promise<PublicVideo | null> => {
  if (!isAdminConfigured()) return null;
  const v = await getPublishedVideo(id);
  return v ? { id: v.id, title: v.title, description: v.description, youtubeId: v.youtubeId, matchId: v.matchId, publishedAt: v.publishedAt ?? "" } : null;
});

export const getPublicSponsors = cached("sponsors", async (): Promise<PublicSponsor[]> =>
  !isAdminConfigured() ? [] : (await listPublishedSponsors()).map((s) => ({ id: s.id, name: s.name, tier: s.tier, logoUrl: s.logoUrl, websiteUrl: s.websiteUrl })));

export const getPublicStreamForMatch = cached("stream-for-match", async (matchId: string): Promise<PublicStream | null> => {
  if (!isAdminConfigured()) return null;
  const s = await getLiveStreamForMatch(matchId);
  return s ? { id: s.id, title: s.title, youtubeId: s.youtubeId } : null;
});

/** Site settings for the public footer, the announcement banner and the match image. Cached like the other content and refreshed when settings are saved. */
export const getPublicSettings = cached("settings", async (): Promise<PublicSettings> => getSiteSettings());
