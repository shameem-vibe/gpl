import type { ParticipationStatus, RegistrationStatus, SeasonStatus, SeasonTeamStatus, SquadEventType } from "@/types/league";
import { isSeasonStructureLocked } from "@/domain/season-rules";

/** Hard cap keeps every squad read bounded. Auction squad limits (Phase 6) can only be lower. */
export const MAX_SQUAD_SIZE = 25;

export interface PlayerState {
  registrationStatus: RegistrationStatus;
  participationStatus: ParticipationStatus;
  teamId: string | null;
  jerseyNumber: number | null;
}
export interface TeamState {
  id: string;
  status: SeasonTeamStatus;
  squadSize: number;
  captainPlayerId: string | null;
  viceCaptainPlayerId: string | null;
}

export type SquadViolation =
  | "season_locked" | "player_not_eligible" | "already_in_team" | "not_in_team" | "team_not_registered"
  | "team_full" | "jersey_taken" | "same_team" | "transfer_window_closed";

export const SQUAD_VIOLATION_MESSAGES: Record<SquadViolation, string> = {
  season_locked: "This season is completed or archived, so squads can no longer be changed.",
  player_not_eligible: "Only approved, active season players can join a squad.",
  already_in_team: "This player is already in a team this season. Transfer or remove them first.",
  not_in_team: "This player is not in a squad.",
  team_not_registered: "That team is not registered in this season.",
  team_full: `A squad can have at most ${MAX_SQUAD_SIZE} players.`,
  jersey_taken: "That jersey number is already used in the squad.",
  same_team: "The player is already in that team.",
  transfer_window_closed: "Transfers are closed because a tournament in this season has started.",
};

export interface TeamDelta { teamId: string; squadSizeDelta: 1 | -1; clearCaptain: boolean; clearVice: boolean }
export interface SquadPlan {
  playerPatch: { teamId: string | null; jerseyNumber: number | null };
  teamDeltas: TeamDelta[];
  event: { type: SquadEventType; fromTeamId: string | null; toTeamId: string | null; jerseyNumber: number | null };
}
export type SquadResult = { ok: true; plan: SquadPlan } | { ok: false; violation: SquadViolation };
const fail = (violation: SquadViolation): SquadResult => ({ ok: false, violation });

export const isEligible = (p: PlayerState) => p.registrationStatus === "approved" && p.participationStatus === "active";

export function planAdd(i: {
  seasonStatus: SeasonStatus; playerId: string; player: PlayerState; team: TeamState | null;
  takenJerseys: readonly number[]; jerseyNumber?: number | null;
}): SquadResult {
  if (isSeasonStructureLocked(i.seasonStatus)) return fail("season_locked");
  if (!i.team || i.team.status !== "registered") return fail("team_not_registered");
  if (!isEligible(i.player)) return fail("player_not_eligible");
  if (i.player.teamId) return fail("already_in_team");
  if (i.team.squadSize >= MAX_SQUAD_SIZE) return fail("team_full");
  const jersey = i.jerseyNumber !== undefined ? i.jerseyNumber : i.player.jerseyNumber;
  if (jersey !== null && i.takenJerseys.includes(jersey)) return fail("jersey_taken");
  return {
    ok: true,
    plan: {
      playerPatch: { teamId: i.team.id, jerseyNumber: jersey },
      teamDeltas: [{ teamId: i.team.id, squadSizeDelta: 1, clearCaptain: false, clearVice: false }],
      event: { type: "add", fromTeamId: null, toTeamId: i.team.id, jerseyNumber: jersey },
    },
  };
}

