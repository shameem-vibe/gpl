import { jpegPagesToPdf } from "@/lib/client/pdf";
import { canvasToBlob, pageFonts, type CardFonts } from "@/lib/client/match-card";

/**
 * Turns a table (a header row plus rows of text) into a landscape A4 PDF. Pages are drawn on a canvas, so Bengali names
 * come out correctly, and the table is split across as many pages as it needs, repeating the header on each.
 */
export interface TableSpec { title: string; subtitle: string; header: string[]; rows: string[][] }
type Ctx = CanvasRenderingContext2D;

export const PAGE_W = 1754, PAGE_H = 1240; // A4 landscape at 150 dpi
const M = 60, TOP = 168, HEAD_H = 48, ROW_H = 40, FOOT = 64;
export const ROWS_PER_PAGE = Math.floor((PAGE_H - TOP - HEAD_H - FOOT) / ROW_H);
const GOLD = "#B8902C", INK = "#0B1A13", MUTE = "#5C6B63";

export const pageCount = (rows: number) => Math.max(1, Math.ceil(rows / ROWS_PER_PAGE));
const isNumeric = (spec: TableSpec, c: number) => spec.rows.length > 0 && spec.rows.every((r) => r[c] === "" || /^-?[\d,.]+$/.test(r[c] ?? ""));

function widths(c: Ctx, spec: TableSpec, fonts: CardFonts): number[] {
  const avail = PAGE_W - M * 2, pad = 36;
  const raw = spec.header.map((h, i) => {
    c.font = `600 22px ${fonts.text}`; let w = c.measureText(h).width;
    c.font = `400 22px ${fonts.text}`;
    for (const r of spec.rows) w = Math.max(w, c.measureText(r[i] ?? "").width);
    return Math.min(w, 560) + pad;
  });
  const sum = raw.reduce((a, b) => a + b, 0);
  const k = avail / sum;
  return raw.map((w) => Math.max(70, w * k));
}

function cell(c: Ctx, t: string, x: number, y: number, w: number, o: { right: boolean; weight: number; color: string; fonts: CardFonts }) {
  c.font = `${o.weight} 22px ${o.fonts.text}`; c.fillStyle = o.color; c.textBaseline = "alphabetic";
  let out = t;
  if (c.measureText(out).width > w - 28) { while (out.length > 1 && c.measureText(`${out}…`).width > w - 28) out = out.slice(0, -1); out += "…"; }
  c.textAlign = o.right ? "right" : "left";
  c.fillText(out, o.right ? x + w - 14 : x + 14, y);
}

export function drawTablePage(c: Ctx, spec: TableSpec, fonts: CardFonts, page: number, pages: number, colW: number[]): void {
  c.fillStyle = "#FFFFFF"; c.fillRect(0, 0, PAGE_W, PAGE_H);
  c.fillStyle = GOLD; c.fillRect(0, 0, PAGE_W, 14);
  c.textAlign = "left"; c.textBaseline = "alphabetic";
  c.font = `600 44px ${fonts.text}`; c.fillStyle = INK; c.fillText(spec.title, M, 84);
  c.font = `400 24px ${fonts.text}`; c.fillStyle = MUTE; c.fillText(spec.subtitle, M, 124);
  c.font = `600 26px ${fonts.text}`; c.fillStyle = GOLD; c.textAlign = "right"; c.fillText("GPL", PAGE_W - M, 84);

  let x = M;
  c.fillStyle = INK; c.fillRect(M, TOP, PAGE_W - M * 2, HEAD_H);
  spec.header.forEach((h, i) => { cell(c, h, x, TOP + 32, colW[i]!, { right: isNumeric(spec, i), weight: 600, color: "#FFFFFF", fonts }); x += colW[i]!; });
  const rows = spec.rows.slice(page * ROWS_PER_PAGE, (page + 1) * ROWS_PER_PAGE);
  rows.forEach((r, k) => {
    const y = TOP + HEAD_H + k * ROW_H;
    if (k % 2 === 1) { c.fillStyle = "#F3F5F2"; c.fillRect(M, y, PAGE_W - M * 2, ROW_H); }
    let cx = M;
    r.forEach((t, i) => { cell(c, t, cx, y + 28, colW[i]!, { right: isNumeric(spec, i), weight: 400, color: INK, fonts }); cx += colW[i]!; });
  });
  if (!spec.rows.length) { c.font = `400 26px ${fonts.text}`; c.fillStyle = MUTE; c.textAlign = "left"; c.fillText("No records.", M + 14, TOP + HEAD_H + 40); }
  c.strokeStyle = "#D8DDD9"; c.lineWidth = 2; c.beginPath(); c.moveTo(M, TOP + HEAD_H + rows.length * ROW_H); c.lineTo(PAGE_W - M, TOP + HEAD_H + rows.length * ROW_H); c.stroke();
  c.font = `400 20px ${fonts.text}`; c.fillStyle = MUTE; c.textAlign = "left"; c.fillText(`${spec.rows.length} record${spec.rows.length === 1 ? "" : "s"}`, M, PAGE_H - 28);
  c.textAlign = "right"; c.fillText(`Page ${page + 1} of ${pages}`, PAGE_W - M, PAGE_H - 28);
}

export async function renderTablePdf(spec: TableSpec): Promise<Blob> {
  const fonts = await pageFonts();
  const canvas = document.createElement("canvas");
  canvas.width = PAGE_W; canvas.height = PAGE_H;
  const c = canvas.getContext("2d");
  if (!c) throw new Error("This browser cannot create the PDF.");
  const colW = widths(c, spec, fonts);
  const pages = pageCount(spec.rows.length);
  const parts = [];
  for (let p = 0; p < pages; p++) {
    drawTablePage(c, spec, fonts, p, pages, colW);
    const blob = await canvasToBlob(canvas, "image/jpeg", 0.88);
    parts.push({ jpeg: new Uint8Array(await blob.arrayBuffer()), width: PAGE_W, height: PAGE_H });
  }
  return new Blob([jpegPagesToPdf(parts, 842, 595) as BlobPart], { type: "application/pdf" });
}
