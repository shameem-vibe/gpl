import { BALLS_PER_OVER, type InningsState, type ScoreState, type ScoringContext } from "@/domain/scoring/types";

export const RESULT_TYPES = ["win_by_runs", "win_by_wickets", "super_over", "tie", "no_result", "abandoned"] as const;
export type ResultType = (typeof RESULT_TYPES)[number];

export interface MatchResultCalc {
  type: ResultType;
  winnerTeamId: string | null;
  margin: number | null;
  marginUnit: "runs" | "wickets" | null;
  text: string;
}

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

/** True when an innings ended early, short of the tournament's minimum overs, without a chase or an all-out. */
function shortOfMinimum(i: InningsState, minOvers: number | null): boolean {
  if (minOvers === null || i.isSuperOver) return false;
  if (i.endReason === "all_out" || i.endReason === "target" || i.endReason === "overs") return false;
  return i.legalBalls < minOvers * BALLS_PER_OVER;
}

/**
 * The result the scorecard implies, or null while the match is undecided. This is a PROPOSAL: it is only stored when an
 * administrator finalizes the match. `names` maps team ids to display names.
 */
export function computeResult(state: ScoreState, ctx: ScoringContext, names: Record<string, string>): MatchResultCalc | null {
  const [first, second] = state.innings;
  if (!first || !second || first.status !== "completed" || second.status !== "completed") return null;
  const n = (id: string) => names[id] ?? "Team";
  if (shortOfMinimum(first, ctx.rules.minOversForResult) || shortOfMinimum(second, ctx.rules.minOversForResult)) {
    return { type: "no_result", winnerTeamId: null, margin: null, marginUnit: null, text: "No result (minimum overs not reached)" };
  }
  if (second.runs > first.runs) {
    const wk = second.maxWickets - second.wickets;
    return { type: "win_by_wickets", winnerTeamId: second.battingTeamId, margin: wk, marginUnit: "wickets", text: `${n(second.battingTeamId)} won by ${plural(wk, "wicket")}` };
  }
  if (second.runs < first.runs) {
    const m = first.runs - second.runs;
    return { type: "win_by_runs", winnerTeamId: first.battingTeamId, margin: m, marginUnit: "runs", text: `${n(first.battingTeamId)} won by ${plural(m, "run")}` };
  }
  // scores level
  const [so1, so2] = [state.innings[2], state.innings[3]];
  if (ctx.rules.superOver) {
    if (!so1 || !so2 || so1.status !== "completed" || so2.status !== "completed") return null;
    if (so1.runs !== so2.runs) {
      const w = so1.runs > so2.runs ? so1 : so2;
      return { type: "super_over", winnerTeamId: w.battingTeamId, margin: null, marginUnit: null, text: `${n(w.battingTeamId)} won the Super Over` };
    }
  }
  return { type: "tie", winnerTeamId: null, margin: null, marginUnit: null, text: "Match tied" };
}

export interface TeamMatchStats { runsScored: number; ballsFaced: number; runsConceded: number; ballsBowled: number }

/**
 * Net-run-rate inputs for a finished match (super-over innings never count). A side bowled out faces its FULL quota of
 * overs for NRR purposes, as in international cricket; a successful chase uses the balls actually faced.
 */
export function matchStats(state: ScoreState, ctx: ScoringContext): Record<string, TeamMatchStats> {
  const out: Record<string, TeamMatchStats> = {
    [ctx.teamAId]: { runsScored: 0, ballsFaced: 0, runsConceded: 0, ballsBowled: 0 },
    [ctx.teamBId]: { runsScored: 0, ballsFaced: 0, runsConceded: 0, ballsBowled: 0 },
  };
  const quota = ctx.rules.oversPerInnings * BALLS_PER_OVER;
  for (const i of state.innings.filter((x) => !x.isSuperOver)) {
    const faced = i.endReason === "all_out" ? quota : i.legalBalls;
    const bat = out[i.battingTeamId], bowl = out[i.bowlingTeamId];
    if (!bat || !bowl) continue;
    bat.runsScored += i.runs; bat.ballsFaced += faced;
    bowl.runsConceded += i.runs; bowl.ballsBowled += faced;
  }
  return out;
}
