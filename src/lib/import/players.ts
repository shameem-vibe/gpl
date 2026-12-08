import { BATTING_STYLE_LABELS, BOWLING_STYLE_LABELS, PLAYING_ROLE_LABELS } from "@/lib/constants/league";
import type { Cell, Table } from "@/lib/import/table";
import { createPlayerSchema } from "@/lib/validation/league";
import { BATTING_STYLES, BOWLING_STYLES, PLAYING_ROLES } from "@/types/league";

/**
 * Player list import (CSV / Excel). Pure functions shared by the browser (preview) and the server (the real check). The server
 * never trusts the browser's result: it re-runs `validatePlayerRow` on the raw values and the real `createPlayerSchema`.
 */
export const PLAYER_FIELDS = [
  "fullName", "dateOfBirth", "phoneNumber", "email", "address", "village", "battingStyle", "bowlingStyle", "playingRole",
  "jerseyNumber", "biography", "previousExperience", "profileImageUrl",
] as const;
export type PlayerField = (typeof PLAYER_FIELDS)[number];
/** Columns the file must have. Address, batting and bowling style may be left out (see defaults below). */
export const REQUIRED_COLUMNS: readonly PlayerField[] = ["fullName", "dateOfBirth", "phoneNumber", "village", "playingRole"];

export const FIELD_LABELS: Record<PlayerField, string> = {
  fullName: "Full name", dateOfBirth: "Date of birth", phoneNumber: "Mobile number", email: "Email", address: "Address", village: "Village",
  battingStyle: "Batting style", bowlingStyle: "Bowling style", playingRole: "Playing role", jerseyNumber: "Jersey number",
  biography: "Biography", previousExperience: "Previous experience", profileImageUrl: "Photo link",
};

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const ALIASES: Record<PlayerField, string[]> = {
  fullName: ["fullname", "name", "playername", "player", "playerfullname"],
  dateOfBirth: ["dateofbirth", "dob", "birthdate", "birthday", "born", "dateofbirthddmmyyyy"],
  phoneNumber: ["phonenumber", "phone", "mobile", "mobilenumber", "mobileno", "contact", "contactnumber", "cell", "cellnumber", "phoneno"],
  email: ["email", "emailaddress", "mail"],
  address: ["address", "fulladdress", "homeaddress"],
  village: ["village", "area", "town", "location", "villagename"],
  battingStyle: ["battingstyle", "batting", "bat", "bats", "batstyle", "batsstyle", "battinghand"],
  bowlingStyle: ["bowlingstyle", "bowling", "bowlstyle", "bowltype", "bowlingtype"],
  playingRole: ["playingrole", "role", "position", "playertype", "type", "specialty", "speciality"],
  jerseyNumber: ["jerseynumber", "jersey", "jerseyno", "shirtnumber", "shirtno"],
  biography: ["biography", "bio", "about"],
  previousExperience: ["previousexperience", "experience", "history"],
  profileImageUrl: ["profileimageurl", "photo", "photourl", "image", "imageurl", "picture", "photolink"],
};
const HEADER_TO_FIELD = new Map<string, PlayerField>(PLAYER_FIELDS.flatMap((f) => [[norm(f), f] as const, ...ALIASES[f].map((a) => [a, f] as const)]));

export interface PlayerImportRow { /** Row number in the file as the person sees it (the header is row 1). */ line: number; values: Partial<Record<PlayerField, string>> }
export interface MappedTable {
  rows: PlayerImportRow[];
  /** Columns that were recognised, as "header in the file" -> field. */
  recognised: { header: string; field: PlayerField }[];
  /** Columns that were ignored because they are not player fields. */
  ignored: string[];
  missingRequired: PlayerField[];
}

/** Excel stores dates as days since 1899-12-30. */
function serialToIso(n: number): string | null {
  if (!Number.isFinite(n) || n < 1 || n > 80_000) return null;
  return new Date(Date.UTC(1899, 11, 30) + Math.round(n) * 86_400_000).toISOString().slice(0, 10);
}

function cellText(field: PlayerField, c: Cell): string {
  if (c === null || typeof c === "boolean") return "";
  if (typeof c === "number") {
    if (field === "dateOfBirth") return serialToIso(c) ?? String(c);
    return String(c);
  }
  return c.replace(/\s+/g, " ").trim();
}

