import { currentInnings } from "@/domain/scoring/engine";
import { computeResult } from "@/domain/scoring/result";
import type { ScoreState, ScoringContext } from "@/domain/scoring/types";
import type { LiveScore } from "@/types/match";

/** The compact scoreboard stored on the match document. Derived from the state alone, so it can always be rebuilt. */
export function liveSummary(state: ScoreState, ctx: ScoringContext, names: Record<string, string>): LiveScore {
  const i = currentInnings(state);
  const provisional = computeResult(state, ctx, names);
  return {
    phase: state.phase,
    inningsNumber: i?.number ?? 0,
    battingTeamId: i?.battingTeamId ?? null,
    runs: i?.runs ?? 0, wickets: i?.wickets ?? 0, legalBalls: i?.legalBalls ?? 0,
    target: i?.target ?? null,
    strikerId: i?.strikerId ?? null, nonStrikerId: i?.nonStrikerId ?? null, bowlerId: i?.bowlerId ?? null,
    thisOver: i ? [...i.currentOver.labels] : [],
    innings: state.innings.map((x) => ({ teamId: x.battingTeamId, runs: x.runs, wickets: x.wickets, legalBalls: x.legalBalls, isSuperOver: x.isSuperOver })),
    lastSeq: state.lastSeq,
    provisionalResult: provisional?.text ?? null,
  };
}

/** Which stored match status the scoring phase implies while the match is in play. */
export const statusForPhase = (phase: ScoreState["phase"]): "live" | "innings_break" => (phase === "innings_break" ? "innings_break" : "live");
