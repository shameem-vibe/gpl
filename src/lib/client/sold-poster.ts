import { toBn } from "@/domain/match-report";
import { groupTaka, initials, posterFilename, premiumLine, seededRandom, type SoldPosterData } from "@/domain/sold-poster";
import {
  CARD_H, CARD_W, CHALK, EMOJI_FONT, GOLD_LIGHT, INK, canvasToBlob, card3d, chip, containRect, darken, downloadBlob, drawText, fit, lighten,
  loadImage, natural, pageFonts, rr, type CardFonts,
} from "@/lib/client/match-card";
import { luminance, readableTextOn, safeTeamColor } from "@/lib/utils/team-theme";

/**
 * The "sold" poster (1080 x 1350, portrait) for one player: SOLD stamp, the player, the team that bought them in the team's
 * own colours, and the price. Pure canvas drawing, so it can be previewed in tests. The whole look is driven by the team
 * colour (a dark version for the background, the colour itself for the team card), so every team gets its own poster.
 */
export interface PosterAssets { logo: CanvasImageSource | null; photo: CanvasImageSource | null; teamLogo: CanvasImageSource | null; fonts: CardFonts; followLines: string[] }
type Ctx = CanvasRenderingContext2D;
const PAD = 56;

function star(c: Ctx, x: number, y: number, r: number) {
  c.beginPath();
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, rad = i % 2 === 0 ? r : r * 0.45; c.lineTo(x + Math.cos(a) * rad, y + Math.sin(a) * rad); }
  c.closePath(); c.fill();
}

function backdrop(c: Ctx, d: SoldPosterData) {
  const col = safeTeamColor(d.team.color);
  const g = c.createLinearGradient(0, 0, CARD_W, CARD_H);
  g.addColorStop(0, darken(col, 0.3)); g.addColorStop(0.55, darken(col, 0.72)); g.addColorStop(1, darken(col, 0.9));
  c.fillStyle = g; c.fillRect(0, 0, CARD_W, CARD_H);
  // Sunburst rays behind the player.
  c.save(); c.translate(CARD_W / 2, 470); c.fillStyle = lighten(col, 0.5); c.globalAlpha = 0.09;
  for (let k = 0; k < 28; k += 2) {
    const a1 = (k * Math.PI * 2) / 28, a2 = ((k + 1) * Math.PI * 2) / 28;
    c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.cos(a1) * 1600, Math.sin(a1) * 1600); c.lineTo(Math.cos(a2) * 1600, Math.sin(a2) * 1600); c.closePath(); c.fill();
  }
  c.restore();
  // A bold diagonal band of the team colour.
  c.save(); c.globalAlpha = 0.26; c.fillStyle = col;
  c.beginPath(); c.moveTo(-60, 930); c.lineTo(CARD_W + 60, 600); c.lineTo(CARD_W + 60, 800); c.lineTo(-60, 1150); c.closePath(); c.fill(); c.restore();
  // Glow behind the medallion.
  const glow = c.createRadialGradient(CARD_W / 2, 470, 0, CARD_W / 2, 470, 560);
  glow.addColorStop(0, `${lighten(col, 0.45)}99`); glow.addColorStop(1, `${lighten(col, 0.45)}00`);
  c.fillStyle = glow; c.fillRect(0, 0, CARD_W, CARD_H);
  // Confetti (always the same for the same player and team).
  const rnd = seededRandom(`${d.playerId}:${d.team.id}`);
  const palette = [GOLD_LIGHT, "#FFFFFF", lighten(col, 0.55), "#FF7AB6", "#5CE1C6", "#FFD166"];
  for (let i = 0; i < 90; i++) {
    const x = rnd() * CARD_W, y = rnd() * CARD_H, kind = rnd(), rot = rnd() * Math.PI * 2, color = palette[Math.floor(rnd() * palette.length)]!;
    c.save(); c.globalAlpha = 0.5 + rnd() * 0.45; c.fillStyle = color; c.translate(x, y); c.rotate(rot);
    if (kind < 0.55) c.fillRect(-9, -4, 12 + rnd() * 14, 6 + rnd() * 6);
    else if (kind < 0.82) { c.beginPath(); c.arc(0, 0, 3 + rnd() * 5, 0, Math.PI * 2); c.fill(); }
    else star(c, 0, 0, 8 + rnd() * 7);
    c.restore();
  }
  // Vignette.
  const v = c.createRadialGradient(CARD_W / 2, CARD_H / 2, 520, CARD_W / 2, CARD_H / 2, 1000);
  v.addColorStop(0, "rgba(0,0,0,0)"); v.addColorStop(1, "rgba(0,0,0,0.5)");
  c.fillStyle = v; c.fillRect(0, 0, CARD_W, CARD_H);
}

