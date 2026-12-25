import { resolveSiteUrl } from "@/lib/env/site-url";

export const SITE = {
  name: "Gobindapur Premier League",
  short: "GPL",
  tagline: "Our Ground. Our Glory.",
  secondary: "One village. One game. One champion.",
  description:
    "The home of village cricket in Gobindapur, Bangladesh: live scores, fixtures, teams, players and the player auction.",
  url: resolveSiteUrl(process.env),
  contact: { email: "club.gobindapur@gmail.com", phone: "01788381680", location: "Gobindapur, Kaliganj, Satkhira" },
  social: { facebook: "#", youtube: "#" },
} as const;

export const PUBLIC_NAV = [
  { href: "/", label: "Home" },
  { href: "/matches", label: "Fixtures" },
  { href: "/live", label: "Live Score" },
  { href: "/teams", label: "Teams" },
  { href: "/players", label: "Players" },
  { href: "/stats", label: "Stats" },
  { href: "/points", label: "Points table" },
  // { href: "/auction", label: "Auction" },
  { href: "/videos", label: "Videos" },
  { href: "/news", label: "News" },
  { href: "/about", label: "About GPL" },
] as const;

export const PUBLIC_HEADER_NAV = PUBLIC_NAV.filter(({ href }) => href !== "/videos" && href !== "/news");

/** Extra league pages linked from the footer and sitemap. Kept out of the header, which has no room for more items. */
export const LEAGUE_LINKS = [
  { href: "/seasons", label: "Seasons" },
  { href: "/tournaments", label: "Tournaments" },
  { href: "/track-application", label: "Track application" },
] as const;
