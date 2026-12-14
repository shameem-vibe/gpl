import { describe, expect, it } from "vitest";
import { containRect, darken, lighten, mix } from "./match-card";

describe("containRect (logo fitting)", () => {
  it("fits a wide logo inside the frame without stretching or cropping it", () => {
    const r = containRect(600, 300, 0, 0, 210, 160);
    expect(r.w).toBe(210);
    expect(r.h).toBe(105);
    expect(r.w / r.h).toBeCloseTo(2);
    expect(r.y).toBeCloseTo((160 - 105) / 2);
  });
  it("fits a tall logo by height and a square logo in the smaller side", () => {
    const tall = containRect(300, 600, 0, 0, 210, 160);
    expect(tall.h).toBe(160);
    expect(tall.w / tall.h).toBeCloseTo(0.5);
    const sq = containRect(400, 400, 0, 0, 210, 160);
    expect([sq.w, sq.h]).toEqual([160, 160]);
  });
  it("never exceeds the frame, can align right, and survives a zero-size image", () => {
    for (const [w, h] of [[1, 1], [5000, 10], [10, 5000], [210, 160]] as const) {
      const r = containRect(w, h, 100, 40, 210, 160);
      expect(r.w).toBeLessThanOrEqual(210.0001); expect(r.h).toBeLessThanOrEqual(160.0001);
      expect(r.x).toBeGreaterThanOrEqual(100); expect(r.y).toBeGreaterThanOrEqual(40);
    }
    const right = containRect(600, 300, 100, 0, 210, 160, "right");
    expect(right.x + right.w).toBeCloseTo(310);
    expect(containRect(0, 0, 1, 2, 3, 4)).toEqual({ x: 1, y: 2, w: 3, h: 4 });
  });
});

describe("colour helpers", () => {
  it("mixes, lightens and darkens #RRGGBB values", () => {
    expect(mix("#000000", "#FFFFFF", 0.5)).toBe("#808080");
    expect(lighten("#FF0000", 1)).toBe("#ffffff");
    expect(darken("#FF8800", 1)).toBe("#000000");
    expect(darken("#DC2626", 0.3)).toMatch(/^#[0-9a-f]{6}$/);
  });
  it("falls back to gold for a bad colour instead of producing garbage", () => {
    expect(lighten("not-a-colour", 0)).toBe("#d4a93c");
  });
});
