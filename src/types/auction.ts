/**
 * Auction entities (Phase 6). Mirrors docs/DATABASE_SCHEMA.md.
 * Money is an integer number of taka (BDT) everywhere: never a float, never a string.
 * "Run status" is the state of the auction event; "lot status" is the state of one player inside it. The Phase 3
 * `AuctionStatus` (not_listed / in_pool / sold / unsold) is the player's summary on the season participation record.
 */
import type { PlayingRole } from "@/types/league";

export const AUCTION_RUN_STATUSES = ["draft", "scheduled", "ready", "live", "paused", "completed", "cancelled"] as const;
export type AuctionRunStatus = (typeof AUCTION_RUN_STATUSES)[number];

export const LOT_STATUSES = ["pending", "on_auction", "sold", "unsold", "withdrawn", "unavailable"] as const;
export type LotStatus = (typeof LOT_STATUSES)[number];

/** The four playing roles plus an optional "special" bucket (e.g. a marquee or local-hero player). */
export const AUCTION_CATEGORIES = ["batsman", "bowler", "all_rounder", "wicketkeeper", "special"] as const;
export type AuctionCategory = (typeof AUCTION_CATEGORIES)[number];

export const CURRENCIES = ["BDT"] as const;
export type Currency = (typeof CURRENCIES)[number];

/** Everything about the auction that is a RULE and therefore configurable. Locked once the auction goes live. */
export interface AuctionRules {
  /** Default purse for each team (a team can be given its own at registration). */
  initialPurse: number;
  minBidIncrement: number;
  /** Amounts shown as one-tap "raise by" buttons in the auction room. */
  quickIncrements: number[];
  minSquadSize: number;
  maxSquadSize: number;
  /** Lowest allowed base price. Also the amount reserved for each still-missing squad slot. */
  minBasePrice: number;
  /** Suggested base price per category when a player is added to the pool. */
  categoryBasePrices: Partial<Record<AuctionCategory, number>>;
  /** Most players one team may BUY in a category in this auction (absent = no limit). */
  categoryLimits: Partial<Record<AuctionCategory, number>>;
  /** Categories whose players may be added to the pool. */
  allowedCategories: AuctionCategory[];
  allowUnsoldReentry: boolean;
}

export const DEFAULT_AUCTION_RULES: AuctionRules = {
  initialPurse: 100_000, minBidIncrement: 1_000, quickIncrements: [1_000, 2_000, 5_000],
  minSquadSize: 11, maxSquadSize: 15, minBasePrice: 2_000,
  categoryBasePrices: {}, categoryLimits: {}, allowedCategories: [...AUCTION_CATEGORIES], allowUnsoldReentry: true,
};

export interface AuctionTeamRef { teamId: string; name: string; shortName: string; logoUrl: string | null; primaryColor: string }

/** Public-safe snapshot of the player on the block. Copied at selection time so the live doc is self-contained. */
export interface LotPlayer {
  playerId: string; name: string; imageUrl: string | null; village: string; role: PlayingRole; category: AuctionCategory;
  battingStyle: string; bowlingStyle: string; basePrice: number;
  /** Price category name ("A", "Gold"...) when the player has one. Absent on older lots. */
  priceCategoryName?: string | null;
}
export interface RecentBid { teamId: string; amount: number }

/** The lot currently on the block. `null` on the auction document means nothing is being auctioned. */
export interface CurrentLot {
  auctionPlayerId: string;
  /** Lot counter. Sell/unsold requests carry it, so a stale click can never act on the next player. */
  round: number;
  /** "ready" = player shown, bidding not yet open. "bidding" = bids accepted. */
  phase: "ready" | "bidding";
  player: LotPlayer;
  bid: number | null;
  leadingTeamId: string | null;
  bidCount: number;
  lastBidId: string | null;
  recent: RecentBid[];
}

export interface AuctionStats { total: number; open: number; sold: number; unsold: number; inactive: number }

