import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ db: null as unknown as import("../helpers/fake-firestore").FakeDb }));
vi.mock("next/cache", () => ({ revalidateTag: vi.fn(), unstable_cache: (fn: unknown) => fn }));
vi.mock("@/lib/firebase/admin", async () => {
  const { FakeDb, FakeTimestamp } = await import("../helpers/fake-firestore");
  h.db = new FakeDb();
  return { adminDb: () => h.db, serverTimestamp: () => new FakeTimestamp(new Date()), storageBucketName: () => "b", isAdminConfigured: () => true, isStorageConfigured: () => true };
});

import { createAuctionSchema, addPlayersSchema } from "@/lib/validation/auction";
import { actor, playerInput, seasonInput, teamInput } from "../helpers/league-env";
import { changeSeasonStatus, createSeason } from "@/lib/services/seasons";
import { createTeam, registerTeamInSeason } from "@/lib/services/teams";
import { createPlayer, enrollPlayerInSeason } from "@/lib/services/players";
import { applySquadChange } from "@/lib/services/squads";
import {
  addAuctionTeam, addPoolPlayers, adjustPurse, changeAuctionStatus, createAuction, removePoolPlayer, setTeamPurse, updateAuction, updatePoolPlayer,
} from "@/lib/services/auctions";
import { cancelRound, controlAuction, markUnsold, openBidding, placeBid, reopenUnsold, selectLot, sellLot, undoSale } from "@/lib/services/bidding";
import { getAdminState, getAuctionExport, getCurrentPublicAuctionId, getEligibleCandidates, getPublicAuction } from "@/lib/repositories/auction-views";
import { getAuction, listBids } from "@/lib/repositories/auctions";
import type { AdminUser } from "@/lib/auth/session";

const manager: AdminUser = { uid: "mgr1", email: "m@gpl.test", displayName: "Mgr", role: "auctionManager" };
let n = 0;
const key = () => `req-${String(++n).padStart(6, "0")}-abcdefghij`;

interface World { s: string; a: string; teams: string[]; players: string[]; squadPlayer: string }
async function boot(over: Record<string, unknown> = {}, poolSize = 6): Promise<World> {
  h.db.reset();
  const { id: s } = await createSeason(actor, seasonInput);
  await changeSeasonStatus(actor, s, "activate");
  const teams: string[] = [];
  for (const [name, short] of [["Alpha", "AL"], ["Beta", "BE"], ["Gamma", "GA"]] as const) {
    const { id } = await createTeam(actor, { ...teamInput, name, shortName: short });
    await registerTeamInSeason(actor, s, { teamId: id });
    teams.push(id);
  }
  const mk = async (i: number) => { const { id } = await createPlayer(actor, { ...playerInput, fullName: `Player ${i}`, phoneNumber: `01712${String(100000 + i)}`, playingRole: i % 2 ? "bowler" : "batsman" }); await enrollPlayerInSeason(actor, s, { playerId: id }); return id; };
  const players: string[] = [];
  for (let i = 1; i <= poolSize; i++) players.push(await mk(i));
  const squadPlayer = await mk(99);
  await applySquadChange(actor, s, { action: "add", teamId: teams[0]!, playerId: squadPlayer });
  const rules = { initialPurse: 100_000, minBidIncrement: 1_000, quickIncrements: [1_000], minSquadSize: 2, maxSquadSize: 4, minBasePrice: 2_000, categoryBasePrices: {}, categoryLimits: {}, allowedCategories: ["batsman", "bowler", "all_rounder", "wicketkeeper", "special"], allowUnsoldReentry: true, ...(over.rules as object | undefined) };
  const input = createAuctionSchema.parse({ name: "GPL Auction 2026", seasonId: s, publicVisible: true, showPublicPurses: true, rules, ...over, ...(over.rules ? { rules } : {}) });
  const { id: a } = await createAuction(actor, input);
  for (const t of teams) await addAuctionTeam(actor, a, { teamId: t });
  const res = await addPoolPlayers(actor, a, addPlayersSchema.parse({ playerIds: players }));
  expect(res.added.length).toBe(players.length);
  return { s, a, teams, players, squadPlayer };
}
const goLive = async (w: World) => { await changeAuctionStatus(actor, w.a, "ready"); await controlAuction(manager, w.a, "start"); };
const lotOf = async (w: World, i = 0) => { const { round } = await selectLot(manager, w.a, w.players[i]!); await openBidding(manager, w.a, w.players[i]!, round); return round; };
const bid = (w: World, i: number, round: number, team: number, amount: number, requestKey = key(), who: AdminUser = manager) =>
  placeBid(who, w.a, { playerId: w.players[i]!, round, teamId: w.teams[team]!, amount, requestKey });
const raw = (path: string) => h.db.read(path) as Record<string, any> | undefined; // eslint-disable-line @typescript-eslint/no-explicit-any
const rejects = (p: Promise<unknown>, re: RegExp) => expect(p).rejects.toThrow(re);

