import { z } from "zod";
import { PLAYER_CATEGORY_STATUSES } from "@/types/player-category";
import { longText, text } from "@/lib/validation/league";

const hex = z.string().trim().regex(/^#[0-9a-fA-F]{6}$/, "Use a colour like #D4A93C.").transform((v) => v.toUpperCase());
const fields = {
  name: text(1, 30, "Category name"),
  basePrice: z.number({ invalid_type_error: "Base price must be a number." }).int("Base price must be a whole number of taka.").min(1, "Base price must be at least 1.").max(100_000_000, "Base price is too large."),
  color: hex,
  order: z.number({ invalid_type_error: "Order must be a number." }).int("Order must be a whole number.").min(0).max(999),
  description: longText(200, "Description"),
};

export const createPlayerCategorySchema = z.object({
  ...fields, color: fields.color.default("#D4A93C"), order: fields.order.default(0), description: fields.description.default(""),
}).strict();
export type CreatePlayerCategoryInput = z.infer<typeof createPlayerCategorySchema>;

export const updatePlayerCategorySchema = z.object({ ...fields, status: z.enum(PLAYER_CATEGORY_STATUSES) }).partial().strict()
  .refine((v) => Object.keys(v).length > 0, { message: "Nothing to update." });
export type UpdatePlayerCategoryInput = z.infer<typeof updatePlayerCategorySchema>;
