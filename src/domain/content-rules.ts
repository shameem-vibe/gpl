import type { Permission } from "@/domain/permissions";
import type { ContentKind } from "@/types/content";

/** Which permission manages which content kind, and where it lives. One table, so routes and UI cannot disagree. */
export const CONTENT_CONFIG: Record<ContentKind, { permission: Permission; collection: string; label: string; noun: string }> = {
  news: { permission: "content:manage", collection: "news", label: "News", noun: "article" },
  videos: { permission: "content:manage", collection: "videos", label: "Videos", noun: "video" },
  sponsors: { permission: "sponsors:manage", collection: "sponsors", label: "Sponsors", noun: "sponsor" },
  streams: { permission: "streams:manage", collection: "streams", label: "Live streams", noun: "stream" },
};

export const isContentKind = (v: string): v is ContentKind => Object.prototype.hasOwnProperty.call(CONTENT_CONFIG, v);

const YT_ID = /^[A-Za-z0-9_-]{11}$/;
export const isYouTubeId = (v: string) => YT_ID.test(v);

/**
 * Extracts the 11-character video id from a bare id or a YouTube link (watch, youtu.be, live, embed, shorts).
 * Only YouTube hosts are accepted, so the stored value is always a plain id that is safe to put in an embed URL.
 */
export function parseYouTubeId(input: string): string | null {
  const raw = input.trim();
  if (isYouTubeId(raw)) return raw;
  let url: URL;
  try { url = new URL(raw); } catch { return null; }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  const host = url.hostname.toLowerCase().replace(/^www\.|^m\./, "");
  let id: string | null = null;
  if (host === "youtu.be") id = url.pathname.split("/")[1] ?? null;
  else if (host === "youtube.com" || host === "youtube-nocookie.com") {
    const seg = url.pathname.split("/").filter(Boolean);
    if (url.pathname === "/watch") id = url.searchParams.get("v");
    else if (["live", "embed", "shorts", "v"].includes(seg[0] ?? "")) id = seg[1] ?? null;
  }
  return id && isYouTubeId(id) ? id : null;
}

/** Plain-text body -> paragraphs. The only transformation applied; nothing is ever interpreted as HTML. */
export const toParagraphs = (body: string): string[] => body.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
