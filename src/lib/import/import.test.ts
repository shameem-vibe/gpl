import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { parseCsv } from "@/lib/import/csv";
import { mapTable, PLAYER_TEMPLATE_CSV, validatePlayerRow } from "@/lib/import/players";
import { IMPORT_LIMITS, ImportFileError, type Table } from "@/lib/import/table";
import { parseXlsx } from "@/lib/import/xlsx";

describe("CSV reader", () => {
  it("reads plain rows, CRLF and LF", () => expect(parseCsv("a,b\r\n1,2\n3,4")).toEqual([["a", "b"], ["1", "2"], ["3", "4"]]));
  it("handles quotes, doubled quotes, commas and line breaks inside quotes", () => {
    expect(parseCsv('name,bio\n"Rahim, Md","He said ""hi""\nsecond line"')).toEqual([["name", "bio"], ["Rahim, Md", 'He said "hi"\nsecond line']]);
  });
  it("strips a byte-order mark (Excel's 'CSV UTF-8')", () => expect(parseCsv("\uFEFFname,age\nA,1")[0]).toEqual(["name", "age"]));
  it.each([[";", "a;b\n1;2"], ["\t", "a\tb\n1\t2"]])("detects the %j delimiter", (_d, text) => expect(parseCsv(text)).toEqual([["a", "b"], ["1", "2"]]));
  it("keeps blank lines as empty rows so row numbers match the spreadsheet", () => {
    const t = parseCsv("a,b\n\n1,2\n   ,  \n3,4");
    expect(t.map((r) => r.length)).toEqual([2, 0, 2, 0, 2]);
    expect(t[4]).toEqual(["3", "4"]);
  });
  it("trims unquoted cells but keeps the spaces inside quoted ones", () => expect(parseCsv('a,b\n  x  ," y "')[1]).toEqual(["x", " y "]));
  it("keeps Bangla text intact", () => expect(parseCsv("নাম,গ্রাম\nরহিম,গোবিন্দপুর")[1]).toEqual(["রহিম", "গোবিন্দপুর"]));
  it("rejects an empty file, an unclosed quote and oversized cells", () => {
    expect(() => parseCsv("")).toThrow(ImportFileError);
    expect(() => parseCsv('a,b\n"oops,1')).toThrow(/never closed/);
    expect(() => parseCsv(`a\n${"x".repeat(IMPORT_LIMITS.maxCellChars + 1)}`)).toThrow(/longer than/);
  });
  it("rejects a file with too many rows", () => {
    expect(() => parseCsv(["a", ...Array.from({ length: IMPORT_LIMITS.maxRows + 2 }, (_, i) => String(i + 1))].join("\n"))).toThrow(/more than/);
  });
});

/** Builds a real .xlsx (zip of XML parts) the way Excel does. */
function xlsx(rows: (string | number | null | { inline: string })[][], opts: { sheetName?: string; rowNumbers?: number[] } = {}): Uint8Array {
  const strings: string[] = [];
  const sst = (s: string) => { let i = strings.indexOf(s); if (i < 0) { strings.push(s); i = strings.length - 1; } return i; };
  const col = (n: number) => String.fromCharCode(65 + n);
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const sheetRows = rows.map((r, ri) => {
    const cells = r.map((v, ci) => {
      const ref = `${col(ci)}${(opts.rowNumbers?.[ri] ?? ri + 1)}`;
      if (v === null) return `<c r="${ref}"/>`;
      if (typeof v === "number") return `<c r="${ref}"><v>${v}</v></c>`;
      if (typeof v === "object") return `<c r="${ref}" t="inlineStr"><is><t>${esc(v.inline)}</t></is></c>`;
      return `<c r="${ref}" t="s"><v>${sst(v)}</v></c>`;
    }).join("");
    return `<row r="${opts.rowNumbers?.[ri] ?? ri + 1}">${cells}</row>`;
  }).join("");
  const sstXml = `<?xml version="1.0"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${strings.map((s) => `<si><t xml:space="preserve">${esc(s)}</t></si>`).join("")}</sst>`;
  return zipSync({
    "[Content_Types].xml": strToU8("<Types/>"),
    "xl/workbook.xml": strToU8(`<workbook xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${opts.sheetName ?? "Players"}" sheetId="1" r:id="rId7"/></sheets></workbook>`),
    "xl/_rels/workbook.xml.rels": strToU8(`<Relationships><Relationship Id="rId7" Type="worksheet" Target="worksheets/sheet3.xml"/></Relationships>`),
    "xl/sharedStrings.xml": strToU8(sstXml),
    "xl/worksheets/sheet3.xml": strToU8(`<worksheet><sheetData>${sheetRows}</sheetData></worksheet>`),
    "xl/worksheets/sheet1.xml": strToU8(`<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>WRONG SHEET</t></is></c></row></sheetData></worksheet>`),
  });
}

