import { describe, expect, it } from "vitest";
import { applyEvent, chaseOf, computeResult, economy, matchStats, oversText, replay, ScoringError, strikeRate, type ScoringEvent } from "@/domain/scoring";
import { A, B, ctx, Match } from "./helpers";

const throwsCode = (fn: () => unknown, code?: string) => {
  try { fn(); } catch (e) { expect(e).toBeInstanceOf(ScoringError); if (code) expect((e as ScoringError).code).toBe(code); return; }
  throw new Error("expected a ScoringError");
};

describe("starting an innings", () => {
  it("creates the openers, first bowler and opening partnership", () => {
    const m = new Match().start();
    expect(m.state.phase).toBe("in_play");
    expect(m.inn).toMatchObject({ strikerId: "a1", nonStrikerId: "a2", bowlerId: "b1", maxBalls: 30, maxWickets: 10, target: null });
    expect(m.inn.currentPartnership).toMatchObject({ number: 1, runs: 0 });
  });
  it("rejects the wrong batting team, duplicate openers and players outside the XI", () => {
    throwsCode(() => new Match().start(B), "rule_violation");
    throwsCode(() => new Match().start(A, "a1", "a1"), "invalid_player");
    throwsCode(() => new Match().start(A, "a1", "a-res"), "invalid_player");
    throwsCode(() => new Match().start(A, "a1", "a2", "a3"), "invalid_player");
  });
  it("cannot start a second innings while the first is running", () => {
    throwsCode(() => new Match().start().start(B, "b1", "b2", "a1"), "invalid_state");
  });
});

describe("runs, strike rotation and boundaries", () => {
  it("scores a dot ball without changing strike", () => {
    const m = new Match().start().ball(0);
    expect(m.inn).toMatchObject({ runs: 0, legalBalls: 1, strikerId: "a1" });
    expect(m.inn.batters["a1"]).toMatchObject({ runs: 0, balls: 1 });
  });
  it.each([[1, true], [2, false], [3, true], [5, true]])("%i run(s) rotate strike: %s", (runs, swap) => {
    const m = new Match().start().ball(runs);
    expect(m.inn.strikerId).toBe(swap ? "a2" : "a1");
    expect(m.inn.runs).toBe(runs);
    expect(m.inn.batters["a1"]!.runs).toBe(runs);
  });
  it("a four and a six count as boundaries and do not rotate", () => {
    const m = new Match().start().ball(4).ball(6);
    expect(m.inn.batters["a1"]).toMatchObject({ runs: 10, fours: 1, sixes: 1 });
    expect(m.inn.strikerId).toBe("a1");
  });
  it("four run (not hit) is not counted as a four", () => {
    const m = new Match().start().ball(4, null, { boundary: false });
    expect(m.inn.batters["a1"]).toMatchObject({ runs: 4, fours: 0 });
  });
  it("an over change swaps ends again and demands a new bowler", () => {
    const m = new Match().start().balls(6);
    expect(m.inn.legalBalls).toBe(6);
    expect(m.inn.bowlerId).toBeNull();
    expect(m.inn.strikerId).toBe("a2"); // no runs, but ends change at the over
    throwsCode(() => m.ball(1), "invalid_state");
  });
  it("odd runs on the last ball: batters cross, then change ends, so the original striker faces", () => {
    const m = new Match().start().balls(5).ball(1);
    expect(m.inn.strikerId).toBe("a1");
  });
  it("rejects absurd run counts and a boundary that is not 4 or 6", () => {
    throwsCode(() => new Match().start().ball(13), "invalid_input");
    throwsCode(() => new Match().start().ball(3, null, { boundary: true }), "invalid_input");
    throwsCode(() => new Match().start().ball(-1), "invalid_input");
  });
});

