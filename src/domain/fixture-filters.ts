import type { Match } from "@/types/match";

/** Filters for the public Fixtures page. Every field is optional; an empty filter keeps every match. */
export interface FixtureFilter {
  tournamentId?: string;
  teamId?: string;
  venue?: string;
  /** Inclusive, `YYYY-MM-DD` in Bangladesh time. */
  from?: string;
  to?: string;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
export const isIsoDate = (v: unknown): v is string => typeof v === "string" && DATE.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));

/** The calendar day (Asia/Dhaka, UTC+6, no DST) an ISO instant falls on. A late-evening match must not slip to the previous day. */
export function dhakaDay(iso: string): string {
  return new Date(new Date(iso).getTime() + 6 * 3600_000).toISOString().slice(0, 10);
}

export function matchesFilter(m: Pick<Match, "tournamentId" | "teamAId" | "teamBId" | "venue" | "startsAt">, f: FixtureFilter): boolean {
  if (f.tournamentId && m.tournamentId !== f.tournamentId) return false;
  if (f.teamId && m.teamAId !== f.teamId && m.teamBId !== f.teamId) return false;
  if (f.venue && m.venue !== f.venue) return false;
  if (f.from || f.to) {
    const d = dhakaDay(m.startsAt);
    if (f.from && d < f.from) return false;
    if (f.to && d > f.to) return false;
  }
  return true;
}

export const hasFilter = (f: FixtureFilter) => Boolean(f.tournamentId || f.teamId || f.venue || f.from || f.to);

/** Parses untrusted query-string values. Unknown or malformed values are dropped rather than trusted. */
export function parseFixtureFilter(q: Record<string, string | undefined>, known: { teamIds: ReadonlySet<string>; venues: ReadonlySet<string>; tournamentIds: ReadonlySet<string> }): FixtureFilter {
  const f: FixtureFilter = {};
  if (q.tournament && known.tournamentIds.has(q.tournament)) f.tournamentId = q.tournament;
  if (q.team && known.teamIds.has(q.team)) f.teamId = q.team;
  if (q.venue && known.venues.has(q.venue)) f.venue = q.venue;
  if (isIsoDate(q.from)) f.from = q.from;
  if (isIsoDate(q.to)) f.to = q.to;
  if (f.from && f.to && f.from > f.to) [f.from, f.to] = [f.to, f.from];
  return f;
}
