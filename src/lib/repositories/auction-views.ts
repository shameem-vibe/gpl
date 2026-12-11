import "server-only";
import { unstable_cache } from "next/cache";
import { buildReport, toCsv } from "@/domain/auction-reports";
import { isFinished, maxAllowedBid, poolIneligibility, PUBLIC_RUN_STATUSES, squadCountOf, suggestNext } from "@/domain/auction-rules";
import { PUBLIC_REVALIDATE_SECONDS } from "@/lib/constants/cache";
import { isAdminConfigured } from "@/lib/firebase/admin";
import {
  auctionsCol, getAuction, getNotes, listAuctionPlayers, listAuctionTeams, listBids, listEvents, toAuction,
} from "@/lib/repositories/auctions";
import { getSeason } from "@/lib/repositories/seasons";
import type {
  Auction, AuctionBid, AuctionEvent, AuctionPlayer, AuctionTeam, PublicAuction, PublicAuctionPlayer, PublicAuctionTeam,
} from "@/types/auction";

// ---------- admin ----------
export interface AdminTeamView extends AuctionTeam { squadCount: number; maxBid: number | null }
export interface AdminAuctionState {
  auction: Auction; teams: AdminTeamView[]; players: AuctionPlayer[]; suggestedNextId: string | null;
  currentBids: AuctionBid[]; events: AuctionEvent[]; serverTime: string;
}

export async function getAdminState(id: string): Promise<AdminAuctionState | null> {
  const auction = await getAuction(id);
  if (!auction) return null;
  const [teams, players, events] = await Promise.all([listAuctionTeams(id), listAuctionPlayers(id), listEvents(id, 30)]);
  const cat = auction.current?.player.category;
  const currentBids = auction.current ? await listBids(id, { auctionPlayerId: auction.current.auctionPlayerId, limit: 30 }) : [];
  return {
    auction, players, events, currentBids, suggestedNextId: suggestNext(players)?.playerId ?? null, serverTime: new Date().toISOString(),
    teams: teams.map((t) => ({
      ...t, squadCount: squadCountOf(t),
      maxBid: maxAllowedBid(auction.rules, { remainingPurse: t.remainingPurse, squadCount: squadCountOf(t), categoryCounts: t.categoryCounts }, cat),
    })),
  };
}

/** One document read. The live room polls this and fetches the full state only when `eventSeq` moved. */
export async function getEventSeq(id: string): Promise<number | null> {
  return (await getAuction(id))?.eventSeq ?? null;
}

export async function getReportData(id: string) {
  const auction = await getAuction(id);
  if (!auction) return null;
  const [teams, players] = await Promise.all([listAuctionTeams(id), listAuctionPlayers(id)]);
  return { auction, teams, players, report: buildReport(teams, players) };
}

export type ExportCell = string | number | null;
export interface AuctionExport { filename: string; csv: string; title: string; auctionName: string; /** Header row first. The CSV and the PDF are both made from this one table. */ table: ExportCell[][] }
const EXPORT_TITLES = { results: "Sold players (in order)", teams: "Team summary", unsold: "Unsold players", bids: "Bid history", activity: "Activity log" } as const;

