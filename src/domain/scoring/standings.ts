import type { TeamMatchStats } from "@/domain/scoring/result";
import { BALLS_PER_OVER } from "@/domain/scoring/types";

/** What finalization stores on a match so the table can be rebuilt from results alone (history survives later edits). */
export interface FinalizedResult {
  teamAId: string; teamBId: string;
  type: "win_by_runs" | "win_by_wickets" | "super_over" | "tie" | "no_result" | "abandoned";
  winnerTeamId: string | null;
  points: Record<string, number>;
  stats: Record<string, TeamMatchStats> | null;
}

export interface StandingRow {
  teamId: string; played: number; won: number; lost: number; tied: number; noResult: number; points: number;
  runsScored: number; ballsFaced: number; runsConceded: number; ballsBowled: number; nrr: number;
}

export interface PointsConfig { win: number; tie: number; noResult: number; loss: number }

/** Points each side earns for a result. Abandoned counts as no result. */
export function pointsFor(type: FinalizedResult["type"], winnerTeamId: string | null, teamAId: string, teamBId: string, c: PointsConfig): Record<string, number> {
  if (type === "tie") return { [teamAId]: c.tie, [teamBId]: c.tie };
  if (type === "no_result" || type === "abandoned") return { [teamAId]: c.noResult, [teamBId]: c.noResult };
  const loser = winnerTeamId === teamAId ? teamBId : teamAId;
  return { [winnerTeamId ?? teamAId]: c.win, [loser]: c.loss };
}

/** Run rate over a number of balls, expressed per over. Zero balls -> 0. */
const rate = (runs: number, balls: number) => (balls > 0 ? (runs / balls) * BALLS_PER_OVER : 0);
export const netRunRate = (r: Pick<StandingRow, "runsScored" | "ballsFaced" | "runsConceded" | "ballsBowled">) =>
  Math.round((rate(r.runsScored, r.ballsFaced) - rate(r.runsConceded, r.ballsBowled)) * 1000) / 1000;

/**
 * Rebuilds the table from finalized results only. Sorting: points, then wins, then NRR, then team id (stable).
 * No-result and abandoned matches count as played with no-result points and add nothing to NRR.
 */
export function computeStandings(teamIds: readonly string[], results: readonly FinalizedResult[]): StandingRow[] {
  const rows = new Map<string, StandingRow>(teamIds.map((id) => [id, {
    teamId: id, played: 0, won: 0, lost: 0, tied: 0, noResult: 0, points: 0, runsScored: 0, ballsFaced: 0, runsConceded: 0, ballsBowled: 0, nrr: 0,
  }]));
  for (const r of results) {
    for (const id of [r.teamAId, r.teamBId]) {
      const row = rows.get(id);
      if (!row) continue;
      row.played += 1;
      row.points += r.points[id] ?? 0;
      if (r.type === "tie") row.tied += 1;
      else if (r.type === "no_result" || r.type === "abandoned") row.noResult += 1;
      else if (r.winnerTeamId === id) row.won += 1;
      else row.lost += 1;
      const st = r.stats?.[id];
      if (st && r.type !== "no_result" && r.type !== "abandoned") {
        row.runsScored += st.runsScored; row.ballsFaced += st.ballsFaced; row.runsConceded += st.runsConceded; row.ballsBowled += st.ballsBowled;
      }
    }
  }
  const out = [...rows.values()].map((r) => ({ ...r, nrr: netRunRate(r) }));
  return out.sort((a, b) => b.points - a.points || b.won - a.won || b.nrr - a.nrr || a.teamId.localeCompare(b.teamId));
}
