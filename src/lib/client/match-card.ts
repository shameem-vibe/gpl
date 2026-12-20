import { oversOf, resultLineBn, toBn, type MatchSummary } from "@/domain/match-report";
import { readableTextOn, safeTeamColor } from "@/lib/utils/team-theme";

/**
 * Draws the post-match summary image (1080 x 1350, portrait). Pure canvas drawing with no DOM access, so it runs in the
 * browser (where Bengali text is shaped correctly by the system) and can be previewed in tests. Every panel is a small
 * "3D card": a soft ground shadow, a thick darker edge, a lit gradient face, a glossy sheen and a bevelled rim.
 * All sizes are fixed numbers: change the look here and nowhere else.
 */
export const CARD_W = 1080;
export const CARD_H = 1350;

export interface CardFonts { text: string; display: string }
export interface CardAssets { logo: CanvasImageSource | null; fonts: CardFonts; followLines: string[] }
type Ctx = CanvasRenderingContext2D;

const GOLD = "#D4A93C", GOLD_LIGHT = "#F0D184", INK = "#04170F", CHALK = "#F4F5EF", MUTE = "#9DB1A5";
const EMOJI_FONT = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
const PAD = 56;

// ------------------------------------------------------------------ colour + shape helpers

const hex = (c: string) => { const h = safeTeamColor(c).slice(1); return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number]; };
/** Blends `a` towards `b` by `t` (0..1). Both are #RRGGBB. */
export function mix(a: string, b: string, t: number): string {
  const x = hex(a), y = hex(b);
  return `#${x.map((v, i) => Math.round(v + (y[i]! - v) * t).toString(16).padStart(2, "0")).join("")}`;
}
export const lighten = (c: string, t: number) => mix(c, "#FFFFFF", t);
export const darken = (c: string, t: number) => mix(c, "#000000", t);

/**
 * Where an image of `srcW x srcH` is drawn so that it fits inside the box completely, keeping its proportions (nothing is
 * stretched or cropped), centred in the box.
 */
export function containRect(srcW: number, srcH: number, x: number, y: number, w: number, h: number, align: "center" | "right" = "center") {
  if (srcW <= 0 || srcH <= 0) return { x, y, w, h };
  const k = Math.min(w / srcW, h / srcH), dw = srcW * k, dh = srcH * k;
  return { x: align === "right" ? x + w - dw : x + (w - dw) / 2, y: y + (h - dh) / 2, w: dw, h: dh };
}
const natural = (src: CanvasImageSource): [number, number] => {
  const s = src as { naturalWidth?: number; naturalHeight?: number; width?: number; height?: number };
  return [s.naturalWidth || s.width || 0, s.naturalHeight || s.height || 0];
};

function rr(c: Ctx, x: number, y: number, w: number, h: number, r: number) {
  const k = Math.min(r, w / 2, h / 2);
  c.beginPath();
  c.moveTo(x + k, y); c.arcTo(x + w, y, x + w, y + h, k); c.arcTo(x + w, y + h, x, y + h, k); c.arcTo(x, y + h, x, y, k); c.arcTo(x, y, x + w, y, k); c.closePath();
}

interface Card3D { top: string; bottom: string; edge: string; depth?: number; shadow?: number; glow?: string; sheen?: number; rim?: boolean }

