/** Pure id helpers. Ids are URL slugs (SEO-friendly) and double as Firestore document ids. */

export const ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,79}$/;
export const isValidId = (v: string) => ID_PATTERN.test(v);

/** ASCII slug. Non-latin names (e.g. Bengali) produce an empty slug, so callers pass a fallback. */
export function slugify(input: string, fallback: string, max = 48): string {
  const s = input
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, max)
    .replace(/-+$/g, "");
  return s || fallback;
}

/** Deterministic participation ids: a second registration of the same pair hits the same document. */
export const seasonTeamId = (seasonId: string, teamId: string) => `${seasonId}_${teamId}`;
export const seasonPlayerId = (seasonId: string, playerId: string) => `${seasonId}_${playerId}`;
