import { describe, expect, it } from "vitest";
import { buildFeed, computeStandings, describeOutcome, dismissalText, netRunRate, pointsFor, type FinalizedResult } from "@/domain/scoring";
import type { CommentaryItem } from "@/types/match";
import { A, B, Match } from "./helpers";

const pts = { win: 2, tie: 1, noResult: 1, loss: 0 };
const res = (over: Partial<FinalizedResult> & { winner?: string | null }): FinalizedResult => ({
  teamAId: A, teamBId: B, type: "win_by_runs", winnerTeamId: A, points: pointsFor("win_by_runs", A, A, B, pts), stats: null, ...over,
});

describe("points", () => {
  it("awards win/loss, tie, and no-result points from the tournament configuration", () => {
    expect(pointsFor("win_by_runs", A, A, B, pts)).toEqual({ [A]: 2, [B]: 0 });
    expect(pointsFor("win_by_wickets", B, A, B, pts)).toEqual({ [A]: 0, [B]: 2 });
    expect(pointsFor("super_over", B, A, B, pts)).toEqual({ [A]: 0, [B]: 2 });
    expect(pointsFor("tie", null, A, B, pts)).toEqual({ [A]: 1, [B]: 1 });
    expect(pointsFor("no_result", null, A, B, pts)).toEqual({ [A]: 1, [B]: 1 });
    expect(pointsFor("abandoned", null, A, B, pts)).toEqual({ [A]: 1, [B]: 1 });
    expect(pointsFor("win_by_runs", A, A, B, { win: 3, tie: 1, noResult: 1, loss: -1 })).toEqual({ [A]: 3, [B]: -1 });
  });
});

describe("net run rate", () => {
  it("is runs per over scored minus runs per over conceded", () => {
    expect(netRunRate({ runsScored: 120, ballsFaced: 120, runsConceded: 100, ballsBowled: 120 })).toBe(1);
    expect(netRunRate({ runsScored: 0, ballsFaced: 0, runsConceded: 0, ballsBowled: 0 })).toBe(0);
  });
});

describe("standings", () => {
  const stats = (a: number, af: number, b: number, bf: number) => ({
    [A]: { runsScored: a, ballsFaced: af, runsConceded: b, ballsBowled: bf }, [B]: { runsScored: b, ballsFaced: bf, runsConceded: a, ballsBowled: af },
  });
  it("counts played, won, lost, tied, no result and points, and ranks by points then wins then NRR", () => {
    const rows = computeStandings([A, B, "c"], [
      res({ stats: stats(100, 60, 80, 60) }),
      res({ teamAId: B, teamBId: "c", winnerTeamId: B, points: pointsFor("win_by_runs", B, B, "c", pts), stats: { [B]: { runsScored: 90, ballsFaced: 60, runsConceded: 60, ballsBowled: 60 }, c: { runsScored: 60, ballsFaced: 60, runsConceded: 90, ballsBowled: 60 } } }),
      res({ teamAId: A, teamBId: "c", type: "tie", winnerTeamId: null, points: pointsFor("tie", null, A, "c", pts), stats: stats(50, 60, 50, 60) }),
      res({ teamAId: A, teamBId: B, type: "no_result", winnerTeamId: null, points: pointsFor("no_result", null, A, B, pts), stats: null }),
    ]);
    const a = rows.find((r) => r.teamId === A)!, b = rows.find((r) => r.teamId === B)!, c = rows.find((r) => r.teamId === "c")!;
    expect(a).toMatchObject({ played: 3, won: 1, lost: 0, tied: 1, noResult: 1, points: 4 });
    expect(b).toMatchObject({ played: 3, won: 1, lost: 1, tied: 0, noResult: 1, points: 3 });
    expect(c).toMatchObject({ played: 2, won: 0, lost: 1, tied: 1, points: 1 });
    expect(rows.map((r) => r.teamId)).toEqual([A, B, "c"]);
  });
  it("no-result and abandoned matches add nothing to net run rate", () => {
    const rows = computeStandings([A, B], [res({ type: "abandoned", winnerTeamId: null, points: pointsFor("abandoned", null, A, B, pts), stats: stats(999, 6, 0, 6) })]);
    expect(rows.every((r) => r.runsScored === 0 && r.nrr === 0 && r.noResult === 1)).toBe(true);
  });
  it("breaks equal points by wins, then by NRR", () => {
    const rows = computeStandings([A, B], [res({ type: "tie", winnerTeamId: null, points: pointsFor("tie", null, A, B, pts), stats: stats(50, 60, 50, 60) })]);
    expect(rows).toHaveLength(2);
    const w = computeStandings([A, B, "c"], [
      res({ winnerTeamId: A, stats: stats(100, 60, 50, 60) }),
      res({ teamAId: B, teamBId: "c", winnerTeamId: B, points: pointsFor("win_by_runs", B, B, "c", pts), stats: { [B]: { runsScored: 70, ballsFaced: 60, runsConceded: 60, ballsBowled: 60 }, c: { runsScored: 60, ballsFaced: 60, runsConceded: 70, ballsBowled: 60 } } }),
    ]);
    expect(w.map((r) => r.teamId)).toEqual([A, B, "c"]); // A and B both 2 pts, A's NRR is higher
  });
  it("ignores results for teams outside the tournament and starts everyone at zero", () => {
    const rows = computeStandings([A, B], [res({ teamAId: "x", teamBId: "y" })]);
    expect(rows.every((r) => r.played === 0 && r.points === 0)).toBe(true);
  });
});