export async function getAuctionExport(id: string, kind: "results" | "teams" | "unsold" | "bids" | "activity", notes = false): Promise<AuctionExport | null> {
  const data = await getReportData(id);
  if (!data) return null;
  const { auction, teams, players, report } = data;
  const teamName = new Map(teams.map((t) => [t.teamId, t.name]));
  const base = `auction-${auction.id}-${kind}`;
  const exportOf = (b: string, table: ExportCell[][]): AuctionExport => ({ filename: `${b}.csv`, csv: toCsv(table), title: `${EXPORT_TITLES[kind]}`, auctionName: auction.name, table });
  if (kind === "results") {
    return exportOf(base, [["Order", "Player", "Category", "Team", "Base price", "Final price", "Bids"], ...report.soldInOrder.map((p) => [p.soldSeq, p.name, p.category, teamName.get(p.soldToTeamId ?? "") ?? "", p.basePrice, p.soldPrice, p.bidCount])]);
  }
  if (kind === "teams") {
    return exportOf(base, [["Team", "Initial purse", "Adjustments", "Spent", "Remaining", "Players bought", "Squad size", "Average price"], ...report.teams.map((t) => [t.name, t.initialPurse, t.adjustment, t.spent, t.remainingPurse, t.playersBought, t.squadSize, t.averagePrice])]);
  }
  if (kind === "unsold") {
    const n = notes ? await getNotes(report.unsold.map((p) => p.id)) : new Map<string, string>();
    return exportOf(base, [["Player", "Category", "Base price", "Re-entries", ...(notes ? ["Notes"] : [])], ...report.unsold.map((p) => [p.name, p.category, p.basePrice, p.reentries, ...(notes ? [n.get(p.id) ?? ""] : [])])]);
  }
  if (kind === "bids") {
    const bids = await listBids(id, { limit: 500 });
    const pname = new Map(players.map((p) => [p.id, p.name]));
    return exportOf(base, [["Seq", "Player", "Team", "Amount", "Status", "Time"], ...[...bids].reverse().map((b) => [b.seq, pname.get(b.auctionPlayerId) ?? "", teamName.get(b.teamId) ?? "", b.amount, b.status, b.createdAt])]);
  }
  const events = await listEvents(id, 500);
  const pname = new Map(players.map((p) => [p.id, p.name]));
  return exportOf(base, [["Seq", "Type", "Player", "Team", "Amount", "Note", "By", "Time"], ...[...events].reverse().map((e) => [e.seq, e.type, pname.get(e.auctionPlayerId ?? "") ?? "", teamName.get(e.teamId ?? "") ?? "", e.amount, e.note, e.actorRole, e.at])]);
}

// ---------- public ----------
const publicPlayer = (p: AuctionPlayer): PublicAuctionPlayer => ({
  id: p.id, playerId: p.playerId, name: p.name, imageUrl: p.imageUrl, role: p.role, category: p.category, basePrice: p.basePrice, priceCategoryName: p.priceCategoryName ?? null, status: p.status,
  soldToTeamId: p.soldToTeamId, soldPrice: p.soldPrice, soldSeq: p.soldSeq, bidCount: p.bidCount,
});

/** Builds the sanitised public shape. An explicit whitelist: nothing added to the admin types leaks by accident. */
export function toPublicAuction(a: Auction, seasonName: string, teams: AuctionTeam[] | null, players: AuctionPlayer[]): PublicAuction {
  const sold = players.filter((p) => p.status === "sold").sort((x, y) => (y.soldSeq ?? 0) - (x.soldSeq ?? 0)).map(publicPlayer);
  const unsold = players.filter((p) => p.status === "unsold").map(publicPlayer);
  const byId = new Map((teams ?? []).map((t) => [t.teamId, t]));
  const pub: PublicAuctionTeam[] = a.teams.map((t) => {
    const full = byId.get(t.teamId);
    return {
      ...t, playersBought: sold.filter((p) => p.soldToTeamId === t.teamId).length,
      remainingPurse: a.showPublicPurses && full ? full.remainingPurse : null, spent: a.showPublicPurses && full ? full.spent : null,
    };
  });
  return {
    id: a.id, name: a.name, seasonId: a.seasonId, seasonName, description: a.description, venue: a.venue, scheduledAt: a.scheduledAt, status: a.status, currency: a.currency,
    rulesText: a.rulesText, showPublicPurses: a.showPublicPurses, purseBdt: a.rules.initialPurse, minBidIncrement: a.rules.minBidIncrement, maxSquadSize: a.rules.maxSquadSize, minSquadSize: a.rules.minSquadSize,
    stats: a.stats, current: a.current, teams: pub, sold, unsold, eventSeq: a.eventSeq, soldSeq: a.soldSeq,
  };
}

async function loadPublic(id: string): Promise<PublicAuction | null> {
  if (!isAdminConfigured()) return null;
  const a = await getAuction(id);
  if (!a || !a.publicVisible || !PUBLIC_RUN_STATUSES.includes(a.status)) return null;
  const [season, players, teams] = await Promise.all([getSeason(a.seasonId), listAuctionPlayers(id), a.showPublicPurses ? listAuctionTeams(id) : Promise.resolve(null)]);
  return toPublicAuction(a, season?.name ?? "", teams, players);
}
/** Short cache: a crowd of viewers shares one read of the pool. Live bids do NOT go through here (they use the listener). */
export const getPublicAuction = unstable_cache(loadPublic, ["public-auction"], { revalidate: Math.min(PUBLIC_REVALIDATE_SECONDS, 5), tags: ["auction"] });

