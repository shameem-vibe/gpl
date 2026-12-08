import { z } from "zod";
import { DISMISSALS, EXTRA_TYPES } from "@/domain/scoring/types";
import { idSchema, longText, text } from "@/lib/validation/league";
import { STAGE_TYPES, TOSS_DECISIONS } from "@/types/match";

const intIn = (min: number, max: number, label: string) =>
  z.number({ invalid_type_error: `${label} must be a number.` }).int(`${label} must be a whole number.`).min(min, `${label} must be at least ${min}.`).max(max, `${label} must be at most ${max}.`);

/**
 * Local Bangladesh date and time as typed in the form ("2026-12-05" and "09:00"), converted to one instant (UTC+6).
 * Must accept its OWN output (an ISO string such as "2026-12-05T03:00:00.000Z" with milliseconds): the browser validates the
 * form with this schema and sends the result, and the server validates it again. Rejecting the milliseconds here is what
 * made every valid date fail with "Enter a valid date and time."
 */
export const startsAtSchema = z.string().trim().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})?$/, "Enter a valid date and time.")
  .transform((v, ctx) => {
    const withZone = /(Z|[+-]\d{2}:\d{2})$/.test(v) ? v : `${v.length === 16 ? `${v}:00` : v}+06:00`;
    const d = new Date(withZone);
    if (Number.isNaN(d.getTime())) { ctx.addIssue({ code: "custom", message: "Enter a valid date and time." }); return z.NEVER; }
    return d.toISOString();
  });

const officials = z.object({
  umpire1: longText(80, "Umpire"), umpire2: longText(80, "Umpire"), thirdUmpire: longText(80, "Third umpire"), referee: longText(80, "Match referee"),
}).strict();

const matchFields = {
  matchNumber: intIn(1, 999, "Match number"),
  title: text(2, 80, "Title"),
  stageType: z.enum(STAGE_TYPES),
  stage: longText(60, "Stage"),
  teamAId: idSchema, teamBId: idSchema,
  startsAt: startsAtSchema,
  venue: text(2, 80, "Venue"),
  ground: longText(200, "Ground details"),
  oversPerInnings: intIn(1, 50, "Overs"),
  officials,
  scorerUid: z.string().trim().min(1).max(128).nullable(),
  notes: longText(1000, "Notes"),
  published: z.boolean(),
};

export const createMatchSchema = z.object({
  tournamentId: idSchema,
  teamAId: matchFields.teamAId, teamBId: matchFields.teamBId,
  startsAt: matchFields.startsAt, venue: matchFields.venue,
  matchNumber: matchFields.matchNumber.optional(),
  title: matchFields.title.optional(),
  stageType: matchFields.stageType.default("league"),
  stage: matchFields.stage.default(""),
  ground: matchFields.ground.default(""),
  oversPerInnings: matchFields.oversPerInnings.optional(),
  officials: officials.default({ umpire1: "", umpire2: "", thirdUmpire: "", referee: "" }),
  scorerUid: matchFields.scorerUid.default(null),
  notes: matchFields.notes.default(""),
  published: matchFields.published.default(false),
}).strict().refine((v) => v.teamAId !== v.teamBId, { message: "A match needs two different teams." });

export const updateMatchSchema = z.object({
  matchNumber: matchFields.matchNumber, title: matchFields.title, stageType: matchFields.stageType, stage: matchFields.stage,
  teamAId: matchFields.teamAId, teamBId: matchFields.teamBId, startsAt: matchFields.startsAt, venue: matchFields.venue, ground: matchFields.ground,
  oversPerInnings: matchFields.oversPerInnings, officials, scorerUid: matchFields.scorerUid, notes: matchFields.notes, published: matchFields.published,
}).partial().strict().refine((v) => Object.keys(v).length > 0, { message: "Nothing to update." });

export const matchActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("postpone"), reason: text(3, 200, "Reason") }).strict(),
  z.object({ action: z.literal("cancel"), reason: text(3, 200, "Reason") }).strict(),
  z.object({ action: z.literal("abandon"), reason: text(3, 200, "Reason") }).strict(),
  z.object({ action: z.literal("start") }).strict(),
]);

