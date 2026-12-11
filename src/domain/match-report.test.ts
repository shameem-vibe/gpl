import { describe, expect, it } from "vitest";
import { buildMatchSummary, buildNewsDraft, ordinalBn, oversOf, toBn, topBattersOf, topBowlersOf } from "@/domain/match-report";
import type { PlayerMatchStat } from "@/domain/scoring/performance";
import type { Match } from "@/types/match";

const stat = (o: Partial<PlayerMatchStat> & { playerId: string; teamId: string }): PlayerMatchStat =>
  ({ name: o.playerId, bat: null, bowl: null, catches: 0, stumpings: 0, runOuts: 0, points: 0, ...o });
const STATS: PlayerMatchStat[] = [
  stat({ playerId: "Rahim", teamId: "a", bat: { runs: 62, balls: 38, fours: 5, sixes: 3, out: false } }),
  stat({ playerId: "Karim", teamId: "a", bat: { runs: 62, balls: 41, fours: 4, sixes: 2, out: true }, bowl: { legalBalls: 12, runs: 20, wickets: 1, maidens: 0 } }),
  stat({ playerId: "Sumon", teamId: "a", bat: { runs: 9, balls: 8, fours: 1, sixes: 0, out: true } }),
  stat({ playerId: "Jamal", teamId: "a", bowl: { legalBalls: 24, runs: 18, wickets: 3, maidens: 1 } }),
  stat({ playerId: "Babu", teamId: "b", bat: { runs: 30, balls: 25, fours: 2, sixes: 1, out: true } }),
  stat({ playerId: "Hasan", teamId: "b", bowl: { legalBalls: 24, runs: 35, wickets: 2, maidens: 0 } }),
  stat({ playerId: "DNB", teamId: "b" }),
];
const match = (over: Record<string, unknown> = {}) => ({
  id: "m1", seasonId: "s", tournamentId: "t", matchNumber: 3, title: "A v B", stageType: "league", stage: "Group A", teamAId: "a", teamBId: "b",
  teamNames: { a: "Red Hawks", b: "Blue Lions" }, startsAt: "2026-12-05T09:00:00.000Z", venue: "Gobindapur Ground", ground: "Main", formatLabel: "T20",
  rules: { oversPerInnings: 20 }, battingFirstTeamId: "a", toss: { winnerTeamId: "a", decision: "bat", note: "" }, finalized: true,
  live: { innings: [{ teamId: "a", runs: 174, wickets: 5, legalBalls: 120, isSuperOver: false }, { teamId: "b", runs: 120, wickets: 9, legalBalls: 120, isSuperOver: false }] },
  result: { type: "win_by_runs", winnerTeamId: "a", margin: 54, marginUnit: "runs", text: "Red Hawks won by 54 runs" },
  awards: { manOfTheMatch: { playerId: "Rahim", name: "Rahim", teamId: "a" }, mvp: null, note: "", updatedAt: null }, ...over,
}) as unknown as Match;
const summary = (over: Record<string, unknown> = {}) => buildMatchSummary(match(over), "GPL 2026", STATS, { a: "#DC2626", b: "#2563EB" })!;

describe("Bengali numbers", () => {
  it("converts digits, overs and ordinals", () => {
    expect(toBn(54)).toBe("৫৪");
    expect(toBn("17.3")).toBe("১৭.৩");
    expect(oversOf(105)).toBe("17.3");
    expect([1, 3, 10].map(ordinalBn)).toEqual(["প্রথম", "তৃতীয়", "দশম"]);
    expect(ordinalBn(12)).toBe("১২তম");
  });
});

describe("top performers", () => {
  it("ranks batters by runs then fewer balls, and bowlers by wickets then fewer runs, for each team separately", () => {
    expect(topBattersOf(STATS, "a").map((b) => b.name)).toEqual(["Rahim", "Karim"]);
    expect(topBowlersOf(STATS, "a").map((b) => b.name)).toEqual(["Jamal", "Karim"]);
    expect(topBattersOf(STATS, "b").map((b) => b.name)).toEqual(["Babu"]);
    expect(topBowlersOf(STATS, "b").map((b) => b.name)).toEqual(["Hasan"]);
  });
});

describe("buildMatchSummary", () => {
  it("is null until the match is finalized", () => expect(buildMatchSummary(match({ finalized: false }), "T", STATS, {})).toBeNull());
  it("orders teams by batting, copies scores, colours and the man of the match", () => {
    const s = summary();
    expect(s.teams.map((t) => [t.name, t.runs, t.wickets, t.color])).toEqual([["Red Hawks", 174, 5, "#DC2626"], ["Blue Lions", 120, 9, "#2563EB"]]);
    expect(s.mom).toMatchObject({ name: "Rahim", teamName: "Red Hawks", line: "62* (38)" });
  });
  it("copes with a missing man of the match and no innings", () => {
    const s = summary({ awards: null, live: null });
    expect(s.mom).toBeNull();
    expect(s.teams.map((t) => t.id)).toEqual(["a", "b"]);
  });
});

describe("buildNewsDraft", () => {
  it("writes the template for a win by runs", () => {
    const d = buildNewsDraft(summary());
    expect(d.headline).toBe("Blue Lions-কে ৫৪ রানে পরাজিত করল Red Hawks");
    expect(d.body).toContain("তৃতীয় ম্যাচে মুখোমুখি হয় Red Hawks ও Blue Lions দল");
    expect(d.body).toContain("টসে জিতে আগে ব্যাট করতে নেমে Red Hawks দল ২০.০ ওভারে ৫ উইকেটে ১৭৪ রান সংগ্রহ করে");
    expect(d.body).toContain("জবাবে ব্যাট করতে নেমে Blue Lions দল ২০.০ ওভারে ৯ উইকেটে ১২০ রান তুলে থেমে যায়");
    expect(d.body).toContain("Red Hawks দল ৫৪ রানের ব্যবধানে জয় পায়");
    expect(d.body).toContain("ম্যাচসেরা নির্বাচিত হন Red Hawks দলের Rahim");
    expect(d.excerpt.length).toBeLessThanOrEqual(300);
  });
  it("says the toss was lost when the winner chose to bowl first", () => {
    expect(buildNewsDraft(summary({ toss: { winnerTeamId: "b", decision: "bowl", note: "" } })).body).toContain("টসে হেরে আগে ব্যাট করতে নেমে Red Hawks");
  });
  it("writes a chase win with the balls left", () => {
    const d = buildNewsDraft(summary({
      result: { type: "win_by_wickets", winnerTeamId: "b", margin: 3, marginUnit: "wickets", text: "x" },
      live: { innings: [{ teamId: "a", runs: 120, wickets: 9, legalBalls: 120, isSuperOver: false }, { teamId: "b", runs: 121, wickets: 7, legalBalls: 105, isSuperOver: false }] },
    }));
    expect(d.headline).toBe("Red Hawks-কে ৩ উইকেটে পরাজিত করল Blue Lions");
    expect(d.body).toContain("জয় নিশ্চিত করে, হাতে ছিল ১৫ বল");
  });
  it("handles tie, abandoned and no result without inventing a winner", () => {
    for (const [type, word] of [["tie", "টাই"], ["abandoned", "পরিত্যক্ত"], ["no_result", "ফলাফল হয়নি"]] as const) {
      const d = buildNewsDraft(summary({ result: { type, winnerTeamId: null, margin: null, marginUnit: null, text: "" } }));
      expect(d.headline).toContain(word);
      expect(d.headline).not.toContain("পরাজিত");
    }
  });
});
