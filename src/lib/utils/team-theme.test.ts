import { describe, expect, it } from "vitest";
import { DEFAULT_TEAM_COLOR, readableTextOn, safeTeamColor, teamTheme } from "./team-theme";

describe("team theme colours", () => {
  it("accepts valid hex and falls back to gold for anything else", () => {
    expect(safeTeamColor("#e11d48")).toBe("#E11D48");
    for (const bad of ["red", "#fff", "url(x)", "#12345g", "", null, undefined, "#123456;background:red"]) expect(safeTeamColor(bad)).toBe(DEFAULT_TEAM_COLOR);
  });
  it("picks readable text: white on dark colours, near-black on light colours", () => {
    expect(readableTextOn("#7F1D1D")).toBe("#FFFFFF");
    expect(readableTextOn("#1E3A8A")).toBe("#FFFFFF");
    expect(readableTextOn("#FACC15")).toBe("#07130E");
    expect(readableTextOn("#FFFFFF")).toBe("#07130E");
    expect(readableTextOn("#000000")).toBe("#FFFFFF");
  });
  it("builds a filled surface with the team colour as the background", () => {
    const t = teamTheme("#DC2626");
    expect(t.surface.backgroundColor).toBe("#DC2626");
    expect(t.surface.color).toBe(t.fg);
  });
});
