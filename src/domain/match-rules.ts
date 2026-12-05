import type { Lineup, Match, MatchStatus } from "@/types/match";

export const MATCH_STATUS_LABELS: Record<MatchStatus, string> = {
  scheduled: "Scheduled", live: "Live", innings_break: "Innings break", completed: "Completed", abandoned: "Abandoned", postponed: "Postponed", cancelled: "Cancelled",
};

/**
 * Forward-only except postponement, which returns to "scheduled" when the match is rescheduled.
 * "Upcoming" is not stored: it is a scheduled match that has not started yet (see isUpcoming), so there is exactly one
 * source of truth for "not started".
 */
export const MATCH_TRANSITIONS: Record<MatchStatus, readonly MatchStatus[]> = {
  scheduled: ["live", "postponed", "cancelled", "abandoned"],
  postponed: ["scheduled", "cancelled"],
  live: ["innings_break", "completed", "abandoned"],
  innings_break: ["live", "completed", "abandoned"],
  completed: [],
  abandoned: [],
  cancelled: [],
};
export const canTransitionMatch = (from: MatchStatus, to: MatchStatus) => MATCH_TRANSITIONS[from].includes(to);

/** Teams, the schedule and the Playing XI can only change before the first ball. */
export const isBeforeStart = (s: MatchStatus) => s === "scheduled" || s === "postponed";
export const isInPlay = (s: MatchStatus) => s === "live" || s === "innings_break";
export const isClosed = (s: MatchStatus) => s === "completed" || s === "abandoned" || s === "cancelled";
export const isUpcoming = (m: Pick<Match, "status" | "startsAt">, now: Date = new Date()) => m.status === "scheduled" && new Date(m.startsAt).getTime() >= now.getTime();

export const MAX_RESERVES = 5;

const PRESETS: Record<number, string> = { 8: "T8", 10: "T10", 12: "T12", 20: "T20", 50: "ODI" };
/** A label for display only. The overs number is the real setting, so any value (e.g. 7 overs) is allowed. */
export const formatLabelFor = (overs: number) => PRESETS[overs] ?? `${overs} overs`;
export const FORMAT_PRESETS = [8, 10, 12, 20, 50] as const;

export interface LineupCheck { xiIds: string[]; reserveIds: string[]; captainId: string; wicketkeeperId: string }

/**
 * Checks a Playing XI against the team's squad. `squadIds` is the set of players that really belong to this team in this
 * season (approved, active, assigned), loaded by the server. Returns a user-facing message or null.
 */
export function validateLineup(l: LineupCheck, squadIds: ReadonlySet<string>, playersPerSide: number): string | null {
  if (l.xiIds.length !== playersPerSide) return `Select exactly ${playersPerSide} players for the playing XI (${l.xiIds.length} selected).`;
  if (l.reserveIds.length > MAX_RESERVES) return `At most ${MAX_RESERVES} reserve players can be named.`;
  const all = [...l.xiIds, ...l.reserveIds];
  if (new Set(all).size !== all.length) return "A player cannot be selected twice.";
  const stranger = all.find((id) => !squadIds.has(id));
  if (stranger) return "Every selected player must be in this team's squad for the season.";
  if (!l.xiIds.includes(l.captainId)) return "The captain must be one of the playing XI.";
  if (!l.xiIds.includes(l.wicketkeeperId)) return "The wicketkeeper must be one of the playing XI.";
  return null;
}

export type Readiness = { ready: true } | { ready: false; missing: string[] };

/** Everything that must be true before the first ball. Used by the start button and re-checked by the server. */
export function checkReadiness(m: Pick<Match, "status" | "published" | "teamAId" | "teamBId" | "lineups" | "toss" | "rules" | "hasScorer">): Readiness {
  const missing: string[] = [];
  if (m.status !== "scheduled") missing.push("The match must be scheduled (not postponed, cancelled or already started).");
  if (!m.published) missing.push("Publish the match so the public can follow it.");
  if (m.teamAId === m.teamBId) missing.push("Two different teams are required.");
  for (const id of [m.teamAId, m.teamBId]) {
    const l: Lineup | undefined = m.lineups[id];
    if (!l || l.xi.length !== m.rules.playersPerSide) missing.push(`Playing XI for ${id} is incomplete.`);
  }
  if (!m.toss) missing.push("Record the toss.");
  if (!(m.rules.oversPerInnings >= 1)) missing.push("Set the number of overs.");
  if (!m.hasScorer) missing.push("Assign a scorer.");
  return missing.length ? { ready: false, missing } : { ready: true };
}

export function battingFirstFrom(toss: { winnerTeamId: string; decision: "bat" | "bowl" }, teamAId: string, teamBId: string): string {
  const other = toss.winnerTeamId === teamAId ? teamBId : teamAId;
  return toss.decision === "bat" ? toss.winnerTeamId : other;
}

export interface FixtureLite { id: string; teamAId: string; teamBId: string; startsAt: string; status: MatchStatus; tournamentId: string; stageType: string }

export const TEAM_CLASH_HOURS = 3;

/**
 * Returns a message when the proposed match clashes with an existing one: the same pair meeting more often than the
 * tournament's legs allow (league stage only), or either team already playing within TEAM_CLASH_HOURS.
 * Cancelled matches never block; `ignoreId` lets an edit ignore itself.
 */
export function fixtureConflict(
  proposed: { teamAId: string; teamBId: string; startsAt: string; tournamentId: string; stageType: string },
  existing: readonly FixtureLite[], legs: number | null, ignoreId?: string,
): string | null {
  const live = existing.filter((m) => m.id !== ignoreId && m.status !== "cancelled");
  const t = new Date(proposed.startsAt).getTime();
  for (const m of live) {
    if (m.status === "postponed") continue;
    const shared = [m.teamAId, m.teamBId].some((id) => id === proposed.teamAId || id === proposed.teamBId);
    if (shared && Math.abs(new Date(m.startsAt).getTime() - t) < TEAM_CLASH_HOURS * 3600_000) return "One of these teams already plays another match at about the same time.";
  }
  if (proposed.stageType === "league" && legs !== null) {
    const pair = (a: string, b: string) => [a, b].sort().join("|");
    const same = live.filter((m) => m.tournamentId === proposed.tournamentId && m.stageType === "league" && pair(m.teamAId, m.teamBId) === pair(proposed.teamAId, proposed.teamBId));
    if (same.length >= legs) return legs === 1 ? "These two teams already have a league match in this tournament." : `These two teams already meet ${legs} times in this tournament.`;
  }
  return null;
}
