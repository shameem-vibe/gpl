/** Editorial content (news, videos, sponsors, live streams). Mirrors docs/DATABASE_SCHEMA.md ("Content"). */

export const CONTENT_KINDS = ["news", "videos", "sponsors", "streams"] as const;
export type ContentKind = (typeof CONTENT_KINDS)[number];

export const CONTENT_STATUSES = ["draft", "published"] as const;
export type ContentStatus = (typeof CONTENT_STATUSES)[number];

export const NEWS_CATEGORIES = ["announcement", "fixtures", "results", "auction", "general"] as const;
export type NewsCategory = (typeof NEWS_CATEGORIES)[number];

export const SPONSOR_TIERS = ["title", "gold", "partner"] as const;
export type SponsorTier = (typeof SPONSOR_TIERS)[number];

export interface NewsArticle {
  id: string;
  title: string;
  excerpt: string;
  /** Plain text. Blank lines separate paragraphs. It is NEVER rendered as HTML. */
  body: string;
  category: NewsCategory;
  coverImageUrl: string | null;
  /** Same-origin path of a generated post-match image (`/api/match-card/{matchId}?v=...`). Never a free-form URL. */
  cardImageUrl?: string | null;
  /** The match this report is about (set for articles created from a finished match). */
  matchId?: string | null;
  status: ContentStatus;
  publishedAt: string | null;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface VideoEntry {
  id: string;
  title: string;
  description: string;
  /** 11-character YouTube video id (never a free-form URL). */
  youtubeId: string;
  matchId: string | null;
  status: ContentStatus;
  publishedAt: string | null;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface SponsorEntry {
  id: string;
  name: string;
  tier: SponsorTier;
  logoUrl: string | null;
  websiteUrl: string | null;
  displayOrder: number;
  status: ContentStatus;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface StreamLink {
  id: string;
  title: string;
  youtubeId: string;
  matchId: string | null;
  /** Shown publicly only while true. */
  isLive: boolean;
  createdAt: string | null;
  updatedAt: string | null;
}

export type ContentItem = NewsArticle | VideoEntry | SponsorEntry | StreamLink;