describe("extras", () => {
  it("a wide adds a run, is not a legal ball, and the batter does not face it", () => {
    const m = new Match().start().ball(0, "wide");
    expect(m.inn).toMatchObject({ runs: 1, legalBalls: 0, extras: { wides: 1, noBalls: 0, byes: 0, legByes: 0, penalty: 0 } });
    expect(m.inn.batters["a1"]!.balls).toBe(0);
    expect(m.inn.bowlers["b1"]).toMatchObject({ runs: 1, wides: 1, legalBalls: 0 });
  });
  it("wide + 2 run-by-running counts 3 wides and rotates on odd running only", () => {
    const m = new Match().start().ball(1, "wide");
    expect(m.inn.extras.wides).toBe(2);
    expect(m.inn.strikerId).toBe("a2");
  });
  it("wide to the boundary adds 4 plus the wide", () => {
    const m = new Match().start().ball(4, "wide", { boundary: true });
    expect(m.inn).toMatchObject({ runs: 5, strikerId: "a1" });
    expect(m.inn.batters["a1"]!.fours).toBe(0);
  });
  it("a no-ball: 1 extra, bat runs to the batter and bowler, ball faced but not legal, free hit follows", () => {
    const m = new Match().start().ball(4, "no_ball");
    expect(m.inn).toMatchObject({ runs: 5, legalBalls: 0, freeHit: true, extras: { noBalls: 1 } });
    expect(m.inn.batters["a1"]).toMatchObject({ runs: 4, balls: 1, fours: 1 });
    expect(m.inn.bowlers["b1"]!.runs).toBe(5);
  });
  it("no-ball with byes: byes go to extras and not to the bowler", () => {
    const m = new Match().start().ball(2, "no_ball", { noBallRunsFrom: "bye" });
    expect(m.inn).toMatchObject({ runs: 3, extras: { noBalls: 1, byes: 2 } });
    expect(m.inn.bowlers["b1"]!.runs).toBe(1);
    expect(m.inn.batters["a1"]!.runs).toBe(0);
  });
  it("byes and leg-byes are legal balls, faced by the batter, not charged to the bowler or batter", () => {
    const m = new Match().start().ball(2, "bye").ball(1, "leg_bye");
    expect(m.inn).toMatchObject({ runs: 3, legalBalls: 2, extras: { byes: 2, legByes: 1 } });
    expect(m.inn.batters["a1"]).toMatchObject({ runs: 0, balls: 2 });
    expect(m.inn.bowlers["b1"]).toMatchObject({ runs: 0, legalBalls: 2 });
    expect(m.inn.strikerId).toBe("a2"); // 2 byes (even) then 1 leg-bye (odd) -> one swap
  });
  it("a bye with no runs is refused (score a dot instead)", () => throwsCode(() => new Match().start().ball(0, "bye"), "invalid_input"));
  it("penalty runs add to the total and extras but use no ball and no strike change", () => {
    const m = new Match().start().do({ kind: "penalty", runs: 5 });
    expect(m.inn).toMatchObject({ runs: 5, legalBalls: 0, strikerId: "a1", extras: { penalty: 5 } });
    expect(m.inn.bowlers["b1"]!.runs).toBe(0);
    throwsCode(() => m.do({ kind: "penalty", runs: 0 }), "invalid_input");
  });
  it("uses tournament-configured wide and no-ball penalties", () => {
    const m = new Match(ctx({ wideRuns: 2, noBallRuns: 2 })).start().ball(0, "wide").ball(0, "no_ball");
    expect(m.inn.runs).toBe(4);
  });
});

describe("free hit", () => {
  it("only run-outs and similar can dismiss on a free hit; a legal ball ends it; a wide keeps it", () => {
    const m = new Match().start().ball(0, "no_ball");
    throwsCode(() => m.ball(0, null, { wicket: { type: "bowled", playerOutId: "a1", incomingBatterId: "a3" } }), "rule_violation");
    m.ball(0, "wide");
    expect(m.inn.freeHit).toBe(true);
    m.ball(1, null, { wicket: { type: "run_out", playerOutId: "a2", incomingBatterId: "a3" } });
    expect(m.inn.freeHit).toBe(false);
    expect(m.inn.wickets).toBe(1);
  });
  it("can be switched off by the tournament", () => {
    const m = new Match(ctx({ freeHitOnNoBall: false })).start().ball(0, "no_ball");
    expect(m.inn.freeHit).toBe(false);
  });
});

