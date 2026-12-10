import "server-only";
import type { DocumentData, DocumentSnapshot } from "firebase-admin/firestore";
import { eventDocId } from "@/domain/auction-rules";
import { adminDb } from "@/lib/firebase/admin";
import { paths } from "@/lib/firebase/paths";
import { iso, oneOf, str, strOrNull } from "@/lib/repositories/shared";
import {
  AUCTION_CATEGORIES, AUCTION_RUN_STATUSES, CURRENCIES, DEFAULT_AUCTION_RULES, EVENT_TYPES, LOT_STATUSES,
  type Auction, type AuctionBid, type AuctionCategory, type AuctionEvent, type AuctionPlayer, type AuctionRules, type AuctionStats,
  type AuctionTeam, type AuctionTeamRef, type CurrentLot, type LotPlayer, type RecentBid,
} from "@/types/auction";
import { PLAYING_ROLES } from "@/types/league";

export const auctionsCol = () => adminDb().collection(paths.auctions);
export const auctionRef = (id: string) => auctionsCol().doc(id);
export const auctionTeamsCol = () => adminDb().collection(paths.auctionTeams);
export const auctionTeamRef = (id: string) => auctionTeamsCol().doc(id);
export const auctionPlayersCol = () => adminDb().collection(paths.auctionPlayers);
export const auctionPlayerRef = (id: string) => auctionPlayersCol().doc(id);
export const auctionNoteRef = (id: string) => adminDb().collection(paths.auctionNotes).doc(id);
export const bidsCol = (aid: string) => adminDb().collection(paths.auctionBids(aid));
export const bidRef = (aid: string, id: string) => bidsCol(aid).doc(id);
export const eventRef = (aid: string, seq: number) => adminDb().collection(paths.auctionEvents(aid)).doc(eventDocId(seq));

const int = (v: unknown, fallback = 0) => (typeof v === "number" && Number.isFinite(v) ? Math.trunc(v) : fallback);
const intOrNull = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.trunc(v) : null);
const bool = (v: unknown) => v === true;
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const category = (v: unknown): AuctionCategory => oneOf(AUCTION_CATEGORIES, v, "batsman");
const numMap = (v: unknown): Partial<Record<AuctionCategory, number>> => {
  const out: Partial<Record<AuctionCategory, number>> = {};
  for (const [k, n] of Object.entries(obj(v))) if ((AUCTION_CATEGORIES as readonly string[]).includes(k) && typeof n === "number") out[k as AuctionCategory] = n;
  return out;
};

export function toRules(v: unknown): AuctionRules {
  const x = obj(v), d = DEFAULT_AUCTION_RULES;
  return {
    initialPurse: int(x.initialPurse, d.initialPurse), minBidIncrement: int(x.minBidIncrement, d.minBidIncrement),
    quickIncrements: Array.isArray(x.quickIncrements) ? x.quickIncrements.filter((n): n is number => typeof n === "number") : d.quickIncrements,
    minSquadSize: int(x.minSquadSize, d.minSquadSize), maxSquadSize: int(x.maxSquadSize, d.maxSquadSize), minBasePrice: int(x.minBasePrice, d.minBasePrice),
    categoryBasePrices: numMap(x.categoryBasePrices), categoryLimits: numMap(x.categoryLimits),
    allowedCategories: Array.isArray(x.allowedCategories) ? x.allowedCategories.filter((c): c is AuctionCategory => (AUCTION_CATEGORIES as readonly unknown[]).includes(c)) : d.allowedCategories,
    allowUnsoldReentry: x.allowUnsoldReentry !== false,
  };
}
const toStats = (v: unknown): AuctionStats => { const x = obj(v); return { total: int(x.total), open: int(x.open), sold: int(x.sold), unsold: int(x.unsold), inactive: int(x.inactive) }; };
const toTeamRef = (v: unknown): AuctionTeamRef => { const x = obj(v); return { teamId: str(x.teamId), name: str(x.name), shortName: str(x.shortName), logoUrl: strOrNull(x.logoUrl), primaryColor: str(x.primaryColor, "#D4A93C") }; };