describe("Excel (.xlsx) reader", () => {
  it("reads shared strings, numbers and inline strings from the sheet the workbook points at", () => {
    const t = parseXlsx(xlsx([["Name", "Phone", "Age"], ["Rahim", 1712345678, 24], [{ inline: "Karim" }, null, 30]]));
    expect(t).toEqual([["Name", "Phone", "Age"], ["Rahim", 1712345678, 24], ["Karim", null, 30]]);
  });
  it("decodes XML entities and Bangla text", () => expect(parseXlsx(xlsx([["A & B <c>", "রহিম"]]))[0]).toEqual(["A & B <c>", "রহিম"]));
  it("keeps blank rows so row numbers match Excel", () => {
    const t = parseXlsx(xlsx([["h"], ["x"]], { rowNumbers: [1, 4] }));
    expect(t.length).toBe(4);
    expect(t[3]).toEqual(["x"]);
    expect(t[1]).toEqual([]);
  });
  it("rejects files that are not workbooks", () => {
    expect(() => parseXlsx(strToU8("name,age\nA,1"))).toThrow(ImportFileError);
    expect(() => parseXlsx(zipSync({ "hello.txt": strToU8("hi") }))).toThrow(/valid \.xlsx/);
    expect(() => parseXlsx(new Uint8Array(0))).toThrow(ImportFileError);
  });
  it("rejects an empty sheet", () => expect(() => parseXlsx(xlsx([]))).toThrow(/empty/));
  it("ignores formulas' text and never needs anything beyond the stored values", () => {
    const bytes = zipSync({
      "xl/workbook.xml": strToU8(`<workbook><sheets><sheet name="S" sheetId="1"/></sheets></workbook>`),
      "xl/worksheets/sheet1.xml": strToU8(`<worksheet><sheetData><row r="1"><c r="A1" t="str"><f>HYPERLINK("http://x")</f><v>cached</v></c></row></sheetData></worksheet>`),
    });
    expect(parseXlsx(bytes)).toEqual([["cached"]]);
  });
});

const HEADER = ["Name", "DOB", "Mobile", "Village", "Role"];
const mapped = (rows: Table) => mapTable([HEADER, ...rows]);

describe("column mapping", () => {
  it("recognises friendly and alternative header names, in any order and case", () => {
    const m = mapTable([["  PHONE ", "player name", "Date of Birth", "Area", "Playing Role", "Bat", "Bowling", "Shirt No", "Notes"], ["01712345678", "Rahim", "15/03/2001", "Gobindapur", "Batter", "Left", "Right-arm fast", "7", "x"]]);
    expect(m.missingRequired).toEqual([]);
    expect(m.ignored).toEqual(["Notes"]);
    expect(m.rows[0]).toEqual({ line: 2, values: { phoneNumber: "01712345678", fullName: "Rahim", dateOfBirth: "15/03/2001", village: "Gobindapur", playingRole: "Batter", battingStyle: "Left", bowlingStyle: "Right-arm fast", jerseyNumber: "7" } });
  });
  it("lists the required columns that are missing", () => expect(mapTable([["Name", "Village"], ["a", "b"]]).missingRequired).toEqual(["dateOfBirth", "phoneNumber", "playingRole"]));
  it("uses the first column when two map to the same field", () => {
    const m = mapTable([["Name", "Player", "DOB", "Phone", "Village", "Role"], ["First", "Second", "01/01/2000", "01712345678", "V", "bowler"]]);
    expect(m.rows[0]!.values.fullName).toBe("First");
    expect(m.ignored).toEqual(["Player"]);
  });
  it("skips blank rows but keeps the real row numbers", () => {
    const m = mapTable([HEADER, ["A Name", "01/01/2000", "01712345678", "V", "bowler"], [], [null, null, null, null, null], ["B Name", "01/01/2000", "01812345678", "V", "bowler"]]);
    expect(m.rows.map((r) => r.line)).toEqual([2, 5]);
  });
  it("turns Excel date serial numbers and number-typed phones into text", () => {
    const m = mapped([["Karim", 36526, 1712345678, "V", "bowler"]]);
    expect(m.rows[0]!.values.dateOfBirth).toBe("2000-01-01");
    expect(m.rows[0]!.values.phoneNumber).toBe("1712345678");
  });
});

