import { describe, expect, it } from "vitest";
import { buildSoldPoster, groupTaka, initials, posterFilename, premiumLine, premiumPercent, seededRandom } from "./sold-poster";

const player = { playerId: "p1", name: "Rahim Uddin", imageUrl: null, village: "Gobindapur", status: "sold", basePrice: 3000, soldPrice: 10000, soldToTeamId: "t1", bidCount: 7, priceCategoryName: "Gold" } as const;
const teams = [{ teamId: "t1", name: "Red Hawks", shortName: "RHK", primaryColor: "#DC2626", logoUrl: null }, { teamId: "t2", name: "Blue Lions", shortName: "BLU", primaryColor: "#2563EB", logoUrl: null }];

describe("buildSoldPoster", () => {
  it("builds the poster data for a sold player from the buying team", () => {
    const d = buildSoldPoster(player, teams, "GPL Auction 2026", "ব্যাটসম্যান")!;
    expect(d).toMatchObject({ playerName: "Rahim Uddin", soldPrice: 10000, basePrice: 3000, category: "Gold", bidCount: 7, roleLabel: "ব্যাটসম্যান", auctionName: "GPL Auction 2026" });
    expect(d.team).toEqual({ id: "t1", name: "Red Hawks", shortName: "RHK", color: "#DC2626", logoUrl: null });
  });
  it("returns null unless the player is really sold to a team of this auction", () => {
    expect(buildSoldPoster({ ...player, status: "unsold" } as never, teams, "A", "x")).toBeNull();
    expect(buildSoldPoster({ ...player, soldPrice: null } as never, teams, "A", "x")).toBeNull();
    expect(buildSoldPoster({ ...player, soldToTeamId: null } as never, teams, "A", "x")).toBeNull();
    expect(buildSoldPoster({ ...player, soldToTeamId: "gone" } as never, teams, "A", "x")).toBeNull();
  });
});

describe("price text", () => {
  it("groups taka the Bangladeshi way", () => {
    expect([groupTaka(950), groupTaka(10000), groupTaka(120000), groupTaka(1250000)]).toEqual(["950", "10,000", "1,20,000", "12,50,000"]);
  });
  it("computes the premium over the base price", () => {
    expect(premiumPercent(3000, 10000)).toBe(233);
    expect(premiumPercent(3000, 3000)).toBe(0);
    expect(premiumPercent(0, 3000)).toBeNull();
    expect(premiumLine({ basePrice: 3000, soldPrice: 10000 })).toBe("বেস প্রাইস ৳3,000 থেকে +233%");
    expect(premiumLine({ basePrice: 3000, soldPrice: 3000 })).toContain("-এই বিক্রি");
    expect(premiumLine({ basePrice: 0, soldPrice: 3000 })).toBe("");
  });
});

describe("helpers", () => {
  it("makes initials, safe file names and repeatable randomness", () => {
    expect(initials("Rahim Uddin Khan")).toBe("RU");
    expect(initials("মোঃ করিম")).toBe("মক");
    expect(initials("  ")).toBe("?");
    expect(posterFilename({ playerName: "Rahim Uddin", team: { name: "Red Hawks" } as never })).toBe("GPL-sold-rahim-uddin-to-red-hawks.png");
    expect(posterFilename({ playerName: "মোঃ করিম", team: { name: "লাল বাঘ" } as never })).toBe("GPL-sold-player-to-team.png");
    const a = seededRandom("p1"), b = seededRandom("p1"), c = seededRandom("p2");
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
    expect(a()).not.toBe(c());
  });
});
