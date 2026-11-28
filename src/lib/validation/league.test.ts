import { describe, expect, it } from "vitest";
import {
  captainsSchema, createPlayerSchema, createSeasonSchema, createTeamSchema, createTournamentSchema, squadChangeSchema,
  updatePlayerSchema, updateSeasonSchema, uploadTargetSchema,
} from "./league";
import { playerInput as serviceInput, seasonInput, teamInput } from "../../../tests/helpers/league-env";

/** Raw form input: an empty email is "", which the schema turns into null. */
const playerInput = { ...serviceInput, email: "" };

describe("league validation", () => {
  it("rejects impossible season dates and unknown fields (no mass assignment)", () => {
    expect(createSeasonSchema.safeParse(seasonInput).success).toBe(true);
    expect(createSeasonSchema.safeParse({ ...seasonInput, endDate: "2026-02-30" }).success).toBe(false);
    expect(createSeasonSchema.safeParse({ ...seasonInput, endDate: "2026-11-01" }).success).toBe(false);
    expect(createSeasonSchema.safeParse({ ...seasonInput, isCurrent: true }).success).toBe(false);
    expect(createSeasonSchema.safeParse({ ...seasonInput, status: "archived" }).success).toBe(false);
    expect(updateSeasonSchema.safeParse({ status: "active" }).success).toBe(false);
    expect(updateSeasonSchema.safeParse({ logoUrl: "https://evil" }).success).toBe(false);
  });
  it("normalizes team input and rejects bad colours", () => {
    const t = createTeamSchema.parse({ ...teamInput, shortName: "rh", primaryColor: "#e5484d" });
    expect(t.shortName).toBe("RH");
    expect(t.primaryColor).toBe("#E5484D");
    expect(createTeamSchema.safeParse({ ...teamInput, primaryColor: "red" }).success).toBe(false);
    expect(createTeamSchema.safeParse({ ...teamInput, shortName: "TOOLONG" }).success).toBe(false);
    expect(createTeamSchema.safeParse({ ...teamInput, captainPlayerId: "p1" }).success).toBe(false);
  });
  it("normalizes Bangladeshi phone numbers and rejects others", () => {
    for (const raw of ["01712345678", "+8801712345678", "880 1712-345678".replace("880 ", "+880")]) {
      expect(createPlayerSchema.parse({ ...playerInput, phoneNumber: raw }).phoneNumber).toBe("01712345678");
    }
    for (const bad of ["12345", "01012345678", "+9112345678901"]) expect(createPlayerSchema.safeParse({ ...playerInput, phoneNumber: bad }).success).toBe(false);
  });
  it("treats an empty email as none and validates real ones", () => {
    expect(createPlayerSchema.parse({ ...playerInput, email: "" }).email).toBeNull();
    expect(createPlayerSchema.parse({ ...playerInput, email: "A@B.co" }).email).toBe("a@b.co");
    expect(createPlayerSchema.safeParse({ ...playerInput, email: "nope" }).success).toBe(false);
  });
  it("rejects implausible birth dates and players cannot set their own season data", () => {
    expect(createPlayerSchema.safeParse({ ...playerInput, dateOfBirth: "2025-01-01" }).success).toBe(false);
    expect(createPlayerSchema.safeParse({ ...playerInput, dateOfBirth: "1900-01-01" }).success).toBe(false);
    expect(createPlayerSchema.safeParse({ ...playerInput, teamId: "t1" }).success).toBe(false);
    expect(updatePlayerSchema.safeParse({ status: "retired" }).success).toBe(true);
    expect(updatePlayerSchema.safeParse({ profileImageUrl: "https://x" }).success).toBe(false);
  });
  it("validates tournament format settings across fields", () => {
    const base = { seasonId: "s1", name: "Cup", format: "round_robin", numberOfTeams: 4, oversPerInnings: 10 };
    expect(createTournamentSchema.safeParse(base).success).toBe(true);
    expect(createTournamentSchema.safeParse({ ...base, format: "group_knockout" }).success).toBe(false);
    expect(createTournamentSchema.safeParse({ ...base, maxOversPerBowler: 11 }).success).toBe(false);
    expect(createTournamentSchema.safeParse({ ...base, numberOfTeams: 1 }).success).toBe(false);
    expect(createTournamentSchema.safeParse({ ...base, status: "ongoing" }).success).toBe(false);
  });
  it("accepts only well-formed squad actions and ids", () => {
    expect(squadChangeSchema.safeParse({ action: "add", teamId: "t1", playerId: "p1" }).success).toBe(true);
    expect(squadChangeSchema.safeParse({ action: "add", playerId: "p1" }).success).toBe(false);
    expect(squadChangeSchema.safeParse({ action: "transfer", playerId: "p1", toTeamId: "../x" }).success).toBe(false);
    expect(squadChangeSchema.safeParse({ action: "delete", playerId: "p1" }).success).toBe(false);
    expect(captainsSchema.safeParse({ captainPlayerId: null, viceCaptainPlayerId: "p2" }).success).toBe(true);
    expect(uploadTargetSchema.safeParse({ kind: "team-logo", entityId: "t1" }).success).toBe(true);
    expect(uploadTargetSchema.safeParse({ kind: "../../etc", entityId: "t1" }).success).toBe(false);
  });
});