export const lineupSchema = z.object({
  teamId: idSchema,
  xi: z.array(idSchema).min(1).max(15),
  reserves: z.array(idSchema).max(10).default([]),
  captainId: idSchema, wicketkeeperId: idSchema,
}).strict();

export const tossSchema = z.object({ winnerTeamId: idSchema, decision: z.enum(TOSS_DECISIONS), note: longText(200, "Toss details").default("") }).strict();

export const finalizeSchema = z.object({
  /** Optional override for abandoned / no-result matches that never produced a complete scorecard. */
  outcome: z.enum(["computed", "no_result"]).default("computed"),
  note: longText(300, "Note").default(""),
}).strict();

export const reopenSchema = z.object({ reason: text(5, 300, "Reason") }).strict();

// ---------- Scoring events ----------
const playerId = idSchema;
const wicketSchema = z.object({
  type: z.enum(DISMISSALS), playerOutId: playerId, fielderId: playerId.nullable().optional(),
  incomingBatterId: playerId.nullable().optional(), incomingAt: z.enum(["striker", "non_striker"]).optional(), crossed: z.boolean().optional(),
}).strict();

export const scoringEventSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("start_innings"), battingTeamId: idSchema, strikerId: playerId, nonStrikerId: playerId, bowlerId: playerId }).strict(),
  z.object({ kind: z.literal("select_bowler"), bowlerId: playerId }).strict(),
  z.object({
    kind: z.literal("delivery"), extra: z.enum(EXTRA_TYPES).nullable(), runs: intIn(0, 12, "Runs"),
    boundary: z.boolean().optional(), noBallRunsFrom: z.enum(["bat", "bye", "leg_bye"]).optional(), wicket: wicketSchema.optional(),
  }).strict(),
  z.object({ kind: z.literal("penalty"), runs: intIn(1, 10, "Penalty runs") }).strict(),
  z.object({ kind: z.literal("retire"), playerId, reason: z.enum(["retired_out", "retired_hurt", "timed_out"]), incomingBatterId: playerId.nullable().optional() }).strict(),
  z.object({ kind: z.literal("end_innings"), reason: z.enum(["declared", "time", "forced"]) }).strict(),
]);

/** Idempotency keys are random strings made by the console for each submission. */
export const idempotencyKeySchema = z.string().regex(/^[A-Za-z0-9_-]{16,64}$/, "Invalid request key.");

export const scoreSubmitSchema = z.object({
  idempotencyKey: idempotencyKeySchema,
  /** The last sequence number the console has seen. A mismatch means the scoreboard changed underneath it. */
  expectedSeq: z.number().int().min(0),
  event: scoringEventSchema,
}).strict();

export const undoSchema = z.object({ idempotencyKey: idempotencyKeySchema, expectedSeq: z.number().int().min(1), reason: text(3, 200, "Reason") }).strict();

export const commentarySchema = z.object({ text: text(2, 300, "Commentary") }).strict();

export const matchListQuerySchema = z.object({
  season: idSchema.optional(), tournament: idSchema.optional(), team: idSchema.optional(),
  status: z.enum(["scheduled", "live", "innings_break", "completed", "abandoned", "postponed", "cancelled", "upcoming"]).optional(),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

/** Man of the Match and MVP. Either may be left empty (null), and the same player may win both. */
export const awardsSchema = z.object({
  manOfTheMatchId: idSchema.nullable(), mvpId: idSchema.nullable(), note: z.string().trim().max(300, "Note must be at most 300 characters.").default(""),
}).strict();
export type AwardsInput = z.infer<typeof awardsSchema>;
export type FinalizeInput = z.infer<typeof finalizeSchema>;
export type ReopenInput = z.infer<typeof reopenSchema>;
export type UndoInput = z.infer<typeof undoSchema>;
export type CreateMatchInput = z.infer<typeof createMatchSchema>;
export type UpdateMatchInput = z.infer<typeof updateMatchSchema>;
export type LineupInput = z.infer<typeof lineupSchema>;
export type TossInput = z.infer<typeof tossSchema>;
export type ScoreSubmitInput = z.infer<typeof scoreSubmitSchema>;
