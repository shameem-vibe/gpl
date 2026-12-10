import { AUCTION_CATEGORIES, AUCTION_RUN_STATUSES, type AuctionRunStatus, type AuctionStats, type CurrentLot } from "@/types/auction";

/** Browser-safe parsing of the public `auctions/{id}` document delivered by the Firestore listener (untrusted shape, strict fallbacks). */
export interface LiveAuctionFields { status: AuctionRunStatus; current: CurrentLot | null; stats: AuctionStats; eventSeq: number; soldSeq: number }

const rec = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const int = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.trunc(v) : 0);
const str = (v: unknown) => (typeof v === "string" ? v : "");

function currentFrom(v: unknown): CurrentLot | null {
  if (!v || typeof v !== "object") return null;
  const x = rec(v), p = rec(x.player);
  const cat = (AUCTION_CATEGORIES as readonly unknown[]).includes(p.category) ? (p.category as CurrentLot["player"]["category"]) : "batsman";
  return {
    auctionPlayerId: str(x.auctionPlayerId), round: int(x.round), phase: x.phase === "bidding" ? "bidding" : "ready",
    player: { playerId: str(p.playerId), name: str(p.name), imageUrl: typeof p.imageUrl === "string" ? p.imageUrl : null, village: str(p.village), role: (str(p.role) || "batsman") as CurrentLot["player"]["role"], category: cat, battingStyle: str(p.battingStyle), bowlingStyle: str(p.bowlingStyle), basePrice: int(p.basePrice), priceCategoryName: typeof p.priceCategoryName === "string" && p.priceCategoryName ? p.priceCategoryName : null },
    bid: typeof x.bid === "number" ? x.bid : null, leadingTeamId: typeof x.leadingTeamId === "string" ? x.leadingTeamId : null, bidCount: int(x.bidCount), lastBidId: null,
    recent: Array.isArray(x.recent) ? x.recent.map((r) => ({ teamId: str(rec(r).teamId), amount: int(rec(r).amount) })) : [],
  };
}

export function liveFieldsFromDoc(data: unknown): LiveAuctionFields | null {
  if (!data || typeof data !== "object") return null;
  const x = rec(data), s = rec(x.stats);
  const status = (AUCTION_RUN_STATUSES as readonly unknown[]).includes(x.status) ? (x.status as AuctionRunStatus) : null;
  if (!status) return null;
  return { status, current: currentFrom(x.current), stats: { total: int(s.total), open: int(s.open), sold: int(s.sold), unsold: int(s.unsold), inactive: int(s.inactive) }, eventSeq: int(x.eventSeq), soldSeq: int(x.soldSeq) };
}
