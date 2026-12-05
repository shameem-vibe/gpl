import type { ScoringContext } from "@/domain/scoring/types";
import type { Match } from "@/types/match";

/** Why a match cannot be scored yet (no toss recorded). */
export class NotReadyError extends Error {}

/** Scoring context from a stored match: rules, who bats first and the two playing XIs. Shared by the server and the console. */
export function contextOf(m: Match): ScoringContext {
  if (!m.battingFirstTeamId) throw new NotReadyError("The toss has not been recorded.");
  const squad = (id: string) => ({ xi: (m.lineups[id]?.xi ?? []).map((p) => p.id), reserves: (m.lineups[id]?.reserves ?? []).map((p) => p.id) });
  return { rules: m.rules, teamAId: m.teamAId, teamBId: m.teamBId, battingFirstTeamId: m.battingFirstTeamId, squads: { [m.teamAId]: squad(m.teamAId), [m.teamBId]: squad(m.teamBId) } };
}

export const playerNames = (m: Pick<Match, "lineups">): Record<string, string> =>
  Object.fromEntries(Object.values(m.lineups).flatMap((l) => [...l.xi, ...l.reserves].map((p) => [p.id, p.name])));
