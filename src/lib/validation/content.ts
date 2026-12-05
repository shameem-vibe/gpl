import { z } from "zod";
import { parseYouTubeId } from "@/domain/content-rules";
import { idSchema, longText, text } from "@/lib/validation/league";
import { optionalImageUrl } from "@/lib/validation/image-url";
import { CONTENT_STATUSES, NEWS_CATEGORIES, SPONSOR_TIERS, type ContentKind } from "@/types/content";

const youtube = z.string().trim().min(1, "Enter a YouTube link or video id.").transform((v, ctx) => {
  const id = parseYouTubeId(v);
  if (!id) { ctx.addIssue({ code: "custom", message: "That is not a valid YouTube link or video id." }); return z.NEVER; }
  return id;
});

/** Website links are rendered as <a href>, so only https links are accepted (no javascript:, data:, http:). */
const websiteUrl = z.union([z.literal(""), z.null(), z.string().trim()]).transform((v, ctx) => {
  if (v === "" || v === null) return null;
  let u: URL;
  try { u = new URL(v); } catch { ctx.addIssue({ code: "custom", message: "Enter a full website link starting with https://" }); return z.NEVER; }
  if (u.protocol !== "https:" || u.username || u.password || v.length > 300) {
    ctx.addIssue({ code: "custom", message: "The website link must start with https:// and be at most 300 characters." });
    return z.NEVER;
  }
  return u.toString();
});
const status = z.enum(CONTENT_STATUSES);
const matchRef = idSchema.nullable();
const nonEmptyPatch = <T extends z.ZodTypeAny>(s: T) => s.refine((v: Record<string, unknown>) => Object.keys(v).length > 0, { message: "Nothing to update." });

const news = {
  title: text(3, 140, "Title"), excerpt: text(3, 300, "Summary"), body: text(1, 20000, "Article text"),
  category: z.enum(NEWS_CATEGORIES), coverImageUrl: optionalImageUrl, status,
};
const videos = { title: text(3, 140, "Title"), description: longText(1000, "Description"), youtubeId: youtube, matchId: matchRef, status };
const sponsors = {
  name: text(2, 80, "Sponsor name"), tier: z.enum(SPONSOR_TIERS), logoUrl: optionalImageUrl, websiteUrl,
  displayOrder: z.number().int().min(0).max(999), status,
};
const streams = { title: text(3, 140, "Title"), youtubeId: youtube, matchId: matchRef, isLive: z.boolean() };

export const contentSchemas = {
  news: {
    create: z.object({ ...news, coverImageUrl: optionalImageUrl.default(null), status: status.default("draft") }).strict(),
    update: nonEmptyPatch(z.object(news).partial().strict()),
  },
  videos: {
    create: z.object({ ...videos, description: videos.description.default(""), matchId: matchRef.default(null), status: status.default("draft") }).strict(),
    update: nonEmptyPatch(z.object(videos).partial().strict()),
  },
  sponsors: {
    create: z.object({ ...sponsors, logoUrl: optionalImageUrl.default(null), websiteUrl: websiteUrl.default(null), displayOrder: sponsors.displayOrder.default(100), status: status.default("draft") }).strict(),
    update: nonEmptyPatch(z.object(sponsors).partial().strict()),
  },
  streams: {
    create: z.object({ ...streams, matchId: matchRef.default(null), isLive: streams.isLive.default(false) }).strict(),
    update: nonEmptyPatch(z.object(streams).partial().strict()),
  },
} as const satisfies Record<ContentKind, { create: z.ZodTypeAny; update: z.ZodTypeAny }>;

export type ContentInput = Record<string, unknown>;
