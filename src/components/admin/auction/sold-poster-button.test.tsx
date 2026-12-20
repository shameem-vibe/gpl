import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { SoldPosterData } from "@/domain/sold-poster";
import { SoldPosterButton } from "./sold-poster-button";

const data: SoldPosterData = {
  auctionName: "GPL Auction", playerId: "p1", playerName: "Rahim Uddin", photoUrl: null, village: "Gobindapur", roleLabel: "ব্যাটসম্যান", category: "A",
  basePrice: 3000, soldPrice: 9000, bidCount: 4, team: { id: "t1", name: "Red Hawks", shortName: "RHK", color: "#DC2626", logoUrl: null },
};

describe("SoldPosterButton", () => {
  it("is a download button that names the player for screen readers", () => {
    const html = renderToStaticMarkup(<SoldPosterButton data={data} followLines={[]} />);
    expect(html).toContain("<button");
    expect(html).toContain("Poster");
    expect(html).toContain("for Rahim Uddin");
  });
});
