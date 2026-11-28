import { describe, expect, it } from "vitest";
import { slugify, seasonPlayerId, seasonTeamId } from "./ids";
import { canTransition, isSeasonStructureLocked, registrationState, todayInDhaka, validateSeasonDates } from "./season-rules";
import { checkTournamentStatusChange, normalizeFormatConfig, validateFormatConfig } from "./tournament-rules";
import { MAX_SQUAD_SIZE, planAdd, planRemove, planTransfer, type PlayerState, type TeamState } from "./squad-rules";

const team = (o: Partial<TeamState> = {}): TeamState => ({ id: "t1", status: "registered", squadSize: 0, captainPlayerId: null, viceCaptainPlayerId: null, ...o });
const player = (o: Partial<PlayerState> = {}): PlayerState => ({ registrationStatus: "approved", participationStatus: "active", teamId: null, jerseyNumber: null, ...o });

describe("ids", () => {
  it("slugifies and falls back for non-latin names", () => {
    expect(slugify("GPL Season 1", "x")).toBe("gpl-season-1");
    expect(slugify("  Ünïcode & Co.  ", "x")).toBe("unicode-co");
    expect(slugify("গোবিন্দপুর", "player")).toBe("player");
  });
  it("builds deterministic participation ids", () => {
    expect(seasonTeamId("s1", "t1")).toBe("s1_t1");
    expect(seasonPlayerId("s1", "p1")).toBe("s1_p1");
  });
});

describe("season rules", () => {
  it("is forward-only", () => {
    expect(canTransition("upcoming", "active")).toBe(true);
    expect(canTransition("active", "completed")).toBe(true);
    expect(canTransition("completed", "archived")).toBe(true);
    expect(canTransition("completed", "active")).toBe(false);
    expect(canTransition("archived", "upcoming")).toBe(false);
    expect(canTransition("upcoming", "completed")).toBe(false);
  });
  it("locks structure once completed", () => {
    expect(isSeasonStructureLocked("active")).toBe(false);
    expect(isSeasonStructureLocked("completed")).toBe(true);
    expect(isSeasonStructureLocked("archived")).toBe(true);
  });
  it("validates date order", () => {
    const ok = { startDate: "2026-12-01", endDate: "2026-12-31", registrationStartDate: "2026-11-01", registrationEndDate: "2026-11-30" };
    expect(validateSeasonDates(ok)).toBeNull();
    expect(validateSeasonDates({ ...ok, endDate: "2026-11-01" })).toMatch(/end before/);
    expect(validateSeasonDates({ ...ok, registrationEndDate: "2026-10-01" })).toMatch(/close before/);
    expect(validateSeasonDates({ ...ok, registrationEndDate: "2027-01-01" })).toMatch(/on or before/);
  });
  it("derives registration state", () => {
    const s = { registrationStartDate: "2026-11-01", registrationEndDate: "2026-11-30", status: "upcoming" as const };
    expect(registrationState(s, "2026-10-31")).toBe("not_started");
    expect(registrationState(s, "2026-11-15")).toBe("open");
    expect(registrationState(s, "2026-12-01")).toBe("closed");
    expect(registrationState({ ...s, status: "completed" }, "2026-11-15")).toBe("closed");
  });
  it("uses the Dhaka calendar date", () => {
    expect(todayInDhaka(new Date("2026-11-30T20:00:00Z"))).toBe("2026-12-01");
  });
});

describe("tournament rules", () => {
  it("needs two to the allowed number of teams to go ahead", () => {
    expect(checkTournamentStatusChange("draft", "upcoming", 1, 4)).toBe("too_few_teams");
    expect(checkTournamentStatusChange("draft", "upcoming", 5, 4)).toBe("too_many_teams");
    expect(checkTournamentStatusChange("draft", "upcoming", 4, 4)).toBeNull();
    expect(checkTournamentStatusChange("draft", "completed", 4, 4)).toBe("invalid_transition");
    expect(checkTournamentStatusChange("completed", "ongoing", 4, 4)).toBe("invalid_transition");
  });
  it("normalizes format config to the chosen format", () => {
    expect(normalizeFormatConfig("round_robin", { groups: 4, legs: 2 })).toMatchObject({ groups: null, legs: 2 });
    expect(normalizeFormatConfig("knockout", { thirdPlacePlayoff: true, legs: 2 })).toMatchObject({ thirdPlacePlayoff: true, legs: 1 });
  });
  it("validates group + knockout settings against the team count", () => {
    const c = (groups: number | null, adv: number | null) => normalizeFormatConfig("group_knockout", { groups, advancePerGroup: adv });
    expect(validateFormatConfig("group_knockout", c(null, null), 8)).toMatch(/groups/);
    expect(validateFormatConfig("group_knockout", c(2, 2), 8)).toBeNull();
    expect(validateFormatConfig("group_knockout", c(5, 1), 8)).toMatch(/at least two teams/);
    expect(validateFormatConfig("group_knockout", c(2, 5), 8)).toMatch(/advance/);
    expect(validateFormatConfig("custom", normalizeFormatConfig("custom", { customNotes: "short" }), 4)).toMatch(/custom/i);
    expect(validateFormatConfig("round_robin", normalizeFormatConfig("round_robin", {}), 1)).toMatch(/between/);
  });
});