/** Removing a captain or vice-captain clears that role in the same operation so the invariant always holds. */
export function planRemove(i: { seasonStatus: SeasonStatus; playerId: string; player: PlayerState; team: TeamState | null }): SquadResult {
  if (isSeasonStructureLocked(i.seasonStatus)) return fail("season_locked");
  if (!i.player.teamId || !i.team || i.team.id !== i.player.teamId) return fail("not_in_team");
  return {
    ok: true,
    plan: {
      playerPatch: { teamId: null, jerseyNumber: i.player.jerseyNumber },
      teamDeltas: [{
        teamId: i.team.id, squadSizeDelta: -1,
        clearCaptain: i.team.captainPlayerId === i.playerId, clearVice: i.team.viceCaptainPlayerId === i.playerId,
      }],
      event: { type: "remove", fromTeamId: i.team.id, toTeamId: null, jerseyNumber: i.player.jerseyNumber },
    },
  };
}

export function planTransfer(i: {
  seasonStatus: SeasonStatus; playerId: string; player: PlayerState; from: TeamState | null; to: TeamState | null;
  takenJerseysInTarget: readonly number[]; jerseyNumber?: number | null; transferWindowOpen: boolean;
}): SquadResult {
  if (isSeasonStructureLocked(i.seasonStatus)) return fail("season_locked");
  if (!i.player.teamId || !i.from || i.from.id !== i.player.teamId) return fail("not_in_team");
  if (!i.to || i.to.status !== "registered") return fail("team_not_registered");
  if (i.to.id === i.from.id) return fail("same_team");
  if (!isEligible(i.player)) return fail("player_not_eligible");
  if (!i.transferWindowOpen) return fail("transfer_window_closed");
  if (i.to.squadSize >= MAX_SQUAD_SIZE) return fail("team_full");
  const jersey = i.jerseyNumber !== undefined ? i.jerseyNumber : i.player.jerseyNumber;
  if (jersey !== null && i.takenJerseysInTarget.includes(jersey)) return fail("jersey_taken");
  return {
    ok: true,
    plan: {
      playerPatch: { teamId: i.to.id, jerseyNumber: jersey },
      teamDeltas: [
        { teamId: i.from.id, squadSizeDelta: -1, clearCaptain: i.from.captainPlayerId === i.playerId, clearVice: i.from.viceCaptainPlayerId === i.playerId },
        { teamId: i.to.id, squadSizeDelta: 1, clearCaptain: false, clearVice: false },
      ],
      event: { type: "transfer", fromTeamId: i.from.id, toTeamId: i.to.id, jerseyNumber: jersey },
    },
  };
}

export type CaptainViolation = "season_locked" | "team_not_registered" | "captain_not_in_squad" | "vice_not_in_squad" | "same_person";
export const CAPTAIN_VIOLATION_MESSAGES: Record<CaptainViolation, string> = {
  season_locked: SQUAD_VIOLATION_MESSAGES.season_locked,
  team_not_registered: SQUAD_VIOLATION_MESSAGES.team_not_registered,
  captain_not_in_squad: "The captain must be in this team's current squad.",
  vice_not_in_squad: "The vice-captain must be in this team's current squad.",
  same_person: "The captain and vice-captain must be different players.",
};

/** `squadTeamIds` maps each nominated player to the team they currently play for (null when unassigned). */
export function checkCaptains(i: {
  seasonStatus: SeasonStatus; team: TeamState | null; teamId: string;
  captainPlayerId: string | null; viceCaptainPlayerId: string | null;
  teamOfPlayer: (playerId: string) => string | null;
}): CaptainViolation | null {
  if (isSeasonStructureLocked(i.seasonStatus)) return "season_locked";
  if (!i.team || i.team.status !== "registered") return "team_not_registered";
  if (i.captainPlayerId && i.captainPlayerId === i.viceCaptainPlayerId) return "same_person";
  if (i.captainPlayerId && i.teamOfPlayer(i.captainPlayerId) !== i.teamId) return "captain_not_in_squad";
  if (i.viceCaptainPlayerId && i.teamOfPlayer(i.viceCaptainPlayerId) !== i.teamId) return "vice_not_in_squad";
  return null;
}
