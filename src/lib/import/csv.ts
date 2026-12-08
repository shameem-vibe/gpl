import { IMPORT_LIMITS, ImportFileError, type Table } from "@/lib/import/table";

const DELIMITERS = [",", ";", "\t"] as const;

/** The delimiter that appears most on the header line (outside quotes). Excel in many regions saves CSV with ";". */
function detectDelimiter(text: string): string {
  const counts: Record<string, number> = { ",": 0, ";": 0, "\t": 0 };
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (c === '"') quoted = !quoted;
    else if (!quoted && (c === "\n" || c === "\r")) break;
    else if (!quoted && c in counts) counts[c]!++;
  }
  return DELIMITERS.reduce((best, d) => ((counts[d] ?? 0) > (counts[best] ?? 0) ? d : best), ",");
}

/**
 * RFC 4180 parser: quoted fields, doubled quotes, line breaks inside quotes, CRLF / LF / CR, a leading byte-order mark, and
 * comma, semicolon or tab separators. Blank lines are kept as empty rows so that row numbers match what the person sees in their
 * spreadsheet program (the header is row 1). Throws ImportFileError for files that are too large or malformed.
 */
export function parseCsv(input: string): Table {
  const text = input.charCodeAt(0) === 0xfeff ? input.slice(1) : input;
  if (!text.trim()) throw new ImportFileError("The file is empty.");
  const delim = detectDelimiter(text);
  const rows: Table = [];
  let filled = 0, row: string[] = [], field = "", quoted = false, i = 0, wasQuoted = false;
  const endField = () => {
    if (field.length > IMPORT_LIMITS.maxCellChars) throw new ImportFileError(`A cell is longer than ${IMPORT_LIMITS.maxCellChars} characters.`);
    row.push(wasQuoted ? field : field.trim()); field = ""; wasQuoted = false;
  };
  const endRow = () => {
    endField();
    if (row.some((c) => c !== "")) {
      if (row.length > IMPORT_LIMITS.maxColumns) throw new ImportFileError(`The file has more than ${IMPORT_LIMITS.maxColumns} columns.`);
      filled++;
      if (filled > IMPORT_LIMITS.maxRows + 1) throw new ImportFileError(`The file has more than ${IMPORT_LIMITS.maxRows} players. Split it into smaller files.`);
      rows.push(row);
    } else rows.push([]);
    row = [];
  };
  while (i < text.length) {
    const c = text[i]!;
    if (quoted) {
      if (c === '"') { if (text[i + 1] === '"') { field += '"'; i += 2; continue; } quoted = false; i++; continue; }
      field += c; i++; continue;
    }
    if (c === '"' && field === "") { quoted = true; wasQuoted = true; i++; continue; }
    if (c === delim) { endField(); i++; continue; }
    if (c === "\r") { endRow(); i += text[i + 1] === "\n" ? 2 : 1; continue; }
    if (c === "\n") { endRow(); i++; continue; }
    field += c; i++;
  }
  if (quoted) throw new ImportFileError("The file has a quote that is never closed.");
  if (field !== "" || row.length) endRow();
  if (!rows.some((r) => r.length)) throw new ImportFileError("The file has no rows.");
  return rows;
}