/** A raised panel: ground shadow, thick edge, lit face, glossy sheen, bevelled rim. */
function card3d(c: Ctx, x: number, y: number, w: number, h: number, r: number, o: Card3D) {
  const depth = o.depth ?? 10;
  c.save();
  c.shadowColor = o.glow ?? `rgba(0,0,0,${o.shadow ?? 0.55})`; c.shadowBlur = o.glow ? 38 : 34; c.shadowOffsetY = o.glow ? 0 : 20;
  c.fillStyle = o.edge; rr(c, x, y + depth, w, h, r); c.fill();
  c.restore();
  c.fillStyle = o.edge; rr(c, x, y + depth, w, h, r); c.fill(); // the visible thickness under the face
  const face = c.createLinearGradient(0, y, 0, y + h);
  face.addColorStop(0, o.top); face.addColorStop(1, o.bottom);
  c.fillStyle = face; rr(c, x, y, w, h, r); c.fill();
  if ((o.sheen ?? 1) > 0) {
    c.save(); rr(c, x, y, w, h, r); c.clip();
    const band = c.createLinearGradient(x, y, x + w * 0.9, y + h * 1.1);
    band.addColorStop(0, `rgba(255,255,255,${0.26 * (o.sheen ?? 1)})`); band.addColorStop(0.42, `rgba(255,255,255,${0.07 * (o.sheen ?? 1)})`); band.addColorStop(0.43, "rgba(255,255,255,0)"); band.addColorStop(1, "rgba(0,0,0,0.12)");
    c.fillStyle = band; c.fillRect(x, y, w, h);
    const top = c.createLinearGradient(0, y, 0, y + h * 0.5);
    top.addColorStop(0, "rgba(255,255,255,0.14)"); top.addColorStop(1, "rgba(255,255,255,0)");
    c.fillStyle = top; c.fillRect(x, y, w, h * 0.5);
    c.restore();
  }
  if (o.rim !== false) {
    const rim = c.createLinearGradient(x, y, x + w, y + h);
    rim.addColorStop(0, "rgba(255,255,255,0.65)"); rim.addColorStop(0.5, "rgba(255,255,255,0.05)"); rim.addColorStop(1, "rgba(0,0,0,0.35)");
    c.strokeStyle = rim; c.lineWidth = 2.5; rr(c, x + 1.25, y + 1.25, w - 2.5, h - 2.5, Math.max(0, r - 1)); c.stroke();
  }
}

/** A small inset row/pill with its own little shadow. */
function chip(c: Ctx, x: number, y: number, w: number, h: number, r: number, fill = "rgba(255,255,255,0.08)") {
  c.save(); c.shadowColor = "rgba(0,0,0,0.45)"; c.shadowBlur = 10; c.shadowOffsetY = 5;
  c.fillStyle = fill; rr(c, x, y, w, h, r); c.fill(); c.restore();
  c.strokeStyle = "rgba(255,255,255,0.10)"; c.lineWidth = 1.5; rr(c, x + 0.75, y + 0.75, w - 1.5, h - 1.5, r); c.stroke();
}

/** Shrinks the font until the text fits `maxW`; as a last resort it is cut with an ellipsis. */
function fit(c: Ctx, text: string, maxW: number, size: number, weight: number, family: string, min = 18): string {
  let s = size;
  for (; s > min; s -= 2) { c.font = `${weight} ${s}px ${family}`; if (c.measureText(text).width <= maxW) return text; }
  c.font = `${weight} ${min}px ${family}`;
  let t = text;
  while (t.length > 1 && c.measureText(`${t}…`).width > maxW) t = t.slice(0, -1);
  return t === text ? text : `${t}…`;
}

interface TextOpts { size: number; weight?: number; family: string; color: string; align?: CanvasTextAlign; maxW?: number; min?: number; shadow?: boolean }
function text(c: Ctx, t: string, x: number, y: number, o: TextOpts) {
  c.save();
  c.fillStyle = o.color; c.textAlign = o.align ?? "left"; c.textBaseline = "alphabetic";
  if (o.shadow) { c.shadowColor = "rgba(0,0,0,0.45)"; c.shadowBlur = 8; c.shadowOffsetY = 3; }
  const out = o.maxW ? fit(c, t, o.maxW, o.size, o.weight ?? 600, o.family, o.min) : (c.font = `${o.weight ?? 600} ${o.size}px ${o.family}`, t);
  c.fillText(out, x, y);
  c.restore();
}

// ------------------------------------------------------------------ scene

