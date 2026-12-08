import type { PlayerMatchStat } from "@/domain/scoring/performance";

/** One finalized match as the aggregator sees it. */
export interface StatsMatch {
  matchId: string;
  playerStats: readonly PlayerMatchStat[];
  manOfTheMatchId: string | null;
  mvpId: string | null;
}

export interface BattingRow {
  playerId: string; name: string; teamId: string; matches: number; innings: number; notOuts: number; runs: number; balls: number;
  highest: number; highestNotOut: boolean; average: number | null; strikeRate: number; fours: number; sixes: number; fifties: number; hundreds: number; ducks: number;
}
export interface BowlingRow {
  playerId: string; name: string; teamId: string; matches: number; innings: number; legalBalls: number; runs: number; wickets: number; maidens: number;
  best: { wickets: number; runs: number } | null; average: number | null; economy: number; strikeRate: number | null; threeWickets: number; fiveWickets: number;
}
export interface FieldingRow { playerId: string; name: string; teamId: string; matches: number; catches: number; stumpings: number; runOuts: number; total: number }
export interface AwardRow { playerId: string; name: string; teamId: string; matches: number; manOfTheMatch: number; mvp: number; points: number }

export interface TournamentStats {
  matches: number;
  batting: BattingRow[]; bowling: BowlingRow[]; fielding: FieldingRow[]; awards: AwardRow[];
}

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Qualification minimums for rate statistics, so one lucky ball cannot top a leaderboard. Shown on the page. */
export const QUALIFY = { strikeRateBalls: 20, economyBalls: 12, bowlingAverageWickets: 1 } as const;

export function aggregateTournamentStats(matches: readonly StatsMatch[]): TournamentStats {
  const bat = new Map<string, BattingRow>();
  const bowl = new Map<string, BowlingRow>();
  const field = new Map<string, FieldingRow>();
  const award = new Map<string, AwardRow>();
  const names = new Map<string, { name: string; teamId: string }>();

  for (const m of matches) {
    for (const s of m.playerStats) {
      names.set(s.playerId, { name: s.name, teamId: s.teamId });
      const a = award.get(s.playerId) ?? { playerId: s.playerId, name: s.name, teamId: s.teamId, matches: 0, manOfTheMatch: 0, mvp: 0, points: 0 };
      a.matches += 1; a.points += s.points; a.name = s.name; a.teamId = s.teamId;
      award.set(s.playerId, a);

      if (s.bat) {
        const r = bat.get(s.playerId) ?? { playerId: s.playerId, name: s.name, teamId: s.teamId, matches: 0, innings: 0, notOuts: 0, runs: 0, balls: 0, highest: -1, highestNotOut: false, average: null, strikeRate: 0, fours: 0, sixes: 0, fifties: 0, hundreds: 0, ducks: 0 };
        r.name = s.name; r.teamId = s.teamId;
        r.innings += 1; r.runs += s.bat.runs; r.balls += s.bat.balls; r.fours += s.bat.fours; r.sixes += s.bat.sixes;
        if (!s.bat.out) r.notOuts += 1;
        if (s.bat.runs > r.highest || (s.bat.runs === r.highest && !s.bat.out && !r.highestNotOut)) { r.highest = s.bat.runs; r.highestNotOut = !s.bat.out; }
        if (s.bat.runs >= 100) r.hundreds += 1; else if (s.bat.runs >= 50) r.fifties += 1;
        if (s.bat.out && s.bat.runs === 0) r.ducks += 1;
        bat.set(s.playerId, r);
      }
      if (s.bowl && s.bowl.legalBalls > 0) {
        const r = bowl.get(s.playerId) ?? { playerId: s.playerId, name: s.name, teamId: s.teamId, matches: 0, innings: 0, legalBalls: 0, runs: 0, wickets: 0, maidens: 0, best: null, average: null, economy: 0, strikeRate: null, threeWickets: 0, fiveWickets: 0 };
        r.name = s.name; r.teamId = s.teamId;
        r.innings += 1; r.legalBalls += s.bowl.legalBalls; r.runs += s.bowl.runs; r.wickets += s.bowl.wickets; r.maidens += s.bowl.maidens;
        if (!r.best || s.bowl.wickets > r.best.wickets || (s.bowl.wickets === r.best.wickets && s.bowl.runs < r.best.runs)) r.best = { wickets: s.bowl.wickets, runs: s.bowl.runs };
        if (s.bowl.wickets >= 5) r.fiveWickets += 1; else if (s.bowl.wickets >= 3) r.threeWickets += 1;
        bowl.set(s.playerId, r);
      }
      if (s.catches || s.stumpings || s.runOuts) {
        const r = field.get(s.playerId) ?? { playerId: s.playerId, name: s.name, teamId: s.teamId, matches: 0, catches: 0, stumpings: 0, runOuts: 0, total: 0 };
        r.name = s.name; r.teamId = s.teamId;
        r.catches += s.catches; r.stumpings += s.stumpings; r.runOuts += s.runOuts; r.total = r.catches + r.stumpings + r.runOuts;
        field.set(s.playerId, r);
      }
    }
    if (m.manOfTheMatchId) { const a = award.get(m.manOfTheMatchId); if (a) a.manOfTheMatch += 1; }
    if (m.mvpId) { const a = award.get(m.mvpId); if (a) a.mvp += 1; }
  }

  // matches played for batting / bowling / fielding rows = matches where the player has a line
  const played = new Map([...award.values()].map((a) => [a.playerId, a.matches]));
  const batting = [...bat.values()].map((r) => {
    const dismissals = r.innings - r.notOuts;
    return { ...r, matches: played.get(r.playerId) ?? r.innings, average: dismissals > 0 ? r2(r.runs / dismissals) : null, strikeRate: r.balls ? r2((r.runs / r.balls) * 100) : 0 };
  });
  const bowling = [...bowl.values()].map((r) => ({
    ...r, matches: played.get(r.playerId) ?? r.innings,
    average: r.wickets > 0 ? r2(r.runs / r.wickets) : null, economy: r.legalBalls ? r2((r.runs / r.legalBalls) * 6) : 0, strikeRate: r.wickets > 0 ? r2(r.legalBalls / r.wickets) : null,
  }));
  const fielding = [...field.values()].map((r) => ({ ...r, matches: played.get(r.playerId) ?? 0 }));
  return { matches: matches.length, batting, bowling, fielding, awards: [...award.values()] };
}

