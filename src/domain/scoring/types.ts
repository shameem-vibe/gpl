/**
 * Pure cricket scoring types. No Firebase, no React: the same code runs on the server (authoritative), in tests
 * and in the browser (display helpers only).
 */
export const BALLS_PER_OVER = 6;

export const DISMISSALS = [
  "bowled", "caught", "lbw", "run_out", "stumped", "hit_wicket", "obstructing_field", "hit_ball_twice", "timed_out", "retired_out",
] as const;
export type DismissalType = (typeof DISMISSALS)[number];

export const DISMISSAL_LABELS: Record<DismissalType, string> = {
  bowled: "Bowled", caught: "Caught", lbw: "LBW", run_out: "Run out", stumped: "Stumped", hit_wicket: "Hit wicket",
  obstructing_field: "Obstructing the field", hit_ball_twice: "Hit the ball twice", timed_out: "Timed out", retired_out: "Retired out",
};

/** Laws of Cricket: only these five dismissals are credited to the bowler. */
export const BOWLER_CREDITED: readonly DismissalType[] = ["bowled", "caught", "lbw", "stumped", "hit_wicket"];

export const EXTRA_TYPES = ["wide", "no_ball", "bye", "leg_bye"] as const;
export type ExtraType = (typeof EXTRA_TYPES)[number];

/** Per-match rules. Copied from the tournament when the match is created, so later tournament edits never change a played match. */
export interface ScoringRules {
  oversPerInnings: number;
  playersPerSide: number;
  maxOversPerBowler: number | null;
  /** Penalty added to the total for a wide / no-ball (before any runs actually run). */
  wideRuns: number;
  noBallRuns: number;
  /** The delivery after a no-ball is a free hit (only run-outs and similar dismissals count). */
  freeHitOnNoBall: boolean;
  /** A tied match is decided by a one-over eliminator. */
  superOver: boolean;
  /** If an innings ends early with fewer overs than this (and nobody was all out or chased down), the match is "no result". */
  minOversForResult: number | null;
}

export interface SquadSelection { xi: string[]; reserves: string[] }

export interface ScoringContext {
  rules: ScoringRules;
  teamAId: string;
  teamBId: string;
  battingFirstTeamId: string;
  squads: Record<string, SquadSelection>;
}

// ---------- Events (what a scorer submits) ----------
export interface WicketInput {
  type: DismissalType;
  playerOutId: string;
  fielderId?: string | null;
  /** The next batter. Required unless this wicket ends the innings. */
  incomingBatterId?: string | null;
  /** Where the incoming batter stands. Default: the end the dismissed batter occupied. Run-outs usually need it set explicitly. */
  incomingAt?: "striker" | "non_striker";
  /** Caught only: the batters had crossed before the catch (no run is scored, they swap ends). */
  crossed?: boolean;
}

export type ScoringEvent =
  | { kind: "start_innings"; battingTeamId: string; strikerId: string; nonStrikerId: string; bowlerId: string }
  | { kind: "select_bowler"; bowlerId: string }
  | {
      kind: "delivery";
      extra: ExtraType | null;
      /** extra null / no-ball (bat): runs off the bat. wide: runs run in addition to the wide. bye / leg-bye: the byes. */
      runs: number;
      /** The ball reached the boundary (no running). Defaults to true for a 4 or 6 off the bat. */
      boundary?: boolean;
      /** For a no-ball only: where the runs came from. Default "bat". */
      noBallRunsFrom?: "bat" | "bye" | "leg_bye";
      wicket?: WicketInput;
    }
  | { kind: "penalty"; runs: number }
  | { kind: "retire"; playerId: string; reason: "retired_out" | "retired_hurt" | "timed_out"; incomingBatterId?: string | null }
  | { kind: "end_innings"; reason: "declared" | "time" | "forced" };

// ---------- State (what the engine derives) ----------
export interface DismissalInfo { type: DismissalType; bowlerId: string | null; fielderId: string | null; creditedToBowler: boolean }

