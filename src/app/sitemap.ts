import type { MetadataRoute } from "next";
import { getSitemapEntities } from "@/lib/repositories/public-league";
import { getPublicNewsList, getPublicVideoList } from "@/lib/repositories/public-content";
import { getPublicMatches } from "@/lib/repositories/public-matches";
import { LEAGUE_LINKS, PUBLIC_NAV, SITE } from "@/lib/constants/site";

/** Static routes plus published seasons, tournaments, teams and (the first 500) active players. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const fixed = [...PUBLIC_NAV.map((n) => n.href as string), ...LEAGUE_LINKS.map((n) => n.href as string).filter((h) => h !== "/track-application"), "/register-player"];
  let dynamic: string[] = [];
  try {
    const e = await getSitemapEntities();
    dynamic = [...e.seasons.map((i) => `/seasons/${i}`), ...e.tournaments.map((i) => `/tournaments/${i}`), ...e.teams.map((i) => `/teams/${i}`), ...e.players.map((i) => `/players/${i}`)];
  } catch (err) {
    console.error("[sitemap] league entities unavailable", err instanceof Error ? err.message : "unknown");
  }
  try {
    const [matches, news, videos] = await Promise.all([getPublicMatches({ limit: 500 }), getPublicNewsList(100), getPublicVideoList(100)]);
    dynamic.push(...matches.map((m) => `/matches/${m.match.id}`), ...news.map((n) => `/news/${n.id}`), ...videos.map((v) => `/videos/${v.id}`));
  } catch (err) {
    console.error("[sitemap] match and content entities unavailable", err instanceof Error ? err.message : "unknown");
  }
  return [...fixed, ...dynamic].map((path) => ({
    url: `${SITE.url}${path === "/" ? "" : path}`,
    changeFrequency: path === "/live" ? "always" : "daily",
    priority: path === "/" ? 1 : fixed.includes(path) ? 0.7 : 0.5,
  }));
}
