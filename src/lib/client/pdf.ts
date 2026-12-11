/**
 * A tiny PDF writer: one full-page JPEG per page. Text is drawn on a canvas by the browser first (so Bengali is shaped
 * correctly, which PDF libraries without a shaping engine cannot do), then packed into a standard PDF 1.4 file.
 * No dependencies. `pageW`/`pageH` are PDF points (A4 landscape = 842 x 595).
 */
export interface PdfPage { jpeg: Uint8Array; width: number; height: number }

export function jpegPagesToPdf(pages: PdfPage[], pageW: number, pageH: number): Uint8Array {
  if (pages.length === 0) throw new Error("A PDF needs at least one page.");
  const enc = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [];
  let size = 0;
  const push = (b: Uint8Array) => { chunks.push(b); size += b.length; };
  const str = (t: string) => push(enc.encode(t));
  // Object numbers: 1 catalog, 2 page tree, then per page: page, image, content.
  const pageObj = (i: number) => 3 + i * 3;
  const begin = (n: number) => { offsets[n] = size; str(`${n} 0 obj\n`); };

  str("%PDF-1.4\n"); push(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));
  begin(1); str("<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");
  begin(2); str(`<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${pageObj(i)} 0 R`).join(" ")}] >>\nendobj\n`);
  pages.forEach((p, i) => {
    const n = pageObj(i);
    begin(n); str(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Resources << /XObject << /Im0 ${n + 1} 0 R >> >> /Contents ${n + 2} 0 R >>\nendobj\n`);
    begin(n + 1); str(`<< /Type /XObject /Subtype /Image /Width ${p.width} /Height ${p.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.length} >>\nstream\n`);
    push(p.jpeg); str("\nendstream\nendobj\n");
    const content = `q ${pageW} 0 0 ${pageH} 0 0 cm /Im0 Do Q`;
    begin(n + 2); str(`<< /Length ${content.length} >>\nstream\n${content}\nendstream\nendobj\n`);
  });
  const total = 3 + pages.length * 3;
  const xref = size;
  str(`xref\n0 ${total}\n0000000000 65535 f \n`);
  for (let n = 1; n < total; n++) str(`${String(offsets[n]).padStart(10, "0")} 00000 n \n`);
  str(`trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);

  const out = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) { out.set(c, at); at += c.length; }
  return out;
}
