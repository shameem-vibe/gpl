import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MatchCharts } from "./match-charts";
import type { InningsState } from "@/domain/scoring/types";

const over = (n: number, runs: number, wickets: number) => ({ over: n, bowlerId: "b", runs, wickets, maiden: false, labels: ["1"] });
const innings = (number: number, team: string, overs: ReturnType<typeof over>[], target: number | null = null) =>
  ({ number, isSuperOver: false, battingTeamId: team, status: "completed", target, overs, currentOver: { over: overs.length, bowlerId: null, runs: 0, bowlerRuns: 0, wickets: 0, labels: [] } }) as unknown as InningsState;
const names = (id: string) => (id === "a" ? "Red Hawks" : "Blue Lions");
const render = (i: InningsState[], colors = { a: "#DC2626", b: "#2563EB" }) => renderToStaticMarkup(createElement(MatchCharts, { innings: i, teamName: names, teamColors: colors }));

describe("MatchCharts", () => {
  it("shows an empty state before the first over", () => expect(render([innings(1, "a", [])])).toContain("Charts appear once the first over is bowled"));
  it("draws both charts in the team colours with wicket markers and a target line", () => {
    const html = render([innings(1, "a", [over(0, 8, 0), over(1, 14, 2), over(2, 6, 0)]), innings(2, "b", [over(0, 5, 1), over(1, 9, 0)], 29)]);
    expect(html).toContain("Runs and wickets per over");
    expect(html).toContain("Run progression");
    expect(html).toContain("#DC2626");
    expect(html).toContain("#2563EB");
    expect(html).toContain("Target 29");
    expect(html).toContain("2 wickets in over 2");
    expect(html).toContain("Red Hawks (innings 1)");
  });
  it("includes a text alternative table and ignores a malicious colour", () => {
    const html = render([innings(1, "a", [over(0, 8, 0)])], { a: "red;fill:url(javascript:1)", b: "#2563EB" });
    expect(html).toContain("<table>");
    expect(html).not.toContain("javascript");
  });
});
