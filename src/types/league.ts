/**
 * League entities (Phase 3). Mirrors docs/DATABASE_SCHEMA.md.
 * Dates the user thinks of as calendar dates are "YYYY-MM-DD" strings (no timezone ambiguity).
 * Audit-style timestamps are ISO strings at the app boundary (Firestore Timestamps in the database).
 * The Firestore document id is exposed as `id` (this is the spec's seasonId / teamId / playerId / tournamentId).
 */

// ---------- Seasons ----------
export const SEASON_STATUSES = ["upcoming", "active", "completed", "archived"] as const;
export type SeasonStatus = (typeof SEASON_STATUSES)[number];

export interface Season {
  id: string;
  name: string;
  year: number;
  description: string;
  logoUrl: string | null;
  bannerUrl: string | null;
  startDate: string;
  endDate: string;
  registrationStartDate: string;
  registrationEndDate: string;
  /** Phase 4: public registration must be switched on per season, in addition to the date window. */
  registrationEnabled: boolean;
  status: SeasonStatus;
  isCurrent: boolean;
  createdAt: string | null;
  updatedAt: string | null;
  createdBy: string | null;
}

export interface SeasonOverview {
  teams: number;
  players: number;
  tournaments: number;
}

// ---------- Tournaments ----------
export const TOURNAMENT_FORMATS = ["round_robin", "knockout", "group_knockout", "custom"] as const;
export type TournamentFormat = (typeof TOURNAMENT_FORMATS)[number];

export const TOURNAMENT_STATUSES = ["draft", "upcoming", "ongoing", "completed", "cancelled"] as const;
export type TournamentStatus = (typeof TOURNAMENT_STATUSES)[number];

export interface TournamentFormatConfig {
  /** group_knockout */
  groups: number | null;
  advancePerGroup: number | null;
  /** knockout */
  thirdPlacePlayoff: boolean;
  /** round_robin: 1 = single, 2 = home and away */
  legs: 1 | 2;
  /** custom */
  customNotes: string;
}

export interface Venue { name: string; address: string }

/** Ball-by-ball rules that differ between tournaments. Copied onto each match when it is created. */
export interface TournamentScoringRules {
  wideRuns: number;
  noBallRuns: number;
  freeHitOnNoBall: boolean;
  /** A tied match is decided by a one-over eliminator. */
  superOver: boolean;
  /** An innings that stops short of this many overs (not all out, not chased down) makes the match "no result". */
  minOversForResult: number | null;
}
export const DEFAULT_SCORING_RULES: TournamentScoringRules = { wideRuns: 1, noBallRuns: 1, freeHitOnNoBall: true, superOver: false, minOversForResult: null };

export interface Tournament {
  id: string;
  seasonId: string;
  name: string;
  description: string;
  logoUrl: string | null;
  format: TournamentFormat;
  formatConfig: TournamentFormatConfig;
  numberOfTeams: number;
  oversPerInnings: number;
  playersPerSide: number;
  maxOversPerBowler: number | null;
  pointsForWin: number;
  pointsForTie: number;
  pointsForNoResult: number;
  pointsForLoss: number;
  scoringRules: TournamentScoringRules;
  rules: string;
  venues: Venue[];
  participatingTeamIds: string[];
  status: TournamentStatus;
  createdAt: string | null;
  updatedAt: string | null;
  createdBy: string | null;
}

// ---------- Teams ----------
export const TEAM_STATUSES = ["active", "inactive"] as const;
export type TeamStatus = (typeof TEAM_STATUSES)[number];

/** Permanent team identity. Season-specific facts (owner, captain, squad) live on SeasonTeam. */
export interface Team {
  id: string;
  name: string;
  shortName: string;
  logoUrl: string | null;
  primaryColor: string;
  secondaryColor: string;
  description: string;
  /** Default / current owner. Each season records its own owner on SeasonTeam. */
  ownerName: string;
  status: TeamStatus;
  createdAt: string | null;
  updatedAt: string | null;
  createdBy: string | null;
}

export const SEASON_TEAM_STATUSES = ["registered", "withdrawn"] as const;
export type SeasonTeamStatus = (typeof SEASON_TEAM_STATUSES)[number];