function toLotPlayer(v: unknown): LotPlayer {
  const x = obj(v);
  return {
    playerId: str(x.playerId), name: str(x.name), imageUrl: strOrNull(x.imageUrl), village: str(x.village), role: oneOf(PLAYING_ROLES, x.role, "batsman"),
    category: category(x.category), battingStyle: str(x.battingStyle), bowlingStyle: str(x.bowlingStyle), basePrice: int(x.basePrice),
  };
}
function toCurrent(v: unknown): CurrentLot | null {
  if (!v || typeof v !== "object") return null;
  const x = obj(v);
  const recent: RecentBid[] = Array.isArray(x.recent) ? x.recent.map((r) => ({ teamId: str(obj(r).teamId), amount: int(obj(r).amount) })) : [];
  return {
    auctionPlayerId: str(x.auctionPlayerId), round: int(x.round), phase: x.phase === "bidding" ? "bidding" : "ready", player: toLotPlayer(x.player),
    bid: intOrNull(x.bid), leadingTeamId: strOrNull(x.leadingTeamId), bidCount: int(x.bidCount), lastBidId: strOrNull(x.lastBidId), recent,
  };
}

export function toAuction(d: DocumentSnapshot<DocumentData>): Auction | null {
  const x = d.data();
  if (!d.exists || !x) return null;
  return {
    id: d.id, name: str(x.name), seasonId: str(x.seasonId), tournamentId: strOrNull(x.tournamentId), description: str(x.description), venue: str(x.venue),
    scheduledAt: strOrNull(x.scheduledAt), status: oneOf(AUCTION_RUN_STATUSES, x.status, "draft"), currency: oneOf(CURRENCIES, x.currency, "BDT"),
    rules: toRules(x.rules), rulesText: str(x.rulesText), eligibilityNote: str(x.eligibilityNote), publicVisible: bool(x.publicVisible), showPublicPurses: bool(x.showPublicPurses),
    teams: Array.isArray(x.teams) ? x.teams.map(toTeamRef) : [], stats: toStats(x.stats), current: toCurrent(x.current),
    eventSeq: int(x.eventSeq), lotSeq: int(x.lotSeq), soldSeq: int(x.soldSeq), bidSeq: int(x.bidSeq),
    startedAt: iso(x.startedAt), completedAt: iso(x.completedAt), createdAt: iso(x.createdAt), updatedAt: iso(x.updatedAt),
  };
}

export function toAuctionTeam(d: DocumentSnapshot<DocumentData>): AuctionTeam | null {
  const x = d.data();
  if (!d.exists || !x) return null;
  return {
    id: d.id, auctionId: str(x.auctionId), seasonId: str(x.seasonId), teamId: str(x.teamId), name: str(x.name), shortName: str(x.shortName), logoUrl: strOrNull(x.logoUrl),
    primaryColor: str(x.primaryColor, "#D4A93C"), initialPurse: int(x.initialPurse), adjustment: int(x.adjustment), spent: int(x.spent), remainingPurse: int(x.remainingPurse),
    squadStart: int(x.squadStart), playersBought: int(x.playersBought), categoryCounts: numMap(x.categoryCounts), createdAt: iso(x.createdAt), updatedAt: iso(x.updatedAt),
  };
}

export function toAuctionPlayer(d: DocumentSnapshot<DocumentData>): AuctionPlayer | null {
  const x = d.data();
  if (!d.exists || !x) return null;
  return {
    id: d.id, auctionId: str(x.auctionId), seasonId: str(x.seasonId), playerId: str(x.playerId), name: str(x.name), imageUrl: strOrNull(x.imageUrl), village: str(x.village),
    role: oneOf(PLAYING_ROLES, x.role, "batsman"), battingStyle: str(x.battingStyle), bowlingStyle: str(x.bowlingStyle), category: category(x.category),
    priceCategoryId: strOrNull(x.priceCategoryId), priceCategoryName: strOrNull(x.priceCategoryName),
    basePrice: int(x.basePrice), order: int(x.order), priority: bool(x.priority), status: oneOf(LOT_STATUSES, x.status, "pending"), round: int(x.round), reentries: int(x.reentries),
    soldToTeamId: strOrNull(x.soldToTeamId), soldPrice: intOrNull(x.soldPrice), soldSeq: intOrNull(x.soldSeq), bidCount: int(x.bidCount),
    createdAt: iso(x.createdAt), updatedAt: iso(x.updatedAt),
  };
}

