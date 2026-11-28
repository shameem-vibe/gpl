import type { SeasonStatus } from "@/types/league";

export type SeasonAction = "activate" | "complete" | "archive";

/** Forward-only lifecycle. There is deliberately no way back: completed seasons are history. */
export const SEASON_TRANSITIONS: Record<SeasonStatus, readonly SeasonStatus[]> = {
  upcoming: ["active"],
  active: ["completed"],
  completed: ["archived"],
  archived: [],
};
export const ACTION_TARGET: Record<SeasonAction, SeasonStatus> = { activate: "active", complete: "completed", archive: "archived" };

export const canTransition = (from: SeasonStatus, to: SeasonStatus) => SEASON_TRANSITIONS[from].includes(to);

/** Teams, squads, participation and tournaments are frozen once a season is completed. */
export const isSeasonStructureLocked = (s: SeasonStatus) => s === "completed" || s === "archived";
/** Descriptive details (name, description, images, dates) stay editable until the season is archived. */
export const isSeasonDetailsLocked = (s: SeasonStatus) => s === "archived";
export const canBeCurrent = (s: SeasonStatus) => s !== "archived";

export interface SeasonDates {
  startDate: string;
  endDate: string;
  registrationStartDate: string;
  registrationEndDate: string;
}

/** ISO date strings compare correctly as text. Returns a user-facing message or null. */
export function validateSeasonDates(d: SeasonDates): string | null {
  if (d.endDate < d.startDate) return "The season cannot end before it starts.";
  if (d.registrationEndDate < d.registrationStartDate) return "Registration cannot close before it opens.";
  if (d.registrationEndDate > d.endDate) return "Registration must close on or before the season end date.";
  return null;
}

export type RegistrationState = "not_started" | "open" | "closed";

export function registrationState(
  s: Pick<SeasonDates, "registrationStartDate" | "registrationEndDate"> & { status: SeasonStatus },
  today: string,
): RegistrationState {
  if (isSeasonStructureLocked(s.status)) return "closed";
  if (today < s.registrationStartDate) return "not_started";
  if (today > s.registrationEndDate) return "closed";
  return "open";
}

/** Today's calendar date in Bangladesh (UTC+6, no DST). */
export function todayInDhaka(now: Date = new Date()): string {
  return new Date(now.getTime() + 6 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export const SEASON_VIOLATION_MESSAGES = {
  invalid_transition: "That status change is not allowed from the season's current status.",
  archived: "Archived seasons are read-only.",
  cannot_be_current: "An archived season cannot be the current season.",
  already_current: "This season is already the current season.",
  locked: "This season is completed or archived, so teams, players and tournaments can no longer be changed.",
} as const;
