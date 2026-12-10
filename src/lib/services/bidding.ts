import "server-only";
import {
  auctionPlayerId, auctionTeamId, BID_VIOLATION_MESSAGES, checkBid, canMove, maxAllowedBid, moveStats, readinessIssues, remainingOf, squadCountOf,
} from "@/domain/auction-rules";
import { seasonPlayerId, seasonTeamId } from "@/domain/ids";
import { planAdd, planRemove, SQUAD_VIOLATION_MESSAGES, type PlayerState, type TeamState } from "@/domain/squad-rules";
import { HttpError } from "@/lib/auth/guard";
import type { AdminUser } from "@/lib/auth/session";
import { adminDb, serverTimestamp } from "@/lib/firebase/admin";
import { paths } from "@/lib/firebase/paths";
import {
  auctionPlayerRef, auctionRef, auctionTeamRef, bidRef, bidsCol, eventRef, listAuctionTeams, toAuction, toAuctionPlayer, toAuctionTeam, toBid,
} from "@/lib/repositories/auctions";
import { seasonPlayerRef, seasonPlayersCol, toSeasonPlayer } from "@/lib/repositories/players";
import { seasonRef, toSeason } from "@/lib/repositories/seasons";
import { seasonTeamRef, toSeasonTeam } from "@/lib/repositories/teams";
import { releasePool } from "@/lib/services/auctions";
import { actorOf, auditIn, notFound } from "@/lib/services/shared";
import type { AuditAction } from "@/types/domain";
import type { Auction, AuctionEventType, AuctionPlayer, CurrentLot, LotPlayer } from "@/types/auction";

type Tx = FirebaseFirestore.Transaction;
const conflict = (m: string) => new HttpError(409, m);

async function loadAuction(tx: Tx, id: string): Promise<Auction> {
  const a = toAuction(await tx.get(auctionRef(id)));
  if (!a) throw notFound("Auction");
  return a;
}

/** Queues the append-only event and returns the next sequence value to store on the auction document. */
function pushEvent(tx: Tx, a: Auction, actor: AdminUser, e: { type: AuctionEventType; auctionPlayerId?: string | null; teamId?: string | null; amount?: number | null; note?: string }): number {
  const seq = a.eventSeq + 1;
  tx.create(eventRef(a.id, seq), {
    seq, type: e.type, auctionPlayerId: e.auctionPlayerId ?? null, teamId: e.teamId ?? null, amount: e.amount ?? null, note: e.note ?? "",
    actorUid: actor.uid, actorRole: actor.role, at: serverTimestamp(),
  });
  return seq;
}
/** The auction document is publicly readable, so it carries no staff identity: who did what lives in the event log and audit log. */
const touch = () => ({ updatedAt: serverTimestamp() });
const audit = (tx: Tx, actor: AdminUser, action: AuditAction, id: string, summary: string, changes?: Record<string, { from: string | null; to: string | null }>) =>
  auditIn(tx, { actor: actorOf(actor), action, targetType: "auction", targetId: id, summary, ...(changes ? { changes } : {}) });

// ---------- run control ----------
export async function controlAuction(actor: AdminUser, id: string, action: "start" | "pause" | "resume" | "complete"): Promise<void> {
  const teams = action === "start" ? await listAuctionTeams(id) : [];
  await adminDb().runTransaction(async (tx) => {
    const a = await loadAuction(tx, id);
    const to = action === "start" || action === "resume" ? "live" : action === "pause" ? "paused" : "completed";
    if (!canMove(a.status, to) || (action === "start" && a.status !== "ready") || (action === "resume" && a.status !== "paused") || (action === "pause" && a.status !== "live")) {
      throw conflict(`You cannot ${action} an auction that is ${a.status}.`);
    }
    if (action === "start") {
      const issues = readinessIssues({ rules: a.rules, teamCount: a.teams.length, poolCount: a.stats.open, teams, scheduledAt: a.scheduledAt });
      if (issues.length) throw conflict(`Not ready to start: ${issues.join(" ")}`);
    }
    if (action === "complete" && a.current) throw conflict("Sell, mark unsold or cancel the active player before completing the auction.");
    const seq = pushEvent(tx, a, actor, { type: action === "start" ? "started" : action === "pause" ? "paused" : action === "resume" ? "resumed" : "completed" });
    tx.update(auctionRef(id), {
      status: to, eventSeq: seq, ...(action === "start" ? { startedAt: serverTimestamp() } : {}), ...(action === "complete" ? { completedAt: serverTimestamp() } : {}), ...touch(),
    });
    audit(tx, actor, "auction.status_change", id, `Auction "${a.name}": ${a.status} -> ${to}`, { status: { from: a.status, to } });
  });
  // Players who never came up are released so they can join a later auction. Unsold players keep their "unsold" mark.
  if (action === "complete") await releasePool(id, ["pending"]);
}

