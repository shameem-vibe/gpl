import { leagueMutation, param } from "@/lib/api/league-route";
import { updatePlayerCategory } from "@/lib/services/player-categories";
import { updatePlayerCategorySchema } from "@/lib/validation/player-category";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return leagueMutation(req, "auction:setup", async (actor, body) => {
    const { id } = await params;
    await updatePlayerCategory(actor, param(id), updatePlayerCategorySchema.parse(body));
  });
}