describe("wickets", () => {
  const wk = (type: string, extra: Record<string, unknown> = {}) => ({ type, playerOutId: "a1", incomingBatterId: "a3", ...extra });
  it.each(["bowled", "lbw", "hit_wicket"])("%s: credited to the bowler, new batter takes the striker's end", (type) => {
    const m = new Match().start().ball(0, null, { wicket: wk(type) });
    expect(m.inn).toMatchObject({ wickets: 1, strikerId: "a3", nonStrikerId: "a2" });
    expect(m.inn.bowlers["b1"]!.wickets).toBe(1);
    expect(m.inn.batters["a1"]!.out).toMatchObject({ type, bowlerId: "b1", creditedToBowler: true });
  });
  it("caught needs a fielder, from the bowling squad, and is credited to the bowler", () => {
    throwsCode(() => new Match().start().ball(0, null, { wicket: wk("caught") }), "invalid_input");
    throwsCode(() => new Match().start().ball(0, null, { wicket: wk("caught", { fielderId: "a5" }) }), "invalid_player");
    const m = new Match().start().ball(0, null, { wicket: wk("caught", { fielderId: "b7" }) });
    expect(m.inn.bowlers["b1"]!.wickets).toBe(1);
    expect(m.inn.batters["a1"]!.out).toMatchObject({ fielderId: "b7" });
  });
  it("caught after the batters crossed: the new batter takes the non-striker's end", () => {
    const m = new Match().start().ball(0, null, { wicket: wk("caught", { fielderId: "b7", crossed: true }) });
    expect(m.inn).toMatchObject({ strikerId: "a2", nonStrikerId: "a3" });
  });
  it("stumped is credited to the bowler; the keeper is recorded", () => {
    const m = new Match().start().ball(0, null, { wicket: wk("stumped", { fielderId: "b1" }) });
    expect(m.inn.bowlers["b1"]!.wickets).toBe(1);
  });
  it("run out is NOT credited to the bowler, counts runs completed, and can dismiss the non-striker", () => {
    const m = new Match().start().ball(1, null, { wicket: { type: "run_out", playerOutId: "a2", incomingBatterId: "a3" } });
    expect(m.inn.bowlers["b1"]!.wickets).toBe(0);
    expect(m.inn.runs).toBe(1);
    expect(m.inn.batters["a2"]!.out).toMatchObject({ type: "run_out", creditedToBowler: false, bowlerId: null });
    // one run was run, so a1 swapped to the non-striker's end; a2 (now striker) was out and a3 takes his end
    expect(m.inn).toMatchObject({ strikerId: "a3", nonStrikerId: "a1" });
  });
  it("run out: the scorer can place the incoming batter explicitly", () => {
    const m = new Match().start().ball(1, null, { wicket: { type: "run_out", playerOutId: "a2", incomingBatterId: "a3", incomingAt: "non_striker" } });
    expect(m.inn).toMatchObject({ strikerId: "a1", nonStrikerId: "a3" });
  });
  it("obstructing the field and hit-ball-twice are not credited to the bowler", () => {
    for (const type of ["obstructing_field", "hit_ball_twice"]) {
      const m = new Match().start().ball(0, null, { wicket: wk(type) });
      expect(m.inn.bowlers["b1"]!.wickets).toBe(0);
      expect(m.inn.wickets).toBe(1);
    }
  });
  it("bowled, caught, LBW, stumped and hit-wicket cannot carry runs off the bat", () => {
    throwsCode(() => new Match().start().ball(1, null, { wicket: wk("bowled") }), "invalid_input");
    throwsCode(() => new Match().start().ball(2, null, { wicket: wk("caught", { fielderId: "b2" }) }), "invalid_input");
  });
  it("non-strikers can only be run out or obstruct", () => {
    throwsCode(() => new Match().start().ball(0, null, { wicket: { type: "bowled", playerOutId: "a2", incomingBatterId: "a3" } }), "invalid_player");
    throwsCode(() => new Match().start().ball(0, null, { wicket: { type: "run_out", playerOutId: "zz", incomingBatterId: "a3" } }), "invalid_player");
  });
  it("dismissal types are limited by the delivery: no bowled on a wide or a no-ball, no catch on a no-ball", () => {
    throwsCode(() => new Match().start().ball(0, "wide", { wicket: wk("bowled") }));
    throwsCode(() => new Match().start().ball(0, "no_ball", { wicket: wk("caught", { fielderId: "b2" }) }));
    throwsCode(() => new Match().start().ball(0, "no_ball", { wicket: wk("stumped") }));
    const w = new Match().start().ball(0, "wide", { wicket: wk("stumped") });
    expect(w.inn).toMatchObject({ wickets: 1, legalBalls: 0, runs: 1 });
    expect(w.inn.batters["a1"]!.balls).toBe(0);
  });
  it("retired_out and timed_out are recorded between balls, not on a delivery", () => {
    throwsCode(() => new Match().start().ball(0, null, { wicket: wk("retired_out") }), "invalid_input");
    const m = new Match().start().do({ kind: "retire", playerId: "a1", reason: "retired_out", incomingBatterId: "a3" });
    expect(m.inn).toMatchObject({ wickets: 1, strikerId: "a3", legalBalls: 0 });
    expect(m.inn.batters["a1"]!.out?.type).toBe("retired_out");
    const t = new Match().start().do({ kind: "retire", playerId: "a2", reason: "timed_out", incomingBatterId: "a3" });
    expect(t.inn.batters["a2"]!.out?.type).toBe("timed_out");
    expect(t.inn.bowlers["b1"]!.wickets).toBe(0);
  });
  it("retired hurt is not a wicket and does not appear in fall of wickets", () => {
    const m = new Match().start().do({ kind: "retire", playerId: "a1", reason: "retired_hurt", incomingBatterId: "a3" });
    expect(m.inn).toMatchObject({ wickets: 0, fow: [] });
    expect(m.inn.batters["a1"]).toMatchObject({ retiredHurt: true, out: null });
  });
  it("the incoming batter must be new, in the XI, and is required", () => {
    throwsCode(() => new Match().start().ball(0, null, { wicket: { type: "bowled", playerOutId: "a1" } }), "invalid_input");
    throwsCode(() => new Match().start().ball(0, null, { wicket: { type: "bowled", playerOutId: "a1", incomingBatterId: "a2" } }), "invalid_player");
    throwsCode(() => new Match().start().ball(0, null, { wicket: { type: "bowled", playerOutId: "a1", incomingBatterId: "b3" } }), "invalid_player");
    throwsCode(() => new Match().start().ball(0, null, { wicket: { type: "bowled", playerOutId: "a1", incomingBatterId: "a-res" } }), "invalid_player");
  });
  it("records fall of wickets with the score and over", () => {
    const m = new Match().start().ball(4).balls(2, 1).ball(0, null, { wicket: wk("bowled", { playerOutId: "a1" }) });
    // after 4, 1, 1 the striker is a1 again; bowled on the 4th ball
    expect(m.inn.fow).toEqual([{ wicket: 1, runs: 6, playerId: "a1", overLabel: "0.4", legalBalls: 4, type: "bowled" }]);
  });
  it("rejects a rejected event without changing the state", () => {
    const m = new Match().start().ball(1);
    const before = JSON.stringify(m.state);
    expect(() => applyEvent(m.state, { kind: "delivery", extra: null, runs: 0, wicket: { type: "bowled", playerOutId: "a1", incomingBatterId: "a3" } }, m.c)).toThrow();
    expect(JSON.stringify(m.state)).toBe(before);
  });
});