// ---------- lots ----------
const lotPlayerOf = (p: AuctionPlayer): LotPlayer => ({
  playerId: p.playerId, name: p.name, imageUrl: p.imageUrl, village: p.village, role: p.role, category: p.category,
  battingStyle: p.battingStyle, bowlingStyle: p.bowlingStyle, basePrice: p.basePrice, priceCategoryName: p.priceCategoryName ?? null,
});

/** Puts a pending player on the block (shown to everyone, bidding not yet open). */
export async function selectLot(actor: AdminUser, id: string, playerId: string): Promise<{ round: number }> {
  return adminDb().runTransaction(async (tx) => {
    const a = await loadAuction(tx, id);
    if (a.status !== "live") throw conflict(a.status === "paused" ? "The auction is paused." : "The auction is not live.");
    if (a.current) throw conflict("Another player is already on the block. Sell, mark unsold or cancel that round first.");
    const apId = auctionPlayerId(id, playerId);
    const ap = toAuctionPlayer(await tx.get(auctionPlayerRef(apId)));
    if (!ap) throw notFound("Pool player");
    if (ap.status !== "pending") throw conflict(`This player is ${ap.status.replace("_", " ")} and cannot be selected.`);
    const round = a.lotSeq + 1;
    const current: CurrentLot = { auctionPlayerId: apId, round, phase: "ready", player: lotPlayerOf(ap), bid: null, leadingTeamId: null, bidCount: 0, lastBidId: null, recent: [] };
    const seq = pushEvent(tx, a, actor, { type: "lot_selected", auctionPlayerId: apId });
    tx.update(auctionPlayerRef(apId), { status: "on_auction", round, updatedAt: serverTimestamp() });
    tx.update(auctionRef(id), { current, lotSeq: round, eventSeq: seq, ...touch() });
    return { round };
  });
}

export async function openBidding(actor: AdminUser, id: string, playerId: string, round: number): Promise<void> {
  await adminDb().runTransaction(async (tx) => {
    const a = await loadAuction(tx, id);
    if (a.status !== "live") throw conflict(a.status === "paused" ? "The auction is paused." : "The auction is not live.");
    const c = a.current;
    if (!c || c.auctionPlayerId !== auctionPlayerId(id, playerId) || c.round !== round) throw conflict(BID_VIOLATION_MESSAGES.wrong_player);
    if (c.phase === "bidding") return; // idempotent
    const seq = pushEvent(tx, a, actor, { type: "bidding_opened", auctionPlayerId: c.auctionPlayerId });
    tx.update(auctionRef(id), { current: { ...c, phase: "bidding" }, eventSeq: seq, ...touch() });
  });
}

// ---------- bids ----------
export interface BidInput { playerId: string; round: number; teamId: string; amount: number; requestKey: string }
export interface BidResult { duplicate: boolean; bidId: string; amount: number; teamId: string }