/** Depth behind everything: rich gradient, light rays, soft orbs, cricket balls and emoji shapes, all as faint shadows. */
function backdrop(c: Ctx, seed: number) {
  const g = c.createLinearGradient(0, 0, 0, CARD_H);
  g.addColorStop(0, "#0E4A37"); g.addColorStop(0.4, "#07281D"); g.addColorStop(1, "#030E0A");
  c.fillStyle = g; c.fillRect(0, 0, CARD_W, CARD_H);
  // Light rays from the top-left.
  c.save(); c.globalAlpha = 0.05; c.fillStyle = "#FFFFFF";
  for (const [a, b] of [[120, 300], [420, 560], [700, 820]] as const) { c.beginPath(); c.moveTo(a, 0); c.lineTo(b, 0); c.lineTo(b + 520, CARD_H); c.lineTo(a + 320, CARD_H); c.closePath(); c.fill(); }
  c.restore();
  // Warm glow top-left, cool glow bottom-right.
  const glow = c.createRadialGradient(CARD_W * 0.12, 20, 0, CARD_W * 0.12, 20, 820);
  glow.addColorStop(0, "rgba(240,209,132,0.28)"); glow.addColorStop(1, "rgba(240,209,132,0)");
  c.fillStyle = glow; c.fillRect(0, 0, CARD_W, CARD_H);
  const glow2 = c.createRadialGradient(CARD_W * 0.95, CARD_H * 0.78, 0, CARD_W * 0.95, CARD_H * 0.78, 700);
  glow2.addColorStop(0, "rgba(46,160,120,0.30)"); glow2.addColorStop(1, "rgba(46,160,120,0)");
  c.fillStyle = glow2; c.fillRect(0, 0, CARD_W, CARD_H);
  // Pitch rings.
  c.strokeStyle = "rgba(244,245,239,0.06)"; c.lineWidth = 3;
  for (const r of [240, 400, 580]) { c.beginPath(); c.arc(CARD_W * 0.86, CARD_H * 0.64, r, 0, Math.PI * 2); c.stroke(); }
  // Two big cricket balls, as soft shapes.
  for (const [x, y, r, rot] of [[-30, 1040, 210, 0.5], [1110, 330, 150, -0.4]] as const) {
    c.save(); c.translate(x, y); c.rotate(rot); c.globalAlpha = 0.16;
    const ball = c.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.1, 0, 0, r);
    ball.addColorStop(0, "#E05A4F"); ball.addColorStop(1, "#6B1410");
    c.fillStyle = ball; c.beginPath(); c.arc(0, 0, r, 0, Math.PI * 2); c.fill();
    c.strokeStyle = "rgba(255,255,255,0.55)"; c.lineWidth = 4; c.setLineDash([14, 11]);
    c.beginPath(); c.arc(-r * 1.25, 0, r * 1.05, -0.9, 0.9); c.stroke(); c.beginPath(); c.arc(-r * 1.38, 0, r * 1.05, -0.9, 0.9); c.stroke();
    c.restore();
  }
  // Emoji shapes with their own drop shadow, tilted, very low opacity.
  const shapes: [string, number, number, number, number][] = [
    ["🏏", 120, 340, 150, -0.5], ["⚾", 905, 475, 120, 0.4], ["🏆", 935, 905, 170, 0.15], ["⭐", 80, 760, 90, -0.2],
    ["🏏", 780, 1190, 140, 0.6], ["🎯", 520, 1000, 110, 0.2], ["⭐", 985, 215, 80, 0.3], ["🏅", 300, 1180, 100, -0.35],
  ];
  c.textAlign = "center"; c.textBaseline = "middle";
  shapes.forEach(([e, x, y, size, rot], i) => {
    c.save(); c.globalAlpha = 0.09 + ((seed + i) % 3) * 0.01; c.translate(x, y); c.rotate(rot);
    c.shadowColor = "rgba(0,0,0,0.7)"; c.shadowBlur = 24; c.shadowOffsetY = 14;
    c.font = `${size}px ${EMOJI_FONT}`; c.fillStyle = CHALK; c.fillText(e, 0, 0); c.restore();
  });
  // Vignette.
  const v = c.createRadialGradient(CARD_W / 2, CARD_H / 2, 520, CARD_W / 2, CARD_H / 2, 980);
  v.addColorStop(0, "rgba(0,0,0,0)"); v.addColorStop(1, "rgba(0,0,0,0.45)");
  c.fillStyle = v; c.fillRect(0, 0, CARD_W, CARD_H);
}

const LOGO_BOX = { w: 210, h: 160, y: 40 };

function header(c: Ctx, s: MatchSummary, a: CardAssets) {
  const { text: tx, display } = a.fonts;
  text(c, "GOBINDAPUR PREMIER LEAGUE", PAD, 90, { size: 24, weight: 600, family: tx, color: GOLD_LIGHT, maxW: 640, shadow: true });
  text(c, s.tournamentName, PAD, 150, { size: 58, weight: 700, family: display, color: CHALK, maxW: 700, min: 30, shadow: true });
  const sub = `ম্যাচ ${toBn(s.matchNumber)}${s.stage ? `  ·  ${s.stage}` : ""}`;
  text(c, sub, PAD, 196, { size: 30, weight: 600, family: tx, color: GOLD_LIGHT, maxW: 700, shadow: true });
  const box = { x: CARD_W - PAD - LOGO_BOX.w, y: LOGO_BOX.y, w: LOGO_BOX.w, h: LOGO_BOX.h };
  if (a.logo) {
    // Fit the whole logo inside the frame, keeping its proportions: never stretched, never cropped.
    const [nw, nh] = natural(a.logo);
    const d = containRect(nw, nh, box.x, box.y, box.w, box.h, "right");
    c.save(); c.shadowColor = "rgba(0,0,0,0.55)"; c.shadowBlur = 24; c.shadowOffsetY = 12;
    c.drawImage(a.logo, d.x, d.y, d.w, d.h); c.restore();
  } else {
    card3d(c, box.x + box.w - 150, box.y, 150, 150, 30, { top: GOLD_LIGHT, bottom: "#B98E24", edge: "#6F5210", depth: 8 });
    text(c, "GPL", box.x + box.w - 75, box.y + 98, { size: 66, weight: 700, family: display, color: INK, align: "center" });
  }
}