function header(c: Ctx, d: SoldPosterData, a: PosterAssets) {
  drawText(c, "GPL AUCTION", PAD, 84, { size: 52, weight: 700, family: a.fonts.display, color: "#FFFFFF", maxW: 560, shadow: true });
  drawText(c, d.auctionName, PAD, 122, { size: 24, weight: 600, family: a.fonts.text, color: GOLD_LIGHT, maxW: 560, shadow: true });
  const box = { x: CARD_W - PAD - 210, y: 30, w: 210, h: 110 };
  if (a.logo) {
    const [nw, nh] = natural(a.logo);
    const r = containRect(nw, nh, box.x, box.y, box.w, box.h, "right");
    c.save(); c.shadowColor = "rgba(0,0,0,0.55)"; c.shadowBlur = 20; c.shadowOffsetY = 10; c.drawImage(a.logo, r.x, r.y, r.w, r.h); c.restore();
  } else drawText(c, "GPL", box.x + box.w, 100, { size: 80, weight: 700, family: a.fonts.display, color: GOLD_LIGHT, align: "right", shadow: true });
}

/** The big golden SOLD! with a thick 3D edge, tilted like a stamp. */
function soldStamp(c: Ctx, a: PosterAssets) {
  const word = "SOLD!";
  c.save(); c.translate(CARD_W / 2, 262); c.rotate(-0.07);
  c.font = `italic 700 200px ${a.fonts.display}`; c.textAlign = "center"; c.textBaseline = "alphabetic"; c.lineJoin = "round";
  for (let i = 16; i >= 1; i--) { c.fillStyle = i > 8 ? "#4A3406" : "#7A5610"; c.fillText(word, i * 1.0, i * 1.5); }
  c.shadowColor = "rgba(0,0,0,0.6)"; c.shadowBlur = 30; c.shadowOffsetY = 18; c.lineWidth = 16; c.strokeStyle = "#3A2A05"; c.strokeText(word, 0, 0);
  c.shadowColor = "transparent";
  const face = c.createLinearGradient(0, -160, 0, 10);
  face.addColorStop(0, "#FFF8CC"); face.addColorStop(0.45, "#F7CB4D"); face.addColorStop(1, "#B8820F");
  c.fillStyle = face; c.fillText(word, 0, 0);
  c.lineWidth = 3; c.strokeStyle = "rgba(255,255,255,0.7)"; c.strokeText(word, 0, 0);
  c.restore();
  card3d(c, CARD_W / 2 - 150, 276, 300, 52, 26, { top: "#FFF1B0", bottom: "#D9A82A", edge: "#6F5210", depth: 6, shadow: 0.4 });
  drawText(c, "বিক্রি হয়েছে", CARD_W / 2, 313, { size: 30, weight: 600, family: a.fonts.text, color: INK, align: "center" });
}

function cover(c: Ctx, img: CanvasImageSource, cx: number, cy: number, r: number) {
  const [w, h] = natural(img);
  if (!w || !h) return;
  const k = Math.max((r * 2) / w, (r * 2) / h);
  c.drawImage(img, cx - (w * k) / 2, cy - (h * k) / 2, w * k, h * k);
}