export function toBid(d: DocumentSnapshot<DocumentData>): AuctionBid | null {
  const x = d.data();
  if (!d.exists || !x) return null;
  return {
    id: d.id, auctionPlayerId: str(x.auctionPlayerId), playerId: str(x.playerId), teamId: str(x.teamId), amount: int(x.amount), seq: int(x.seq), round: int(x.round),
    status: oneOf(["accepted", "outbid", "won", "void"] as const, x.status, "accepted"), bidderUid: str(x.bidderUid), bidderRole: str(x.bidderRole), createdAt: iso(x.createdAt),
  };
}

export const getAuction = async (id: string) => toAuction(await auctionRef(id).get());

export async function listAuctions(filter: { seasonId?: string } = {}): Promise<Auction[]> {
  let q = auctionsCol() as FirebaseFirestore.Query;
  if (filter.seasonId) q = q.where("seasonId", "==", filter.seasonId);
  const snap = await q.limit(200).get();
  return snap.docs.map(toAuction).filter((a): a is Auction => a !== null).sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));
}

/** One auction has at most ~20 teams and ~200 pool players, so these reads are bounded. */
export async function listAuctionTeams(auctionId: string): Promise<AuctionTeam[]> {
  const snap = await auctionTeamsCol().where("auctionId", "==", auctionId).limit(50).get();
  return snap.docs.map(toAuctionTeam).filter((t): t is AuctionTeam => t !== null).sort((a, b) => a.name.localeCompare(b.name));
}
export async function listAuctionPlayers(auctionId: string): Promise<AuctionPlayer[]> {
  const snap = await auctionPlayersCol().where("auctionId", "==", auctionId).limit(500).get();
  return snap.docs.map(toAuctionPlayer).filter((p): p is AuctionPlayer => p !== null).sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
}
export async function listBids(auctionId: string, opts: { auctionPlayerId?: string; limit?: number } = {}): Promise<AuctionBid[]> {
  const limit = Math.min(opts.limit ?? 100, 500);
  // Filtering by player: equality-only query (no composite index), newest first in memory. One player has at most 300 bids.
  const snap = opts.auctionPlayerId
    ? await bidsCol(auctionId).where("auctionPlayerId", "==", opts.auctionPlayerId).limit(500).get()
    : await bidsCol(auctionId).orderBy("seq", "desc").limit(limit).get();
  return snap.docs.map(toBid).filter((b): b is AuctionBid => b !== null).sort((a, b) => b.seq - a.seq).slice(0, limit);
}
export async function listEvents(auctionId: string, limit = 100): Promise<AuctionEvent[]> {
  const snap = await adminDb().collection(paths.auctionEvents(auctionId)).orderBy("seq", "desc").limit(Math.min(limit, 500)).get();
  return snap.docs.map((d) => {
    const x = d.data();
    return {
      id: d.id, seq: int(x.seq), type: oneOf(EVENT_TYPES, x.type, "bid"), auctionPlayerId: strOrNull(x.auctionPlayerId), teamId: strOrNull(x.teamId), amount: intOrNull(x.amount),
      note: str(x.note), actorUid: str(x.actorUid), actorRole: str(x.actorRole), at: iso(x.at),
    };
  });
}
export async function getNotes(ids: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (!ids.length) return out;
  const snaps = await adminDb().getAll(...ids.map(auctionNoteRef));
  snaps.forEach((s, i) => { const id = ids[i]; if (id && s.exists) out.set(id, str(s.data()?.notes)); });
  return out;
}
