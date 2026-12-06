import type {
  AuctionCategory, AuctionRules, AuctionRunStatus, AuctionStats, AuctionTeam, CurrentLot, LotStatus,
} from "@/types/auction";

/** Pure auction rules. No Firebase imports: everything here is unit-tested and shared by the services. */

// ---------- lifecycle ----------
export const RUN_TRANSITIONS: Record<AuctionRunStatus, readonly AuctionRunStatus[]> = {
  draft: ["scheduled", "ready", "cancelled"],
  scheduled: ["draft", "ready", "cancelled"],
  ready: ["scheduled", "draft", "live", "cancelled"],
  live: ["paused", "completed"],
  paused: ["live", "completed", "cancelled"],
  completed: [],
  cancelled: [],
};
export const canMove = (from: AuctionRunStatus, to: AuctionRunStatus) => RUN_TRANSITIONS[from].includes(to);
/** Setup (rules, teams, pool structure) may change only before the auction starts. */
export const isSetupOpen = (s: AuctionRunStatus) => s === "draft" || s === "scheduled" || s === "ready";
export const isRunning = (s: AuctionRunStatus) => s === "live" || s === "paused";
export const isFinished = (s: AuctionRunStatus) => s === "completed" || s === "cancelled";
/** Statuses visible on the public site. Drafts and cancelled auctions are never public. */
export const PUBLIC_RUN_STATUSES: readonly AuctionRunStatus[] = ["scheduled", "ready", "live", "paused", "completed"];

// ---------- rules sanity ----------
export function validateRules(r: AuctionRules): string | null {
  if (r.minSquadSize > r.maxSquadSize) return "The minimum squad size cannot be larger than the maximum.";
  if (r.minBasePrice > r.initialPurse) return "The minimum base price cannot be larger than the team purse.";
  if (r.minBidIncrement > r.initialPurse) return "The bid increment cannot be larger than the team purse.";
  for (const [c, v] of Object.entries(r.categoryBasePrices)) if (v !== undefined && v < r.minBasePrice) return `The ${c} base price is below the minimum base price.`;
  for (const [c, v] of Object.entries(r.categoryLimits)) if (v !== undefined && v > r.maxSquadSize) return `The ${c} limit is larger than the maximum squad size.`;
  if (r.quickIncrements.some((q) => q < r.minBidIncrement)) return "Quick increments cannot be smaller than the minimum bid increment.";
  if (!r.allowedCategories.length) return "Allow at least one player category.";
  return null;
}

// ---------- purse maths ----------
export interface TeamBudget { remainingPurse: number; squadCount: number; categoryCounts: Partial<Record<AuctionCategory, number>> }
export const squadCountOf = (t: Pick<AuctionTeam, "squadStart" | "playersBought">) => t.squadStart + t.playersBought;

/** Remaining purse always equals initial + adjustments - spent. */
export const remainingOf = (t: Pick<AuctionTeam, "initialPurse" | "adjustment" | "spent">) => t.initialPurse + t.adjustment - t.spent;

/**
 * The most this team may bid for one more player: its purse minus the minimum it must keep to still fill the squad up
 * to the minimum size afterwards (one `minBasePrice` per missing slot). Returns null when the team cannot add anyone
 * (squad full, or this category's limit reached) or has less than the cheapest possible player.
 */
export function maxAllowedBid(rules: AuctionRules, t: TeamBudget, category?: AuctionCategory): number | null {
  if (t.squadCount >= rules.maxSquadSize) return null;
  if (category) {
    const limit = rules.categoryLimits[category];
    if (limit !== undefined && (t.categoryCounts[category] ?? 0) >= limit) return null;
  }
  const stillNeeded = Math.max(0, rules.minSquadSize - (t.squadCount + 1));
  const max = t.remainingPurse - stillNeeded * rules.minBasePrice;
  return max >= rules.minBasePrice ? max : null;
}

// ---------- bids ----------
export type BidViolation =
  | "auction_not_live" | "auction_paused" | "no_active_lot" | "bidding_not_open" | "wrong_player" | "team_not_in_auction"
  | "squad_full" | "category_full" | "below_base_price" | "below_increment" | "already_leading" | "insufficient_purse"
  | "too_many_bids" | "invalid_amount";

export const BID_VIOLATION_MESSAGES: Record<BidViolation, string> = {
  auction_not_live: "The auction is not live.",
  auction_paused: "The auction is paused.",
  no_active_lot: "No player is on the block.",
  bidding_not_open: "Bidding has not been opened for this player.",
  wrong_player: "That player is no longer on the block. Refresh and try again.",
  team_not_in_auction: "That team is not taking part in this auction.",
  squad_full: "That team cannot add another player: the squad is full or the category limit is reached.",
  category_full: "That team has reached its limit for this player's category.",
  below_base_price: "The first bid must be at least the base price.",
  below_increment: "The bid must beat the current bid by at least the minimum increment.",
  already_leading: "That team already has the highest bid.",
  insufficient_purse: "That bid is more than the team can afford while still completing its minimum squad.",
  too_many_bids: "This player has reached the bid limit. Sell, mark unsold or cancel the round.",
  invalid_amount: "Enter a whole-number bid amount.",
};
export const MAX_BIDS_PER_ROUND = 300;
export const MAX_BID_AMOUNT = 100_000_000;