export interface BatterLine {
  playerId: string;
  /** 1-based order of arrival at the crease. */
  position: number;
  runs: number; balls: number; fours: number; sixes: number;
  out: DismissalInfo | null;
  retiredHurt: boolean;
}

export interface BowlerLine {
  playerId: string;
  legalBalls: number;
  /** Runs charged to the bowler: bat runs + wides + no-balls (not byes, leg-byes or penalty runs). */
  runs: number;
  wickets: number; maidens: number; wides: number; noBalls: number;
}

export interface Extras { wides: number; noBalls: number; byes: number; legByes: number; penalty: number }

export interface FallOfWicket { wicket: number; runs: number; playerId: string; overLabel: string; legalBalls: number; type: DismissalType }

export interface Partnership {
  /** Which wicket partnership: 1 = the opening pair. */
  number: number;
  batterAId: string; batterBId: string;
  /** All runs added while the pair were together (extras included). */
  runs: number; balls: number; aRuns: number; bRuns: number;
  /** false while the pair is still together at the end of the innings (unbeaten). */
  ended: boolean;
}

export interface OverSummary { over: number; bowlerId: string; runs: number; wickets: number; maiden: boolean; labels: string[] }

export const INNINGS_END_REASONS = ["all_out", "overs", "target", "declared", "time", "forced"] as const;
export type InningsEndReason = (typeof INNINGS_END_REASONS)[number];

export interface InningsState {
  number: number;
  isSuperOver: boolean;
  battingTeamId: string;
  bowlingTeamId: string;
  status: "in_progress" | "completed";
  endReason: InningsEndReason | null;
  maxBalls: number;
  maxWickets: number;
  target: number | null;
  runs: number; wickets: number; legalBalls: number;
  extras: Extras;
  batters: Record<string, BatterLine>;
  battingOrder: string[];
  bowlers: Record<string, BowlerLine>;
  bowlerOrder: string[];
  strikerId: string | null;
  nonStrikerId: string | null;
  /** null between overs: a new bowler must be selected before the next ball. */
  bowlerId: string | null;
  lastOverBowlerId: string | null;
  fow: FallOfWicket[];
  partnerships: Partnership[];
  currentPartnership: Partnership | null;
  overs: OverSummary[];
  /** The over in progress (deliveries so far, runs and wickets in it). */
  currentOver: { over: number; bowlerId: string | null; runs: number; bowlerRuns: number; wickets: number; labels: string[] };
  freeHit: boolean;
}

export const SCORE_PHASES = ["awaiting_start", "in_play", "innings_break", "awaiting_super_over", "ended"] as const;
export type ScorePhase = (typeof SCORE_PHASES)[number];

export interface ScoreState {
  version: 1;
  phase: ScorePhase;
  innings: InningsState[];
  /** Sequence number of the last event applied (active or not). */
  lastSeq: number;
}

export const emptyScoreState = (): ScoreState => ({ version: 1, phase: "awaiting_start", innings: [], lastSeq: 0 });

// ---------- Errors and outcomes ----------
export type ScoringErrorCode = "invalid_input" | "invalid_state" | "invalid_player" | "rule_violation";
export class ScoringError extends Error {
  constructor(public code: ScoringErrorCode, message: string) { super(message); this.name = "ScoringError"; }
}

/** What happened, in a form commentary and the UI can use. */
export interface EventOutcome {
  kind: ScoringEvent["kind"];
  inningsNumber: number;
  /** "3.4": over index and the ball number being bowled. */
  overLabel: string;
  label: string;
  strikerId: string | null;
  nonStrikerId: string | null;
  bowlerId: string | null;
  extra: ExtraType | null;
  batRuns: number;
  teamRuns: number;
  boundary: boolean;
  legal: boolean;
  wicket: { type: DismissalType; playerOutId: string; fielderId: string | null; creditedToBowler: boolean; incomingBatterId: string | null } | null;
  overCompleted: boolean;
  inningsEnded: InningsEndReason | null;
  /** start_innings / select_bowler / retire / penalty details */
  playerId: string | null;
  note: string | null;
}