describe("squad rules", () => {
  it("adds only eligible, unassigned players to registered teams", () => {
    const base = { seasonStatus: "active" as const, playerId: "p1", takenJerseys: [] };
    expect(planAdd({ ...base, player: player(), team: team() }).ok).toBe(true);
    expect(planAdd({ ...base, player: player({ registrationStatus: "pending" }), team: team() })).toEqual({ ok: false, violation: "player_not_eligible" });
    expect(planAdd({ ...base, player: player({ participationStatus: "withdrawn" }), team: team() })).toEqual({ ok: false, violation: "player_not_eligible" });
    expect(planAdd({ ...base, player: player({ teamId: "t2" }), team: team() })).toEqual({ ok: false, violation: "already_in_team" });
    expect(planAdd({ ...base, player: player(), team: team({ status: "withdrawn" }) })).toEqual({ ok: false, violation: "team_not_registered" });
    expect(planAdd({ ...base, player: player(), team: null })).toEqual({ ok: false, violation: "team_not_registered" });
    expect(planAdd({ ...base, player: player(), team: team({ squadSize: MAX_SQUAD_SIZE }) })).toEqual({ ok: false, violation: "team_full" });
    expect(planAdd({ ...base, seasonStatus: "completed", player: player(), team: team() })).toEqual({ ok: false, violation: "season_locked" });
  });
  it("checks jersey uniqueness, using the player's season jersey when none is given", () => {
    const base = { seasonStatus: "active" as const, playerId: "p1", team: team(), takenJerseys: [7] };
    expect(planAdd({ ...base, player: player(), jerseyNumber: 7 })).toEqual({ ok: false, violation: "jersey_taken" });
    expect(planAdd({ ...base, player: player({ jerseyNumber: 7 }) })).toEqual({ ok: false, violation: "jersey_taken" });
    expect(planAdd({ ...base, player: player({ jerseyNumber: 7 }), jerseyNumber: null }).ok).toBe(true);
  });
  it("removal clears captain and vice-captain slots", () => {
    const r = planRemove({ seasonStatus: "active", playerId: "p1", player: player({ teamId: "t1" }), team: team({ captainPlayerId: "p1", squadSize: 3 }) });
    expect(r.ok && r.plan.teamDeltas[0]).toMatchObject({ squadSizeDelta: -1, clearCaptain: true, clearVice: false });
    expect(planRemove({ seasonStatus: "active", playerId: "p1", player: player(), team: team() })).toEqual({ ok: false, violation: "not_in_team" });
  });
  it("transfers need a different registered team and an open window", () => {
    const base = { seasonStatus: "active" as const, playerId: "p1", player: player({ teamId: "t1" }), from: team({ squadSize: 1 }), to: team({ id: "t2" }), takenJerseysInTarget: [], transferWindowOpen: true };
    const ok = planTransfer(base);
    expect(ok.ok && ok.plan.teamDeltas.map((d) => d.squadSizeDelta)).toEqual([-1, 1]);
    expect(planTransfer({ ...base, to: team({ id: "t1" }) })).toEqual({ ok: false, violation: "same_team" });
    expect(planTransfer({ ...base, transferWindowOpen: false })).toEqual({ ok: false, violation: "transfer_window_closed" });
    expect(planTransfer({ ...base, to: team({ id: "t2", squadSize: MAX_SQUAD_SIZE }) })).toEqual({ ok: false, violation: "team_full" });
  });
});