export interface Auction {
  id: string;
  name: string;
  seasonId: string;
  tournamentId: string | null;
  description: string;
  venue: string;
  scheduledAt: string | null;
  status: AuctionRunStatus;
  currency: Currency;
  rules: AuctionRules;
  rulesText: string;
  eligibilityNote: string;
  publicVisible: boolean;
  showPublicPurses: boolean;
  teams: AuctionTeamRef[];
  stats: AuctionStats;
  current: CurrentLot | null;
  /** Monotonic counters kept on this document so each is allocated inside the transaction that uses it. */
  eventSeq: number; lotSeq: number; soldSeq: number; bidSeq: number;
  startedAt: string | null; completedAt: string | null;
  createdAt: string | null; updatedAt: string | null;
}

export interface AuctionTeam {
  /** `${auctionId}_${teamId}` */
  id: string;
  auctionId: string; seasonId: string; teamId: string;
  name: string; shortName: string; logoUrl: string | null; primaryColor: string;
  initialPurse: number;
  /** Sum of audited manual adjustments (can be negative). */
  adjustment: number;
  spent: number;
  /** Always initialPurse + adjustment - spent. Stored so it can be read and checked without arithmetic in the client. */
  remainingPurse: number;
  /** Squad size when the team joined the auction (retained / pre-assigned players). */
  squadStart: number;
  playersBought: number;
  categoryCounts: Partial<Record<AuctionCategory, number>>;
  createdAt: string | null; updatedAt: string | null;
}

export interface AuctionPlayer {
  /** `${auctionId}_${playerId}` */
  id: string;
  auctionId: string; seasonId: string; playerId: string;
  name: string; imageUrl: string | null; village: string; role: PlayingRole;
  battingStyle: string; bowlingStyle: string;
  category: AuctionCategory;
  /** Admin-defined price category the base price came from (copied, so later edits never change a pooled player). */
  priceCategoryId?: string | null;
  priceCategoryName?: string | null;
  basePrice: number;
  order: number;
  priority: boolean;
  status: LotStatus;
  /** Lot number of the latest time this player was on the block (0 = never). */
  round: number;
  reentries: number;
  soldToTeamId: string | null;
  soldPrice: number | null;
  /** Purchase order across the auction (1 = first sale). */
  soldSeq: number | null;
  bidCount: number;
  createdAt: string | null; updatedAt: string | null;
}

export type BidStatus = "accepted" | "outbid" | "won" | "void";
export interface AuctionBid {
  id: string;
  auctionPlayerId: string; playerId: string; teamId: string; amount: number;
  seq: number; round: number; status: BidStatus;
  bidderUid: string; bidderRole: string;
  createdAt: string | null;
}

export const EVENT_TYPES = [
  "started", "paused", "resumed", "completed", "cancelled", "lot_selected", "bidding_opened", "bid", "sold", "unsold",
  "round_cancelled", "reopened", "purse_adjusted", "sale_undone",
] as const;
export type AuctionEventType = (typeof EVENT_TYPES)[number];
export interface AuctionEvent {
  id: string; seq: number; type: AuctionEventType;
  auctionPlayerId: string | null; teamId: string | null; amount: number | null; note: string;
  actorUid: string; actorRole: string; at: string | null;
}

/** What the public sees. A strict whitelist of the admin types: no uids, no notes, no bidder identity. */
export interface PublicAuctionPlayer {
  id: string; playerId: string; name: string; imageUrl: string | null; role: PlayingRole; category: AuctionCategory; basePrice: number; priceCategoryName?: string | null;
  status: LotStatus; soldToTeamId: string | null; soldPrice: number | null; soldSeq: number | null; bidCount: number;
}
export interface PublicAuctionTeam {
  teamId: string; name: string; shortName: string; logoUrl: string | null; primaryColor: string;
  playersBought: number;
  /** Only present when the organisers enabled public purses. */
  remainingPurse: number | null; spent: number | null;
}
export interface PublicAuction {
  id: string; name: string; seasonId: string; seasonName: string; description: string; venue: string; scheduledAt: string | null;
  status: AuctionRunStatus; currency: Currency; rulesText: string; showPublicPurses: boolean;
  minBidIncrement: number; maxSquadSize: number; minSquadSize: number; purseBdt: number;
  stats: AuctionStats; current: CurrentLot | null;
  teams: PublicAuctionTeam[]; sold: PublicAuctionPlayer[]; unsold: PublicAuctionPlayer[];
  /** Last `eventSeq` seen, so a client can tell whether anything changed. */
  eventSeq: number; soldSeq: number;
}
