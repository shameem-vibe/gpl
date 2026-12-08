import { describe, expect, it } from "vitest";
import { aggregateTournamentStats, battingPoints, bowlingPoints, buildLeaderboards, buildPlayerMatchStats, POINTS, suggestAwards, type PlayerMatchStat, type StatsMatch } from "@/domain/scoring";
import { A, B, Match, xi } from "./helpers";

const roster = Object.fromEntries([...xi("a").map((id) => [id, { name: `Player ${id}`, teamId: A }]), ...xi("b").map((id) => [id, { name: `Player ${id}`, teamId: B }])]);
const XI = [...xi("a"), ...xi("b")];
const by = (stats: PlayerMatchStat[], id: string) => stats.find((s) => s.playerId === id)!;

/** A had a six, a four, a catch and a stumping; b1 took a wicket. */
function playedMatch() {
  const m = new Match().start();                    // a1 (striker) + a2 batting, b1 bowling
  m.ball(6).ball(4).ball(1);                        // a1: 10 (6+4), then 1 -> strike changes to a2
  m.ball(0, null, { wicket: { type: "caught", playerOutId: "a2", fielderId: "b2", incomingBatterId: "a3" } }); // b1 takes a wicket, b2 catches
  m.ball(0, null, { wicket: { type: "stumped", playerOutId: "a3", fielderId: "b11", incomingBatterId: "a4" } }); // b1 again; wicketkeeper b11
  return m;
}

describe("per-match performance lines", () => {
  it("credits runs, boundaries, wickets and fielding from the scorecard", () => {
    const s = buildPlayerMatchStats(playedMatch().state, roster, XI);
    expect(by(s, "a1").bat).toEqual({ runs: 11, balls: 3, fours: 1, sixes: 1, out: false });
    expect(by(s, "a2").bat).toMatchObject({ runs: 0, out: true });
    expect(by(s, "b1").bowl).toMatchObject({ wickets: 2, legalBalls: 5 });
    expect(by(s, "b2").catches).toBe(1);
    expect(by(s, "b11").stumpings).toBe(1);
    expect(by(s, "a1").teamId).toBe(A);
    expect(by(s, "b1").teamId).toBe(B);
  });
  it("gives every player in the XI a line, even with no contribution (so 'matches played' is right)", () => {
    const s = buildPlayerMatchStats(playedMatch().state, roster, XI);
    expect(s).toHaveLength(22);
    expect(by(s, "b9")).toMatchObject({ bat: null, bowl: null, points: 0, catches: 0 });
  });
  it("scores performance points with the published formula", () => {
    const s = buildPlayerMatchStats(playedMatch().state, roster, XI);
    expect(by(s, "a1").points).toBe(11 + 1 + 2);                                   // runs + four bonus + six bonus
    expect(by(s, "a2").points).toBe(POINTS.duck);                                  // out for 0
    expect(by(s, "b1").points).toBe(2 * POINTS.wicket);                            // two wickets (no bonus below three)
    expect(by(s, "b2").points).toBe(POINTS.catch);
    expect(by(s, "b11").points).toBe(POINTS.stumping);
  });
  it("does not count super-over innings", () => {
    const base = playedMatch().state;
    const withSuper = { ...base, innings: [...base.innings, { ...base.innings[0]!, number: 3, isSuperOver: true }] };
    expect(buildPlayerMatchStats(withSuper, roster, XI)).toEqual(buildPlayerMatchStats(base, roster, XI));
  });
  it("adds milestone bonuses for fifties, hundreds, ducks, three- and five-wicket hauls", () => {
    expect(battingPoints({ runs: 49, fours: 0, sixes: 0, out: true })).toBe(49);
    expect(battingPoints({ runs: 50, fours: 0, sixes: 0, out: false })).toBe(50 + POINTS.fifty);
    expect(battingPoints({ runs: 100, fours: 10, sixes: 5, out: true })).toBe(100 + 10 + 10 + POINTS.hundred);
    expect(battingPoints({ runs: 0, fours: 0, sixes: 0, out: false })).toBe(0);   // not out for 0 is not a duck
    expect(bowlingPoints({ wickets: 2, maidens: 0 })).toBe(2 * POINTS.wicket);
    expect(bowlingPoints({ wickets: 3, maidens: 1 })).toBe(3 * POINTS.wicket + POINTS.maiden + POINTS.threeWickets);
    expect(bowlingPoints({ wickets: 5, maidens: 0 })).toBe(5 * POINTS.wicket + POINTS.fiveWickets);
  });
});