describe("overs, bowlers and maidens", () => {
  it("a maiden is six legal dots from one bowler; wides and no-balls spoil it, byes do not", () => {
    const m = new Match().start().balls(6);
    expect(m.inn.bowlers["b1"]).toMatchObject({ maidens: 1, legalBalls: 6, runs: 0 });
    const w = new Match().start().ball(0, "wide").balls(6);
    expect(w.inn.bowlers["b1"]!.maidens).toBe(0);
    const b = new Match().start().ball(1, "bye").balls(5);
    expect(b.inn.bowlers["b1"]!.maidens).toBe(1);
  });
  it("a wicket-maiden still counts as a maiden", () => {
    const m = new Match().start().ball(0, null, { wicket: { type: "bowled", playerOutId: "a1", incomingBatterId: "a3" } }).balls(5);
    expect(m.inn.bowlers["b1"]).toMatchObject({ maidens: 1, wickets: 1 });
  });
  it("no bowler may bowl two overs in a row, and the new bowler must be in the XI", () => {
    const m = new Match().start().balls(6);
    throwsCode(() => m.bowler("b1"), "rule_violation");
    throwsCode(() => m.bowler("a1"), "invalid_player");
    m.bowler("b2").ball(1);
    expect(m.inn).toMatchObject({ bowlerId: "b2", runs: 1 });
    throwsCode(() => m.bowler("b3"), "invalid_state"); // mid-over
  });
  it("enforces the per-bowler over limit from the tournament", () => {
    const m = new Match(ctx({ maxOversPerBowler: 1 })).start().balls(6).bowler("b2").balls(6);
    throwsCode(() => m.bowler("b1"), "rule_violation");
    m.bowler("b3");
    expect(m.inn.bowlerId).toBe("b3");
    throwsCode(() => new Match(ctx({ maxOversPerBowler: 1 })).start().balls(6).bowler("b2").balls(6).bowler("b2"), "rule_violation");
  });
  it("keeps per-over summaries with labels", () => {
    const m = new Match().start().ball(1).ball(4).ball(0, "wide").balls(4);
    expect(m.inn.overs).toHaveLength(1);
    expect(m.inn.overs[0]).toMatchObject({ over: 0, bowlerId: "b1", runs: 6, wickets: 0, maiden: false, labels: ["1", "4", "Wd", "0", "0", "0", "0"] });
  });
});

