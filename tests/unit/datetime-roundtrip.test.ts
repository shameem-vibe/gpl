import { describe, expect, it } from "vitest";
import { createAuctionSchema, updateAuctionSchema } from "@/lib/validation/auction";
import { createMatchSchema, startsAtSchema, updateMatchSchema } from "@/lib/validation/match";

/**
 * Regression: "Enter a valid date and time." on a valid date. The browser validates the form with these schemas and POSTs the
 * PARSED result; the server then validates that body again. A schema that cannot read its own output fails every time.
 */
describe("start time survives browser validation followed by server validation", () => {
  it.each(["2026-12-05T09:00", "2026-12-05T09:00:30", "2026-12-05T09:00:30.123", "2026-12-05T03:00:00.000Z", "2026-12-05T03:00:00Z", "2026-12-05T09:00:00+06:00", "2026-12-05T09:00:00.5+06:00"])("%s", (v) => {
    const once = startsAtSchema.parse(v);
    expect(startsAtSchema.parse(once)).toBe(once);
    expect(startsAtSchema.parse(startsAtSchema.parse(once))).toBe(once);
  });
  it("reads form values as Bangladesh time (UTC+6)", () => {
    expect(startsAtSchema.parse("2026-12-05T09:00")).toBe("2026-12-05T03:00:00.000Z");
    expect(startsAtSchema.parse("2026-12-05T00:30")).toBe("2026-12-04T18:30:00.000Z");
  });
  it.each(["", "2026-12-05", "09:00", "2026-13-05T09:00", "2026-12-32T09:00", "2026-12-05T25:00", "2026-12-05 09:00", "tomorrow", "2026-12-05T09:00:00.1234"])("still rejects %j", (v) => {
    expect(startsAtSchema.safeParse(v).success).toBe(false);
  });
  const match = { tournamentId: "cup", teamAId: "a", teamBId: "b", startsAt: "2026-12-05T09:00", venue: "Central Ground" };
  it("create match: the body the browser sends is accepted by the server", () => {
    const browser = createMatchSchema.parse(match);
    const sentOverTheWire = JSON.parse(JSON.stringify(browser));
    expect(createMatchSchema.safeParse(sentOverTheWire).success).toBe(true);
    expect(createMatchSchema.parse(sentOverTheWire).startsAt).toBe("2026-12-05T03:00:00.000Z");
  });
  it("edit match: same round trip", () => {
    const browser = updateMatchSchema.parse({ startsAt: "2026-12-05T09:00" });
    expect(updateMatchSchema.safeParse(JSON.parse(JSON.stringify(browser))).success).toBe(true);
  });
  it("create and edit auction: scheduledAt round trips too", () => {
    const body = createAuctionSchema.parse({ name: "GPL Auction", seasonId: "s1", scheduledAt: "2026-12-05T19:00" });
    expect(createAuctionSchema.safeParse(JSON.parse(JSON.stringify(body))).success).toBe(true);
    const upd = updateAuctionSchema.parse({ scheduledAt: "2026-12-05T19:00" });
    expect(updateAuctionSchema.safeParse(JSON.parse(JSON.stringify(upd))).success).toBe(true);
    expect(updateAuctionSchema.parse({ scheduledAt: null }).scheduledAt).toBeNull();
  });
});
