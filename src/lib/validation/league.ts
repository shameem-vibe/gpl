import { z } from "zod";
import { ID_PATTERN } from "@/domain/ids";
import { validateSeasonDates } from "@/domain/season-rules";
import { normalizeFormatConfig, validateTournamentSettings, MAX_TEAMS, MIN_TEAMS } from "@/domain/tournament-rules";
import { MAX_SQUAD_SIZE } from "@/domain/squad-rules";
import { optionalImageUrl } from "@/lib/validation/image-url";
import {
  BATTING_STYLES, BOWLING_STYLES, PLAYER_STATUSES, PLAYING_ROLES, PARTICIPATION_STATUSES, REGISTRATION_STATUSES,
  DEFAULT_SCORING_RULES, SEASON_STATUSES, TEAM_STATUSES, TOURNAMENT_FORMATS, TOURNAMENT_STATUSES,
} from "@/types/league";

export const idSchema = z.string().regex(ID_PATTERN, "Invalid id.");

export const text = (min: number, max: number, label: string) =>
  z.string().trim().min(min, `${label} must be at least ${min} characters.`).max(max, `${label} must be at most ${max} characters.`);
export const longText = (max: number, label: string) => z.string().trim().max(max, `${label} must be at most ${max} characters.`);

const isRealDate = (v: string) => {
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
};
export const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a valid date.").refine(isRealDate, "Enter a valid date.");
const intIn = (min: number, max: number, label: string) =>
  z.number({ invalid_type_error: `${label} must be a number.` }).int(`${label} must be a whole number.`).min(min, `${label} must be at least ${min}.`).max(max, `${label} must be at most ${max}.`);

// ---------- Seasons ----------
const seasonFields = {
  name: text(2, 80, "Season name"),
  year: intIn(2000, 2100, "Year"),
  description: longText(2000, "Description"),
  startDate: dateOnly,
  endDate: dateOnly,
  registrationStartDate: dateOnly,
  registrationEndDate: dateOnly,
  logoUrl: optionalImageUrl,
  bannerUrl: optionalImageUrl,
};
export const createSeasonSchema = z.object({ ...seasonFields, description: seasonFields.description.default(""), logoUrl: optionalImageUrl.default(null), bannerUrl: optionalImageUrl.default(null) }).strict()
  .superRefine((v, ctx) => { const m = validateSeasonDates(v); if (m) ctx.addIssue({ code: "custom", message: m }); });
export const updateSeasonSchema = z.object(seasonFields).partial().strict()
  .refine((v) => Object.keys(v).length > 0, { message: "Nothing to update." });
/** For actions that carry no data (e.g. "set current"). Rejects stray fields instead of ignoring them. */
export const emptyBodySchema = z.object({}).strict();
export const seasonActionSchema = z.object({ action: z.enum(["activate", "complete", "archive"]) }).strict();

// ---------- Tournaments ----------
const formatConfigInput = z.object({
  groups: intIn(2, 16, "Groups").nullable().optional(),
  advancePerGroup: intIn(1, 16, "Teams advancing").nullable().optional(),
  thirdPlacePlayoff: z.boolean().optional(),
  legs: z.union([z.literal(1), z.literal(2)]).optional(),
  customNotes: longText(1000, "Custom format notes").optional(),
}).strict();
const venueSchema = z.object({ name: text(2, 80, "Venue name"), address: longText(200, "Venue address").default("") }).strict();

