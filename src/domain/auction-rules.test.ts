import { describe, expect, it } from "vitest";
import { buildReport, csvCell, toCsv } from "./auction-reports";
import {
  canMove, checkBid, emptyStats, maxAllowedBid, moveStats, nextMinimumBid, poolIneligibility, readinessIssues, remainingOf, suggestNext, validateRules,
} from "./auction-rules";
import { DEFAULT_AUCTION_RULES, type AuctionPlayer, type AuctionTeam, type CurrentLot } from "@/types/auction";

const rules = { ...DEFAULT_AUCTION_RULES, initialPurse: 100_000, minBidIncrement: 1_000, minSquadSize: 3, maxSquadSize: 5, minBasePrice: 2_000, categoryLimits: { bowler: 1 } };
const team = (o: Partial<AuctionTeam> = {}): AuctionTeam => ({
  id: "a_t1", auctionId: "a", seasonId: "s", teamId: "t1", name: "T1", shortName: "T1", logoUrl: null, primaryColor: "#fff", initialPurse: 100_000, adjustment: 0, spent: 0,
  remainingPurse: 100_000, squadStart: 0, playersBought: 0, categoryCounts: {}, createdAt: null, updatedAt: null, ...o,
});
const lot = (o: Partial<CurrentLot> = {}): CurrentLot => ({
  auctionPlayerId: "a_p1", round: 1, phase: "bidding", bid: null, leadingTeamId: null, bidCount: 0, lastBidId: null, recent: [],
  player: { playerId: "p1", name: "P", imageUrl: null, village: "", role: "batsman", category: "batsman", battingStyle: "", bowlingStyle: "", basePrice: 5_000 }, ...o,
});
const bid = (amount: number, o: { lot?: CurrentLot | null; team?: AuctionTeam | null; status?: "live" | "paused" | "ready" } = {}) =>
  checkBid({ auctionStatus: o.status ?? "live", rules, current: o.lot === undefined ? lot() : o.lot, auctionPlayerId: "a_p1", team: o.team === undefined ? team() : o.team, amount });

describe("lifecycle", () => {
  it("only allows the documented transitions", () => {
    expect(canMove("ready", "live")).toBe(true);
    expect(canMove("draft", "live")).toBe(false);
    expect(canMove("live", "cancelled")).toBe(false);
    expect(canMove("completed", "live")).toBe(false);
    expect(canMove("paused", "live")).toBe(true);
  });
});

describe("rules validation", () => {
  it("rejects contradictory settings", () => {
    expect(validateRules({ ...rules, minSquadSize: 6 })).toMatch(/minimum squad/);
    expect(validateRules({ ...rules, minBasePrice: 200_000 })).toMatch(/base price/);
    expect(validateRules({ ...rules, quickIncrements: [10] })).toMatch(/Quick/);
    expect(validateRules({ ...rules, allowedCategories: [] })).toMatch(/category/);
    expect(validateRules(rules)).toBeNull();
  });
});

describe("purse maths", () => {
  it("keeps enough money to complete the minimum squad", () => {
    // needs 3 players: after buying 1 more, 2 slots remain x 2,000 reserve
    expect(maxAllowedBid(rules, { remainingPurse: 100_000, squadCount: 0, categoryCounts: {} })).toBe(96_000);
    expect(maxAllowedBid(rules, { remainingPurse: 100_000, squadCount: 2, categoryCounts: {} })).toBe(100_000);
  });
  it("returns null when the squad is full, the category is full or the purse is too small", () => {
    expect(maxAllowedBid(rules, { remainingPurse: 100_000, squadCount: 5, categoryCounts: {} })).toBeNull();
    expect(maxAllowedBid(rules, { remainingPurse: 100_000, squadCount: 1, categoryCounts: { bowler: 1 } }, "bowler")).toBeNull();
    expect(maxAllowedBid(rules, { remainingPurse: 1_000, squadCount: 4, categoryCounts: {} })).toBeNull();
  });
  it("derives the remaining purse", () => expect(remainingOf({ initialPurse: 100, adjustment: -10, spent: 30 })).toBe(60));
});

describe("bid validation", () => {
  it("accepts the base price as the first bid and rejects less", () => {
    expect(bid(5_000)).toBeNull();
    expect(bid(4_000)).toBe("below_base_price");
  });
  it("requires the minimum increment over the current bid", () => {
    const l = lot({ bid: 5_000, leadingTeamId: "t2", bidCount: 1 });
    expect(bid(5_500, { lot: l })).toBe("below_increment");
    expect(bid(6_000, { lot: l })).toBeNull();
    expect(nextMinimumBid(rules, l)).toBe(6_000);
  });
  it("rejects the leading team, unknown teams, closed bidding and paused auctions", () => {
    expect(bid(9_000, { lot: lot({ bid: 5_000, leadingTeamId: "t1", bidCount: 1 }) })).toBe("already_leading");
    expect(bid(9_000, { team: null })).toBe("team_not_in_auction");
    expect(bid(9_000, { lot: lot({ phase: "ready" }) })).toBe("bidding_not_open");
    expect(bid(9_000, { status: "paused" })).toBe("auction_paused");
    expect(bid(9_000, { status: "ready" })).toBe("auction_not_live");
    expect(bid(9_000, { lot: null })).toBe("no_active_lot");
  });
  it("rejects non-integers, zero and absurd amounts", () => {
    for (const n of [0, -5, 1.5, Number.NaN, 1e12]) expect(bid(n)).toBe("invalid_amount");
  });
  it("rejects a bid the team cannot afford while keeping its minimum squad", () => {
    expect(bid(97_000)).toBe("insufficient_purse");
    expect(bid(96_000)).toBeNull();
  });
  it("enforces category limits and squad size", () => {
    const l = lot({ player: { ...lot().player, category: "bowler" } });
    expect(bid(5_000, { lot: l, team: team({ categoryCounts: { bowler: 1 } }) })).toBe("category_full");
    expect(bid(5_000, { team: team({ squadStart: 5 }) })).toBe("squad_full");
  });
});

