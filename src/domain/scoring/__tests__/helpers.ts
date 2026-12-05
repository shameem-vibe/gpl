import { applyEvent, emptyScoreState, type ScoreState, type ScoringContext, type ScoringEvent, type ScoringRules } from "@/domain/scoring";

export const A = "team-a", B = "team-b";
export const xi = (p: string, n = 11) => Array.from({ length: n }, (_, i) => `${p}${i + 1}`);
export const rules = (over: Partial<ScoringRules> = {}): ScoringRules => ({
  oversPerInnings: 5, playersPerSide: 11, maxOversPerBowler: null, wideRuns: 1, noBallRuns: 1,
  freeHitOnNoBall: true, superOver: false, minOversForResult: null, ...over,
});
export const ctx = (over: Partial<ScoringRules> = {}, size = 11): ScoringContext => ({
  rules: rules({ playersPerSide: size, ...over }), teamAId: A, teamBId: B, battingFirstTeamId: A,
  squads: { [A]: { xi: xi("a", size), reserves: ["a-res"] }, [B]: { xi: xi("b", size), reserves: ["b-res"] } },
});

/** Small driver: keeps the state and lets tests chain events. */
export class Match {
  state: ScoreState = emptyScoreState();
  constructor(public c: ScoringContext = ctx()) {}
  do(e: ScoringEvent) { this.state = applyEvent(this.state, e, this.c).state; return this; }
  outcome(e: ScoringEvent) { const r = applyEvent(this.state, e, this.c); this.state = r.state; return r.outcome; }
  start(batting = A, s = "a1", n = "a2", b = "b1") { return this.do({ kind: "start_innings", battingTeamId: batting, strikerId: s, nonStrikerId: n, bowlerId: b }); }
  ball(runs = 0, extra: "wide" | "no_ball" | "bye" | "leg_bye" | null = null, more: Record<string, unknown> = {}) {
    return this.do({ kind: "delivery", extra, runs, ...more } as ScoringEvent);
  }
  balls(n: number, runs = 0) { for (let k = 0; k < n; k++) this.ball(runs); return this; }
  /** Plays `n` complete overs of `runs` per ball, rotating bowlers from the bowling team's XI. */
  overs(n: number, runs = 0, bowlingPrefix = "b") {
    for (let k = 0; k < n; k++) {
      const next = `${bowlingPrefix}${(k % 5) + 1}`;
      if (this.inn.bowlerId === null) this.bowler(next);
      this.balls(6, runs);
    }
    return this;
  }
  bowler(id: string) { return this.do({ kind: "select_bowler", bowlerId: id }); }
  get inn() { return this.state.innings[this.state.innings.length - 1]!; }
}