function medallion(c: Ctx, d: SoldPosterData, a: PosterAssets) {
  const col = safeTeamColor(d.team.color), cx = CARD_W / 2, cy = 520, r = 136;
  c.save(); c.shadowColor = "rgba(0,0,0,0.6)"; c.shadowBlur = 40; c.shadowOffsetY = 22;
  const ring = c.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
  ring.addColorStop(0, "#FFF3B0"); ring.addColorStop(0.5, "#E5B53A"); ring.addColorStop(1, "#8C6414");
  c.fillStyle = ring; c.beginPath(); c.arc(cx, cy, r + 18, 0, Math.PI * 2); c.fill(); c.restore();
  c.save(); c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2); c.clip();
  if (a.photo) cover(c, a.photo, cx, cy, r);
  else {
    const g = c.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
    g.addColorStop(0, lighten(col, 0.35)); g.addColorStop(1, darken(col, 0.45));
    c.fillStyle = g; c.fillRect(cx - r, cy - r, r * 2, r * 2);
    drawText(c, initials(d.playerName), cx, cy + 46, { size: 150, weight: 700, family: a.fonts.display, color: "#FFFFFF", align: "center", shadow: true });
  }
  const shade = c.createLinearGradient(0, cy - r, 0, cy + r);
  shade.addColorStop(0, "rgba(255,255,255,0.18)"); shade.addColorStop(0.5, "rgba(255,255,255,0)"); shade.addColorStop(1, "rgba(0,0,0,0.3)");
  c.fillStyle = shade; c.fillRect(cx - r, cy - r, r * 2, r * 2);
  c.restore();
  c.strokeStyle = "rgba(255,255,255,0.75)"; c.lineWidth = 4; c.beginPath(); c.arc(cx, cy, r + 1, 0, Math.PI * 2); c.stroke();
  if (d.category) {
    const bx = cx + 112, by = cy + 112;
    c.save(); c.shadowColor = "rgba(0,0,0,0.55)"; c.shadowBlur = 16; c.shadowOffsetY = 8;
    const orb = c.createRadialGradient(bx - 12, by - 14, 4, bx, by, 52);
    orb.addColorStop(0, "#FFF3B0"); orb.addColorStop(1, "#C28F1C");
    c.fillStyle = orb; c.beginPath(); c.arc(bx, by, 50, 0, Math.PI * 2); c.fill(); c.restore();
    drawText(c, d.category, bx, by + 11, { size: 32, weight: 700, family: a.fonts.text, color: INK, align: "center", maxW: 76, min: 14 });
  }
}

function playerBlock(c: Ctx, d: SoldPosterData, a: PosterAssets) {
  const col = safeTeamColor(d.team.color), w = CARD_W - PAD * 2 - 80, x = PAD + 40, y = 692;
  card3d(c, x, y, w, 88, 24, { top: darken(col, 0.55), bottom: darken(col, 0.85), edge: "#02080A", depth: 8, sheen: 0.7 });
  drawText(c, d.playerName, CARD_W / 2, y + 62, { size: 58, weight: 600, family: a.fonts.text, color: "#FFFFFF", align: "center", maxW: w - 50, min: 26, shadow: true });
  const bits = [d.roleLabel, d.village, d.bidCount > 0 ? `${toBn(d.bidCount)}টি ডাক` : ""].filter(Boolean);
  c.font = `500 26px ${a.fonts.text}`;
  const widths = bits.map((b) => Math.min(c.measureText(b).width, 300) + 40), gap = 14;
  let cx = (CARD_W - (widths.reduce((s, v) => s + v, 0) + gap * (bits.length - 1))) / 2;
  bits.forEach((b, i) => {
    chip(c, cx, 800, widths[i]!, 42, 21, "rgba(255,255,255,0.12)");
    drawText(c, b, cx + widths[i]! / 2, 829, { size: 26, weight: 500, family: a.fonts.text, color: CHALK, align: "center", maxW: 300, min: 14 });
    cx += widths[i]! + gap;
  });
}

