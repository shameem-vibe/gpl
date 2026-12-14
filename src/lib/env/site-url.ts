/**
 * The public address of the website, used for the sitemap, robots.txt and Open Graph links.
 * Order: NEXT_PUBLIC_SITE_URL, then Vercel's own production address (VERCEL_PROJECT_PRODUCTION_URL, which Vercel sets for
 * you), then localhost for development. A trailing slash is removed so links never contain "//".
 */
export function resolveSiteUrl(env: Record<string, string | undefined>): string {
  const explicit = (env.NEXT_PUBLIC_SITE_URL ?? "").trim();
  const vercel = (env.VERCEL_PROJECT_PRODUCTION_URL ?? "").trim();
  const raw = explicit || (vercel ? `https://${vercel}` : "http://localhost:3000");
  return raw.replace(/\/+$/, "");
}