function scoreRows(c: Ctx, s: MatchSummary, a: CardAssets) {
  const { text: tx, display } = a.fonts;
  s.teams.forEach((t, i) => {
    const y = 236 + i * 126, h = 106, w = CARD_W - PAD * 2, color = safeTeamColor(t.color), fg = readableTextOn(color), won = t.id === s.winnerId;
    card3d(c, PAD, y, w, h, 22, { top: lighten(color, 0.22), bottom: darken(color, 0.28), edge: darken(color, 0.55), glow: won ? "rgba(240,209,132,0.55)" : undefined });
    if (won) { c.strokeStyle = GOLD_LIGHT; c.lineWidth = 4; rr(c, PAD + 2, y + 2, w - 4, h - 4, 20); c.stroke(); }
    text(c, t.name, PAD + 30, y + 54, { size: 46, weight: 600, family: tx, color: fg, maxW: 440, min: 26, shadow: true });
    text(c, won ? "জয়ী ★" : i === 0 ? "প্রথম ব্যাটিং" : "জবাবে", PAD + 30, y + 88, { size: 24, weight: 500, family: tx, color: fg });
    // Score plate, inset into the card.
    const pw = 300, px = PAD + w - pw - 18;
    c.fillStyle = "rgba(0,0,0,0.26)"; rr(c, px, y + 14, pw, h - 28, 16); c.fill();
    c.strokeStyle = "rgba(255,255,255,0.18)"; c.lineWidth = 1.5; rr(c, px + 0.75, y + 14.75, pw - 1.5, h - 29.5, 15); c.stroke();
    const scored = t.legalBalls > 0;
    text(c, scored ? `${t.runs}/${t.wickets}` : "—", px + pw / 2, y + 66, { size: 70, weight: 700, family: display, color: "#FFFFFF", align: "center", shadow: true });
    if (scored) text(c, `${oversOf(t.legalBalls)} / ${s.oversPerInnings} ওভার`, px + pw / 2, y + 90, { size: 20, weight: 500, family: tx, color: "rgba(255,255,255,0.88)", align: "center" });
  });
}

function banner(c: Ctx, s: MatchSummary, a: CardAssets) {
  const y = 500, h = 70, w = CARD_W - PAD * 2;
  card3d(c, PAD, y, w, h, 20, { top: "#F6DC8E", bottom: "#C99A2A", edge: "#7A5A12", depth: 8, shadow: 0.5 });
  c.save(); c.shadowColor = "rgba(255,255,255,0.55)"; c.shadowOffsetY = 1.5; c.shadowBlur = 0;
  text(c, resultLineBn(s), CARD_W / 2, y + 49, { size: 40, weight: 600, family: a.fonts.text, color: INK, align: "center", maxW: w - 40, min: 24 });
  c.restore();
}

