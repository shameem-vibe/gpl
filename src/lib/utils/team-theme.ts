import type { CSSProperties } from "react";

/**
 * Team theme colours. The admin picks `primaryColor` for each team; every public surface that shows the team uses these
 * helpers so the colour is applied the same way everywhere and the text on top of it is always readable.
 */
export const DEFAULT_TEAM_COLOR = "#D4A93C";
const HEX = /^#[0-9a-f]{6}$/i;

/** Returns a safe `#RRGGBB` value. Anything else (missing, malformed, a CSS injection attempt) falls back to gold. */
export function safeTeamColor(color: string | null | undefined): string {
  const c = (color ?? "").trim();
  return HEX.test(c) ? c.toUpperCase() : DEFAULT_TEAM_COLOR;
}

function channel(v: number): number {
  const s = v / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

/** WCAG relative luminance, 0 (black) to 1 (white). */
export function luminance(hex: string): number {
  const h = safeTeamColor(hex).slice(1);
  const [r, g, b] = [0, 2, 4].map((i) => channel(parseInt(h.slice(i, i + 2), 16))) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

const DARK_TEXT = "#07130E";
const LIGHT_TEXT = "#FFFFFF";

/** The text colour (near-black or white) with the better contrast on `hex`. */
export function readableTextOn(hex: string): string {
  const L = luminance(hex);
  const withLight = 1.05 / (L + 0.05);
  const withDark = (L + 0.05) / (luminance(DARK_TEXT) + 0.05);
  return withLight >= withDark ? LIGHT_TEXT : DARK_TEXT;
}

export interface TeamTheme {
  /** The team colour itself (validated). */
  bg: string;
  /** Readable text colour on `bg`. */
  fg: string;
  /** Style for a block filled with the team colour. */
  surface: CSSProperties;
  /** Style for a subtle tint of the team colour on a dark page (left accent + faint wash). */
  tint: CSSProperties;
}

export function teamTheme(color: string | null | undefined): TeamTheme {
  const bg = safeTeamColor(color);
  const fg = readableTextOn(bg);
  return {
    bg, fg,
    surface: { backgroundColor: bg, color: fg, borderColor: bg },
    tint: { backgroundColor: `${bg}26`, borderLeft: `4px solid ${bg}` },
  };
}