function teamBlock(c: Ctx, d: SoldPosterData, a: PosterAssets) {
  const col = safeTeamColor(d.team.color), fg = readableTextOn(col), w = CARD_W - PAD * 2, y = 886, h = 118;
  // Connector: "goes to".
  c.save(); c.fillStyle = GOLD_LIGHT;
  for (const sx of [CARD_W / 2 - 190, CARD_W / 2 + 190]) { c.beginPath(); c.moveTo(sx - 9, 866); c.lineTo(sx + 9, 866); c.lineTo(sx, 880); c.closePath(); c.fill(); }
  c.restore();
  drawText(c, "যাচ্ছেন  ·  GOES TO", CARD_W / 2, 874, { size: 26, weight: 600, family: a.fonts.text, color: GOLD_LIGHT, align: "center", shadow: true });
  card3d(c, PAD, y + 14, w, h, 26, { top: lighten(col, 0.22), bottom: darken(col, 0.3), edge: darken(col, 0.62), glow: `${lighten(col, 0.4)}AA`, depth: 10 });
  const ly = y + 14 + h / 2, lx = PAD + 74;
  c.save(); c.shadowColor = "rgba(0,0,0,0.45)"; c.shadowBlur = 14; c.shadowOffsetY = 6;
  c.fillStyle = "rgba(255,255,255,0.96)"; c.beginPath(); c.arc(lx, ly, 48, 0, Math.PI * 2); c.fill(); c.restore();
  if (a.teamLogo) {
    const [nw, nh] = natural(a.teamLogo); const r = containRect(nw, nh, lx - 38, ly - 38, 76, 76);
    c.drawImage(a.teamLogo, r.x, r.y, r.w, r.h);
  } else drawText(c, d.team.shortName, lx, ly + 12, { size: 34, weight: 700, family: a.fonts.display, color: col, align: "center", maxW: 76, min: 14 });
  drawText(c, d.team.name, PAD + 150, y + 14 + h / 2 + 22, { size: 66, weight: 600, family: a.fonts.text, color: fg, maxW: w - 190, min: 28, shadow: true });
}

function priceTag(c: Ctx, d: SoldPosterData, a: PosterAssets) {
  const w = CARD_W - PAD * 2, y = 1040, h = 164;
  // Gold tag; on a gold/yellow team it turns silver-white so the tag and the team card never blend together.
  const goldish = luminance(safeTeamColor(d.team.color)) > 0.45;
  card3d(c, PAD, y, w, h, 28, goldish
    ? { top: "#FFFFFF", bottom: "#C9D0DB", edge: "#4F5866", depth: 10, glow: "rgba(255,255,255,0.45)", sheen: 1.2 }
    : { top: "#FFF1AE", bottom: "#D3A02A", edge: "#6F5210", depth: 10, glow: "rgba(255,214,102,0.55)", sheen: 1.2 });
  // Perforation, like a ticket stub.
  c.save(); c.strokeStyle = "rgba(74,52,6,0.55)"; c.lineWidth = 3; c.setLineDash([8, 9]); c.beginPath(); c.moveTo(PAD + 290, y + 18); c.lineTo(PAD + 290, y + h - 18); c.stroke(); c.restore();
  drawText(c, "বিক্রয়মূল্য", PAD + 145, y + 76, { size: 38, weight: 600, family: a.fonts.text, color: INK, align: "center" });
  drawText(c, "SOLD FOR", PAD + 145, y + 112, { size: 24, weight: 700, family: a.fonts.display, color: "#5A4208", align: "center" });
  const num = groupTaka(d.soldPrice);
  c.save(); c.font = `700 118px ${a.fonts.display}`; const numText = fit(c, num, w - 290 - 150, 118, 700, a.fonts.display, 56); const nw = c.measureText(numText).width; c.restore();
  const right = PAD + w - 36;
  c.save(); c.shadowColor = "rgba(255,255,255,0.6)"; c.shadowOffsetY = 2; c.shadowBlur = 0;
  drawText(c, numText, right, y + 108, { size: 118, weight: 700, family: a.fonts.display, color: INK, align: "right", maxW: w - 290 - 150, min: 56 });
  drawText(c, "৳", right - nw - 14, y + 100, { size: 70, weight: 700, family: a.fonts.text, color: INK, align: "right" });
  c.restore();
  const prem = premiumLine(d);
  if (prem) drawText(c, prem, PAD + 290 + (w - 290) / 2, y + 146, { size: 24, weight: 600, family: a.fonts.text, color: "#4A3406", align: "center", maxW: w - 290 - 40, min: 14 });
}