function performers(c: Ctx, s: MatchSummary, a: CardAssets) {
  const { text: tx, display } = a.fonts;
  const gap = 26, colW = (CARD_W - PAD * 2 - gap) / 2, top = 604, h = 346;
  s.teams.forEach((t, i) => {
    const x = PAD + i * (colW + gap), color = safeTeamColor(t.color), fg = readableTextOn(color);
    card3d(c, x, top, colW, h, 22, { top: "#1B4A3A", bottom: "#0A2219", edge: "#03100B", sheen: 0.55 });
    // Team-coloured title tab.
    c.save(); rr(c, x, top, colW, h, 22); c.clip();
    const tab = c.createLinearGradient(0, top, 0, top + 58);
    tab.addColorStop(0, lighten(color, 0.22)); tab.addColorStop(1, darken(color, 0.25));
    c.fillStyle = tab; c.fillRect(x, top, colW, 58);
    c.fillStyle = "rgba(0,0,0,0.30)"; c.fillRect(x, top + 58, colW, 3);
    c.restore();
    text(c, t.name, x + 24, top + 40, { size: 28, weight: 600, family: tx, color: fg, maxW: colW - 48, min: 18, shadow: true });
    const section = (label: string, rows: { left: string; right: string }[], y0: number) => {
      text(c, label, x + 24, y0, { size: 22, weight: 600, family: tx, color: GOLD_LIGHT });
      if (!rows.length) text(c, "—", x + 24, y0 + 44, { size: 26, weight: 500, family: tx, color: MUTE });
      rows.forEach((r, k) => {
        const ry = y0 + 14 + k * 50;
        chip(c, x + 16, ry, colW - 32, 42, 12);
        text(c, r.left, x + 32, ry + 29, { size: 26, weight: 500, family: tx, color: CHALK, maxW: colW - 210, min: 16 });
        text(c, r.right, x + colW - 32, ry + 30, { size: 30, weight: 700, family: display, color: "#FFFFFF", align: "right" });
      });
    };
    section("ব্যাটিং", (s.topBatters[t.id] ?? []).map((b) => ({ left: b.name, right: `${b.runs}${b.out ? "" : "*"} (${b.balls})` })), top + 96);
    section("বোলিং", (s.topBowlers[t.id] ?? []).map((b) => ({ left: b.name, right: `${b.wickets}/${b.runs} (${oversOf(b.legalBalls)})` })), top + 226);
  });
}

function momPanel(c: Ctx, s: MatchSummary, a: CardAssets) {
  const { text: tx, display } = a.fonts;
  const y = 986, h = 128, w = CARD_W - PAD * 2;
  card3d(c, PAD, y, w, h, 24, { top: "#3A3012", bottom: "#17120A", edge: "#0B0905", glow: "rgba(240,209,132,0.45)", sheen: 0.7 });
  c.strokeStyle = GOLD; c.lineWidth = 3; rr(c, PAD + 1.5, y + 1.5, w - 3, h - 3, 23); c.stroke();
  // Medal on a raised gold disc.
  const cx = PAD + 74, cy = y + h / 2;
  c.save(); c.shadowColor = "rgba(0,0,0,0.6)"; c.shadowBlur = 18; c.shadowOffsetY = 10;
  const orb = c.createRadialGradient(cx - 14, cy - 18, 4, cx, cy, 52);
  orb.addColorStop(0, "#FFF0B8"); orb.addColorStop(0.6, "#D4A93C"); orb.addColorStop(1, "#8A6516");
  c.fillStyle = orb; c.beginPath(); c.arc(cx, cy, 50, 0, Math.PI * 2); c.fill(); c.restore();
  c.textAlign = "center"; c.textBaseline = "middle"; c.font = `54px ${EMOJI_FONT}`; c.fillStyle = CHALK; c.fillText("🏅", cx, cy + 3);
  text(c, "ম্যান অব দ্য ম্যাচ", PAD + 146, y + 42, { size: 26, weight: 600, family: tx, color: GOLD_LIGHT, shadow: true });
  if (!s.mom) { text(c, "ঘোষণা করা হয়নি", PAD + 146, y + 96, { size: 36, weight: 500, family: tx, color: MUTE }); return; }
  text(c, s.mom.name, PAD + 146, y + 96, { size: 48, weight: 600, family: tx, color: CHALK, maxW: 500, min: 26, shadow: true });
  text(c, s.mom.teamName, CARD_W - PAD - 30, y + 54, { size: 26, weight: 500, family: tx, color: GOLD_LIGHT, align: "right", maxW: 280, min: 16 });
  if (s.mom.line) text(c, s.mom.line, CARD_W - PAD - 30, y + 104, { size: 44, weight: 700, family: display, color: "#FFFFFF", align: "right", shadow: true });
}