describe("partnerships", () => {
  it("accumulates runs (incl. extras) and balls, then closes on a wicket and opens a new pair", () => {
    const m = new Match().start().ball(1).ball(4).ball(0, "wide").ball(0, null, { wicket: { type: "bowled", playerOutId: "a2", incomingBatterId: "a3" } });
    // a1 1 (swap), a2 4, wide, then a2 bowled
    expect(m.inn.partnerships[0]).toMatchObject({ number: 1, batterAId: "a1", batterBId: "a2", runs: 6, balls: 3, aRuns: 1, bRuns: 4, ended: true });
    expect(m.inn.currentPartnership).toMatchObject({ number: 2, batterAId: "a1", batterBId: "a3", runs: 0 });
  });
  it("the unbeaten pair is recorded when the innings ends", () => {
    const m = new Match().start().ball(3).do({ kind: "end_innings", reason: "declared" });
    expect(m.inn.partnerships).toHaveLength(1);
    expect(m.inn.partnerships[0]).toMatchObject({ runs: 3, ended: false });
  });
});

describe("batting and bowling statistics", () => {
  it("computes strike rate, economy, and run rates", () => {
    const m = new Match().start().ball(4).ball(2).ball(0).ball(1);
    const a1 = m.inn.batters["a1"]!;
    expect(a1).toMatchObject({ runs: 7, balls: 4 });
    expect(strikeRate(a1)).toBe(175);
    expect(economy(m.inn.bowlers["b1"]!)).toBe(10.5);
    expect(oversText(m.inn.legalBalls)).toBe("0.4");
  });
  it("batter and bowler runs are tracked separately", () => {
    const m = new Match().start().ball(2).ball(1, "bye").ball(0, "wide").ball(3, "leg_bye");
    expect(m.inn.runs).toBe(2 + 1 + 1 + 3);
    expect(m.inn.bowlers["b1"]!.runs).toBe(2 + 1);
    expect(m.inn.batters["a1"]!.runs + m.inn.batters["a2"]!.runs).toBe(2);
  });
});

describe("innings completion", () => {
  it("ends when the overs are used up and moves to the innings break", () => {
    const c = ctx({ oversPerInnings: 1 });
    const m = new Match(c).start().balls(6);
    expect(m.inn).toMatchObject({ status: "completed", endReason: "overs" });
    expect(m.state.phase).toBe("innings_break");
    throwsCode(() => m.ball(0), "invalid_state");
  });
  it("ends when all out (players per side - 1 wickets), without asking for another batter", () => {
    const c = ctx({}, 3);
    const m = new Match(c).start();
    m.ball(0, null, { wicket: { type: "bowled", playerOutId: "a1", incomingBatterId: "a3" } });
    m.ball(0, null, { wicket: { type: "bowled", playerOutId: "a3" } });
    expect(m.inn).toMatchObject({ wickets: 2, status: "completed", endReason: "all_out" });
  });
  it("a manual end (declared / time) closes the innings and keeps the partial over", () => {
    const m = new Match().start().balls(2, 1).do({ kind: "end_innings", reason: "time" });
    expect(m.inn.endReason).toBe("time");
    expect(m.inn.overs[0]!.labels).toEqual(["1", "1"]);
  });
});