// ---------- leaderboards ----------
export type Leaderboard<T> = { rows: T[] };
const top = <T>(rows: T[], cmp: (a: T, b: T) => number, n: number, keep: (r: T) => boolean = () => true) => rows.filter(keep).sort(cmp).slice(0, n);
const nm = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);

export interface Leaderboards {
  mostRuns: BattingRow[]; highestScores: BattingRow[]; bestAverage: BattingRow[]; bestStrikeRate: BattingRow[]; mostFours: BattingRow[]; mostSixes: BattingRow[]; mostFifties: BattingRow[];
  mostWickets: BowlingRow[]; bestBowling: BowlingRow[]; bestEconomy: BowlingRow[]; bestBowlingAverage: BowlingRow[]; mostMaidens: BowlingRow[];
  mostCatches: FieldingRow[]; mostDismissals: FieldingRow[];
  mostManOfTheMatch: AwardRow[]; mostMvp: AwardRow[]; topPerformers: AwardRow[];
}

/** Every leaderboard, already sorted and limited. Ties are broken by a second, meaningful statistic and finally by name (stable). */
export function buildLeaderboards(s: TournamentStats, n = 10): Leaderboards {
  const b = s.batting, w = s.bowling;
  return {
    mostRuns: top(b, (x, y) => y.runs - x.runs || (y.average ?? 0) - (x.average ?? 0) || nm(x, y), n, (x) => x.runs > 0),
    highestScores: top(b, (x, y) => y.highest - x.highest || Number(y.highestNotOut) - Number(x.highestNotOut) || nm(x, y), n, (x) => x.highest > 0),
    bestAverage: top(b, (x, y) => (y.average ?? 0) - (x.average ?? 0) || y.runs - x.runs || nm(x, y), n, (x) => x.average !== null && x.runs > 0),
    bestStrikeRate: top(b, (x, y) => y.strikeRate - x.strikeRate || y.runs - x.runs || nm(x, y), n, (x) => x.balls >= QUALIFY.strikeRateBalls),
    mostFours: top(b, (x, y) => y.fours - x.fours || y.runs - x.runs || nm(x, y), n, (x) => x.fours > 0),
    mostSixes: top(b, (x, y) => y.sixes - x.sixes || y.runs - x.runs || nm(x, y), n, (x) => x.sixes > 0),
    mostFifties: top(b, (x, y) => (y.fifties + y.hundreds) - (x.fifties + x.hundreds) || y.runs - x.runs || nm(x, y), n, (x) => x.fifties + x.hundreds > 0),
    mostWickets: top(w, (x, y) => y.wickets - x.wickets || (x.average ?? 1e9) - (y.average ?? 1e9) || nm(x, y), n, (x) => x.wickets > 0),
    bestBowling: top(w, (x, y) => (y.best?.wickets ?? 0) - (x.best?.wickets ?? 0) || (x.best?.runs ?? 1e9) - (y.best?.runs ?? 1e9) || nm(x, y), n, (x) => (x.best?.wickets ?? 0) > 0),
    bestEconomy: top(w, (x, y) => x.economy - y.economy || y.wickets - x.wickets || nm(x, y), n, (x) => x.legalBalls >= QUALIFY.economyBalls),
    bestBowlingAverage: top(w, (x, y) => (x.average ?? 1e9) - (y.average ?? 1e9) || y.wickets - x.wickets || nm(x, y), n, (x) => x.wickets >= QUALIFY.bowlingAverageWickets),
    mostMaidens: top(w, (x, y) => y.maidens - x.maidens || y.wickets - x.wickets || nm(x, y), n, (x) => x.maidens > 0),
    mostCatches: top(s.fielding, (x, y) => y.catches - x.catches || y.total - x.total || nm(x, y), n, (x) => x.catches > 0),
    mostDismissals: top(s.fielding, (x, y) => y.total - x.total || y.catches - x.catches || nm(x, y), n, (x) => x.total > 0),
    mostManOfTheMatch: top(s.awards, (x, y) => y.manOfTheMatch - x.manOfTheMatch || y.points - x.points || nm(x, y), n, (x) => x.manOfTheMatch > 0),
    mostMvp: top(s.awards, (x, y) => y.mvp - x.mvp || y.points - x.points || nm(x, y), n, (x) => x.mvp > 0),
    topPerformers: top(s.awards, (x, y) => y.points - x.points || y.matches - x.matches || nm(x, y), n, (x) => x.points > 0),
  };
}