describe("award suggestions", () => {
  const stats = buildPlayerMatchStats(playedMatch().state, roster, XI);
  it("MVP is the highest performer overall, and Man of the Match the best of the winning side", () => {
    expect(suggestAwards(stats, A).mvp).toMatchObject({ playerId: "b1", points: 2 * POINTS.wicket });   // b1's two wickets beat a1's 14
    expect(suggestAwards(stats, A).manOfTheMatch).toMatchObject({ playerId: "a1", points: 14 });         // A won: best of team A
  });
  it("Man of the Match comes from the winning side, even when a loser scored more points", () => {
    const s = suggestAwards(stats, B);
    expect(s.mvp?.playerId).toBe("b1");        // 50 points: best overall
    expect(suggestAwards(stats, A).manOfTheMatch?.teamId).toBe(A);
    const lower: PlayerMatchStat[] = stats.map((x) => (x.playerId === "a1" ? { ...x, points: 90 } : x));
    expect(suggestAwards(lower, B).manOfTheMatch?.teamId).toBe(B);   // winner is B: best of B, not the 90-point A player
    expect(suggestAwards(lower, B).mvp?.playerId).toBe("a1");
  });
  it("with no winner both suggestions are the best performer; with no performances there is nothing to suggest", () => {
    expect(suggestAwards(stats, null).manOfTheMatch?.playerId).toBe(suggestAwards(stats, null).mvp?.playerId);
    expect(suggestAwards([], A)).toEqual({ manOfTheMatch: null, mvp: null });
  });
  it("breaks ties deterministically", () => {
    const t = (id: string, name: string): PlayerMatchStat => ({ playerId: id, name, teamId: A, bat: { runs: 10, balls: 5, fours: 0, sixes: 0, out: false }, bowl: null, catches: 0, stumpings: 0, runOuts: 0, points: 10 });
    expect(suggestAwards([t("z", "Zed"), t("y", "Abe")], A).mvp?.name).toBe("Abe");
  });
});

const line = (id: string, name: string, over: Partial<PlayerMatchStat> = {}): PlayerMatchStat => ({ playerId: id, name, teamId: A, bat: null, bowl: null, catches: 0, stumpings: 0, runOuts: 0, points: 0, ...over });
const bat = (runs: number, balls: number, out: boolean, fours = 0, sixes = 0) => ({ runs, balls, fours, sixes, out });
const bowl = (legalBalls: number, runs: number, wickets: number, maidens = 0) => ({ legalBalls, runs, wickets, maidens });