/** The auction the /auction page shows: a live or paused one, else the next upcoming, else the latest completed. */
async function loadCurrentId(): Promise<string | null> {
  if (!isAdminConfigured()) return null;
  // Equality-only query (no composite index to deploy or wait for); the few public auctions are ranked here.
  const snap = await auctionsCol().where("publicVisible", "==", true).limit(50).get();
  const list = snap.docs.map(toAuction).filter((a): a is Auction => a !== null && PUBLIC_RUN_STATUSES.includes(a.status));
  const rank = (a: Auction) => (a.status === "live" || a.status === "paused" ? 0 : a.status === "ready" || a.status === "scheduled" ? 1 : 2);
  list.sort((x, y) => rank(x) - rank(y) || (y.scheduledAt ?? "").localeCompare(x.scheduledAt ?? ""));
  return list[0]?.id ?? null;
}
export const getCurrentPublicAuctionId = unstable_cache(loadCurrentId, ["public-auction-current"], { revalidate: PUBLIC_REVALIDATE_SECONDS, tags: ["auction"] });

// ---------- pool candidates ----------
export interface Candidate {
  playerId: string; name: string; role: string; village: string; imageUrl: string | null;
  /** Why this player cannot be added right now, or null when they can. */
  blockedReason: string | null;
  /** True when the player has no season record yet: one is created automatically when they are added. */
  needsEnrolment: boolean;
}
const CANDIDATE_LIMIT = 600;

/**
 * Every ACTIVE player on the player list, not just those registered for the season. Nobody registers for a particular
 * auction: the administrator chooses from the whole list. Players who cannot be pooled right now are still returned, with the
 * reason, so the screen can show them greyed out instead of making them vanish. Equality-only queries (no composite index).
 * No phone, address or email is read or returned.
 */
export async function getEligibleCandidates(auction: Auction, inPool: ReadonlySet<string>): Promise<Candidate[]> {
  const { playersCol, toPlayer, seasonPlayersCol, toSeasonPlayer } = await import("@/lib/repositories/players");
  const [playerDocs, spDocs] = await Promise.all([
    playersCol().where("status", "==", "active").limit(CANDIDATE_LIMIT).get(),
    seasonPlayersCol().where("seasonId", "==", auction.seasonId).limit(CANDIDATE_LIMIT * 2).get(),
  ]);
  const seasonRecords = new Map(spDocs.docs.map(toSeasonPlayer).filter((x): x is NonNullable<typeof x> => x !== null).map((x) => [x.playerId, x]));
  const otherIds = [...new Set([...seasonRecords.values()].filter((x) => x.auctionStatus === "in_pool" && x.auctionId && x.auctionId !== auction.id).map((x) => x.auctionId as string))];
  const others = new Map((await Promise.all(otherIds.map((id) => getAuction(id)))).filter((x): x is Auction => x !== null).map((x) => [x.id, x]));
  return playerDocs.docs.map(toPlayer).filter((p): p is NonNullable<typeof p> => p !== null && !inPool.has(p.id)).map((p) => {
    const sp = seasonRecords.get(p.id) ?? null;
    const other = sp?.auctionId ? others.get(sp.auctionId) : null;
    const blockedReason = poolIneligibility({
      enrolled: Boolean(sp), registrationStatus: sp?.registrationStatus ?? "", participationStatus: sp?.participationStatus ?? "", teamId: sp?.teamId ?? null,
      auctionStatus: sp?.auctionStatus ?? "not_listed", playerStatus: p.status, alreadyInThisPool: false,
      inOtherActiveAuction: Boolean(sp && sp.auctionStatus === "in_pool" && sp.auctionId && sp.auctionId !== auction.id && other && !isFinished(other.status)), category: p.playingRole,
    }, auction.rules);
    return { playerId: p.id, name: p.fullName, role: p.playingRole, village: p.village, imageUrl: p.profileImageUrl, blockedReason, needsEnrolment: !sp };
  }).sort((x, y) => Number(Boolean(x.blockedReason)) - Number(Boolean(y.blockedReason)) || x.name.localeCompare(y.name));
}
