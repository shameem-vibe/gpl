import { leagueMutation } from "@/lib/api/league-route";
import { createPlayerCategory } from "@/lib/services/player-categories";
import { createPlayerCategorySchema } from "@/lib/validation/player-category";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Categories set base prices, so they are managed with the same permission as the rest of the auction setup. */
export function POST(req: Request) {
  return leagueMutation(req, "auction:setup", async (actor, body) => createPlayerCategory(actor, createPlayerCategorySchema.parse(body)), 201);
}