function footer(c: Ctx, a: PosterAssets) {
  const lines = a.followLines.filter(Boolean).slice(0, 2);
  if (!lines.length) return;
  const w = CARD_W - PAD * 2, y = 1246, h = 74;
  card3d(c, PAD, y, w, h, 22, { top: "#2C2410", bottom: "#100C05", edge: "#050402", depth: 6, shadow: 0.45, sheen: 0.5 });
  if (lines.length === 1) { drawText(c, lines[0]!, CARD_W / 2, y + 47, { size: 30, weight: 600, family: a.fonts.text, color: GOLD_LIGHT, align: "center", maxW: w - 40, shadow: true }); return; }
  drawText(c, lines[0]!, CARD_W / 2, y + 32, { size: 28, weight: 600, family: a.fonts.text, color: GOLD_LIGHT, align: "center", maxW: w - 40, shadow: true });
  drawText(c, lines[1]!, CARD_W / 2, y + 60, { size: 21, weight: 500, family: a.fonts.text, color: CHALK, align: "center", maxW: w - 40 });
}

export function drawSoldPoster(c: Ctx, d: SoldPosterData, a: PosterAssets): void {
  backdrop(c, d);
  header(c, d, a);
  soldStamp(c, a);
  medallion(c, d, a);
  playerBlock(c, d, a);
  teamBlock(c, d, a);
  priceTag(c, d, a);
  footer(c, a);
}

// ---------------------------------------------------------------- browser glue

/** Pictures on other websites may be slow or blocked: wait a few seconds, then draw the poster without them. */
const withTimeout = <T>(p: Promise<T | null>, ms: number): Promise<T | null> => Promise.race([p, new Promise<null>((r) => setTimeout(() => r(null), ms))]);

export async function renderSoldPoster(d: SoldPosterData, followLines: string[]): Promise<HTMLCanvasElement> {
  const [fonts, logo, photo, teamLogo] = await Promise.all([
    pageFonts(), loadImage("/images/gpl-logo-hd.png"),
    d.photoUrl ? withTimeout(loadImage(d.photoUrl, true), 6000) : Promise.resolve(null),
    d.team.logoUrl ? withTimeout(loadImage(d.team.logoUrl, true), 6000) : Promise.resolve(null),
  ]);
  const canvas = document.createElement("canvas");
  canvas.width = CARD_W; canvas.height = CARD_H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("This browser cannot draw the image.");
  drawSoldPoster(ctx, d, { logo, photo, teamLogo, fonts, followLines });
  return canvas;
}

export async function downloadSoldPoster(d: SoldPosterData, followLines: string[]): Promise<void> {
  const canvas = await renderSoldPoster(d, followLines);
  downloadBlob(await canvasToBlob(canvas, "image/png"), posterFilename(d));
}

// Re-exported for the preview script and tests.
export { EMOJI_FONT, rr };