function details(c: Ctx, s: MatchSummary, a: CardAssets) {
  const date = new Intl.DateTimeFormat("bn-BD", { dateStyle: "long", timeZone: "Asia/Dhaka" }).format(new Date(s.startsAt));
  const tossName = s.teams.find((t) => t.id === s.tossWinnerId)?.name;
  const toss = tossName ? `${tossName} (${s.tossDecision === "bowl" ? "বোলিং" : "ব্যাটিং"})` : "—";
  const items: [string, string][] = [["ভেন্যু", s.venue || "—"], ["তারিখ", date], ["টস", toss]];
  const gap = 14, w = (CARD_W - PAD * 2 - gap * 2) / 3;
  items.forEach(([k, v], i) => {
    const x = PAD + i * (w + gap);
    chip(c, x, 1150, w, 70, 16, "rgba(255,255,255,0.07)");
    text(c, k, x + 18, 1176, { size: 20, weight: 600, family: a.fonts.text, color: GOLD_LIGHT, maxW: w - 36 });
    text(c, v, x + 18, 1207, { size: 26, weight: 500, family: a.fonts.text, color: CHALK, maxW: w - 36, min: 15 });
  });
}

function footer(c: Ctx, a: CardAssets) {
  const lines = a.followLines.filter(Boolean).slice(0, 2);
  if (!lines.length) return;
  const w = CARD_W - PAD * 2, y = 1244, h = 78;
  card3d(c, PAD, y, w, h, 22, { top: "#5A4916", bottom: "#271E09", edge: "#0B0905", depth: 6, shadow: 0.45, sheen: 0.6 });
  if (lines.length === 1) { text(c, lines[0]!, CARD_W / 2, y + 49, { size: 32, weight: 600, family: a.fonts.text, color: GOLD_LIGHT, align: "center", maxW: w - 40, shadow: true }); return; }
  text(c, lines[0]!, CARD_W / 2, y + 34, { size: 30, weight: 600, family: a.fonts.text, color: GOLD_LIGHT, align: "center", maxW: w - 40, shadow: true });
  text(c, lines[1]!, CARD_W / 2, y + 64, { size: 22, weight: 500, family: a.fonts.text, color: CHALK, align: "center", maxW: w - 40 });
}

export function drawMatchCard(c: Ctx, s: MatchSummary, a: CardAssets): void {
  backdrop(c, s.matchNumber);
  header(c, s, a);
  scoreRows(c, s, a);
  banner(c, s, a);
  performers(c, s, a);
  momPanel(c, s, a);
  details(c, s, a);
  footer(c, a);
}

/** Drawing helpers shared with the sold-player poster (src/lib/client/sold-poster.ts). */
export { card3d, chip, fit, rr, text as drawText, natural, EMOJI_FONT, GOLD, GOLD_LIGHT, INK, CHALK, MUTE };

// ---------------------------------------------------------------- browser glue

/** The font families the page already loaded through next/font, read from its CSS variables (they are hashed per build). */
export async function pageFonts(): Promise<CardFonts> {
  const css = getComputedStyle(document.documentElement);
  const get = (v: string, fallback: string) => css.getPropertyValue(v).trim() || fallback;
  const fonts = { text: `${get("--font-bn", "sans-serif")}, ${get("--font-sans", "sans-serif")}, sans-serif`, display: `${get("--font-display", "Impact")}, Impact, sans-serif` };
  // Fonts download lazily; make sure the Bengali and display faces are really loaded before drawing.
  await Promise.all([document.fonts.load(`600 28px ${fonts.text}`, "বাংলা Abc 123"), document.fonts.load(`500 28px ${fonts.text}`, "বাংলা"), document.fonts.load(`700 60px ${fonts.display}`, "0123456789/")]).catch(() => undefined);
  return fonts;
}

/** `cors: true` is for pictures on other websites: the browser only lets us draw (and save) them when that site allows it. */
export function loadImage(src: string, cors = false): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => { const img = new Image(); if (cors) img.crossOrigin = "anonymous"; img.onload = () => resolve(img); img.onerror = () => resolve(null); img.src = src; });
}

export async function renderMatchCard(s: MatchSummary, followLines: string[]): Promise<HTMLCanvasElement> {
  const [fonts, logo] = await Promise.all([pageFonts(), loadImage("/images/gpl-logo-hd.png")]);
  const canvas = document.createElement("canvas");
  canvas.width = CARD_W; canvas.height = CARD_H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("This browser cannot draw the image.");
  drawMatchCard(ctx, s, { logo, fonts, followLines });
  return canvas;
}

export const canvasToBlob = (canvas: HTMLCanvasElement, type: "image/png" | "image/jpeg", quality = 0.9) =>
  new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Could not create the image."))), type, quality));

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export const cardFilename = (s: MatchSummary, ext: "png" | "jpg") =>
  `GPL-match-${s.matchNumber}-${s.teams.map((t) => t.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")).filter(Boolean).join("-vs-") || "result"}.${ext}`;
