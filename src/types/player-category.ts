/**
 * Player price categories ("A", "B", "C", "Gold", "Platinum"...). The league organisers define them, each with a base price.
 * A player is tagged with one category per season (`seasonPlayers.categoryId`); when the player is put into an auction pool
 * the category's base price becomes the player's base price. Categories are never deleted, only made inactive, so old
 * auctions and tags keep a name to show.
 */
export const PLAYER_CATEGORY_STATUSES = ["active", "inactive"] as const;
export type PlayerCategoryStatus = (typeof PLAYER_CATEGORY_STATUSES)[number];

export interface PlayerCategory {
  id: string;
  name: string;
  /** Integer taka. */
  basePrice: number;
  /** `#RRGGBB`, used for the badge. */
  color: string;
  /** Lower first. */
  order: number;
  description: string;
  status: PlayerCategoryStatus;
  createdAt: string | null;
  updatedAt: string | null;
}

/** Public-safe view (the whole document is already public-safe, but the explicit shape keeps later admin-only fields out). */
export type PublicPlayerCategory = Pick<PlayerCategory, "id" | "name" | "basePrice" | "color" | "order">;