export async function placeBid(actor: AdminUser, id: string, input: BidInput): Promise<BidResult> {
  return adminDb().runTransaction(async (tx) => {
    const a = await loadAuction(tx, id);
    const apId = auctionPlayerId(id, input.playerId);
    const [teamSnap, existing, lastSnap] = await Promise.all([
      tx.get(auctionTeamRef(auctionTeamId(id, input.teamId))), tx.get(bidRef(id, input.requestKey)),
      a.current?.lastBidId ? tx.get(bidRef(id, a.current.lastBidId)) : Promise.resolve(null),
    ]);
    // Same request key again (double click, retry after a network error): return the original result, write nothing.
    if (existing.exists) {
      const b = toBid(existing);
      if (b && b.bidderUid === actor.uid && b.teamId === input.teamId && b.amount === input.amount && b.auctionPlayerId === apId) return { duplicate: true, bidId: b.id, amount: b.amount, teamId: b.teamId };
      throw conflict("That request key was already used for a different bid.");
    }
    if (a.current && a.current.round !== input.round && a.current.auctionPlayerId === apId) throw conflict(BID_VIOLATION_MESSAGES.wrong_player);
    const v = checkBid({ auctionStatus: a.status, rules: a.rules, current: a.current, auctionPlayerId: apId, team: toAuctionTeam(teamSnap), amount: input.amount });
    if (v) throw conflict(BID_VIOLATION_MESSAGES[v]);
    const c = a.current as CurrentLot;
    const seq = a.bidSeq + 1;
    const evSeq = pushEvent(tx, a, actor, { type: "bid", auctionPlayerId: apId, teamId: input.teamId, amount: input.amount });
    const prev = lastSnap ? toBid(lastSnap) : null;
    if (prev && lastSnap) tx.update(lastSnap.ref, { status: "outbid" });
    tx.create(bidRef(id, input.requestKey), {
      auctionPlayerId: apId, playerId: input.playerId, teamId: input.teamId, amount: input.amount, seq, round: c.round, status: "accepted",
      bidderUid: actor.uid, bidderRole: actor.role, createdAt: serverTimestamp(),
    });
    tx.update(auctionRef(id), {
      current: { ...c, bid: input.amount, leadingTeamId: input.teamId, bidCount: c.bidCount + 1, lastBidId: input.requestKey, recent: [{ teamId: input.teamId, amount: input.amount }, ...c.recent].slice(0, 5) },
      bidSeq: seq, eventSeq: evSeq, ...touch(),
    });
    return { duplicate: false, bidId: input.requestKey, amount: input.amount, teamId: input.teamId };
  });
}

// ---------- sale ----------
export interface SellInput { playerId: string; round: number; expectedBidCount: number; teamId: string; amount: number }

/**
 * Declares the player sold to the current highest bidder. ONE transaction updates the lot, the auction counters, the
 * team's purse and squad counters, the season participation record, the season squad counter, the winning bid, the
 * event log, the squad history and the audit log. Retrying after success is a no-op (the round number identifies the sale).
 */