describe("tournament statistics", () => {
  const matches: StatsMatch[] = [
    { matchId: "m1", manOfTheMatchId: "p1", mvpId: "p1", playerStats: [
      line("p1", "Rahim", { bat: bat(64, 40, false, 6, 2), points: 90 }), line("p2", "Karim", { bat: bat(0, 3, true), bowl: bowl(24, 20, 4, 1), points: 120, catches: 1 }),
      line("p3", "Salam", { bowl: bowl(12, 30, 0), points: 0 }) ] },
    { matchId: "m2", manOfTheMatchId: "p2", mvpId: "p2", playerStats: [
      line("p1", "Rahim", { bat: bat(12, 10, true, 1, 0), points: 13 }), line("p2", "Karim", { bat: bat(30, 20, false, 2, 1), bowl: bowl(18, 15, 2), points: 60, runOuts: 1 }) ] },
  ];
  const s = aggregateTournamentStats(matches);
  const row = <T extends { playerId: string }>(rows: T[], id: string) => rows.find((r) => r.playerId === id)!;

  it("accumulates batting figures, with average, strike rate and highest score (not-out flagged)", () => {
    expect(row(s.batting, "p1")).toMatchObject({ innings: 2, notOuts: 1, runs: 76, balls: 50, highest: 64, highestNotOut: true, average: 76, strikeRate: 152, fours: 7, sixes: 2, fifties: 1, ducks: 0 });
    expect(row(s.batting, "p2")).toMatchObject({ runs: 30, ducks: 1, notOuts: 1 });
  });
  it("average is null until the player has been dismissed", () => {
    expect(row(aggregateTournamentStats([{ matchId: "x", manOfTheMatchId: null, mvpId: null, playerStats: [line("q", "Q", { bat: bat(40, 20, false) })] }]).batting, "q").average).toBeNull();
  });
  it("accumulates bowling figures with best, average, economy and strike rate", () => {
    expect(row(s.bowling, "p2")).toMatchObject({ innings: 2, wickets: 6, runs: 35, legalBalls: 42, maidens: 1, best: { wickets: 4, runs: 20 }, average: 5.83, economy: 5, strikeRate: 7 });
    expect(row(s.bowling, "p3")).toMatchObject({ wickets: 0, average: null, strikeRate: null, best: { wickets: 0, runs: 30 } });
  });
  it("accumulates fielding and counts matches played", () => {
    expect(row(s.fielding, "p2")).toMatchObject({ catches: 1, runOuts: 1, total: 2, matches: 2 });
    expect(row(s.batting, "p1").matches).toBe(2);
    expect(row(s.awards, "p3").matches).toBe(1);
  });
  it("counts awards and total points", () => {
    expect(row(s.awards, "p1")).toMatchObject({ manOfTheMatch: 1, mvp: 1, points: 103, matches: 2 });
    expect(row(s.awards, "p2")).toMatchObject({ manOfTheMatch: 1, mvp: 1, points: 180 });
  });
  it("builds sorted, limited leaderboards with qualification rules", () => {
    const lb = buildLeaderboards(s, 2);
    expect(lb.mostRuns.map((r) => r.name)).toEqual(["Rahim", "Karim"]);
    expect(lb.mostWickets.map((r) => r.name)).toEqual(["Karim"]);              // only bowlers with wickets
    expect(lb.mostSixes[0]).toMatchObject({ name: "Rahim", sixes: 2 });
    expect(lb.highestScores[0]).toMatchObject({ highest: 64, highestNotOut: true });
    expect(lb.bestEconomy.map((r) => r.name)).toContain("Karim");
    expect(lb.bestEconomy.every((r) => r.legalBalls >= 12)).toBe(true);
    expect(lb.topPerformers[0]?.name).toBe("Karim");
    expect(lb.mostManOfTheMatch).toHaveLength(2);
    expect(lb.mostCatches.map((r) => r.name)).toEqual(["Karim"]);
  });
  it("a strike-rate leaderboard ignores players with too few balls faced", () => {
    const few = aggregateTournamentStats([{ matchId: "x", manOfTheMatchId: null, mvpId: null, playerStats: [line("q", "Q", { bat: bat(12, 2, false, 0, 2) })] }]);
    expect(buildLeaderboards(few).bestStrikeRate).toEqual([]);
    expect(buildLeaderboards(few).mostRuns[0]?.name).toBe("Q");
  });
  it("handles an empty tournament", () => {
    const e = buildLeaderboards(aggregateTournamentStats([]));
    expect(Object.values(e).every((l) => l.length === 0)).toBe(true);
  });
});