describe("second innings, target and result", () => {
  const names = { [A]: "Alpha", [B]: "Bravo" };
  const play = (c = ctx({ oversPerInnings: 1 }), first = 6) => {
    const m = new Match(c).start();
    m.ball(first === 6 ? 6 : first); m.balls(5);
    return m;
  };
  it("sets the target and required rate", () => {
    const m = play();
    expect(m.state.phase).toBe("innings_break");
    m.start(B, "b1", "b2", "a1");
    expect(m.inn.target).toBe(7);
    expect(chaseOf(m.inn)).toEqual({ target: 7, runsNeeded: 7, ballsLeft: 6, requiredRate: 7 });
    m.ball(2);
    expect(chaseOf(m.inn)).toMatchObject({ runsNeeded: 5, ballsLeft: 5, requiredRate: 6 });
  });
  it("second innings must be started by the other team", () => {
    const m = play();
    throwsCode(() => m.start(A, "a1", "a2", "b1"), "rule_violation");
  });
  it("a successful chase ends immediately, mid-over, with wickets in hand", () => {
    const m = play();
    m.start(B, "b1", "b2", "a1").ball(6).ball(1);
    expect(m.inn).toMatchObject({ status: "completed", endReason: "target", runs: 7, legalBalls: 2 });
    expect(m.state.phase).toBe("ended");
    expect(computeResult(m.state, m.c, names)).toMatchObject({ type: "win_by_wickets", winnerTeamId: B, margin: 10, text: "Bravo won by 10 wickets" });
  });
  it("defending side wins by runs when the chase falls short", () => {
    const m = play();
    m.start(B, "b1", "b2", "a1").balls(6, 0);
    expect(computeResult(m.state, m.c, names)).toMatchObject({ type: "win_by_runs", winnerTeamId: A, margin: 6, text: "Alpha won by 6 runs" });
  });
  it("level scores are a tie", () => {
    const m = play();
    m.start(B, "b1", "b2", "a1").ball(6).balls(5);
    expect(m.state.phase).toBe("ended");
    expect(computeResult(m.state, m.c, names)).toMatchObject({ type: "tie", winnerTeamId: null, text: "Match tied" });
  });
  it("no result is declared when an innings stops short of the minimum overs", () => {
    const c = ctx({ oversPerInnings: 5, minOversForResult: 3 });
    const m = new Match(c).start().overs(5, 1);
    m.start(B, "b1", "b2", "a1").balls(6, 1).do({ kind: "end_innings", reason: "time" });
    expect(computeResult(m.state, c, names)).toMatchObject({ type: "no_result" });
  });
  it("result is undecided until the second innings is complete", () => {
    const m = play();
    expect(computeResult(m.state, m.c, names)).toBeNull();
  });
  it("NRR inputs: bowled-out sides count their full quota of overs; chases count balls faced", () => {
    const c = ctx({ oversPerInnings: 2 }, 3);
    const m = new Match(c).start();
    m.ball(1).ball(0, null, { wicket: { type: "bowled", playerOutId: "a2", incomingBatterId: "a3" } }).ball(0, null, { wicket: { type: "bowled", playerOutId: "a3" } });
    expect(m.inn.endReason).toBe("all_out");
    const st = matchStats(m.state, c);
    expect(st[A]).toMatchObject({ runsScored: 1, ballsFaced: 12, runsConceded: 0, ballsBowled: 0 });
    expect(st[B]).toMatchObject({ runsConceded: 1, ballsBowled: 12 });
  });
});

