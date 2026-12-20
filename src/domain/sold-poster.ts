import type { AuctionPlayer, AuctionTeam } from "@/types/auction";

/**
 * Everything the "sold" poster needs, taken from the auction record. Pure: the browser draws it, the tests check it.
 * Returns null unless the player really is sold to a team of this auction (a poster must never show a guess).
 */
export interface SoldPosterData {
  auctionName: string;
  playerId: string;
  playerName: string;
  photoUrl: string | null;
  village: string;
  /** Already translated for display, e.g. "ব্যাটসম্যান". */
  roleLabel: string;
  /** Admin-defined price category ("A", "Gold"), when the player has one. */
  category: string | null;
  basePrice: number;
  soldPrice: number;
  bidCount: number;
  team: { id: string; name: string; shortName: string; color: string; logoUrl: string | null };
}

export function buildSoldPoster(
  p: Pick<AuctionPlayer, "playerId" | "name" | "imageUrl" | "village" | "status" | "basePrice" | "soldPrice" | "soldToTeamId" | "bidCount" | "priceCategoryName">,
  teams: ReadonlyArray<Pick<AuctionTeam, "teamId" | "name" | "shortName" | "primaryColor" | "logoUrl">>,
  auctionName: string, roleLabel: string,
): SoldPosterData | null {
  if (p.status !== "sold" || p.soldPrice === null || p.soldPrice === undefined || !p.soldToTeamId) return null;
  const t = teams.find((x) => x.teamId === p.soldToTeamId);
  if (!t) return null;
  return {
    auctionName, playerId: p.playerId, playerName: p.name, photoUrl: p.imageUrl, village: p.village, roleLabel,
    category: p.priceCategoryName ?? null, basePrice: p.basePrice, soldPrice: p.soldPrice, bidCount: p.bidCount ?? 0,
    team: { id: t.teamId, name: t.name, shortName: t.shortName, color: t.primaryColor, logoUrl: t.logoUrl },
  };
}

/** 120000 -> "1,20,000" (the grouping used in Bangladesh). */
export const groupTaka = (n: number) => Math.round(n).toLocaleString("en-IN");

/** How far above the base price the player went, as a whole percent. null when there is no base price to compare with. */
export function premiumPercent(base: number, sold: number): number | null {
  if (!(base > 0)) return null;
  return Math.round(((sold - base) / base) * 100);
}

export function premiumLine(d: Pick<SoldPosterData, "basePrice" | "soldPrice">): string {
  const pct = premiumPercent(d.basePrice, d.soldPrice);
  if (pct === null) return "";
  if (pct <= 0) return `বেস প্রাইস ৳${groupTaka(d.basePrice)}-এই বিক্রি`;
  return `বেস প্রাইস ৳${groupTaka(d.basePrice)} থেকে +${pct}%`;
}

/** One or two letters for the picture placeholder: the first letters of the first two words. */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean).slice(0, 2);
  return parts.map((w) => Array.from(w)[0] ?? "").join("").toUpperCase() || "?";
}

export function posterFilename(d: Pick<SoldPosterData, "playerName" | "team">): string {
  const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return `GPL-sold-${slug(d.playerName) || "player"}-to-${slug(d.team.name) || "team"}.png`;
}

/** Deterministic 0..1 numbers from a string, so the same player always gets the same confetti. */
export function seededRandom(seed: string): () => number {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) { h = Math.imul(h ^ seed.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
  let a = h >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