export async function sellLot(actor: AdminUser, id: string, input: SellInput): Promise<{ alreadySold: boolean; soldSeq: number }> {
  return adminDb().runTransaction(async (tx) => {
    const a = await loadAuction(tx, id);
    const apId = auctionPlayerId(id, input.playerId);
    const ap = toAuctionPlayer(await tx.get(auctionPlayerRef(apId)));
    if (!ap) throw notFound("Pool player");
    if (ap.status === "sold" && ap.round === input.round && ap.soldToTeamId === input.teamId && ap.soldPrice === input.amount) return { alreadySold: true, soldSeq: ap.soldSeq ?? 0 };
    if (a.status !== "live") throw conflict(a.status === "paused" ? "The auction is paused. Resume it to sell." : "The auction is not live.");
    const c = a.current;
    if (!c || c.auctionPlayerId !== apId || c.round !== input.round) throw conflict(BID_VIOLATION_MESSAGES.wrong_player);
    if (c.phase !== "bidding" || c.bid === null || !c.leadingTeamId) throw conflict("There is no bid to sell against.");
    if (c.bidCount !== input.expectedBidCount || c.leadingTeamId !== input.teamId || c.bid !== input.amount) throw conflict("The highest bid changed. Check the new bid and try again.");
    if (ap.status !== "on_auction") throw conflict("This player is not on the block.");

    const spId = seasonPlayerId(a.seasonId, ap.playerId);
    const [teamSnap, spSnap, stSnap, seasonSnap, bidSnap] = await Promise.all([
      tx.get(auctionTeamRef(auctionTeamId(id, c.leadingTeamId))), tx.get(seasonPlayerRef(spId)), tx.get(seasonTeamRef(seasonTeamId(a.seasonId, c.leadingTeamId))),
      tx.get(seasonRef(a.seasonId)), c.lastBidId ? tx.get(bidRef(id, c.lastBidId)) : Promise.resolve(null),
    ]);
    const team = toAuctionTeam(teamSnap), sp = toSeasonPlayer(spSnap), st = toSeasonTeam(stSnap), season = toSeason(seasonSnap), bid = bidSnap ? toBid(bidSnap) : null;
    if (!team) throw conflict(BID_VIOLATION_MESSAGES.team_not_in_auction);
    if (!sp || !st || !season) throw notFound("Season record");
    if (!bid || bid.amount !== c.bid || bid.teamId !== c.leadingTeamId) throw conflict("The winning bid could not be verified. Cancel the round and start it again.");

    // Purse and squad rules are re-checked against CURRENT figures, not the figures at bid time.
    const squadCount = Math.max(squadCountOf(team), st.squadSize);
    const max = maxAllowedBid(a.rules, { remainingPurse: team.remainingPurse, squadCount, categoryCounts: team.categoryCounts }, ap.category);
    if (team.remainingPurse < c.bid || max === null || c.bid > max) throw conflict("The winning team can no longer afford this bid or has no squad space. Cancel the round or adjust the purse.");

    let taken: number[] = [];
    if (sp.jerseyNumber !== null) {
      const mates = (await tx.get(seasonPlayersCol().where("seasonId", "==", a.seasonId).where("teamId", "==", c.leadingTeamId))).docs;
      taken = mates.map((m) => m.data().jerseyNumber).filter((n): n is number => typeof n === "number");
    }
    const player: PlayerState = { registrationStatus: sp.registrationStatus, participationStatus: sp.participationStatus, teamId: sp.teamId, jerseyNumber: sp.jerseyNumber };
    const teamState: TeamState = { id: st.teamId, status: st.status, squadSize: st.squadSize, captainPlayerId: st.captainPlayerId, viceCaptainPlayerId: st.viceCaptainPlayerId };
    const plan = planAdd({ seasonStatus: season.status, playerId: ap.playerId, player, team: teamState, takenJerseys: taken, jerseyNumber: sp.jerseyNumber !== null && taken.includes(sp.jerseyNumber) ? null : sp.jerseyNumber });
    if (!plan.ok) throw conflict(SQUAD_VIOLATION_MESSAGES[plan.violation]);

    // ---- writes ----
    const soldSeq = a.soldSeq + 1;
    const spent = team.spent + c.bid;
    const counts = { ...team.categoryCounts, [ap.category]: (team.categoryCounts[ap.category] ?? 0) + 1 };
    const evSeq = pushEvent(tx, a, actor, { type: "sold", auctionPlayerId: apId, teamId: c.leadingTeamId, amount: c.bid });
    tx.update(auctionTeamRef(team.id), { spent, remainingPurse: remainingOf({ initialPurse: team.initialPurse, adjustment: team.adjustment, spent }), playersBought: team.playersBought + 1, categoryCounts: counts, updatedAt: serverTimestamp() });
    tx.update(auctionPlayerRef(apId), { status: "sold", soldToTeamId: c.leadingTeamId, soldPrice: c.bid, soldSeq, bidCount: c.bidCount, updatedAt: serverTimestamp() });
    tx.update(auctionRef(id), { current: null, soldSeq, eventSeq: evSeq, stats: moveStats(a.stats, "on_auction", "sold"), ...touch() });
    if (bidSnap) tx.update(bidSnap.ref, { status: "won" });
    tx.update(seasonPlayerRef(spId), { ...plan.plan.playerPatch, auctionStatus: "sold", auctionId: id, updatedAt: serverTimestamp(), updatedBy: actor.uid });
    tx.update(seasonTeamRef(st.id), { squadSize: st.squadSize + 1, updatedAt: serverTimestamp(), updatedBy: actor.uid });
    tx.create(adminDb().collection(paths.seasonPlayerHistory(spId)).doc(), {
      type: "add", fromTeamId: null, toTeamId: c.leadingTeamId, jerseyNumber: plan.plan.playerPatch.jerseyNumber, by: actor.uid, at: serverTimestamp(), source: "auction", auctionId: id,
    });
    audit(tx, actor, "auction.sold", id, `Sold ${ap.name} to ${team.name} for ${c.bid} (base ${ap.basePrice}, ${c.bidCount} bids)`, { soldTo: { from: null, to: team.name }, price: { from: String(ap.basePrice), to: String(c.bid) } });
    return { alreadySold: false, soldSeq };
  });
}

// ---------- unsold / cancel / re-entry ----------
export async function markUnsold(actor: AdminUser, id: string, playerId: string, round: number): Promise<{ alreadyDone: boolean }> {
  return adminDb().runTransaction(async (tx) => {
    const a = await loadAuction(tx, id);
    const apId = auctionPlayerId(id, playerId);
    const ap = toAuctionPlayer(await tx.get(auctionPlayerRef(apId)));
    if (!ap) throw notFound("Pool player");
    if (ap.status === "unsold" && ap.round === round) return { alreadyDone: true };
    if (a.status !== "live") throw conflict(a.status === "paused" ? "The auction is paused." : "The auction is not live.");
    const c = a.current;
    if (!c || c.auctionPlayerId !== apId || c.round !== round) throw conflict(BID_VIOLATION_MESSAGES.wrong_player);
    if (c.bidCount > 0) throw conflict("This player has bids. Sell the player, or cancel the round to void the bids.");
    const spId = seasonPlayerId(a.seasonId, ap.playerId);
    const sp = toSeasonPlayer(await tx.get(seasonPlayerRef(spId)));
    const evSeq = pushEvent(tx, a, actor, { type: "unsold", auctionPlayerId: apId });
    tx.update(auctionPlayerRef(apId), { status: "unsold", updatedAt: serverTimestamp() });
    tx.update(auctionRef(id), { current: null, eventSeq: evSeq, stats: moveStats(a.stats, "on_auction", "unsold"), ...touch() });
    if (sp) tx.update(seasonPlayerRef(spId), { auctionStatus: "unsold", auctionId: id, updatedAt: serverTimestamp(), updatedBy: actor.uid });
    audit(tx, actor, "auction.unsold", id, `${ap.name} went unsold (base ${ap.basePrice})`);
    return { alreadyDone: false };
  });
}