export const scoringRulesSchema = z.object({
  wideRuns: intIn(0, 5, "Wide penalty"), noBallRuns: intIn(0, 5, "No-ball penalty"),
  freeHitOnNoBall: z.boolean(), superOver: z.boolean(), minOversForResult: intIn(1, 50, "Minimum overs").nullable(),
}).strict();
const tournamentFields = {
  name: text(2, 80, "Tournament name"),
  description: longText(2000, "Description"),
  format: z.enum(TOURNAMENT_FORMATS),
  formatConfig: formatConfigInput,
  numberOfTeams: intIn(MIN_TEAMS, MAX_TEAMS, "Number of teams"),
  oversPerInnings: intIn(1, 50, "Overs per innings"),
  playersPerSide: intIn(5, 15, "Players per side"),
  maxOversPerBowler: intIn(1, 50, "Max overs per bowler").nullable(),
  pointsForWin: intIn(0, 10, "Points for a win"),
  pointsForTie: intIn(0, 10, "Points for a tie"),
  pointsForNoResult: intIn(0, 10, "Points for no result"),
  pointsForLoss: intIn(0, 10, "Points for a loss"),
  scoringRules: scoringRulesSchema,
  rules: longText(5000, "Rules"),
  venues: z.array(venueSchema).max(20, "At most 20 venues."),
  logoUrl: optionalImageUrl,
};
export const createTournamentSchema = z.object({
  seasonId: idSchema,
  ...tournamentFields,
  description: tournamentFields.description.default(""),
  formatConfig: formatConfigInput.default({}),
  playersPerSide: tournamentFields.playersPerSide.default(11),
  maxOversPerBowler: tournamentFields.maxOversPerBowler.default(null),
  pointsForWin: tournamentFields.pointsForWin.default(2),
  pointsForTie: tournamentFields.pointsForTie.default(1),
  pointsForNoResult: tournamentFields.pointsForNoResult.default(1),
  pointsForLoss: tournamentFields.pointsForLoss.default(0),
  scoringRules: scoringRulesSchema.default(DEFAULT_SCORING_RULES),
  rules: tournamentFields.rules.default(""),
  venues: tournamentFields.venues.default([]),
  logoUrl: optionalImageUrl.default(null),
}).strict().superRefine((v, ctx) => {
  const m = validateTournamentSettings({ ...v, formatConfig: normalizeFormatConfig(v.format, v.formatConfig) });
  if (m) ctx.addIssue({ code: "custom", message: m });
});
export const updateTournamentSchema = z.object({ seasonId: idSchema, ...tournamentFields, status: z.enum(TOURNAMENT_STATUSES) })
  .partial().strict().refine((v) => Object.keys(v).length > 0, { message: "Nothing to update." });
export const tournamentTeamsSchema = z.object({ teamIds: z.array(idSchema).max(MAX_TEAMS) }).strict();

// ---------- Teams ----------
const hexColor = z.string().trim().regex(/^#[0-9a-fA-F]{6}$/, "Use a colour like #D4A93C.").transform((v) => v.toUpperCase());
const teamFields = {
  name: text(2, 60, "Team name"),
  shortName: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{2,5}$/, "Short name must be 2 to 5 letters or digits."),
  primaryColor: hexColor,
  secondaryColor: hexColor,
  description: longText(1000, "Description"),
  ownerName: longText(80, "Owner name"),
  logoUrl: optionalImageUrl,
};
export const createTeamSchema = z.object({ ...teamFields, description: teamFields.description.default(""), ownerName: teamFields.ownerName.default(""), logoUrl: optionalImageUrl.default(null) }).strict();
export const updateTeamSchema = z.object({ ...teamFields, status: z.enum(TEAM_STATUSES) }).partial().strict()
  .refine((v) => Object.keys(v).length > 0, { message: "Nothing to update." });

export const registerTeamSchema = z.object({ teamId: idSchema, ownerName: longText(80, "Owner name").optional() }).strict();
export const updateSeasonTeamSchema = z.object({ ownerName: longText(80, "Owner name").optional(), status: z.literal("withdrawn").optional() }).strict()
  .refine((v) => Object.keys(v).length > 0, { message: "Nothing to update." });
export const captainsSchema = z.object({ captainPlayerId: idSchema.nullable(), viceCaptainPlayerId: idSchema.nullable() }).strict();

// ---------- Players ----------
/** People type phone numbers with Bengali digits (০১৭১২…). They are converted to 0-9 before any check or storage. */
export const bengaliDigitsToAscii = (v: string) => v.replace(/[০-৯]/g, (d) => String(d.charCodeAt(0) - 0x09e6));

/** Bangladeshi mobile numbers, stored as 01XXXXXXXXX. */
export const phoneSchema = z.string().trim()
  .transform((v) => bengaliDigitsToAscii(v).replace(/[\s-]/g, "").replace(/^(\+?88)/, ""))
  .pipe(z.string().regex(/^01[3-9]\d{8}$/, "Enter a valid Bangladeshi mobile number (01XXXXXXXXX)."));
export const dobSchema = dateOnly.refine((v) => {
  const age = (Date.now() - new Date(`${v}T00:00:00Z`).getTime()) / (365.25 * 24 * 3600 * 1000);
  return age >= 8 && age <= 80;
}, "Date of birth must give an age between 8 and 80.");
export const emailOptional = z.union([z.literal(""), z.string().trim().toLowerCase().email("Enter a valid email address.").max(254)]).transform((v) => (v === "" ? null : v));
export const jersey = intIn(0, 99, "Jersey number").nullable();