describe("row validation", () => {
  const good = { fullName: "Rahim Uddin", dateOfBirth: "15/03/2001", phoneNumber: "01712345678", village: "Gobindapur", playingRole: "All-rounder" };
  it("accepts a minimal row and applies the documented defaults", () => {
    const r = validatePlayerRow(good);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.data).toMatchObject({ fullName: "Rahim Uddin", dateOfBirth: "2001-03-15", phoneNumber: "01712345678", address: "Gobindapur", battingStyle: "right_hand", bowlingStyle: "none", playingRole: "all_rounder", jerseyNumber: null, email: null });
      expect(r.warnings.length).toBe(2);
    }
  });
  it("restores the leading zero Excel removes, and removes +88 and spaces", () => {
    for (const p of ["1712345678", "+8801712345678", "017 1234-5678", "8801712345678"]) {
      const r = validatePlayerRow({ ...good, phoneNumber: p });
      expect(r.ok && r.data.phoneNumber, p).toBe("01712345678");
    }
  });
  it.each([["15/03/2001", "2001-03-15"], ["2001-03-15", "2001-03-15"], ["5/3/2001", "2001-03-05"], ["15-03-2001", "2001-03-15"], ["2001-03-15T00:00:00", "2001-03-15"]])("reads the date %s as %s", (input, out) => {
    const r = validatePlayerRow({ ...good, dateOfBirth: input });
    expect(r.ok && r.data.dateOfBirth).toBe(out);
  });
  it("never guesses between DD/MM and MM/DD: 03/25/2001 is an error, not 25 March", () => {
    const r = validatePlayerRow({ ...good, dateOfBirth: "03/25/2001" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.join(" ")).toMatch(/not a real date/);
  });
  it.each(["31/02/2001", "2001-13-01", "tomorrow", "2001", "32/01/2001"])("rejects the impossible date %s", (d) => expect(validatePlayerRow({ ...good, dateOfBirth: d }).ok).toBe(false));
  it("rejects an age outside 8 to 80 with a clear message", () => {
    const r = validatePlayerRow({ ...good, dateOfBirth: "01/01/2024" });
    expect(!r.ok && r.errors.join(" ")).toMatch(/age between 8 and 80/);
  });
  it.each([["Batter", "batsman"], ["BOWLER", "bowler"], ["all rounder", "all_rounder"], ["All-rounder", "all_rounder"], ["WK", "wicketkeeper"], ["Wicket-keeper", "wicketkeeper"], ["wicketkeeper batsman", "wicketkeeper"]])("reads the role %s", (input, out) => {
    const r = validatePlayerRow({ ...good, playingRole: input });
    expect(r.ok && r.data.playingRole).toBe(out);
  });
  it.each([["Right-arm fast", "right_arm_fast"], ["left arm spin", "left_arm_spin"], ["Not applicable", "none"], ["-", "none"], ["N/A", "none"], ["Right-arm off-break", "right_arm_offbreak"], ["right arm offspin", "right_arm_offbreak"]])("reads the bowling style %s", (input, out) => {
    const r = validatePlayerRow({ ...good, bowlingStyle: input });
    expect(r.ok && r.data.bowlingStyle).toBe(out);
  });
  it("reports every problem in a row at once, in plain words", () => {
    const r = validatePlayerRow({ fullName: "X", dateOfBirth: "bad", phoneNumber: "123", village: "", playingRole: "goalkeeper", battingStyle: "ambidextrous" });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      const t = r.errors.join(" | ");
      expect(t).toMatch(/Date of birth/); expect(t).toMatch(/Playing role "goalkeeper"/); expect(t).toMatch(/Batting style "ambidextrous"/);
      expect(t).toMatch(/Mobile number/); expect(t).toMatch(/Full name/); expect(t).toMatch(/Village/);
    }
  });
  it("rejects unsafe photo links and out-of-range jersey numbers", () => {
    expect(validatePlayerRow({ ...good, profileImageUrl: "javascript:alert(1)" }).ok).toBe(false);
    expect(validatePlayerRow({ ...good, profileImageUrl: "http://example.com/a.jpg" }).ok).toBe(false);
    expect(validatePlayerRow({ ...good, jerseyNumber: "100" }).ok).toBe(false);
    expect(validatePlayerRow({ ...good, jerseyNumber: "x" }).ok).toBe(false);
    expect(validatePlayerRow({ ...good, profileImageUrl: "https://res.cloudinary.com/x/a.jpg", jerseyNumber: "7" }).ok).toBe(true);
  });
  it("does not let a spreadsheet formula text through as a name or village", () => {
    const r = validatePlayerRow({ ...good, fullName: "=HYPERLINK(\"http://evil\")" });
    expect(r.ok && r.data.fullName).toBe('=HYPERLINK("http://evil")');   // stored as plain text; it is only ever rendered as text, and exports escape it
  });
});

describe("the downloadable template", () => {
  it("imports cleanly: every example row is valid", () => {
    const m = mapTable(parseCsv(PLAYER_TEMPLATE_CSV));
    expect(m.missingRequired).toEqual([]);
    expect(m.ignored).toEqual([]);
    expect(m.rows).toHaveLength(2);
    for (const r of m.rows) expect(validatePlayerRow(r.values).ok, JSON.stringify(r)).toBe(true);
  });
});