/** Abandons the round: every bid is voided, the player returns to the pool. Nothing is charged. */
export async function cancelRound(actor: AdminUser, id: string, playerId: string, round: number, reason: string): Promise<void> {
  await adminDb().runTransaction(async (tx) => {
    const a = await loadAuction(tx, id);
    const apId = auctionPlayerId(id, playerId);
    if (a.status !== "live" && a.status !== "paused") throw conflict("The auction is not running.");
    const c = a.current;
    if (!c || c.auctionPlayerId !== apId || c.round !== round) throw conflict(BID_VIOLATION_MESSAGES.wrong_player);
    const ap = toAuctionPlayer(await tx.get(auctionPlayerRef(apId)));
    if (!ap) throw notFound("Pool player");
    const bids = (await tx.get(bidsCol(id).where("auctionPlayerId", "==", apId).where("round", "==", round))).docs;
    const evSeq = pushEvent(tx, a, actor, { type: "round_cancelled", auctionPlayerId: apId, note: reason });
    bids.forEach((b) => tx.update(b.ref, { status: "void" }));
    tx.update(auctionPlayerRef(apId), { status: "pending", updatedAt: serverTimestamp() });
    tx.update(auctionRef(id), { current: null, eventSeq: evSeq, ...touch() });
    audit(tx, actor, "auction.round_cancel", id, `Cancelled round for ${ap.name} (${bids.length} bid(s) voided): ${reason}`);
  });
}

export async function reopenUnsold(actor: AdminUser, id: string, playerId: string): Promise<void> {
  await adminDb().runTransaction(async (tx) => {
    const a = await loadAuction(tx, id);
    if (a.status !== "live" && a.status !== "paused") throw conflict("Players can be brought back only while the auction is running.");
    if (!a.rules.allowUnsoldReentry) throw conflict("This auction does not allow unsold players to return.");
    const apId = auctionPlayerId(id, playerId);
    const ap = toAuctionPlayer(await tx.get(auctionPlayerRef(apId)));
    if (!ap) throw notFound("Pool player");
    if (ap.status !== "unsold") throw conflict("Only unsold players can be brought back.");
    const spId = seasonPlayerId(a.seasonId, playerId);
    const sp = toSeasonPlayer(await tx.get(seasonPlayerRef(spId)));
    const evSeq = pushEvent(tx, a, actor, { type: "reopened", auctionPlayerId: apId });
    tx.update(auctionPlayerRef(apId), { status: "pending", reentries: ap.reentries + 1, order: a.stats.total + ap.reentries + 1, updatedAt: serverTimestamp() });
    tx.update(auctionRef(id), { eventSeq: evSeq, stats: moveStats(a.stats, "unsold", "pending"), ...touch() });
    if (sp) tx.update(seasonPlayerRef(spId), { auctionStatus: "in_pool", auctionId: id, updatedAt: serverTimestamp(), updatedBy: actor.uid });
    audit(tx, actor, "auction.reopen", id, `Brought ${ap.name} back into the pool (re-entry ${ap.reentries + 1})`);
  });
}

/**
 * Reverses ONE sale (for a mistake such as the wrong team being sold to). Only while the auction is running and nobody is on
 * the block. In one transaction: the team gets its money and squad slot back, the player leaves the squad and returns to the
 * pool, the winning bid is voided, and the reason is recorded in the event and audit logs. If the player has since been moved to
 * another team the undo is refused: fix the squad first, so no squad is silently changed.
 */