describe("pool eligibility", () => {
  const ok = { enrolled: true, registrationStatus: "approved", participationStatus: "active", teamId: null, auctionStatus: "not_listed", playerStatus: "active", alreadyInThisPool: false, inOtherActiveAuction: false, category: "batsman" as const };
  it("accepts an approved, active, unassigned player", () => expect(poolIneligibility(ok, rules)).toBeNull());
  it.each([
    [{ registrationStatus: "pending" }], [{ registrationStatus: "rejected" }], [{ participationStatus: "withdrawn" }], [{ playerStatus: "inactive" }], [{ teamId: "t1" }],
    [{ auctionStatus: "sold" }], [{ alreadyInThisPool: true }], [{ inOtherActiveAuction: true }],
  ])("rejects %o", (o) => expect(poolIneligibility({ ...ok, ...o }, rules)).toEqual(expect.any(String)));
  it("accepts a player with no season record yet: it is created when they join the pool", () => {
    expect(poolIneligibility({ ...ok, enrolled: false, registrationStatus: "", participationStatus: "" }, rules)).toBeNull();
    expect(poolIneligibility({ ...ok, enrolled: false, registrationStatus: "", participationStatus: "", playerStatus: "inactive" }, rules)).toMatch(/not active/);
  });
  it("rejects a category the auction does not allow", () => expect(poolIneligibility(ok, { ...rules, allowedCategories: ["bowler"] })).toMatch(/category/));
});

describe("stats and ordering", () => {
  it("moves counts between buckets and never goes negative", () => {
    let s = moveStats(emptyStats(), null, "pending");
    s = moveStats(s, "pending", "sold");
    expect(s).toEqual({ total: 1, open: 0, sold: 1, unsold: 0, inactive: 0 });
    expect(moveStats(s, "sold", null)).toEqual(emptyStats());
    expect(moveStats(emptyStats(), "sold", "unsold").sold).toBe(0);
  });
  it("suggests priority players first, then order", () => {
    const p = (name: string, order: number, priority = false, status: AuctionPlayer["status"] = "pending") => ({ name, order, priority, status });
    expect(suggestNext([p("b", 2), p("a", 1), p("c", 3, true), p("d", 0, false, "sold")])?.name).toBe("c");
    expect(suggestNext([p("b", 2), p("a", 1)])?.name).toBe("a");
    expect(suggestNext([p("x", 1, false, "sold")])).toBeNull();
  });
});

describe("readiness", () => {
  it("lists what is missing", () => {
    expect(readinessIssues({ rules, teamCount: 1, poolCount: 0, teams: [], scheduledAt: null }).length).toBe(2);
    expect(readinessIssues({ rules, teamCount: 2, poolCount: 5, teams: [{ initialPurse: 100_000 }, { initialPurse: 100 }], scheduledAt: null })[0]).toMatch(/purse/);
    expect(readinessIssues({ rules, teamCount: 2, poolCount: 5, teams: [{ initialPurse: 100_000 }, { initialPurse: 100_000 }], scheduledAt: null })).toEqual([]);
  });
});

describe("reports and csv", () => {
  const ap = (o: Partial<AuctionPlayer>): AuctionPlayer => ({
    id: "a_x", auctionId: "a", seasonId: "s", playerId: "x", name: "X", imageUrl: null, village: "", role: "batsman", battingStyle: "", bowlingStyle: "", category: "batsman", basePrice: 2_000,
    order: 1, priority: false, status: "sold", round: 1, reentries: 0, soldToTeamId: "t1", soldPrice: 5_000, soldSeq: 1, bidCount: 2, createdAt: null, updatedAt: null, ...o,
  });
  it("derives totals from the pool", () => {
    const r = buildReport([team({ spent: 12_000, playersBought: 2 })], [ap({ soldSeq: 2, soldPrice: 7_000 }), ap({ id: "a_y", soldSeq: 1 }), ap({ id: "a_z", status: "unsold", soldPrice: null, soldSeq: null, soldToTeamId: null })]);
    expect(r.totals).toMatchObject({ sold: 2, unsold: 1, spent: 12_000, highest: 7_000, averagePrice: 6_000 });
    expect(r.soldInOrder.map((p) => p.soldSeq)).toEqual([1, 2]);
    expect(r.topPriced[0]?.soldPrice).toBe(7_000);
    expect(r.teams[0]?.averagePrice).toBe(6_000);
  });
  it("neutralises spreadsheet formulas and quotes special characters", () => {
    expect(csvCell("=HYPERLINK(\"x\")")).toBe("\"'=HYPERLINK(\"\"x\"\")\"");
    expect(csvCell("+1")).toBe("'+1");
    expect(csvCell("a,b")).toBe("\"a,b\"");
    expect(csvCell(-5)).toBe("-5");
    expect(toCsv([["a", 1], [null, "b"]])).toBe("\uFEFFa,1\r\n,b\r\n");
  });
});