describe("auction setup", () => {
  it("creates a draft auction with the supplied rules and no live state", async () => {
    const w = await boot();
    const a = raw(`auctions/${w.a}`)!;
    expect(a).toMatchObject({ status: "draft", current: null, seasonId: w.s, eventSeq: 0 });
    expect(a.stats).toEqual({ total: 6, open: 6, sold: 0, unsold: 0, inactive: 0 });
    expect(a.teams).toHaveLength(3);
  });
  it("rejects invalid rules at the schema", () => {
    expect(() => createAuctionSchema.parse({ name: "Bad", seasonId: "s", rules: { ...createAuctionSchema.parse({ name: "x y z", seasonId: "s" }).rules, minSquadSize: 9, maxSquadSize: 3 } })).toThrow();
  });
  it("snapshots a team's current squad size and enforces the season registration", async () => {
    const w = await boot();
    expect(raw(`auctionTeams/${w.a}_${w.teams[0]}`)).toMatchObject({ squadStart: 1, initialPurse: 100_000, remainingPurse: 100_000 });
    await rejects(addAuctionTeam(actor, w.a, { teamId: "unknown-team" }), /not registered/);
    await rejects(addAuctionTeam(actor, w.a, { teamId: w.teams[0]! }), /already in this auction/);
  });
  it("reuses existing players: pool entries link to the season player, nothing is duplicated", async () => {
    const w = await boot();
    expect(h.db.all("players")).toHaveLength(7);
    expect(raw(`seasonPlayers/${w.s}_${w.players[0]}`)).toMatchObject({ auctionStatus: "in_pool", auctionId: w.a });
    expect(raw(`auctionPlayers/${w.a}_${w.players[0]}`)).toMatchObject({ status: "pending", playerId: w.players[0] });
  });
  it("skips ineligible players with a reason and never leaks private details into the pool", async () => {
    const w = await boot();
    const r = await addPoolPlayers(actor, w.a, { playerIds: [w.squadPlayer, w.players[0]!, "nobody"] });
    expect(r.added).toEqual([]);
    expect(r.skipped.map((s) => s.reason)).toEqual(["Already in a team's squad.", "Already in this auction's pool.", "Player not found."]);
    const doc = JSON.stringify(raw(`auctionPlayers/${w.a}_${w.players[0]}`));
    expect(doc).not.toMatch(/0171|Ward 3|2000-05-10|phone|address/i);
  });
  it("keeps a player out of a second active auction but frees them when it is cancelled", async () => {
    const w = await boot();
    const { id: b } = await createAuction(actor, createAuctionSchema.parse({ name: "Second auction", seasonId: w.s }));
    const r = await addPoolPlayers(actor, b, { playerIds: [w.players[0]!] });
    expect(r.skipped[0]?.reason).toMatch(/another active auction/);
    await changeAuctionStatus(actor, w.a, "cancelled");
    expect(raw(`seasonPlayers/${w.s}_${w.players[0]}`)).toMatchObject({ auctionStatus: "not_listed", auctionId: null });
    expect((await addPoolPlayers(actor, b, { playerIds: [w.players[0]!] })).added).toHaveLength(1);
  });
  it("removes a pool player before the start and updates counters and the season record", async () => {
    const w = await boot();
    await removePoolPlayer(actor, w.a, w.players[5]!);
    expect(raw(`auctionPlayers/${w.a}_${w.players[5]}`)).toBeUndefined();
    expect(raw(`auctions/${w.a}`)!.stats.total).toBe(5);
    expect(raw(`seasonPlayers/${w.s}_${w.players[5]}`)).toMatchObject({ auctionStatus: "not_listed" });
  });
  it("stores notes privately and edits category, base price and priority only before the start", async () => {
    const w = await boot();
    await updatePoolPlayer(actor, w.a, w.players[0]!, { basePrice: 6_000, priority: true, notes: "Strong opener", category: "special" });
    expect(raw(`auctionPlayers/${w.a}_${w.players[0]}`)).toMatchObject({ basePrice: 6_000, priority: true, category: "special" });
    expect(JSON.stringify(raw(`auctionPlayers/${w.a}_${w.players[0]}`))).not.toMatch(/Strong opener/);
    expect(raw(`auctionNotes/${w.a}_${w.players[0]}`)?.notes).toBe("Strong opener");
    await rejects(updatePoolPlayer(actor, w.a, w.players[0]!, { basePrice: 100 }), /below/);
    await goLive(w);
    await rejects(updatePoolPlayer(actor, w.a, w.players[0]!, { basePrice: 9_000 }), /locked/);
    await rejects(removePoolPlayer(actor, w.a, w.players[0]!), /before the auction starts/);
    await updatePoolPlayer(actor, w.a, w.players[1]!, { status: "withdrawn" });
    expect(raw(`auctions/${w.a}`)!.stats).toMatchObject({ open: 5, inactive: 1 });
  });
  it("cannot be made ready without teams or players, and locks rules once live", async () => {
    h.db.reset();
    const { id: s } = await createSeason(actor, seasonInput);
    const { id: a } = await createAuction(actor, createAuctionSchema.parse({ name: "Empty auction", seasonId: s }));
    await rejects(changeAuctionStatus(actor, a, "ready"), /Not ready/);
    const w = await boot();
    await goLive(w);
    await rejects(updateAuction(actor, w.a, { rules: { ...raw(`auctions/${w.a}`)!.rules, minBidIncrement: 2_000 } }), /locked/);
    await updateAuction(actor, w.a, { venue: "Main ground" });
    expect(raw(`auctions/${w.a}`)!.venue).toBe("Main ground");
    await rejects(addAuctionTeam(actor, w.a, { teamId: w.teams[0]! }), /before the auction starts/);
    await rejects(setTeamPurse(actor, w.a, w.teams[0]!, 90_000), /before the auction starts/);
  });
});

