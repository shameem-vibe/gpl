import { z } from "zod";
import { BID_KEY_PATTERN, validateRules } from "@/domain/auction-rules";
import { idSchema, longText, text } from "@/lib/validation/league";
import { startsAtSchema } from "@/lib/validation/match";
import { AUCTION_CATEGORIES, CURRENCIES, DEFAULT_AUCTION_RULES, LOT_STATUSES } from "@/types/auction";

const money = (label: string, min = 0) =>
  z.number({ invalid_type_error: `${label} must be a number.` }).int(`${label} must be a whole number of taka.`).min(min, `${label} must be at least ${min}.`).max(100_000_000, `${label} is too large.`);
const count = (label: string, min: number, max: number) =>
  z.number({ invalid_type_error: `${label} must be a number.` }).int(`${label} must be a whole number.`).min(min, `${label} must be at least ${min}.`).max(max, `${label} must be at most ${max}.`);
const category = z.enum(AUCTION_CATEGORIES);
const catMap = (v: z.ZodTypeAny) => z.record(category, v).default({});

export const rulesSchema = z.object({
  initialPurse: money("Team purse", 1),
  minBidIncrement: money("Bid increment", 1),
  quickIncrements: z.array(money("Quick increment", 1)).max(6, "At most 6 quick increments.").default([]),
  minSquadSize: count("Minimum squad", 1, 25),
  maxSquadSize: count("Maximum squad", 1, 25),
  minBasePrice: money("Minimum base price", 1),
  categoryBasePrices: catMap(money("Base price", 1)),
  categoryLimits: catMap(count("Category limit", 1, 25)),
  allowedCategories: z.array(category).min(1, "Allow at least one category.").transform((v) => [...new Set(v)]),
  allowUnsoldReentry: z.boolean(),
}).strict().superRefine((v, ctx) => {
  const m = validateRules(v as never);
  if (m) ctx.addIssue({ code: "custom", message: m });
});

const scheduled = z.union([startsAtSchema, z.null()]);
const descriptive = {
  name: text(3, 80, "Auction name"),
  description: longText(2000, "Description"),
  venue: longText(120, "Venue"),
  scheduledAt: scheduled,
  rulesText: longText(4000, "Auction rules"),
  eligibilityNote: longText(1000, "Eligibility note"),
  publicVisible: z.boolean(),
  showPublicPurses: z.boolean(),
};

export const createAuctionSchema = z.object({
  ...descriptive,
  seasonId: idSchema,
  tournamentId: idSchema.nullable().default(null),
  currency: z.enum(CURRENCIES).default("BDT"),
  description: descriptive.description.default(""), venue: descriptive.venue.default(""), scheduledAt: scheduled.default(null),
  rulesText: descriptive.rulesText.default(""), eligibilityNote: descriptive.eligibilityNote.default(""),
  publicVisible: z.boolean().default(false), showPublicPurses: z.boolean().default(false),
  rules: rulesSchema.default(DEFAULT_AUCTION_RULES),
}).strict();
export type CreateAuctionInput = z.infer<typeof createAuctionSchema>;

/** Rules and structure (`rules`, `tournamentId`) are rejected by the service once the auction is live. */
export const updateAuctionSchema = z.object({ ...descriptive, tournamentId: idSchema.nullable(), rules: rulesSchema }).partial().strict()
  .refine((v) => Object.keys(v).length > 0, { message: "Nothing to update." });
export type UpdateAuctionInput = z.infer<typeof updateAuctionSchema>;

export const statusChangeSchema = z.object({ to: z.enum(["draft", "scheduled", "ready", "cancelled"]) }).strict();
export const controlSchema = z.object({ action: z.enum(["start", "pause", "resume", "complete"]) }).strict();

export const addTeamSchema = z.object({ teamId: idSchema, initialPurse: money("Purse", 1).optional() }).strict();
export const updateTeamSchema = z.object({ initialPurse: money("Purse", 1) }).strict();
export const purseAdjustSchema = z.object({
  delta: z.number().int("Enter a whole number of taka.").refine((n) => n !== 0, "The adjustment cannot be zero.").refine((n) => Math.abs(n) <= 100_000_000, "That amount is too large."),
  reason: text(5, 300, "Reason"),
}).strict();

export const addPlayersSchema = z.object({
  playerIds: z.array(idSchema).min(1, "Choose at least one player.").max(50, "Add at most 50 players at a time.").transform((v) => [...new Set(v)]),
  category: category.optional(),
  /** Tag every chosen player with this price category; its base price is used unless `basePrice` is given. */
  priceCategoryId: idSchema.optional(),
  basePrice: money("Base price", 1).optional(),
}).strict();
export const updatePoolPlayerSchema = z.object({
  category, priceCategoryId: idSchema.nullable(), basePrice: money("Base price", 1), order: count("Order", 0, 9999), priority: z.boolean(),
  status: z.enum(["pending", "withdrawn", "unavailable"]), notes: longText(1000, "Notes"),
}).partial().strict().refine((v) => Object.keys(v).length > 0, { message: "Nothing to update." });
export type UpdatePoolPlayerInput = z.infer<typeof updatePoolPlayerSchema>;

// ---------- live room ----------
export const selectLotSchema = z.object({ playerId: idSchema }).strict();
export const lotRefSchema = z.object({ playerId: idSchema, round: count("Round", 1, 1_000_000) }).strict();
export const bidSchema = z.object({
  playerId: idSchema, round: count("Round", 1, 1_000_000), teamId: idSchema,
  amount: z.number({ invalid_type_error: "Enter a whole-number bid amount." }).int("Enter a whole-number bid amount.").min(1, "Enter a whole-number bid amount.").max(100_000_000, "That bid is too large."),
  requestKey: z.string().regex(BID_KEY_PATTERN, "Invalid request key."),
}).strict();
export const sellSchema = lotRefSchema.extend({ expectedBidCount: count("Bid count", 1, 10_000), teamId: idSchema, amount: money("Amount", 1) }).strict();
export const undoSaleSchema = lotRefSchema.extend({ reason: text(5, 200, "Reason") }).strict();
export const reopenSchema = z.object({ playerId: idSchema }).strict();
export const cancelRoundSchema = lotRefSchema.extend({ reason: text(3, 200, "Reason") }).strict();

export const poolListQuerySchema = z.object({
  q: z.string().trim().max(60).optional(), status: z.enum(LOT_STATUSES).optional(), category: category.optional(), pc: idSchema.optional(),
}).partial();