export async function undoSale(actor: AdminUser, id: string, input: { playerId: string; round: number; reason: string }): Promise<void> {
  await adminDb().runTransaction(async (tx) => {
    const a = await loadAuction(tx, id);
    if (a.status !== "live" && a.status !== "paused") throw conflict("A sale can only be undone while the auction is running.");
    if (a.current) throw conflict("Finish or cancel the player on the block before undoing a sale.");
    const apId = auctionPlayerId(id, input.playerId);
    const ap = toAuctionPlayer(await tx.get(auctionPlayerRef(apId)));
    if (!ap) throw notFound("Pool player");
    if (ap.status !== "sold" || ap.round !== input.round || !ap.soldToTeamId || ap.soldPrice === null) throw conflict("That player is not currently sold in that round.");
    const spId = seasonPlayerId(a.seasonId, ap.playerId);
    const [teamSnap, spSnap, stSnap, seasonSnap, wonBids] = await Promise.all([
      tx.get(auctionTeamRef(auctionTeamId(id, ap.soldToTeamId))), tx.get(seasonPlayerRef(spId)), tx.get(seasonTeamRef(seasonTeamId(a.seasonId, ap.soldToTeamId))),
      tx.get(seasonRef(a.seasonId)), tx.get(bidsCol(id).where("auctionPlayerId", "==", apId).where("status", "==", "won")),
    ]);
    const team = toAuctionTeam(teamSnap), sp = toSeasonPlayer(spSnap), st = toSeasonTeam(stSnap), season = toSeason(seasonSnap);
    if (!team || !sp || !st || !season) throw notFound("Season record");
    if (sp.teamId !== ap.soldToTeamId) throw conflict("This player is no longer in that team's squad. Fix the squad first, then undo the sale.");
    const player: PlayerState = { registrationStatus: sp.registrationStatus, participationStatus: sp.participationStatus, teamId: sp.teamId, jerseyNumber: sp.jerseyNumber };
    const teamState: TeamState = { id: st.teamId, status: st.status, squadSize: st.squadSize, captainPlayerId: st.captainPlayerId, viceCaptainPlayerId: st.viceCaptainPlayerId };
    const plan = planRemove({ seasonStatus: season.status, playerId: ap.playerId, player, team: teamState });
    if (!plan.ok) throw conflict(SQUAD_VIOLATION_MESSAGES[plan.violation]);

    const price = ap.soldPrice;
    const spent = Math.max(0, team.spent - price);
    const counts = { ...team.categoryCounts, [ap.category]: Math.max(0, (team.categoryCounts[ap.category] ?? 0) - 1) };
    const evSeq = pushEvent(tx, a, actor, { type: "sale_undone", auctionPlayerId: apId, teamId: ap.soldToTeamId, amount: price, note: input.reason });
    tx.update(auctionTeamRef(team.id), { spent, remainingPurse: remainingOf({ initialPurse: team.initialPurse, adjustment: team.adjustment, spent }), playersBought: Math.max(0, team.playersBought - 1), categoryCounts: counts, updatedAt: serverTimestamp() });
    tx.update(auctionPlayerRef(apId), { status: "pending", soldToTeamId: null, soldPrice: null, soldSeq: null, updatedAt: serverTimestamp() });
    tx.update(auctionRef(id), { eventSeq: evSeq, stats: moveStats(a.stats, "sold", "pending"), ...touch() });
    wonBids.docs.forEach((b) => tx.update(b.ref, { status: "void" }));
    tx.update(seasonPlayerRef(spId), { ...plan.plan.playerPatch, auctionStatus: "in_pool", auctionId: id, updatedAt: serverTimestamp(), updatedBy: actor.uid });
    for (const d of plan.plan.teamDeltas) {
      tx.update(seasonTeamRef(st.id), {
        squadSize: Math.max(0, st.squadSize + d.squadSizeDelta), ...(d.clearCaptain ? { captainPlayerId: null } : {}), ...(d.clearVice ? { viceCaptainPlayerId: null } : {}),
        updatedAt: serverTimestamp(), updatedBy: actor.uid,
      });
    }
    tx.create(adminDb().collection(paths.seasonPlayerHistory(spId)).doc(), {
      type: "remove", fromTeamId: ap.soldToTeamId, toTeamId: null, jerseyNumber: plan.plan.event.jerseyNumber, by: actor.uid, at: serverTimestamp(), source: "auction_undo", auctionId: id,
    });
    audit(tx, actor, "auction.sale_undo", id, `Undid the sale of ${ap.name} to ${team.name} for ${price}: ${input.reason}`, { soldTo: { from: team.name, to: null }, price: { from: String(price), to: null } });
  });
}
