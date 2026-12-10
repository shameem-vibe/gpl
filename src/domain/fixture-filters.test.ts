import { describe, expect, it } from "vitest";
import { dhakaDay, hasFilter, isIsoDate, matchesFilter, parseFixtureFilter } from "./fixture-filters";

const m = (o: Partial<{ tournamentId: string; teamAId: string; teamBId: string; venue: string; startsAt: string }> = {}) =>
  ({ tournamentId: "t1", teamAId: "a", teamBId: "b", venue: "Main Ground", startsAt: "2026-12-05T09:00:00.000Z", ...o });
const known = { teamIds: new Set(["a", "b"]), venues: new Set(["Main Ground"]), tournamentIds: new Set(["t1"]) };

describe("fixture filters", () => {
  it("uses the Bangladesh calendar day, not the UTC day", () => {
    expect(dhakaDay("2026-12-05T20:30:00.000Z")).toBe("2026-12-06");
    expect(matchesFilter(m({ startsAt: "2026-12-05T20:30:00.000Z" }), { from: "2026-12-06", to: "2026-12-06" })).toBe(true);
    expect(matchesFilter(m({ startsAt: "2026-12-05T20:30:00.000Z" }), { to: "2026-12-05" })).toBe(false);
  });
  it("filters by team (either side), venue and tournament", () => {
    expect(matchesFilter(m(), { teamId: "b" })).toBe(true);
    expect(matchesFilter(m(), { teamId: "z" })).toBe(false);
    expect(matchesFilter(m(), { venue: "Other" })).toBe(false);
    expect(matchesFilter(m(), { tournamentId: "t2" })).toBe(false);
    expect(matchesFilter(m(), {})).toBe(true);
  });
  it("drops unknown or malformed query values and swaps a reversed date range", () => {
    expect(parseFixtureFilter({ team: "nope", venue: "x", tournament: "?", from: "05/12/2026", to: "x" }, known)).toEqual({});
    expect(parseFixtureFilter({ team: "a", from: "2026-12-10", to: "2026-12-01" }, known)).toEqual({ teamId: "a", from: "2026-12-01", to: "2026-12-10" });
    expect(isIsoDate("2026-13-45")).toBe(false);
    expect(hasFilter({})).toBe(false);
    expect(hasFilter({ venue: "x" })).toBe(true);
  });
});