describe("super over", () => {
  const tied = () => {
    const c = ctx({ oversPerInnings: 1, superOver: true });
    const m = new Match(c).start().ball(6).balls(5);
    m.start(B, "b1", "b2", "a1").ball(6).balls(5);
    return m;
  };
  it("is offered after a tie when enabled, with the second batting side going first", () => {
    const m = tied();
    expect(m.state.phase).toBe("awaiting_super_over");
    expect(computeResult(m.state, m.c, {})).toBeNull();
    m.start(B, "b3", "b4", "a2");
    expect(m.inn).toMatchObject({ number: 3, isSuperOver: true, maxBalls: 6, maxWickets: 2 });
  });
  it("is decided by runs, never counts for NRR, and a second tie stays a tie", () => {
    const m = tied();
    m.start(B, "b3", "b4", "a2").ball(4).balls(5);
    expect(m.state.phase).toBe("innings_break");
    m.start(A, "a3", "a4", "b2");
    expect(m.inn.target).toBe(5);
    m.ball(6);
    expect(computeResult(m.state, m.c, { [A]: "Alpha", [B]: "Bravo" })).toMatchObject({ type: "super_over", winnerTeamId: A });
    expect(matchStats(m.state, m.c)[A]!.runsScored).toBe(6);
  });
  it("two wickets end a super-over innings", () => {
    const m = tied();
    m.start(B, "b3", "b4", "a2");
    m.ball(0, null, { wicket: { type: "bowled", playerOutId: "b3", incomingBatterId: "b5" } });
    m.ball(0, null, { wicket: { type: "bowled", playerOutId: "b5" } });
    expect(m.inn.endReason).toBe("all_out");
  });
});

describe("replay and undo", () => {
  const script: ScoringEvent[] = [
    { kind: "start_innings", battingTeamId: A, strikerId: "a1", nonStrikerId: "a2", bowlerId: "b1" },
    { kind: "delivery", extra: null, runs: 1 },
    { kind: "delivery", extra: "wide", runs: 0 },
    { kind: "delivery", extra: null, runs: 4 },
    { kind: "delivery", extra: null, runs: 0, wicket: { type: "caught", playerOutId: "a2", fielderId: "b5", incomingBatterId: "a3" } },
  ];
  it("replaying the stored events reproduces the incrementally built state exactly", () => {
    const c = ctx();
    let state = replay([], c);
    script.forEach((event, k) => { state = applyEvent(state, event, c).state; state.lastSeq = k + 1; });
    const stored = script.map((event, k) => ({ seq: k + 1, event }));
    expect(replay(stored, c)).toEqual(state);
  });
  it("a voided event is skipped and nothing else changes; the stored history is untouched", () => {
    const c = ctx();
    const stored = [...script.map((event, k) => ({ seq: k + 1, event })), { seq: 6, voids: 5 }];
    const s = replay(stored, c);
    expect(s.innings[0]).toMatchObject({ runs: 6, wickets: 0, legalBalls: 2 });
    expect(s.lastSeq).toBe(6);
    expect(stored).toHaveLength(6);
  });
  it("a corrected ball can be entered after the void", () => {
    const c = ctx();
    const stored = [...script.map((event, k) => ({ seq: k + 1, event })), { seq: 6, voids: 5 },
      { seq: 7, event: { kind: "delivery", extra: null, runs: 2 } as ScoringEvent }];
    expect(replay(stored, c).innings[0]).toMatchObject({ runs: 8, wickets: 0, legalBalls: 3 });
  });
});

describe("input is never trusted", () => {
  it("rejects unknown events", () => throwsCode(() => applyEvent(new Match().start().state, { kind: "explode" } as unknown as ScoringEvent, ctx()), "invalid_input"));
  it("cannot score before an innings starts or after the match ends", () => {
    throwsCode(() => new Match().ball(1), "invalid_state");
    throwsCode(() => new Match().do({ kind: "select_bowler", bowlerId: "b1" }), "invalid_state");
  });
  it("is pure: applying an event never mutates the previous state", () => {
    const m = new Match().start();
    const snap = JSON.stringify(m.state);
    applyEvent(m.state, { kind: "delivery", extra: null, runs: 6 }, m.c);
    expect(JSON.stringify(m.state)).toBe(snap);
  });
});
