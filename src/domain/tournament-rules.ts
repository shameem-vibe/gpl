import type { TournamentFormat, TournamentFormatConfig, TournamentStatus } from "@/types/league";

export const TOURNAMENT_TRANSITIONS: Record<TournamentStatus, readonly TournamentStatus[]> = {
  draft: ["upcoming", "cancelled"],
  upcoming: ["draft", "ongoing", "cancelled"],
  ongoing: ["completed", "cancelled"],
  completed: [],
  cancelled: [],
};

export const MIN_TEAMS = 2;
export const MAX_TEAMS = 32;

export type TournamentViolation = "invalid_transition" | "too_few_teams" | "too_many_teams";

export function checkTournamentStatusChange(
  from: TournamentStatus, to: TournamentStatus, teamCount: number, numberOfTeams: number,
): TournamentViolation | null {
  if (!TOURNAMENT_TRANSITIONS[from].includes(to)) return "invalid_transition";
  if (to === "upcoming" || to === "ongoing") {
    if (teamCount < MIN_TEAMS) return "too_few_teams";
    if (teamCount > numberOfTeams) return "too_many_teams";
  }
  return null;
}

export const TOURNAMENT_VIOLATION_MESSAGES: Record<TournamentViolation, string> = {
  invalid_transition: "That status change is not allowed from the tournament's current status.",
  too_few_teams: "Add at least two participating teams before the tournament can go ahead.",
  too_many_teams: "More teams are selected than the tournament allows.",
};

/** Keeps only the settings relevant to the chosen format so stored data stays clean. */
export function normalizeFormatConfig(format: TournamentFormat, c: Partial<TournamentFormatConfig>): TournamentFormatConfig {
  return {
    groups: format === "group_knockout" ? (c.groups ?? null) : null,
    advancePerGroup: format === "group_knockout" ? (c.advancePerGroup ?? null) : null,
    thirdPlacePlayoff: format === "knockout" || format === "group_knockout" ? Boolean(c.thirdPlacePlayoff) : false,
    legs: format === "round_robin" && c.legs === 2 ? 2 : 1,
    customNotes: format === "custom" ? (c.customNotes ?? "").trim() : "",
  };
}

/** Cross-field check of format settings against the team count. Returns a user-facing message or null. */
export function validateFormatConfig(format: TournamentFormat, c: TournamentFormatConfig, numberOfTeams: number): string | null {
  if (numberOfTeams < MIN_TEAMS || numberOfTeams > MAX_TEAMS) return `A tournament needs between ${MIN_TEAMS} and ${MAX_TEAMS} teams.`;
  if (format === "group_knockout") {
    if (!c.groups || !c.advancePerGroup) return "Set the number of groups and how many teams advance from each group.";
    if (c.groups < 2) return "A group stage needs at least two groups.";
    if (c.groups * 2 > numberOfTeams) return "Each group needs at least two teams.";
    if (c.advancePerGroup > Math.floor(numberOfTeams / c.groups)) return "More teams advance than a group contains.";
  }
  if (format === "custom" && c.customNotes.length < 10) return "Describe the custom format (at least 10 characters).";
  return null;
}

/** Whole-tournament settings check used by the Zod schema (create) and by the service on the merged result (update). */
export function validateTournamentSettings(t: {
  format: TournamentFormat; formatConfig: TournamentFormatConfig; numberOfTeams: number;
  oversPerInnings: number; maxOversPerBowler: number | null; scoringRules?: { minOversForResult: number | null };
}): string | null {
  const fmt = validateFormatConfig(t.format, t.formatConfig, t.numberOfTeams);
  if (fmt) return fmt;
  if (t.maxOversPerBowler !== null && t.maxOversPerBowler > t.oversPerInnings) return "A bowler's over limit cannot exceed the overs per innings.";
  if (t.scoringRules?.minOversForResult != null && t.scoringRules.minOversForResult > t.oversPerInnings) return "The minimum overs for a result cannot exceed the overs per innings.";
  return null;
}