describe("live bidding", () => {
  it("only runs a lot while the auction is live", async () => {
    const w = await boot();
    await rejects(selectLot(manager, w.a, w.players[0]!), /not live/);
    await goLive(w);
    const { round } = await selectLot(manager, w.a, w.players[0]!);
    await rejects(bid(w, 0, round, 0, 2_000), /not been opened/);
    await openBidding(manager, w.a, w.players[0]!, round);
    await controlAuction(manager, w.a, "pause");
    await rejects(bid(w, 0, round, 0, 2_000), /paused/);
    await rejects(selectLot(manager, w.a, w.players[1]!), /paused/);
    await controlAuction(manager, w.a, "resume");
    await bid(w, 0, round, 0, 2_000);
  });
  it("applies base price, increment and leader rules", async () => {
    const w = await boot();
    await goLive(w);
    const r = await lotOf(w);
    await rejects(bid(w, 0, r, 0, 1_000), /at least the base price/);
    await bid(w, 0, r, 0, 2_000);
    await rejects(bid(w, 0, r, 1, 2_500), /minimum increment/);
    await rejects(bid(w, 0, r, 0, 9_000), /already has the highest/);
    await bid(w, 0, r, 1, 3_000);
    const cur = raw(`auctions/${w.a}`)!.current;
    expect(cur).toMatchObject({ bid: 3_000, leadingTeamId: w.teams[1], bidCount: 2 });
    expect(cur.recent.map((x: { amount: number }) => x.amount)).toEqual([3_000, 2_000]);
  });
  it("rejects teams outside the auction, unaffordable bids and stale rounds", async () => {
    const w = await boot();
    await goLive(w);
    const r = await lotOf(w);
    await rejects(placeBid(manager, w.a, { playerId: w.players[0]!, round: r, teamId: "ghost-team", amount: 5_000, requestKey: key() }), /not taking part/);
    await rejects(bid(w, 0, r, 1, 99_000), /afford/); // team 1 must keep 1 x 2,000 to reach the minimum squad
    await bid(w, 0, r, 0, 99_000); // team 0 already has a retained player, so it keeps nothing back
    await rejects(bid(w, 0, r + 1, 0, 5_000), /no longer on the block/);
    await rejects(bid(w, 1, r, 0, 5_000), /no longer on the block/);
    await rejects(bid(w, 0, r, 0, 2_500.5), /Enter a whole|whole-number/);
  });
  it("treats a repeated request key as the same bid", async () => {
    const w = await boot();
    await goLive(w);
    const r = await lotOf(w);
    const k = key();
    const first = await bid(w, 0, r, 0, 2_000, k);
    const again = await bid(w, 0, r, 0, 2_000, k);
    expect(first.duplicate).toBe(false);
    expect(again).toMatchObject({ duplicate: true, bidId: k });
    expect(h.db.all(`auctions/${w.a}/bids`)).toHaveLength(1);
    expect(raw(`auctions/${w.a}`)!.current.bidCount).toBe(1);
    await rejects(bid(w, 0, r, 1, 4_000, k), /already used/);
  });
  it("records the bidder, marks outbid bids and keeps the history", async () => {
    const w = await boot();
    await goLive(w);
    const r = await lotOf(w);
    const k1 = key(), k2 = key();
    await bid(w, 0, r, 0, 2_000, k1);
    await bid(w, 0, r, 1, 4_000, k2);
    expect(raw(`auctions/${w.a}/bids/${k1}`)).toMatchObject({ status: "outbid", bidderUid: "mgr1", bidderRole: "auctionManager", teamId: w.teams[0], amount: 2_000, seq: 1 });
    expect(raw(`auctions/${w.a}/bids/${k2}`)).toMatchObject({ status: "accepted", seq: 2 });
  });
  it("lets exactly one of two simultaneous equal bids win", async () => {
    const w = await boot();
    await goLive(w);
    const r = await lotOf(w);
    const results = await Promise.allSettled([bid(w, 0, r, 0, 3_000), bid(w, 0, r, 1, 3_000), bid(w, 0, r, 2, 3_000)]);
    expect(results.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    const cur = raw(`auctions/${w.a}`)!.current;
    expect(cur.bidCount).toBe(1);
    expect(h.db.all(`auctions/${w.a}/bids`)).toHaveLength(1);
  });
  it("keeps the highest bid when many teams race with different amounts", async () => {
    const w = await boot();
    await goLive(w);
    const r = await lotOf(w);
    const amounts = [3_000, 5_000, 4_000];
    await Promise.allSettled(amounts.map((amt, i) => bid(w, 0, r, i, amt)));
    const bids = h.db.all(`auctions/${w.a}/bids`);
    const top = Math.max(...bids.map((b) => b.amount));
    expect(raw(`auctions/${w.a}`)!.current.bid).toBe(top);
    // every accepted bid beat the one before it: strictly increasing by seq
    const ordered = bids.sort((x, y) => x.seq - y.seq).map((b) => b.amount);
    expect(ordered).toEqual([...ordered].sort((x, y) => x - y));
    expect(new Set(ordered).size).toBe(ordered.length);
  });
});

describe("selling", () => {
  async function bidTo(w: World, amount = 7_000, i = 0, team = 1) {
    const r = await lotOf(w, i);
    await bid(w, i, r, 0, 2_000);
    await bid(w, i, r, team, amount);
    return r;
  }
  it("completes the whole sale atomically", async () => {
    const w = await boot();
    await goLive(w);
    const r = await bidTo(w);
    const out = await sellLot(manager, w.a, { playerId: w.players[0]!, round: r, expectedBidCount: 2, teamId: w.teams[1]!, amount: 7_000 });
    expect(out).toEqual({ alreadySold: false, soldSeq: 1 });
    expect(raw(`auctionPlayers/${w.a}_${w.players[0]}`)).toMatchObject({ status: "sold", soldToTeamId: w.teams[1], soldPrice: 7_000, soldSeq: 1, bidCount: 2 });
    const t = raw(`auctionTeams/${w.a}_${w.teams[1]}`)!;
    expect(t).toMatchObject({ spent: 7_000, remainingPurse: 93_000, playersBought: 1 });
    expect(t.remainingPurse).toBe(t.initialPurse + t.adjustment - t.spent);
    expect(raw(`seasonPlayers/${w.s}_${w.players[0]}`)).toMatchObject({ teamId: w.teams[1], auctionStatus: "sold", auctionId: w.a });
    expect(raw(`seasonTeams/${w.s}_${w.teams[1]}`)!.squadSize).toBe(1);
    expect(raw(`auctions/${w.a}`)).toMatchObject({ current: null, soldSeq: 1 });
    expect(raw(`auctions/${w.a}`)!.stats).toMatchObject({ sold: 1, open: 5 });
    expect(h.db.all(`auctions/${w.a}/bids`).map((b) => b.status).sort()).toEqual(["outbid", "won"]);
    expect(h.db.all(`seasonPlayers/${w.s}_${w.players[0]}/history`).some((e) => e.source === "auction")).toBe(true);
    expect(h.db.all("auditLogs").some((l) => l.action === "auction.sold")).toBe(true);
    expect(h.db.all(`auctions/${w.a}/events`).map((e) => e.type)).toEqual(expect.arrayContaining(["lot_selected", "bidding_opened", "bid", "sold"]));
  });
  it("is idempotent: selling again changes nothing", async () => {
    const w = await boot();
    await goLive(w);
    const r = await bidTo(w);
    const input = { playerId: w.players[0]!, round: r, expectedBidCount: 2, teamId: w.teams[1]!, amount: 7_000 };
    await sellLot(manager, w.a, input);
    expect(await sellLot(manager, w.a, input)).toMatchObject({ alreadySold: true });
    expect(raw(`auctionTeams/${w.a}_${w.teams[1]}`)).toMatchObject({ spent: 7_000, playersBought: 1 });
    expect(raw(`seasonTeams/${w.s}_${w.teams[1]}`)!.squadSize).toBe(1);
  });
  it("two simultaneous sell requests charge the team once", async () => {
    const w = await boot();
    await goLive(w);
    const r = await bidTo(w);
    const input = { playerId: w.players[0]!, round: r, expectedBidCount: 2, teamId: w.teams[1]!, amount: 7_000 };
    await Promise.allSettled([sellLot(manager, w.a, input), sellLot(manager, w.a, input)]);
    expect(raw(`auctionTeams/${w.a}_${w.teams[1]}`)).toMatchObject({ spent: 7_000, playersBought: 1 });
  });
  it("refuses a sale when the highest bid changed or nothing was bid", async () => {
    const w = await boot();
    await goLive(w);
    const r = await lotOf(w);
    await rejects(sellLot(manager, w.a, { playerId: w.players[0]!, round: r, expectedBidCount: 1, teamId: w.teams[0]!, amount: 2_000 }), /no bid/i);
    await bid(w, 0, r, 0, 2_000);
    await bid(w, 0, r, 1, 3_000);
    await rejects(sellLot(manager, w.a, { playerId: w.players[0]!, round: r, expectedBidCount: 1, teamId: w.teams[0]!, amount: 2_000 }), /changed/);
    await rejects(sellLot(manager, w.a, { playerId: w.players[0]!, round: r + 5, expectedBidCount: 2, teamId: w.teams[1]!, amount: 3_000 }), /no longer on the block/);
  });
  it("cannot sell while paused", async () => {
    const w = await boot();
    await goLive(w);
    const r = await bidTo(w);
    await controlAuction(manager, w.a, "pause");
    await rejects(sellLot(manager, w.a, { playerId: w.players[0]!, round: r, expectedBidCount: 2, teamId: w.teams[1]!, amount: 7_000 }), /paused/);
  });
  it("rolls back everything when the squad rules fail at sale time", async () => {
    const w = await boot();
    await goLive(w);
    const r = await bidTo(w);
    h.db.seed(`seasonTeams/${w.s}_${w.teams[1]}`, { ...raw(`seasonTeams/${w.s}_${w.teams[1]}`)!, squadSize: 25 });
    await rejects(sellLot(manager, w.a, { playerId: w.players[0]!, round: r, expectedBidCount: 2, teamId: w.teams[1]!, amount: 7_000 }), /no longer afford|squad/);
    expect(raw(`auctionTeams/${w.a}_${w.teams[1]}`)).toMatchObject({ spent: 0, playersBought: 0, remainingPurse: 100_000 });
    expect(raw(`auctionPlayers/${w.a}_${w.players[0]}`)!.status).toBe("on_auction");
    expect(raw(`auctions/${w.a}`)!.current).not.toBeNull();
    expect(raw(`seasonPlayers/${w.s}_${w.players[0]}`)!.teamId).toBeNull();
  });
  it("re-checks the purse at sale time (an adjustment after the bid can make it unaffordable)", async () => {
    const w = await boot();
    await goLive(w);
    const r = await bidTo(w, 7_000);
    await expect(adjustPurse(actor, w.a, w.teams[1]!, -95_000, "Penalty for breach")).rejects.toThrow(/could no longer afford/);
    await adjustPurse(actor, w.a, w.teams[0]!, -99_000, "Test shortfall");
    await sellLot(manager, w.a, { playerId: w.players[0]!, round: r, expectedBidCount: 2, teamId: w.teams[1]!, amount: 7_000 });
    expect(raw(`auctionTeams/${w.a}_${w.teams[0]}`)).toMatchObject({ remainingPurse: 1_000, adjustment: -99_000 });
  });
  it("tracks the purchase order and keeps a team inside its squad limit", async () => {
    const w = await boot({ rules: { maxSquadSize: 2, minSquadSize: 1 } });
    await goLive(w);
    for (let i = 0; i < 2; i++) {
      const r = await lotOf(w, i);
      await bid(w, i, r, 1, 2_000 + i * 1_000);
      await sellLot(manager, w.a, { playerId: w.players[i]!, round: r, expectedBidCount: 1, teamId: w.teams[1]!, amount: 2_000 + i * 1_000 });
    }
    expect([0, 1].map((i) => raw(`auctionPlayers/${w.a}_${w.players[i]}`)!.soldSeq)).toEqual([1, 2]);
    const r = await lotOf(w, 2);
    await rejects(bid(w, 2, r, 1, 2_000), /cannot add another player/);
    await bid(w, 2, r, 2, 2_000);
  });
  it("never lets a team spend more than its purse across many sales", async () => {
    const w = await boot({ rules: { initialPurse: 12_000, minSquadSize: 1, maxSquadSize: 4, minBasePrice: 2_000, minBidIncrement: 1_000, quickIncrements: [1_000] } });
    await goLive(w);
    let sold = 0;
    for (let i = 0; i < 5; i++) {
      const r = await lotOf(w, i);
      try { await bid(w, i, r, 1, 5_000); } catch { await cancelRound(manager, w.a, w.players[i]!, r, "cannot afford"); continue; }
      await sellLot(manager, w.a, { playerId: w.players[i]!, round: r, expectedBidCount: 1, teamId: w.teams[1]!, amount: 5_000 }); sold++;
    }
    const t = raw(`auctionTeams/${w.a}_${w.teams[1]}`)!;
    expect(sold).toBe(2);
    expect(t.remainingPurse).toBeGreaterThanOrEqual(0);
    expect(t.remainingPurse).toBe(t.initialPurse + t.adjustment - t.spent);
  });
});

describe("unsold, cancel, re-entry and completion", () => {
  it("marks a player unsold only when there are no bids, and the player can return", async () => {
    const w = await boot();
    await goLive(w);
    const r = await lotOf(w);
    await bid(w, 0, r, 0, 2_000);
    await rejects(markUnsold(manager, w.a, w.players[0]!, r), /has bids/);
    await cancelRound(manager, w.a, w.players[0]!, r, "Wrong player shown");
    expect(raw(`auctionPlayers/${w.a}_${w.players[0]}`)!.status).toBe("pending");
    expect(h.db.all(`auctions/${w.a}/bids`).map((b) => b.status)).toEqual(["void"]);
    expect(raw(`auctions/${w.a}`)!.current).toBeNull();
    const r2 = await lotOf(w);
    expect(r2).toBeGreaterThan(r);
    await markUnsold(manager, w.a, w.players[0]!, r2);
    expect(await markUnsold(manager, w.a, w.players[0]!, r2)).toEqual({ alreadyDone: true });
    expect(raw(`auctions/${w.a}`)!.stats).toMatchObject({ unsold: 1, open: 5 });
    expect(raw(`seasonPlayers/${w.s}_${w.players[0]}`)!.auctionStatus).toBe("unsold");
    await reopenUnsold(manager, w.a, w.players[0]!);
    expect(raw(`auctionPlayers/${w.a}_${w.players[0]}`)).toMatchObject({ status: "pending", reentries: 1 });
    expect(raw(`auctions/${w.a}`)!.stats).toMatchObject({ unsold: 0, open: 6 });
  });
  it("refuses re-entry when the rules do not allow it, and for players that are not unsold", async () => {
    const w = await boot({ rules: { allowUnsoldReentry: false } });
    await goLive(w);
    const r = await lotOf(w);
    await markUnsold(manager, w.a, w.players[0]!, r);
    await rejects(reopenUnsold(manager, w.a, w.players[0]!), /does not allow/);
    await rejects(reopenUnsold(manager, w.a, w.players[1]!), /does not allow/);
  });
  it("selects only one player at a time and never a sold or unsold one", async () => {
    const w = await boot();
    await goLive(w);
    const r = await lotOf(w);
    await rejects(selectLot(manager, w.a, w.players[1]!), /already on the block/);
    await markUnsold(manager, w.a, w.players[0]!, r);
    await rejects(selectLot(manager, w.a, w.players[0]!), /cannot be selected/);
  });
  it("completes only when no player is on the block, and then stops accepting changes", async () => {
    const w = await boot();
    await goLive(w);
    const r = await lotOf(w);
    await rejects(controlAuction(manager, w.a, "complete"), /active player/);
    await markUnsold(manager, w.a, w.players[0]!, r);
    await controlAuction(manager, w.a, "complete");
    expect(raw(`auctions/${w.a}`)).toMatchObject({ status: "completed" });
    await rejects(selectLot(manager, w.a, w.players[1]!), /not live/);
    await rejects(adjustPurse(actor, w.a, w.teams[0]!, 500, "after the end"), /finished/);
    await rejects(updateAuction(actor, w.a, { venue: "x" }), /no longer be edited/);
    await rejects(changeAuctionStatus(actor, w.a, "cancelled"), /cannot be set/);
  });
  it("rejects invalid lifecycle jumps", async () => {
    const w = await boot();
    await rejects(controlAuction(manager, w.a, "start"), /cannot start/);
    await rejects(controlAuction(manager, w.a, "pause"), /cannot pause/);
    await changeAuctionStatus(actor, w.a, "ready");
    await goLiveFromReady(w);
    await rejects(changeAuctionStatus(actor, w.a, "draft"), /cannot be set/);
  });
});
async function goLiveFromReady(w: World) { await controlAuction(manager, w.a, "start"); }

describe("purse adjustments", () => {
  it("are audited with a reason, keep the invariant and cannot go negative", async () => {
    const w = await boot();
    await adjustPurse(actor, w.a, w.teams[0]!, 5_000, "Sponsor top-up");
    const t = raw(`auctionTeams/${w.a}_${w.teams[0]}`)!;
    expect(t).toMatchObject({ adjustment: 5_000, remainingPurse: 105_000 });
    await rejects(adjustPurse(actor, w.a, w.teams[0]!, -200_000, "Too much"), /negative/);
    expect(h.db.all("auditLogs").find((l) => l.action === "auction.purse_adjust")?.summary).toMatch(/Sponsor top-up/);
    expect(h.db.all(`auctions/${w.a}/events`).find((e) => e.type === "purse_adjusted")).toMatchObject({ amount: 5_000, note: "Sponsor top-up", teamId: w.teams[0] });
  });
});

describe("read models", () => {
  it("builds a sanitised public view and hides purses when disabled", async () => {
    const w = await boot();
    await goLive(w);
    const r = await lotOf(w);
    await bid(w, 0, r, 1, 4_000);
    await sellLot(manager, w.a, { playerId: w.players[0]!, round: r, expectedBidCount: 1, teamId: w.teams[1]!, amount: 4_000 });
    const pub = (await getPublicAuction(w.a))!;
    expect(pub.sold[0]).toMatchObject({ soldPrice: 4_000, soldToTeamId: w.teams[1] });
    expect(pub.teams.find((t) => t.teamId === w.teams[1])).toMatchObject({ playersBought: 1, remainingPurse: 96_000 });
    const json = JSON.stringify(pub);
    expect(json).not.toMatch(/mgr1|bidderUid|notes|0171|phone|address|createdBy|updatedBy/i);
    await updateAuction(actor, w.a, { showPublicPurses: false });
    expect((await getPublicAuction(w.a))!.teams[0]).toMatchObject({ remainingPurse: null, spent: null });
    await updateAuction(actor, w.a, { publicVisible: false });
    expect(await getPublicAuction(w.a)).toBeNull();
  });
  it("never publishes a draft or cancelled auction", async () => {
    const w = await boot();
    expect(await getPublicAuction(w.a)).toBeNull();
    await changeAuctionStatus(actor, w.a, "cancelled");
    expect(await getPublicAuction(w.a)).toBeNull();
  });
  it("gives the admin room money-safe state and generates reports and CSV", async () => {
    const w = await boot();
    await goLive(w);
    const r = await lotOf(w);
    await bid(w, 0, r, 1, 4_000);
    const st = (await getAdminState(w.a))!;
    expect(st.teams.find((t) => t.teamId === w.teams[0])).toMatchObject({ squadCount: 1, maxBid: 100_000 });
    expect(st.currentBids).toHaveLength(1);
    expect(st.suggestedNextId).toBe(w.players[1]);
    await sellLot(manager, w.a, { playerId: w.players[0]!, round: r, expectedBidCount: 1, teamId: w.teams[1]!, amount: 4_000 });
    const csv = (await getAuctionExport(w.a, "results"))!.csv;
    expect(csv).toContain("Player 1");
    expect(csv).toContain("4000");
    expect((await getAuctionExport(w.a, "teams"))!.csv).toContain("Beta");
    expect((await getAuctionExport(w.a, "bids"))!.csv.split("\r\n").length).toBeGreaterThan(2);
    expect(await getAuctionExport("missing", "results")).toBeNull();
  });
});

describe("undoing a sale", () => {
  async function sold(w: World, i = 0, team = 1, amount = 7_000) {
    const r = await lotOf(w, i);
    await bid(w, i, r, team, amount);
    await sellLot(manager, w.a, { playerId: w.players[i]!, round: r, expectedBidCount: 1, teamId: w.teams[team]!, amount });
    return r;
  }
  it("restores the purse, squad, player, counters and voids the winning bid, in one step", async () => {
    const w = await boot();
    await goLive(w);
    const r = await sold(w);
    await undoSale(manager, w.a, { playerId: w.players[0]!, round: r, reason: "Sold to the wrong team" });
    expect(raw(`auctionTeams/${w.a}_${w.teams[1]}`)).toMatchObject({ spent: 0, remainingPurse: 100_000, playersBought: 0, categoryCounts: { bowler: 0 } });
    expect(raw(`auctionPlayers/${w.a}_${w.players[0]}`)).toMatchObject({ status: "pending", soldToTeamId: null, soldPrice: null, soldSeq: null });
    expect(raw(`seasonPlayers/${w.s}_${w.players[0]}`)).toMatchObject({ teamId: null, auctionStatus: "in_pool", auctionId: w.a });
    expect(raw(`seasonTeams/${w.s}_${w.teams[1]}`)!.squadSize).toBe(0);
    expect(raw(`auctions/${w.a}`)!.stats).toMatchObject({ sold: 0, open: 6 });
    expect(h.db.all(`auctions/${w.a}/bids`).map((b) => b.status)).toEqual(["void"]);
    expect(h.db.all(`auctions/${w.a}/events`).find((e) => e.type === "sale_undone")).toMatchObject({ note: "Sold to the wrong team", amount: 7_000, teamId: w.teams[1] });
    expect(h.db.all("auditLogs").some((l) => l.action === "auction.sale_undo")).toBe(true);
    const t = raw(`auctionTeams/${w.a}_${w.teams[1]}`)!;
    expect(t.remainingPurse).toBe(t.initialPurse + t.adjustment - t.spent);
  });
  it("lets the same player be sold again, to another team, with correct totals", async () => {
    const w = await boot();
    await goLive(w);
    const r = await sold(w, 0, 1, 7_000);
    await undoSale(manager, w.a, { playerId: w.players[0]!, round: r, reason: "Wrong team" });
    const r2 = await lotOf(w, 0);
    await bid(w, 0, r2, 2, 5_000);
    await sellLot(manager, w.a, { playerId: w.players[0]!, round: r2, expectedBidCount: 1, teamId: w.teams[2]!, amount: 5_000 });
    expect(raw(`auctionTeams/${w.a}_${w.teams[1]}`)).toMatchObject({ spent: 0, playersBought: 0 });
    expect(raw(`auctionTeams/${w.a}_${w.teams[2]}`)).toMatchObject({ spent: 5_000, playersBought: 1 });
    expect(raw(`seasonPlayers/${w.s}_${w.players[0]}`)!.teamId).toBe(w.teams[2]);
    expect(raw(`seasonTeams/${w.s}_${w.teams[2]}`)!.squadSize).toBe(1);
  });
  it("refuses when not sold, wrong round, a player is on the block, or the player was moved", async () => {
    const w = await boot();
    await goLive(w);
    await rejects(undoSale(manager, w.a, { playerId: w.players[0]!, round: 1, reason: "Nothing sold yet" }), /not currently sold/);
    const r = await sold(w);
    await rejects(undoSale(manager, w.a, { playerId: w.players[0]!, round: r + 1, reason: "Wrong round number" }), /not currently sold/);
    await lotOf(w, 1);
    await rejects(undoSale(manager, w.a, { playerId: w.players[0]!, round: r, reason: "Someone is on the block" }), /on the block/);
    h.db.seed(`seasonPlayers/${w.s}_${w.players[0]}`, { ...raw(`seasonPlayers/${w.s}_${w.players[0]}`)!, teamId: w.teams[2] });
    await markUnsold(manager, w.a, w.players[1]!, 2);
    await rejects(undoSale(manager, w.a, { playerId: w.players[0]!, round: r, reason: "Player was transferred" }), /no longer in that team/);
    expect(raw(`auctionTeams/${w.a}_${w.teams[1]}`)).toMatchObject({ spent: 7_000, playersBought: 1 });
  });
  it("is not possible once the auction is completed", async () => {
    const w = await boot();
    await goLive(w);
    const r = await sold(w);
    await controlAuction(manager, w.a, "complete");
    await rejects(undoSale(manager, w.a, { playerId: w.players[0]!, round: r, reason: "Too late now" }), /running/);
  });
});

describe("squads are locked while an auction runs", () => {
  it("blocks add, remove and transfer for teams in a live or paused auction, and unlocks afterwards", async () => {
    const w = await boot();
    const extra = (await createPlayer(actor, { ...playerInput, fullName: "Extra Player", phoneNumber: "01799999999" })).id;
    await enrollPlayerInSeason(actor, w.s, { playerId: extra });
    await applySquadChange(actor, w.s, { action: "add", teamId: w.teams[2]!, playerId: extra }); // allowed: no auction running
    await applySquadChange(actor, w.s, { action: "remove", teamId: w.teams[2]!, playerId: extra } as never);
    await goLive(w);
    await rejects(applySquadChange(actor, w.s, { action: "add", teamId: w.teams[2]!, playerId: extra }), /auction.*running/);
    await rejects(applySquadChange(actor, w.s, { action: "remove", playerId: w.squadPlayer } as never), /auction.*running/);
    await controlAuction(manager, w.a, "pause");
    await rejects(applySquadChange(actor, w.s, { action: "add", teamId: w.teams[2]!, playerId: extra }), /auction.*running/);
    await controlAuction(manager, w.a, "complete");
    await applySquadChange(actor, w.s, { action: "add", teamId: w.teams[2]!, playerId: extra });
  });
  it("does not stop squads of teams that are not in the auction", async () => {
    const w = await boot();
    await goLive(w);
    const extra = (await createPlayer(actor, { ...playerInput, fullName: "Extra Two", phoneNumber: "01788888888" })).id;
    await enrollPlayerInSeason(actor, w.s, { playerId: extra });
    // Delta registers after the auction was built, so it is not one of its teams.
    const { id: other } = await createTeam(actor, { ...teamInput, name: "Delta", shortName: "DE" });
    await registerTeamInSeason(actor, w.s, { teamId: other });
    await applySquadChange(actor, w.s, { action: "add", teamId: other, playerId: extra });
  });
});

describe("completing an auction releases players who never came up", () => {
  it("clears the pool mark of pending players, keeps unsold marks, and frees them for another auction", async () => {
    const w = await boot();
    await goLive(w);
    const r = await lotOf(w, 0);
    await markUnsold(manager, w.a, w.players[0]!, r);
    await controlAuction(manager, w.a, "complete");
    expect(raw(`seasonPlayers/${w.s}_${w.players[0]}`)).toMatchObject({ auctionStatus: "unsold", auctionId: w.a });
    expect(raw(`seasonPlayers/${w.s}_${w.players[3]}`)).toMatchObject({ auctionStatus: "not_listed", auctionId: null });
    const { id: b } = await createAuction(actor, createAuctionSchema.parse({ name: "Second auction", seasonId: w.s }));
    const res = await addPoolPlayers(actor, b, { playerIds: [w.players[0]!, w.players[3]!] });
    expect(res.added).toHaveLength(2);
  });
});

describe("any active player can be pooled (nobody registers for a particular auction)", () => {
  async function freshPlayer(name: string, phone: string) { return (await createPlayer(actor, { ...playerInput, fullName: name, phoneNumber: phone })).id; }
  it("adds a player with no season record, creates one automatically, and the player can then be sold into a squad", async () => {
    const w = await boot();
    const p = await freshPlayer("Never Registered", "01755555551");
    expect(raw(`seasonPlayers/${w.s}_${p}`)).toBeUndefined();
    const res = await addPoolPlayers(actor, w.a, { playerIds: [p] });
    expect(res).toEqual({ added: [p], skipped: [] });
    expect(raw(`seasonPlayers/${w.s}_${p}`)).toMatchObject({ registrationStatus: "approved", participationStatus: "active", auctionStatus: "in_pool", auctionId: w.a, teamId: null });
    expect(raw(`auctionPlayers/${w.a}_${p}`)).toMatchObject({ status: "pending", name: "Never Registered" });
    expect(h.db.all("auditLogs").some((l) => l.action === "player.season_enroll" && /Never Registered/.test(l.summary))).toBe(true);
    await goLive(w);
    const { round } = await selectLot(manager, w.a, p);
    await openBidding(manager, w.a, p, round);
    await placeBid(manager, w.a, { playerId: p, round, teamId: w.teams[2]!, amount: 3_000, requestKey: key() });
    await sellLot(manager, w.a, { playerId: p, round, expectedBidCount: 1, teamId: w.teams[2]!, amount: 3_000 });
    expect(raw(`seasonPlayers/${w.s}_${p}`)).toMatchObject({ teamId: w.teams[2], auctionStatus: "sold" });
    expect(raw(`seasonTeams/${w.s}_${w.teams[2]}`)!.squadSize).toBe(1);
  });
  it("still respects decisions made elsewhere: pending, rejected or withdrawn season records, inactive profiles", async () => {
    const w = await boot();
    const ids = [await freshPlayer("Pending One", "01755555552"), await freshPlayer("Rejected One", "01755555553"), await freshPlayer("Gone One", "01755555554"), await freshPlayer("Inactive One", "01755555555")];
    await enrollPlayerInSeason(actor, w.s, { playerId: ids[0]!, registrationStatus: "pending" });
    await enrollPlayerInSeason(actor, w.s, { playerId: ids[1]!, registrationStatus: "rejected" });
    await enrollPlayerInSeason(actor, w.s, { playerId: ids[2]! });
    h.db.seed(`seasonPlayers/${w.s}_${ids[2]}`, { ...raw(`seasonPlayers/${w.s}_${ids[2]}`)!, participationStatus: "withdrawn" });
    h.db.seed(`players/${ids[3]}`, { ...raw(`players/${ids[3]}`)!, status: "inactive" });
    const r = await addPoolPlayers(actor, w.a, { playerIds: ids });
    expect(r.added).toEqual([]);
    expect(r.skipped.map((s) => s.reason)).toEqual(["Season registration is still pending. Approve it first.", "Season registration was rejected.", "Withdrawn from the season.", "Player profile is not active."]);
    expect(raw(`seasonPlayers/${w.s}_${ids[0]}`)!.registrationStatus).toBe("pending");
  });
  it("lists every active player for the dialog, with the reason when one cannot be pooled, and no private data", async () => {
    const w = await boot();
    const free = await freshPlayer("Free Agent", "01755555556");
    const a = (await getAuction(w.a))!;
    const list = await getEligibleCandidates(a, new Set(w.players));
    const byName = new Map(list.map((c) => [c.name, c]));
    expect(byName.get("Free Agent")).toMatchObject({ blockedReason: null, needsEnrolment: true, playerId: free });
    expect(list.find((c) => c.playerId === w.squadPlayer)).toMatchObject({ blockedReason: "Already in a team's squad.", needsEnrolment: false });
    expect(list.some((c) => w.players.includes(c.playerId))).toBe(false); // already in this pool
    expect(list[0]?.blockedReason).toBeNull(); // available players first
    expect(JSON.stringify(list)).not.toMatch(/0171|0175|Ward 3|2000-05-10|phone|address/i);
  });
  it("does not offer a player who is in another running auction's pool, but does once that auction is cancelled", async () => {
    const w = await boot();
    const { id: b } = await createAuction(actor, createAuctionSchema.parse({ name: "Other auction", seasonId: w.s }));
    const list = await getEligibleCandidates((await getAuction(b))!, new Set());
    expect(list.find((c) => c.playerId === w.players[0])?.blockedReason).toMatch(/another active auction/);
    await changeAuctionStatus(actor, w.a, "cancelled");
    expect((await getEligibleCandidates((await getAuction(b))!, new Set())).find((c) => c.playerId === w.players[0])?.blockedReason).toBeNull();
  });
});

describe("pages must not depend on composite indexes", () => {
  it("finds the public auction and a lot's bids with equality-only queries", async () => {
    const w = await boot();
    await goLive(w);
    const r = await lotOf(w);
    await bid(w, 0, r, 1, 4_000);
    await bid(w, 0, r, 2, 5_000);
    expect(await getCurrentPublicAuctionId()).toBe(w.a);
    expect((await listBids(w.a, { auctionPlayerId: `${w.a}_${w.players[0]}`, limit: 30 })).map((b) => b.amount)).toEqual([5_000, 4_000]);
  });
});
