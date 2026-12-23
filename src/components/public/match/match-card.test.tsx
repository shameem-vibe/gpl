import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MatchCard } from "./match-card";
import { MatchHero } from "./match-hero";
import { TeamBadge } from "./team-badge";
import type { MatchWithTeams } from "@/lib/repositories/public-matches";

const team = (id: string, name: string, shortName: string, color: string, logoUrl: string | null) => ({ id, name, shortName, primaryColor: color, logoUrl }) as never;
const A = team("a", "Red Hawks", "RHK", "#DC2626", "https://res.cloudinary.com/gpl/hawks.png");
const B = team("b", "Blue Lions", "BLU", "#2563EB", null);
const innings = (teamId: string, runs: number, wickets: number, legalBalls: number) => ({ teamId, runs, wickets, legalBalls, isSuperOver: false });
const item = (over: Record<string, unknown> = {}): MatchWithTeams => ({
  match: { id: "m1", title: "Match 3", stage: "Group A", status: "completed", teamAId: "a", teamBId: "b", teamNames: { a: "Red Hawks", b: "Blue Lions" }, startsAt: "2026-12-20T09:00:00.000Z", venue: "Main Ground", formatLabel: "T20", statusReason: "",
    live: { innings: [innings("a", 174, 5, 120), innings("b", 120, 9, 120)], provisionalResult: null }, result: { text: "Red Hawks won by 54 runs", winnerTeamId: "a" }, ...over },
  teamA: A, teamB: B,
}) as unknown as MatchWithTeams;

describe("MatchCard", () => {
  it("shows both teams with their logos (or short name when there is none), scores and the result", () => {
    const html = renderToStaticMarkup(<MatchCard item={item()} />);
    expect(html).toContain("Red Hawks");
    expect(html).toContain("Blue Lions");
    expect(html).toContain("https://res.cloudinary.com/gpl/hawks.png");
    expect(html).toContain("object-contain");
    expect(html).toContain(">BLU<");
    expect(html).toContain("174/5");
    expect(html).toContain("120/9");
    expect(html).toContain("Red Hawks won by 54 runs");
    expect(html).toContain("(winner)");
    expect(html).toContain('href="/matches/m1"');
  });
  it("uses each team's colour for its panel", () => {
    const html = renderToStaticMarkup(<MatchCard item={item()} />);
    expect(html).toContain("#DC2626");
    expect(html).toContain("#2563EB");
  });
  it("shows an upcoming match with its time and venue and no scores", () => {
    const html = renderToStaticMarkup(<MatchCard item={item({ status: "scheduled", result: null, live: null })} />);
    expect(html).toContain("Upcoming");
    expect(html).toContain("Main Ground");
    expect(html).not.toContain("(winner)");
    expect(html).not.toContain("tabular-nums"); // the score element is absent
  });
  it("marks a live match and shows the live score", () => {
    const html = renderToStaticMarkup(<MatchCard item={item({ status: "live", result: null, live: { innings: [innings("a", 88, 2, 50)], provisionalResult: null } })} />);
    expect(html).toContain("Live");
    expect(html).toContain("88/2");
    expect(html).toContain("Yet to bat");
  });
  it("rejects an unsafe logo link and falls back to the short name", () => {
    const bad = { ...item(), teamA: team("a", "Red Hawks", "RHK", "#DC2626", "javascript:alert(1)") } as MatchWithTeams;
    const html = renderToStaticMarkup(<MatchCard item={bad} />);
    expect(html).not.toContain("javascript:");
    expect(html).toContain(">RHK<");
  });
});

describe("TeamBadge and MatchHero", () => {
  it("falls back to initials and never uses a colour that is not a hex value", () => {
    const html = renderToStaticMarkup(<TeamBadge name="Gobindapur Kings" shortName="" color="red;background:url(x)" />);
    expect(html).toContain(">GOB<");
    expect(html).not.toContain("url(");
  });
  it("renders one h1 with both teams", () => {
    const html = renderToStaticMarkup(<MatchHero a={{ id: "a", name: "Red Hawks", team: A }} b={{ id: "b", name: "Blue Lions", team: B }} />);
    expect(html.match(/<h1/g)).toHaveLength(1);
    expect(html).toContain("Red Hawks");
    expect(html).toContain("Blue Lions");
    expect(html).toContain("hawks.png");
  });
});
