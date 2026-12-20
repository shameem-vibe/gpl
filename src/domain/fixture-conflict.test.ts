import { describe, expect, it } from "vitest";
import { fixtureConflict, type FixtureLite } from "@/domain/match-rules";

const at = (hhmm: string) => `2026-12-20T${hhmm}:00.000Z`;
const lite = (o: Partial<FixtureLite> & { id: string }): FixtureLite => ({ teamAId: "a", teamBId: "b", startsAt: at("04:00"), status: "scheduled", tournamentId: "t1", stageType: "league", ...o });
const proposed = (o: Partial<{ teamAId: string; teamBId: string; startsAt: string; tournamentId: string; stageType: string }> = {}) =>
  ({ teamAId: "a", teamBId: "c", startsAt: at("04:30"), tournamentId: "t1", stageType: "league", ...o });

describe("fixtureConflict", () => {
  it("lets a team play another match the same day, even 30 minutes apart or at the very same time", () => {
    const existing = [lite({ id: "m1", teamAId: "a", teamBId: "b", startsAt: at("04:00") })];
    expect(fixtureConflict(proposed({ startsAt: at("04:30") }), existing, 1)).toBeNull();
    expect(fixtureConflict(proposed({ startsAt: at("04:00") }), existing, 1)).toBeNull();
    expect(fixtureConflict(proposed({ teamAId: "b", teamBId: "d", startsAt: at("05:00") }), existing, 1)).toBeNull();
  });
  it("still limits how often the same two teams meet in the league stage", () => {
    const existing = [lite({ id: "m1", teamAId: "a", teamBId: "b" })];
    expect(fixtureConflict(proposed({ teamAId: "b", teamBId: "a", startsAt: at("09:00") }), existing, 1)).toBe("These two teams already have a league match in this tournament.");
    expect(fixtureConflict(proposed({ teamAId: "a", teamBId: "b" }), existing, 2)).toBeNull();
    expect(fixtureConflict(proposed({ teamAId: "a", teamBId: "b" }), [...existing, lite({ id: "m2", teamAId: "b", teamBId: "a", startsAt: at("10:00") })], 2)).toBe("These two teams already meet 2 times in this tournament.");
  });
  it("ignores cancelled matches, other tournaments, knockout stages, and the match being edited", () => {
    const pairA = { teamAId: "a", teamBId: "b" };
    expect(fixtureConflict(proposed({ ...pairA }), [lite({ id: "m1", ...pairA, status: "cancelled" })], 1)).toBeNull();
    expect(fixtureConflict(proposed({ ...pairA }), [lite({ id: "m1", ...pairA, tournamentId: "t2" })], 1)).toBeNull();
    expect(fixtureConflict(proposed({ ...pairA, stageType: "knockout" }), [lite({ id: "m1", ...pairA })], 1)).toBeNull();
    expect(fixtureConflict(proposed({ ...pairA }), [lite({ id: "m1", ...pairA })], 1, "m1")).toBeNull();
    expect(fixtureConflict(proposed({ ...pairA }), [lite({ id: "m1", ...pairA })], null)).toBeNull();
  });
});
