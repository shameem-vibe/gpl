import { unzipSync } from "fflate";
import { IMPORT_LIMITS, ImportFileError, type Cell, type Table } from "@/lib/import/table";

/**
 * Minimal, dependency-light .xlsx reader (the first worksheet only). An .xlsx file is a zip of XML parts; only the four parts
 * needed are unzipped, each capped in size so a "zip bomb" cannot exhaust memory. Formulas are read as their cached value and
 * nothing is ever executed. Dates arrive as Excel serial numbers (the import maps them where a date is expected).
 */
const MAX_PART_BYTES = 20 * 1024 * 1024;
const WANTED = /^xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|worksheets\/[^/]+\.xml)$/;

const decodeEntities = (s: string) =>
  s.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, (_, e: string) => {
    if (e === "amp") return "&"; if (e === "lt") return "<"; if (e === "gt") return ">"; if (e === "quot") return '"'; if (e === "apos") return "'";
    const code = e[1] === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
    return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
  });
const text = (bytes: Uint8Array | undefined) => (bytes ? new TextDecoder("utf-8").decode(bytes) : "");
const textOf = (xml: string) => [...xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, "").matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map((m) => decodeEntities(m[1] ?? "")).join("");
const attr = (attrs: string, name: string) => new RegExp(`\\b${name}="([^"]*)"`).exec(attrs)?.[1];

/** "AB12" -> zero-based column 27 */
function columnIndex(ref: string): number {
  const letters = /^[A-Z]+/.exec(ref.toUpperCase())?.[0] ?? "";
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

export function parseXlsx(data: Uint8Array): Table {
  let parts: Record<string, Uint8Array>;
  try {
    parts = unzipSync(data, { filter: (f) => WANTED.test(f.name) && f.originalSize <= MAX_PART_BYTES });
  } catch { throw new ImportFileError("This does not look like a valid .xlsx file. Save it as .xlsx (or CSV) and try again."); }
  if (!parts["xl/workbook.xml"]) throw new ImportFileError("This does not look like a valid .xlsx file. Save it as .xlsx (or CSV) and try again.");

  // First sheet: workbook.xml names it by relationship id; the relationships file gives the part name.
  const wb = text(parts["xl/workbook.xml"]);
  const rid = /<sheet\b[^>]*\br:id="([^"]+)"/.exec(wb)?.[1];
  let sheetPath = "xl/worksheets/sheet1.xml";
  if (rid) {
    const rels = text(parts["xl/_rels/workbook.xml.rels"]);
    for (const m of rels.matchAll(/<Relationship\b([^>]*)\/?>/g)) {
      if (attr(m[1] ?? "", "Id") === rid) { const t = attr(m[1] ?? "", "Target"); if (t) sheetPath = t.startsWith("/") ? t.slice(1) : `xl/${t}`; }
    }
  }
  const sheet = parts[sheetPath] ?? parts["xl/worksheets/sheet1.xml"];
  if (!sheet) throw new ImportFileError("The workbook has no readable worksheet.");

  const shared = [...text(parts["xl/sharedStrings.xml"]).matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)].map((m) => textOf(m[1] ?? ""));
  const xml = text(sheet);
  const rows: Table = [];
  let filled = 0;
  for (const rowMatch of xml.matchAll(/<row\b[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const cells: Cell[] = [];
    for (const c of (rowMatch[1] ?? "").matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = c[1] ?? "", body = c[2] ?? "";
      const col = columnIndex(attr(attrs, "r") ?? "");
      if (col < 0 || col >= IMPORT_LIMITS.maxColumns) continue;
      const type = attr(attrs, "t");
      const v = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(body)?.[1];
      let value: Cell = null;
      if (type === "inlineStr") value = textOf(body);
      else if (v !== undefined) {
        if (type === "s") value = shared[Number(v)] ?? "";
        else if (type === "str" || type === "e") value = decodeEntities(v);
        else if (type === "b") value = v === "1";
        else { const n = Number(v); value = Number.isFinite(n) ? n : decodeEntities(v); }
      }
      if (typeof value === "string" && value.length > IMPORT_LIMITS.maxCellChars) throw new ImportFileError(`A cell is longer than ${IMPORT_LIMITS.maxCellChars} characters.`);
      while (cells.length < col) cells.push(null);
      cells[col] = value;
    }
    const rowNo = Number(attr(rowMatch[0].slice(0, rowMatch[0].indexOf(">") + 1), "r"));
    const at = Number.isInteger(rowNo) && rowNo > 0 ? rowNo - 1 : rows.length;
    if (at > IMPORT_LIMITS.maxRows + 1) throw new ImportFileError(`The file has more than ${IMPORT_LIMITS.maxRows} players. Split it into smaller files.`);
    while (rows.length < at) rows.push([]);        // keep blank rows so row numbers match the spreadsheet
    if (cells.some((v) => v !== null && v !== "")) { rows[at] = cells; filled++; }
  }
  if (!filled) throw new ImportFileError("The first worksheet is empty.");
  return rows;
}
