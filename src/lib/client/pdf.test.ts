import { describe, expect, it } from "vitest";
import { jpegPagesToPdf } from "./pdf";

const jpeg = (n: number) => new Uint8Array([0xff, 0xd8, 0xff, 0xe0, ...Array.from({ length: n }, (_, i) => i % 251), 0xff, 0xd9]);
const text = (b: Uint8Array) => new TextDecoder("latin1").decode(b);

describe("jpegPagesToPdf", () => {
  const pdf = jpegPagesToPdf([{ jpeg: jpeg(500), width: 1754, height: 1240 }, { jpeg: jpeg(40), width: 1754, height: 1240 }], 842, 595);
  const t = text(pdf);
  it("is a well-formed PDF", () => {
    expect(t.startsWith("%PDF-1.4")).toBe(true);
    expect(t.trimEnd().endsWith("%%EOF")).toBe(true);
    expect(t).toContain("/Count 2");
    expect(t).toContain("/Filter /DCTDecode");
  });
  it("has an xref table whose offsets point at the right objects", () => {
    const start = Number(/startxref\n(\d+)/.exec(t)![1]);
    expect(t.slice(start, start + 4)).toBe("xref");
    const entries = [...t.slice(start).matchAll(/(\d{10}) 00000 n /g)].map((m) => Number(m[1]));
    expect(entries).toHaveLength(8);
    entries.forEach((off, i) => expect(t.slice(off, off + 8)).toMatch(new RegExp(`^${i + 1} 0 obj`)));
  });
  it("stores the image bytes untouched and declares the right stream length", () => {
    const m = /\/Length 506 >>\nstream\n/.exec(t)!;
    const at = m.index + m[0].length;
    expect(Array.from(pdf.slice(at, at + 4))).toEqual([0xff, 0xd8, 0xff, 0xe0]);
  });
  it("refuses an empty document", () => expect(() => jpegPagesToPdf([], 842, 595)).toThrow());
});