/** Turns a parsed file into rows keyed by field. Row 1 is the header; blank rows are skipped but keep their numbers. */
export function mapTable(table: Table): MappedTable {
  const header = table[0] ?? [];
  const columns: { index: number; field: PlayerField }[] = [];
  const recognised: MappedTable["recognised"] = [], ignored: string[] = [];
  const seen = new Set<PlayerField>();
  header.forEach((h, index) => {
    const raw = h === null ? "" : String(h).trim();
    if (!raw) return;
    const field = HEADER_TO_FIELD.get(norm(raw));
    if (!field || seen.has(field)) { ignored.push(raw); return; }       // unknown, or a second column for the same field: first one wins
    seen.add(field); columns.push({ index, field }); recognised.push({ header: raw, field });
  });
  const rows: PlayerImportRow[] = [];
  for (let i = 1; i < table.length; i++) {
    const r = table[i] ?? [];
    const values: PlayerImportRow["values"] = {};
    for (const { index, field } of columns) { const t = cellText(field, r[index] ?? null); if (t) values[field] = t; }
    if (Object.keys(values).length) rows.push({ line: i + 1, values });
  }
  return { rows, recognised, ignored, missingRequired: REQUIRED_COLUMNS.filter((f) => !seen.has(f)) };
}

// ---------- value normalisation ----------
const ROLE_ALIASES: Record<string, (typeof PLAYING_ROLES)[number]> = {
  batsman: "batsman", batter: "batsman", bat: "batsman", batting: "batsman", opener: "batsman", toporderbatsman: "batsman",
  bowler: "bowler", bowl: "bowler", bowling: "bowler", fastbowler: "bowler", spinner: "bowler", spinbowler: "bowler",
  allrounder: "all_rounder", ar: "all_rounder", allround: "all_rounder", allroundplayer: "all_rounder",
  wicketkeeper: "wicketkeeper", keeper: "wicketkeeper", wk: "wicketkeeper", wicketkeeperbatsman: "wicketkeeper", wicketkeeperbatter: "wicketkeeper",
};
for (const r of PLAYING_ROLES) { ROLE_ALIASES[norm(r)] = r; ROLE_ALIASES[norm(PLAYING_ROLE_LABELS[r])] = r; }

const BAT_ALIASES: Record<string, (typeof BATTING_STYLES)[number]> = { r: "right_hand", rhb: "right_hand", right: "right_hand", righthand: "right_hand", righthanded: "right_hand", righthandbat: "right_hand", righthandbatsman: "right_hand", l: "left_hand", lhb: "left_hand", left: "left_hand", lefthand: "left_hand", lefthanded: "left_hand", lefthandbat: "left_hand", lefthandbatsman: "left_hand" };
for (const b of BATTING_STYLES) { BAT_ALIASES[norm(b)] = b; BAT_ALIASES[norm(BATTING_STYLE_LABELS[b])] = b; }

const BOWL_ALIASES: Record<string, (typeof BOWLING_STYLES)[number]> = { none: "none", na: "none", notapplicable: "none", no: "none", nil: "none", dontbowl: "none", rightarmoffspin: "right_arm_offbreak", rightarmlegspin: "right_arm_legbreak", leftarmchinaman: "left_arm_unorthodox", rf: "right_arm_fast", rm: "right_arm_medium", lf: "left_arm_fast", lm: "left_arm_medium" };
for (const b of BOWLING_STYLES) { BOWL_ALIASES[norm(b)] = b; BOWL_ALIASES[norm(BOWLING_STYLE_LABELS[b])] = b; }

function dobFrom(v: string): { value?: string; error?: string } {
  const t = v.trim();
  let y: number, m: number, d: number;
  let hit = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T ].*)?$/.exec(t);
  if (hit) { y = +hit[1]!; m = +hit[2]!; d = +hit[3]!; }
  else if ((hit = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(t))) { d = +hit[1]!; m = +hit[2]!; y = +hit[3]!; }    // day first, as written in Bangladesh
  else return { error: "Use the format DD/MM/YYYY or YYYY-MM-DD." };
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (m < 1 || m > 12 || dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return { error: "That is not a real date. Dates are read as DD/MM/YYYY." };
  return { value: `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}` };
}

