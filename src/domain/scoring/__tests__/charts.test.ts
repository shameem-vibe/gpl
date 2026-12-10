import { describe, expect, it } from "vitest";
import { niceAxis, overSeries } from "@/domain/scoring/charts";

const over = (n: number, runs: number, wickets: number) => ({ over: n, bowlerId: "b", runs, wickets, maiden: runs === 0, labels: [] as string[] });
const cur = (n: number, runs: number, wickets: number, balls: number) => ({ over: n, bowlerId: "b", runs, bowlerRuns: runs, wickets, labels: Array.from({ length: balls }, () => "1") });

describe("overSeries", () => {
  it("accumulates runs and wickets over by over (1-based)", () => {
    const s = overSeries({ overs: [over(0, 8, 0), over(1, 12, 1), over(2, 0, 0)], currentOver: cur(3, 0, 0, 0), status: "in_progress" });
    expect(s.map((p) => p.over)).toEqual([1, 2, 3]);
    expect(s.map((p) => p.total)).toEqual([8, 20, 20]);
    expect(s.map((p) => p.totalWickets)).toEqual([0, 1, 1]);
  });
  it("adds the over in progress as a partial point, but not an empty one", () => {
    const withBalls = overSeries({ overs: [over(0, 8, 0)], currentOver: cur(1, 5, 1, 3), status: "in_progress" });
    expect(withBalls).toHaveLength(2);
    expect(withBalls[1]).toMatchObject({ over: 2, runs: 5, wickets: 1, total: 13, partial: true });
    expect(overSeries({ overs: [over(0, 8, 0)], currentOver: cur(1, 0, 0, 0), status: "in_progress" })).toHaveLength(1);
  });
  it("never counts a stored final partial over twice once the innings is over", () => {
    const s = overSeries({ overs: [over(0, 8, 0), over(1, 4, 2)], currentOver: cur(1, 4, 2, 3), status: "completed" });
    expect(s).toHaveLength(2);
    expect(s[1]!.total).toBe(12);
    expect(overSeries({ overs: [over(0, 8, 0), over(1, 4, 2)], currentOver: cur(1, 4, 2, 3), status: "in_progress" })).toHaveLength(2);
  });
  it("handles an innings with no balls", () => expect(overSeries({ overs: [], currentOver: cur(0, 0, 0, 0), status: "in_progress" })).toEqual([]));
});

describe("niceAxis", () => {
  it("rounds up to a tidy ceiling with ticks from zero", () => {
    expect(niceAxis(17).ticks[0]).toBe(0);
    expect(niceAxis(17).max).toBeGreaterThanOrEqual(17);
    expect(niceAxis(0).max).toBeGreaterThan(0);
    const a = niceAxis(143);
    expect(a.ticks.at(-1)).toBe(a.max);
    expect(a.ticks.length).toBeLessThanOrEqual(8);
  });
});
