import { describe, expect, it } from "vitest";
import {
  captainsSchema, createPlayerSchema, createSeasonSchema, createTeamSchema, createTournamentSchema, squadChangeSchema,
  updatePlayerSchema, updateSeasonSchema,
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
  });

  it("image links are optional everywhere: empty or missing means none, and bad links are refused", () => {
    expect(createSeasonSchema.parse(seasonInput)).toMatchObject({ logoUrl: null, bannerUrl: null });
    expect(createSeasonSchema.parse({ ...seasonInput, logoUrl: "", bannerUrl: "  " })).toMatchObject({ logoUrl: null, bannerUrl: null });
    expect(createSeasonSchema.parse({ ...seasonInput, logoUrl: "https://example.com/l.png" }).logoUrl).toBe("https://example.com/l.png");
    expect(createTeamSchema.parse(teamInput).logoUrl).toBeNull();
    expect(createPlayerSchema.parse(playerInput).profileImageUrl).toBeNull();
    expect(createPlayerSchema.parse({ ...playerInput, profileImageUrl: "https://i.imgur.com/p.jpg" }).profileImageUrl).toBe("https://i.imgur.com/p.jpg");
    expect(createTournamentSchema.parse({ seasonId: "s1", name: "Cup", format: "round_robin", numberOfTeams: 4, oversPerInnings: 10 }).logoUrl).toBeNull();
    for (const bad of ["javascript:alert(1)", "http://example.com/a.png", "data:image/png;base64,AAAA", "https://127.0.0.1/a.png", "https://user:pw@example.com/a.png", "not a url"]) {
      expect(createTeamSchema.safeParse({ ...teamInput, logoUrl: bad }).success, bad).toBe(false);
      expect(createPlayerSchema.safeParse({ ...playerInput, profileImageUrl: bad }).success, bad).toBe(false);
      expect(updateSeasonSchema.safeParse({ bannerUrl: bad }).success, bad).toBe(false);
    }
  });
  it("an update can set, change or clear an image link", () => {
    expect(updateSeasonSchema.parse({ logoUrl: "https://example.com/l.png" })).toEqual({ logoUrl: "https://example.com/l.png" });
    expect(updateSeasonSchema.parse({ logoUrl: "" })).toEqual({ logoUrl: null });
    expect(updatePlayerSchema.parse({ profileImageUrl: "" })).toEqual({ profileImageUrl: null });
    expect(updatePlayerSchema.safeParse({ profileImagePath: "x" }).success).toBe(false); // no storage paths any more
  });
});