const playerFields = {
  fullName: text(2, 80, "Full name"),
  dateOfBirth: dobSchema,
  phoneNumber: phoneSchema,
  email: emailOptional,
  address: longText(200, "Address").default(""),
  village: text(2, 80, "Village"),
  battingStyle: z.enum(BATTING_STYLES),
  bowlingStyle: z.enum(BOWLING_STYLES),
  playingRole: z.enum(PLAYING_ROLES),
  jerseyNumber: jersey,
  biography: longText(1500, "Biography"),
  previousExperience: longText(1500, "Previous experience"),
  profileImageUrl: optionalImageUrl,
};
export const createPlayerSchema = z.object({
  ...playerFields,
  email: playerFields.email.default(""),
  jerseyNumber: jersey.default(null),
  biography: playerFields.biography.default(""),
  previousExperience: playerFields.previousExperience.default(""),
  profileImageUrl: optionalImageUrl.default(null),
}).strict();
export const updatePlayerSchema = z.object({ ...playerFields, status: z.enum(PLAYER_STATUSES) }).partial().strict()
  .refine((v) => Object.keys(v).length > 0, { message: "Nothing to update." });

export const enrollPlayerSchema = z.object({
  playerId: idSchema,
  jerseyNumber: jersey.optional(),
  registrationStatus: z.enum(REGISTRATION_STATUSES).optional(),
}).strict();
export const updateSeasonPlayerSchema = z.object({
  registrationStatus: z.enum(REGISTRATION_STATUSES),
  participationStatus: z.enum(PARTICIPATION_STATUSES),
  jerseyNumber: jersey,
  /** Price category tag; null clears it. The service checks the category exists and is active. */
  categoryId: idSchema.nullable(),
}).partial().strict().refine((v) => Object.keys(v).length > 0, { message: "Nothing to update." });

// ---------- Squads ----------
export const squadChangeSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("add"), teamId: idSchema, playerId: idSchema, jerseyNumber: jersey.optional() }).strict(),
  z.object({ action: z.literal("remove"), playerId: idSchema }).strict(),
  z.object({ action: z.literal("transfer"), playerId: idSchema, toTeamId: idSchema, jerseyNumber: jersey.optional() }).strict(),
]);
export { MAX_SQUAD_SIZE };

// ---------- List queries (page search params) ----------
export const playerListQuerySchema = z.object({
  q: z.string().trim().max(60).optional(),
  role: z.enum(PLAYING_ROLES).optional(),
  status: z.enum(PLAYER_STATUSES).optional(),
  after: idSchema.optional(),
});
export const seasonStatusFilterSchema = z.enum(SEASON_STATUSES);

export type CreateSeasonInput = z.infer<typeof createSeasonSchema>;
export type UpdateSeasonInput = z.infer<typeof updateSeasonSchema>;
export type CreateTournamentInput = z.infer<typeof createTournamentSchema>;
export type UpdateTournamentInput = z.infer<typeof updateTournamentSchema>;
export type CreateTeamInput = z.infer<typeof createTeamSchema>;
export type UpdateTeamInput = z.infer<typeof updateTeamSchema>;
export type CreatePlayerInput = z.infer<typeof createPlayerSchema>;
export type UpdatePlayerInput = z.infer<typeof updatePlayerSchema>;
export type SquadChangeInput = z.infer<typeof squadChangeSchema>;

/** Player-list import: raw text values keyed by field name, plus the row number for error messages. Validated again, in full, by the service. */
const importValue = z.string().max(2000);
export const importPlayersSchema = z.object({
  dryRun: z.boolean(),
  rows: z.array(z.object({
    line: z.number().int().min(1).max(100_000),
    values: z.object({
      fullName: importValue, dateOfBirth: importValue, phoneNumber: importValue, email: importValue, address: importValue, village: importValue,
      battingStyle: importValue, bowlingStyle: importValue, playingRole: importValue, jerseyNumber: importValue, biography: importValue,
      previousExperience: importValue, profileImageUrl: importValue,
    }).partial().strict(),
  }).strict()).min(1, "There are no rows to import.").max(25, "Send at most 25 rows at a time."),
}).strict();