describe("commentary", () => {
  const names: Record<string, string> = { a1: "Rahim", a2: "Karim", b1: "Jamal", b2: "Salam", b3: "Hasan" };
  const name = (id: string | null | undefined) => (id ? names[id] ?? id : "—");
  const play = (f: (m: Match) => void, e: Parameters<Match["outcome"]>[0]) => { const m = new Match().start(); f(m); return describeOutcome(m.outcome(e), name); };
  it.each([
    [{ kind: "delivery", extra: null, runs: 0 }, "no run"], [{ kind: "delivery", extra: null, runs: 1 }, "1 run."], [{ kind: "delivery", extra: null, runs: 3 }, "3 runs."],
    [{ kind: "delivery", extra: null, runs: 4 }, "FOUR"], [{ kind: "delivery", extra: null, runs: 6 }, "SIX"],
    [{ kind: "delivery", extra: "wide", runs: 0 }, "wide"], [{ kind: "delivery", extra: "no_ball", runs: 0 }, "no-ball"],
    [{ kind: "delivery", extra: "bye", runs: 2 }, "2 byes"], [{ kind: "delivery", extra: "leg_bye", runs: 1 }, "1 leg-bye."],
  ] as const)("describes %j", (event, expected) => {
    const t = play(() => undefined, event as never);
    expect(t).toContain(expected);
    expect(t).toContain("Jamal to Rahim");
  });
  it("describes a wicket with the dismissal, fielder and bowler credit", () => {
    const t = play(() => undefined, { kind: "delivery", extra: null, runs: 0, wicket: { type: "caught", playerOutId: "a1", fielderId: "b2", incomingBatterId: "a3" } });
    expect(t).toContain("WICKET! Rahim is out, caught (taken by Salam) b Jamal.");
    const r = play(() => undefined, { kind: "delivery", extra: null, runs: 1, wicket: { type: "run_out", playerOutId: "a2", incomingBatterId: "a3" } });
    expect(r).toContain("run out");
    expect(r).not.toContain(" b Jamal");
  });
  it("announces the end of an over and the start of an innings", () => {
    const m = new Match().start().balls(5);
    expect(describeOutcome(m.outcome({ kind: "delivery", extra: null, runs: 0 }), name)).toContain("End of the over.");
    expect(describeOutcome(new Match().outcome({ kind: "start_innings", battingTeamId: A, strikerId: "a1", nonStrikerId: "a2", bowlerId: "b1" }), name)).toContain("Innings 1 begins");
  });
  it("labels the ball with its over and slot (a wide is bowled again)", () => {
    const m = new Match().start();
    expect(m.outcome({ kind: "delivery", extra: "wide", runs: 0 }).overLabel).toBe("0.1");
    expect(m.outcome({ kind: "delivery", extra: null, runs: 0 }).overLabel).toBe("0.1");
    expect(m.outcome({ kind: "delivery", extra: null, runs: 0 }).overLabel).toBe("0.2");
  });
});

describe("dismissal wording", () => {
  const n = (id: string | null | undefined) => ({ f: "Fielder", b: "Bowler" } as Record<string, string>)[id ?? ""] ?? "—";
  it("matches scorecard conventions", () => {
    expect(dismissalText(null, n)).toBe("not out");
    expect(dismissalText({ type: "bowled", bowlerId: "b", fielderId: null, creditedToBowler: true }, n)).toBe("b Bowler");
    expect(dismissalText({ type: "caught", bowlerId: "b", fielderId: "f", creditedToBowler: true }, n)).toBe("c Fielder b Bowler");
    expect(dismissalText({ type: "caught", bowlerId: "b", fielderId: "b", creditedToBowler: true }, n)).toBe("c & b Bowler");
    expect(dismissalText({ type: "lbw", bowlerId: "b", fielderId: null, creditedToBowler: true }, n)).toBe("lbw b Bowler");
    expect(dismissalText({ type: "stumped", bowlerId: "b", fielderId: "f", creditedToBowler: true }, n)).toBe("st Fielder b Bowler");
    expect(dismissalText({ type: "run_out", bowlerId: null, fielderId: "f", creditedToBowler: false }, n)).toBe("run out (Fielder)");
    expect(dismissalText(null, n, true)).toBe("retired hurt");
  });
});

describe("public commentary feed", () => {
  const item = (seq: number, over: Partial<CommentaryItem> = {}): CommentaryItem => ({ id: String(seq), kind: "ball", seq, innings: 1, overLabel: "0.1", text: `t${seq}`, label: "1", voids: null, createdAt: null, ...over });
  it("hides cancelled balls and correction records, orders newest first, and slots manual notes after their ball", () => {
    const feed = buildFeed([item(1), item(2), item(3), item(4, { voids: 3, label: null }), item(5), item(2.5, { kind: "manual", text: "note", label: null })]);
    expect(feed.map((f) => f.seq)).toEqual([5, 2.5, 2, 1]);
  });
  it("caps the length", () => expect(buildFeed(Array.from({ length: 100 }, (_, i) => item(i + 1)), 10)).toHaveLength(10));
});
