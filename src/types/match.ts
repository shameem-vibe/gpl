import type { FinalizedResult } from "@/domain/scoring/standings";
import type { ResultType } from "@/domain/scoring/result";
import type { PlayerMatchStat } from "@/domain/scoring/performance";
import type { ScoringRules } from "@/domain/scoring/types";

/** Match entities (Phase 5). Mirrors docs/DATABASE_SCHEMA.md ("Matches and scoring"). */

export const MATCH_STATUSES = ["scheduled", "live", "innings_break", "completed", "abandoned", "postponed", "cancelled"] as const;
export type MatchStatus = (typeof MATCH_STATUSES)[number];

export const STAGE_TYPES = ["league", "playoff"] as const;
export type StageType = (typeof STAGE_TYPES)[number];

export interface LineupPlayer { id: string; name: string }
export interface Lineup { xi: LineupPlayer[]; reserves: LineupPlayer[]; captainId: string; wicketkeeperId: string }

export const TOSS_DECISIONS = ["bat", "bowl"] as const;
export type TossDecision = (typeof TOSS_DECISIONS)[number];
export interface Toss { winnerTeamId: string; decision: TossDecision; note: string }

export interface Officials { umpire1: string; umpire2: string; thirdUmpire: string; referee: string }

/** Compact scoreboard copied onto the match document after every ball, so lists and the live page read ONE small doc. */
export interface LiveScore {
  phase: "awaiting_start" | "in_play" | "innings_break" | "awaiting_super_over" | "ended";
  inningsNumber: number;
  battingTeamId: string | null;
  runs: number; wickets: number; legalBalls: number;
  target: number | null;
  strikerId: string | null; nonStrikerId: string | null; bowlerId: string | null;
  /** Labels of the current over, e.g. ["1","4","Wd","W"]. */
  thisOver: string[];
  /** One entry per innings so far, in order. */
  innings: { teamId: string; runs: number; wickets: number; legalBalls: number; isSuperOver: boolean }[];
  lastSeq: number;
  /** What the scorecard implies once both innings are done; becomes official only on finalization. */
  provisionalResult: string | null;
}

export interface MatchResult {
  type: ResultType;
  winnerTeamId: string | null;
  margin: number | null;
  marginUnit: "runs" | "wickets" | null;
  text: string;
  points: FinalizedResult["points"];
  stats: FinalizedResult["stats"];
  /** Per-player figures of this match, saved when it is finalized. Absent on matches finalized before statistics existed. */
  playerStats?: PlayerMatchStat[] | null;
  finalizedAt: string | null;
  note: string;
}

/** A player chosen for an award. The name and team are copied so public pages need no extra reads. */
export interface AwardedPlayer { playerId: string; name: string; teamId: string }
/** Man of the Match and Most Valuable Player, chosen by an administrator after the match is finalized. */
export interface MatchAwards { manOfTheMatch: AwardedPlayer | null; mvp: AwardedPlayer | null; note: string; updatedAt: string | null }

export interface Match {
  id: string;
  seasonId: string;
  tournamentId: string;
  matchNumber: number;
  title: string;
  stageType: StageType;
  stage: string;
  teamAId: string;
  teamBId: string;
  /** Display names copied at creation / team change (team id -> name), so results and public pages need no extra reads. */
  teamNames: Record<string, string>;
  startsAt: string;
  venue: string;
  ground: string;
  formatLabel: string;
  rules: ScoringRules;
  officials: Officials;
  /** Whether a scorer is assigned. Who it is lives in the private config document. */
  hasScorer: boolean;
  published: boolean;
  status: MatchStatus;
  statusReason: string;
  lineups: Record<string, Lineup>;
  toss: Toss | null;
  battingFirstTeamId: string | null;
  live: LiveScore | null;
  result: MatchResult | null;
  awards: MatchAwards | null;
  finalized: boolean;
  createdAt: string | null;
  updatedAt: string | null;
}

/** Staff-only part of a match: never sent to browsers that are not staff. */
export interface MatchPrivate { scorerUid: string | null; scorerName: string; notes: string }

export type PublicMatch = Match;

export interface CommentaryItem {
  id: string;
  kind: "ball" | "manual";
  seq: number;
  innings: number;
  overLabel: string;
  text: string;
  label: string | null;
  /** Set on a correction record: the sequence number of the ball it cancelled. */
  voids: number | null;
  createdAt: string | null;
}
