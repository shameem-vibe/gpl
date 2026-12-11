import { oversOf, resultLineBn, toBn, type MatchSummary } from "@/domain/match-report";
import { readableTextOn, safeTeamColor } from "@/lib/utils/team-theme";

/**
 * Draws the post-match summary image (1080 x 1350, portrait). Pure canvas drawing with no DOM access, so it runs in the
 * browser (where Bengali text is shaped correctly by the system) and can be previewed in tests. All sizes are fixed
 * numbers: change the look here and nowhere else.
 */
export const CARD_W = 1080;
export const CARD_H = 1350;

export interface CardFonts { text: string; display: string }
export interface CardAssets { logo: CanvasImageSource | null; fonts: CardFonts; followLines: string[] }
type Ctx = CanvasRenderingContext2D;

const GOLD = "#D4A93C", GOLD_LIGHT = "#E8C873", INK = "#04170F", CHALK = "#F4F5EF", MUTE = "#9DB1A5";
const EMOJI_FONT = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
const PAD = 56;

function rr(c: Ctx, x: number, y: number, w: number, h: number, r: number) {
  const k = Math.min(r, w / 2, h / 2);
  c.beginPath();
  c.moveTo(x + k, y); c.arcTo(x + w, y, x + w, y + h, k); c.arcTo(x + w, y + h, x, y + h, k); c.arcTo(x, y + h, x, y, k); c.arcTo(x, y, x + w, y, k); c.closePath();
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

function text(c: Ctx, t: string, x: number, y: number, o: { size: number; weight?: number; family: string; color: string; align?: CanvasTextAlign; maxW?: number; min?: number }) {
  c.fillStyle = o.color; c.textAlign = o.align ?? "left"; c.textBaseline = "alphabetic";
  const out = o.maxW ? fit(c, t, o.maxW, o.size, o.weight ?? 600, o.family, o.min) : (c.font = `${o.weight ?? 600} ${o.size}px ${o.family}`, t);
  c.fillText(out, x, y);
}

/** Faint cricket shapes behind everything: they give the card depth without competing with the numbers. */
function backdrop(c: Ctx, seed: number) {
  const g = c.createLinearGradient(0, 0, 0, CARD_H);
  g.addColorStop(0, "#0B3B2C"); g.addColorStop(0.45, "#06231A"); g.addColorStop(1, INK);
  c.fillStyle = g; c.fillRect(0, 0, CARD_W, CARD_H);
  const glow = c.createRadialGradient(CARD_W * 0.15, 0, 0, CARD_W * 0.15, 0, 800);
  glow.addColorStop(0, "rgba(212,169,60,0.20)"); glow.addColorStop(1, "rgba(212,169,60,0)");
  c.fillStyle = glow; c.fillRect(0, 0, CARD_W, CARD_H);
  // Pitch rings.
  c.strokeStyle = "rgba(244,245,239,0.05)"; c.lineWidth = 3;
  for (const r of [260, 420, 600]) { c.beginPath(); c.arc(CARD_W * 0.85, CARD_H * 0.62, r, 0, Math.PI * 2); c.stroke(); }
  // Emoji "shadows": fixed positions, tilted, very low opacity.
  const shapes: [string, number, number, number, number][] = [
    ["🏏", 110, 330, 150, -0.5], ["⚾", 900, 470, 130, 0.4], ["🏆", 930, 880, 170, 0.15], ["⭐", 90, 760, 90, -0.2],
    ["🏏", 760, 1180, 140, 0.6], ["⚾", 170, 1090, 120, -0.3], ["🎯", 520, 960, 110, 0.2], ["⭐", 980, 220, 80, 0.3],
  ];
  c.textAlign = "center"; c.textBaseline = "middle";
  shapes.forEach(([e, x, y, size, rot], i) => {
    c.save(); c.globalAlpha = 0.07 + ((seed + i) % 3) * 0.01; c.translate(x, y); c.rotate(rot);
    c.font = `${size}px ${EMOJI_FONT}`; c.fillStyle = CHALK; c.fillText(e, 0, 0); c.restore();
  });
}

function header(c: Ctx, s: MatchSummary, a: CardAssets) {
  const { text: tx, display } = a.fonts;
  text(c, "GOBINDAPUR PREMIER LEAGUE", PAD, 92, { size: 24, weight: 600, family: tx, color: GOLD, maxW: 640 });
  text(c, s.tournamentName, PAD, 150, { size: 56, weight: 700, family: display, color: CHALK, maxW: 700, min: 30 });
  const sub = `ম্যাচ ${toBn(s.matchNumber)}${s.stage ? `  ·  ${s.stage}` : ""}`;
  text(c, sub, PAD, 196, { size: 30, weight: 600, family: tx, color: GOLD_LIGHT, maxW: 700 });
  const box = 150, x = CARD_W - PAD - box, y = 48;
  if (a.logo) { c.drawImage(a.logo, x, y, box, box); }
  else { c.fillStyle = GOLD; rr(c, x, y, box, box, 28); c.fill(); text(c, "GPL", x + box / 2, y + 96, { size: 64, weight: 700, family: display, color: INK, align: "center" }); }
}

function scoreRows(c: Ctx, s: MatchSummary, a: CardAssets) {
  const { text: tx, display } = a.fonts;
  s.teams.forEach((t, i) => {
    const y = 240 + i * 126, h = 110, color = safeTeamColor(t.color), fg = readableTextOn(color), won = t.id === s.winnerId;
    c.fillStyle = color; rr(c, PAD, y, CARD_W - PAD * 2, h, 20); c.fill();
    if (won) { c.strokeStyle = GOLD; c.lineWidth = 6; rr(c, PAD, y, CARD_W - PAD * 2, h, 20); c.stroke(); }
    text(c, t.name, PAD + 30, y + 52, { size: 46, weight: 600, family: tx, color: fg, maxW: 470, min: 26 });
    text(c, won ? "জয়ী ★" : i === 0 ? "প্রথম ব্যাটিং" : "জবাবে", PAD + 30, y + 90, { size: 24, weight: 500, family: tx, color: fg });
    const scored = t.legalBalls > 0;
    text(c, scored ? `${t.runs}/${t.wickets}` : "—", CARD_W - PAD - 30, y + 70, { size: 76, weight: 700, family: display, color: fg, align: "right" });
    if (scored) text(c, `${oversOf(t.legalBalls)} / ${s.oversPerInnings} ওভার`, CARD_W - PAD - 30, y + 98, { size: 22, weight: 500, family: tx, color: fg, align: "right" });
  });
}

function banner(c: Ctx, s: MatchSummary, a: CardAssets) {
  const y = 506, h = 74;
  c.fillStyle = GOLD; rr(c, PAD, y, CARD_W - PAD * 2, h, 18); c.fill();
  text(c, resultLineBn(s), CARD_W / 2, y + 50, { size: 40, weight: 600, family: a.fonts.text, color: INK, align: "center", maxW: CARD_W - PAD * 2 - 40, min: 24 });
}

function performers(c: Ctx, s: MatchSummary, a: CardAssets) {
  const { text: tx, display } = a.fonts;
  const gap = 24, colW = (CARD_W - PAD * 2 - gap) / 2, top = 604, h = 358;
  s.teams.forEach((t, i) => {
    const x = PAD + i * (colW + gap), color = safeTeamColor(t.color), fg = readableTextOn(color);
    c.fillStyle = "rgba(244,245,239,0.07)"; rr(c, x, top, colW, h, 18); c.fill();
    c.fillStyle = color; rr(c, x, top, colW, 56, 18); c.fill(); c.fillRect(x, top + 30, colW, 26);
    text(c, t.name, x + 22, top + 39, { size: 28, weight: 600, family: tx, color: fg, maxW: colW - 44, min: 18 });
    const row = (label: string, rows: { left: string; right: string }[], y0: number) => {
      text(c, label, x + 22, y0, { size: 22, weight: 600, family: tx, color: GOLD });
      if (!rows.length) text(c, "—", x + 22, y0 + 40, { size: 26, weight: 500, family: tx, color: MUTE });
      rows.forEach((r, k) => {
        const y = y0 + 40 + k * 44;
        text(c, r.left, x + 22, y, { size: 27, weight: 500, family: tx, color: CHALK, maxW: colW - 190, min: 17 });
        text(c, r.right, x + colW - 22, y, { size: 30, weight: 700, family: display, color: CHALK, align: "right" });
      });
    };
    row("ব্যাটিং", (s.topBatters[t.id] ?? []).map((b) => ({ left: b.name, right: `${b.runs}${b.out ? "" : "*"} (${b.balls})` })), top + 98);
    row("বোলিং", (s.topBowlers[t.id] ?? []).map((b) => ({ left: b.name, right: `${b.wickets}/${b.runs} (${oversOf(b.legalBalls)})` })), top + 228);
  });
}

function momPanel(c: Ctx, s: MatchSummary, a: CardAssets) {
  const { text: tx, display } = a.fonts;
  const y = 984, h = 140;
  c.fillStyle = "rgba(212,169,60,0.12)"; rr(c, PAD, y, CARD_W - PAD * 2, h, 20); c.fill();
  c.strokeStyle = GOLD; c.lineWidth = 3; rr(c, PAD, y, CARD_W - PAD * 2, h, 20); c.stroke();
  c.textAlign = "center"; c.textBaseline = "middle"; c.font = `64px ${EMOJI_FONT}`; c.fillStyle = CHALK; c.fillText("🏅", PAD + 70, y + h / 2);
  text(c, "ম্যান অব দ্য ম্যাচ", PAD + 130, y + 42, { size: 26, weight: 600, family: tx, color: GOLD });
  if (!s.mom) { text(c, "ঘোষণা করা হয়নি", PAD + 130, y + 100, { size: 36, weight: 500, family: tx, color: MUTE }); return; }
  text(c, s.mom.name, PAD + 130, y + 96, { size: 48, weight: 600, family: tx, color: CHALK, maxW: 520, min: 26 });
  text(c, s.mom.teamName, CARD_W - PAD - 28, y + 58, { size: 26, weight: 500, family: tx, color: GOLD_LIGHT, align: "right", maxW: 300, min: 16 });
  if (s.mom.line) text(c, s.mom.line, CARD_W - PAD - 28, y + 108, { size: 44, weight: 700, family: display, color: CHALK, align: "right" });
}

function details(c: Ctx, s: MatchSummary, a: CardAssets) {
  const date = new Intl.DateTimeFormat("bn-BD", { dateStyle: "long", timeZone: "Asia/Dhaka" }).format(new Date(s.startsAt));
  const tossName = s.teams.find((t) => t.id === s.tossWinnerId)?.name;
  const toss = tossName ? `${tossName} (${s.tossDecision === "bowl" ? "বোলিং" : "ব্যাটিং"})` : "—";
  const items: [string, string][] = [["ভেন্যু", s.venue || "—"], ["তারিখ", date], ["টস", toss]];
  const w = (CARD_W - PAD * 2) / 3;
  items.forEach(([k, v], i) => {
    const x = PAD + i * w;
    text(c, k, x, 1168, { size: 21, weight: 600, family: a.fonts.text, color: GOLD, maxW: w - 20 });
    text(c, v, x, 1204, { size: 27, weight: 500, family: a.fonts.text, color: CHALK, maxW: w - 20, min: 16 });
  });
}

function footer(c: Ctx, a: CardAssets) {
  c.strokeStyle = "rgba(212,169,60,0.5)"; c.lineWidth = 2; c.beginPath(); c.moveTo(PAD, 1236); c.lineTo(CARD_W - PAD, 1236); c.stroke();
  const lines = a.followLines.filter(Boolean).slice(0, 2);
  lines.forEach((l, i) => text(c, l, CARD_W / 2, 1282 + i * 38, { size: i === 0 ? 32 : 24, weight: i === 0 ? 600 : 500, family: a.fonts.text, color: i === 0 ? GOLD_LIGHT : CHALK, align: "center", maxW: CARD_W - PAD * 2 }));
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

export function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => { const img = new Image(); img.onload = () => resolve(img); img.onerror = () => resolve(null); img.src = src; });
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
