import { leagueMutation, param } from "@/lib/api/league-route";
import { updateSeason } from "@/lib/services/seasons";
import { updateSeasonSchema } from "@/lib/validation/league";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return leagueMutation(req, "seasons:manage", async (actor, body) => {
    const { id } = await params;
    await updateSeason(actor, param(id), updateSeasonSchema.parse(body));
  });
}
