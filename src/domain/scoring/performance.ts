import type { InningsState, ScoreState } from "@/domain/scoring/types";

/**
 * Per-player figures for ONE match, derived from the final scorecard. Stored on the match when it is finalized, so tournament
 * statistics are an aggregation of match documents (a handful of reads) instead of a re-read of every scorecard.
 * Super-over innings are left out: they decide a tie but are not part of a player's tournament figures.
 */
export interface PlayerMatchStat {
  playerId: string; name: string; teamId: string;
  /** null when the player did not bat. `out` is false for "not out" (and for retired hurt). */
  bat: { runs: number; balls: number; fours: number; sixes: number; out: boolean } | null;
  /** null when the player did not bowl. */
  bowl: { legalBalls: number; runs: number; wickets: number; maidens: number } | null;
  catches: number; stumpings: number; runOuts: number;
  /** Performance points (see POINTS). Used for the MVP suggestion and the points leaderboard. */
  points: number;
}

/**
 * The performance index. Deliberately simple and published on the site so nobody has to guess how an MVP was chosen.
 * Batting: runs, boundary bonuses and milestones. Bowling: wickets dominate, then maidens. Fielding: dismissals.
 */
export const POINTS = {
  run: 1, four: 1, six: 2, fifty: 10, hundred: 25, duck: -5,
  wicket: 25, maiden: 8, threeWickets: 10, fiveWickets: 20,
  catch: 10, stumping: 10, runOut: 10,
} as const;

export function battingPoints(b: { runs: number; fours: number; sixes: number; out: boolean }): number {
  let p = b.runs * POINTS.run + b.fours * POINTS.four + b.sixes * POINTS.six;
  if (b.runs >= 100) p += POINTS.hundred; else if (b.runs >= 50) p += POINTS.fifty;
  if (b.out && b.runs === 0) p += POINTS.duck;
  return p;
}
export function bowlingPoints(b: { wickets: number; maidens: number }): number {
  let p = b.wickets * POINTS.wicket + b.maidens * POINTS.maiden;
  if (b.wickets >= 5) p += POINTS.fiveWickets; else if (b.wickets >= 3) p += POINTS.threeWickets;
  return p;
}

export interface RosterEntry { name: string; teamId: string }

/**
 * @param roster every player of both lineups (playing XI first). Everyone in the XI gets a line, even with no contribution, so
 *   "matches played" is right. Players outside the roster who appear in the scorecard (should not happen) are still counted.
 */
export function buildPlayerMatchStats(state: ScoreState, roster: Readonly<Record<string, RosterEntry>>, xiIds: readonly string[]): PlayerMatchStat[] {
  const lines = new Map<string, PlayerMatchStat>();
  const line = (id: string, fallbackTeam: string): PlayerMatchStat => {
    let l = lines.get(id);
    if (!l) { l = { playerId: id, name: roster[id]?.name ?? id, teamId: roster[id]?.teamId ?? fallbackTeam, bat: null, bowl: null, catches: 0, stumpings: 0, runOuts: 0, points: 0 }; lines.set(id, l); }
    return l;
  };
  for (const id of xiIds) line(id, roster[id]?.teamId ?? "");

  const real = state.innings.filter((i: InningsState) => !i.isSuperOver);
  for (const inn of real) {
    for (const b of Object.values(inn.batters)) {
      const l = line(b.playerId, inn.battingTeamId);
      const prev = l.bat ?? { runs: 0, balls: 0, fours: 0, sixes: 0, out: false };
      l.bat = { runs: prev.runs + b.runs, balls: prev.balls + b.balls, fours: prev.fours + b.fours, sixes: prev.sixes + b.sixes, out: prev.out || b.out !== null };
      if (b.out?.fielderId) {
        const f = line(b.out.fielderId, inn.bowlingTeamId);
        if (b.out.type === "caught") f.catches += 1;
        else if (b.out.type === "stumped") f.stumpings += 1;
        else if (b.out.type === "run_out") f.runOuts += 1;
      }
    }
    for (const w of Object.values(inn.bowlers)) {
      const l = line(w.playerId, inn.bowlingTeamId);
      const prev = l.bowl ?? { legalBalls: 0, runs: 0, wickets: 0, maidens: 0 };
      l.bowl = { legalBalls: prev.legalBalls + w.legalBalls, runs: prev.runs + w.runs, wickets: prev.wickets + w.wickets, maidens: prev.maidens + w.maidens };
    }
  }
  // Points are computed per innings-level line (a player bats at most once in a normal match), summed here.
  for (const l of lines.values()) {
    l.points = (l.bat ? battingPoints(l.bat) : 0) + (l.bowl ? bowlingPoints(l.bowl) : 0) + l.catches * POINTS.catch + l.stumpings * POINTS.stumping + l.runOuts * POINTS.runOut;
  }
  return [...lines.values()].sort((a, b) => b.points - a.points || a.name.localeCompare(b.name));
}

export interface AwardSuggestion { playerId: string; name: string; teamId: string; points: number }

/**
 * Suggestions only; the administrator decides. MVP = highest performance points in the match. Man of the Match = highest points
 * among the WINNING side (when there is a winner), because the award traditionally goes to the winning team's best player.
 * Ties go to the player with more wickets + runs, then name, so the suggestion is stable.
 */
export function suggestAwards(stats: readonly PlayerMatchStat[], winnerTeamId: string | null): { manOfTheMatch: AwardSuggestion | null; mvp: AwardSuggestion | null } {
  const rank = (a: PlayerMatchStat, b: PlayerMatchStat) =>
    b.points - a.points || ((b.bat?.runs ?? 0) + (b.bowl?.wickets ?? 0)) - ((a.bat?.runs ?? 0) + (a.bowl?.wickets ?? 0)) || a.name.localeCompare(b.name);
  const sorted = [...stats].filter((s) => s.points > 0 || s.bat || s.bowl).sort(rank);
  const pick = (s: PlayerMatchStat | undefined): AwardSuggestion | null => (s ? { playerId: s.playerId, name: s.name, teamId: s.teamId, points: s.points } : null);
  const mvp = pick(sorted[0]);
  const mom = winnerTeamId ? pick(sorted.find((s) => s.teamId === winnerTeamId)) : mvp;
  return { manOfTheMatch: mom ?? mvp, mvp };
}

/** The shape of a match's lineups, so these helpers need no import from the match types. */
interface HasLineups { lineups: Record<string, { xi: { id: string; name: string }[]; reserves: { id: string; name: string }[] }> }
/** Everyone named in either lineup (playing XI and reserves), by id. */
export const rosterOf = (m: HasLineups): Record<string, RosterEntry> =>
  Object.fromEntries(Object.entries(m.lineups).flatMap(([teamId, l]) => [...l.xi, ...l.reserves].map((p) => [p.id, { name: p.name, teamId }] as const)));
export const xiOf = (m: HasLineups): string[] => Object.values(m.lineups).flatMap((l) => l.xi.map((p) => p.id));