/** Excel drops the leading zero from a number such as 01712345678, leaving 1712345678. */
function phoneFrom(v: string): string {
  const digits = v.replace(/[\s()-]/g, "");
  return /^1[3-9]\d{8}$/.test(digits) ? `0${digits}` : digits;
}

export type RowCheck = { ok: true; data: ReturnType<typeof createPlayerSchema.parse>; warnings: string[] } | { ok: false; errors: string[] };

/**
 * Checks one row. Defaults (stated on the import screen): address = village, batting style = right-hand, bowling style = not
 * applicable. Everything else must be valid by the same schema the "Add player" form uses.
 */
export function validatePlayerRow(values: Partial<Record<PlayerField, string>>): RowCheck {
  const errors: string[] = [], warnings: string[] = [];
  const v = (f: PlayerField) => (values[f] ?? "").trim();
  const input: Record<string, unknown> = { fullName: v("fullName"), phoneNumber: phoneFrom(v("phoneNumber")), village: v("village"), email: v("email") };

  const dob = dobFrom(v("dateOfBirth"));
  if (!v("dateOfBirth")) errors.push("Date of birth is required.");
  else if (dob.error) errors.push(`Date of birth: ${dob.error}`);
  else input.dateOfBirth = dob.value;

  const role = ROLE_ALIASES[norm(v("playingRole"))];
  if (!v("playingRole")) errors.push("Playing role is required.");
  else if (!role) errors.push(`Playing role "${v("playingRole")}" is not recognised. Use Batsman, Bowler, All-rounder or Wicketkeeper.`);
  else input.playingRole = role;

  const bat = v("battingStyle") ? BAT_ALIASES[norm(v("battingStyle"))] : "right_hand";
  if (!bat) errors.push(`Batting style "${v("battingStyle")}" is not recognised. Use Right-hand or Left-hand.`);
  else { input.battingStyle = bat; if (!v("battingStyle")) warnings.push("Batting style left blank: set to right-hand."); }

  // A lone dash or similar mark means "does not bowl".
  const bowl = !v("bowlingStyle") || norm(v("bowlingStyle")) === "" ? "none" : BOWL_ALIASES[norm(v("bowlingStyle"))];
  if (!bowl) errors.push(`Bowling style "${v("bowlingStyle")}" is not recognised. Use for example "Right-arm fast", "Left-arm spin" or "None".`);
  else input.bowlingStyle = bowl;

  input.address = v("address") || v("village");
  if (!v("address") && v("village")) warnings.push("Address left blank: the village is used.");
  if (v("jerseyNumber")) { const n = Number(v("jerseyNumber")); input.jerseyNumber = Number.isInteger(n) ? n : v("jerseyNumber"); }
  if (v("biography")) input.biography = v("biography");
  if (v("previousExperience")) input.previousExperience = v("previousExperience");
  if (v("profileImageUrl")) input.profileImageUrl = v("profileImageUrl");

  if (errors.length) {
    // Still run the schema over what we have so the person sees every problem in one pass, not one at a time.
    const partial = createPlayerSchema.safeParse(input);
    if (!partial.success) for (const i of partial.error.issues) { const m = `${labelOf(i.path[0])}: ${i.message}`; if (!errors.some((e) => e.startsWith(labelOf(i.path[0])))) errors.push(m); }
    return { ok: false, errors };
  }
  const parsed = createPlayerSchema.safeParse(input);
  if (!parsed.success) return { ok: false, errors: parsed.error.issues.map((i) => `${labelOf(i.path[0])}: ${i.message}`) };
  return { ok: true, data: parsed.data, warnings };
}
const labelOf = (p: unknown) => (typeof p === "string" && p in FIELD_LABELS ? FIELD_LABELS[p as PlayerField] : "Row");

/** The template people download: every column, with two realistic example rows. */
export const PLAYER_TEMPLATE_CSV = [
  PLAYER_FIELDS.map((f) => FIELD_LABELS[f]).join(","),
  "Rahim Uddin,15/03/2001,01712345678,rahim@example.com,Gobindapur Bazar,Gobindapur,Right-hand,Right-arm medium,All-rounder,7,Opening batter and handy bowler,Played for the village team for 4 years,",
  "Karim Mia,02/11/1998,01812345679,,,Gobindapur,Left-hand,Left-arm spin,Bowler,,,,",
].join("\r\n");