export interface BidCheck {
  auctionStatus: AuctionRunStatus; rules: AuctionRules; current: CurrentLot | null;
  auctionPlayerId: string; team: AuctionTeam | null; amount: number;
}
export function checkBid(i: BidCheck): BidViolation | null {
  if (!Number.isSafeInteger(i.amount) || i.amount <= 0 || i.amount > MAX_BID_AMOUNT) return "invalid_amount";
  if (i.auctionStatus === "paused") return "auction_paused";
  if (i.auctionStatus !== "live") return "auction_not_live";
  if (!i.current) return "no_active_lot";
  if (i.current.auctionPlayerId !== i.auctionPlayerId) return "wrong_player";
  if (i.current.phase !== "bidding") return "bidding_not_open";
  if (!i.team) return "team_not_in_auction";
  if (i.current.bidCount >= MAX_BIDS_PER_ROUND) return "too_many_bids";
  if (i.current.leadingTeamId === i.team.teamId) return "already_leading";
  const category = i.current.player.category;
  const limit = i.rules.categoryLimits[category];
  if (limit !== undefined && (i.team.categoryCounts[category] ?? 0) >= limit) return "category_full";
  const budget: TeamBudget = { remainingPurse: i.team.remainingPurse, squadCount: squadCountOf(i.team), categoryCounts: i.team.categoryCounts };
  const max = maxAllowedBid(i.rules, budget, category);
  if (max === null) return squadCountOf(i.team) >= i.rules.maxSquadSize ? "squad_full" : "insufficient_purse";
  if (i.current.bid === null) {
    if (i.amount < i.current.player.basePrice) return "below_base_price";
  } else if (i.amount < i.current.bid + i.rules.minBidIncrement) return "below_increment";
  if (i.amount > max) return "insufficient_purse";
  return null;
}

/** Smallest legal next bid, used to pre-fill the auction room. */
export const nextMinimumBid = (rules: AuctionRules, c: Pick<CurrentLot, "bid" | "player">) =>
  c.bid === null ? c.player.basePrice : c.bid + rules.minBidIncrement;

// ---------- readiness ----------
export interface ReadinessInput { rules: AuctionRules; teamCount: number; poolCount: number; teams: Pick<AuctionTeam, "initialPurse">[]; scheduledAt: string | null }
export function readinessIssues(i: ReadinessInput): string[] {
  const out: string[] = [];
  const r = validateRules(i.rules);
  if (r) out.push(r);
  if (i.teamCount < 2) out.push("Add at least two teams.");
  if (i.teams.some((t) => t.initialPurse < i.rules.minBasePrice * i.rules.minSquadSize)) out.push("Every team purse must cover the minimum squad at the minimum base price.");
  if (i.poolCount < 1) out.push("Add players to the auction pool.");
  return out;
}

// ---------- stats ----------
const bucket = (s: LotStatus | null): keyof Omit<AuctionStats, "total"> | null =>
  s === null ? null : s === "sold" ? "sold" : s === "unsold" ? "unsold" : s === "withdrawn" || s === "unavailable" ? "inactive" : "open";
export const emptyStats = (): AuctionStats => ({ total: 0, open: 0, sold: 0, unsold: 0, inactive: 0 });

/** Moves one player between lot statuses (or adds: from = null, or removes: to = null). Never goes below zero. */
export function moveStats(s: AuctionStats, from: LotStatus | null, to: LotStatus | null): AuctionStats {
  const n = { ...s };
  const f = bucket(from), t = bucket(to);
  if (f) n[f] = Math.max(0, n[f] - 1);
  if (t) n[t] += 1;
  if (from === null && to !== null) n.total += 1;
  if (to === null && from !== null) n.total = Math.max(0, n.total - 1);
  return n;
}

// ---------- ordering ----------
/** Next player suggestion: priority players first, then configured order, then name. Only pending players qualify. */
export function suggestNext<T extends { status: LotStatus; priority: boolean; order: number; name: string }>(players: readonly T[]): T | null {
  const pending = players.filter((p) => p.status === "pending");
  pending.sort((a, b) => Number(b.priority) - Number(a.priority) || a.order - b.order || a.name.localeCompare(b.name));
  return pending[0] ?? null;
}

export const eventDocId = (seq: number) => String(seq).padStart(8, "0");

/** Deterministic participation ids for the auction collections. */
export const auctionTeamId = (auctionId: string, teamId: string) => `${auctionId}_${teamId}`;
export const auctionPlayerId = (auctionId: string, playerId: string) => `${auctionId}_${playerId}`;
export const BID_KEY_PATTERN = /^[A-Za-z0-9_-]{16,64}$/;

// ---------- pool eligibility ----------
export interface PoolCandidate {
  /** Does a season participation record already exist? If not, it is created automatically when the player joins the pool. */
  enrolled: boolean; registrationStatus: string; participationStatus: string; teamId: string | null;
  auctionStatus: string; playerStatus: string | null; alreadyInThisPool: boolean; inOtherActiveAuction: boolean; category: AuctionCategory;
}
/**
 * Why a player cannot be added to the pool, or null when they can. Any ACTIVE player in the player list may be pooled by an
 * administrator: nobody registers for a particular auction. A season record is created for them automatically. Only an
 * existing record that says otherwise (rejected, pending, withdrawn from the season) blocks, because that is a decision
 * somebody made on the Registrations or Players screen and the auction must not silently override it.
 */
export function poolIneligibility(c: PoolCandidate, rules: AuctionRules): string | null {
  if (c.playerStatus !== "active") return "Player profile is not active.";
  if (c.enrolled) {
    if (c.registrationStatus === "rejected") return "Season registration was rejected.";
    if (c.registrationStatus === "pending") return "Season registration is still pending. Approve it first.";
    if (c.participationStatus !== "active") return "Withdrawn from the season.";
  }
  if (c.teamId) return "Already in a team's squad.";
  if (c.auctionStatus === "sold") return "Already sold in an auction.";
  if (c.alreadyInThisPool) return "Already in this auction's pool.";
  if (c.inOtherActiveAuction) return "In another active auction's pool.";
  if (!rules.allowedCategories.includes(c.category)) return "This category is not allowed in the auction.";
  return null;
}
