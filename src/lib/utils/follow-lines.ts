import type { SiteSettings } from "@/types/settings";

const short = (u: string) => u.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/+$/, "");

/** The two lines at the bottom of the post-match image: the follow message, then up to two social addresses. */
export function followLinesOf(s: Pick<SiteSettings, "followMessage" | "facebookUrl" | "youtubeUrl" | "instagramUrl" | "whatsappUrl">): string[] {
  const handles = [s.facebookUrl, s.youtubeUrl, s.instagramUrl, s.whatsappUrl].filter(Boolean).slice(0, 2).map(short);
  return [s.followMessage.trim(), handles.join("  ·  ")].filter(Boolean);
}