export interface SeasonTeam {
  /** `${seasonId}_${teamId}`: deterministic, so a team can never be registered twice in a season. */
  id: string;
  seasonId: string;
  teamId: string;
  ownerName: string;
  captainPlayerId: string | null;
  viceCaptainPlayerId: string | null;
  squadSize: number;
  status: SeasonTeamStatus;
  createdAt: string | null;
  updatedAt: string | null;
}

// ---------- Players ----------
export const PLAYING_ROLES = ["batsman", "bowler", "all_rounder", "wicketkeeper"] as const;
export type PlayingRole = (typeof PLAYING_ROLES)[number];
export const BATTING_STYLES = ["right_hand", "left_hand"] as const;
export type BattingStyle = (typeof BATTING_STYLES)[number];
export const BOWLING_STYLES = [
  "none", "right_arm_fast", "right_arm_medium", "right_arm_spin", "right_arm_offbreak", "right_arm_legbreak",
  "left_arm_fast", "left_arm_medium", "left_arm_spin", "left_arm_orthodox", "left_arm_unorthodox",
] as const;
export type BowlingStyle = (typeof BOWLING_STYLES)[number];
export const PLAYER_STATUSES = ["active", "inactive", "retired"] as const;
export type PlayerStatus = (typeof PLAYER_STATUSES)[number];

/** Safe-to-publish player fields. Lives in `players/{id}` (publicly readable when active or retired). */
export interface PlayerPublicProfile {
  id: string;
  fullName: string;
  profileImageUrl: string | null;
  village: string;
  battingStyle: BattingStyle;
  bowlingStyle: BowlingStyle;
  playingRole: PlayingRole;
  jerseyNumber: number | null;
  biography: string;
  previousExperience: string;
  status: PlayerStatus;
}

/** Contact and identity details. Lives in `players/{id}/private/profile`. Never rendered on public pages. */
export interface PlayerPrivateProfile {
  dateOfBirth: string;
  phoneNumber: string;
  email: string | null;
  address: string;
}

/** Admin view of a player. `createdAt` etc. are administrative metadata. */
export interface Player extends PlayerPublicProfile {
  createdAt: string | null;
  updatedAt: string | null;
  createdBy: string | null;
}

export const REGISTRATION_STATUSES = ["pending", "approved", "rejected"] as const;
export type RegistrationStatus = (typeof REGISTRATION_STATUSES)[number];
export const PARTICIPATION_STATUSES = ["active", "withdrawn"] as const;
export type ParticipationStatus = (typeof PARTICIPATION_STATUSES)[number];
export const AUCTION_STATUSES = ["not_listed", "in_pool", "sold", "unsold"] as const;
export type AuctionStatus = (typeof AUCTION_STATUSES)[number];

export interface SeasonPlayer {
  /** `${seasonId}_${playerId}`: one participation record per player per season, hence one team per season. */
  id: string;
  seasonId: string;
  playerId: string;
  teamId: string | null;
  jerseyNumber: number | null;
  registrationStatus: RegistrationStatus;
  participationStatus: ParticipationStatus;
  /** Owned by the Phase 6 auction module. Phase 3 only stores the default. */
  auctionStatus: AuctionStatus;
  /** Phase 6: the auction this player is pooled in / was sold in. Absent on older records (= null). */
  auctionId?: string | null;
  /** Price category tag for this season (`playerCategories/{id}`). Absent on older records (= untagged). */
  categoryId?: string | null;
  createdAt: string | null;
  updatedAt: string | null;
}

export type SquadEventType = "add" | "remove" | "transfer";
export interface SquadEvent {
  id: string;
  type: SquadEventType;
  fromTeamId: string | null;
  toTeamId: string | null;
  jerseyNumber: number | null;
  by: string;
  at: string | null;
}

// ---------- Public (read-only, sanitised) shapes ----------
export type PublicSeason = Omit<Season, "createdBy" | "createdAt" | "updatedAt">;
export type PublicTeam = Omit<Team, "createdBy" | "createdAt" | "updatedAt">;
export type PublicTournament = Omit<Tournament, "createdBy" | "createdAt" | "updatedAt">;

export interface PublicSquadMember {
  player: PlayerPublicProfile;
  jerseyNumber: number | null;
  isCaptain: boolean;
  isViceCaptain: boolean;
}
