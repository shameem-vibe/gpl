import { leagueMutation, param } from "@/lib/api/league-route";
import { updateSeasonPlayer } from "@/lib/services/players";
import { updateSeasonPlayerSchema } from "@/lib/validation/league";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function PATCH(req: Request, { params }: { params: Promise<{ id: string; playerId: string }> }) {
  return leagueMutation(req, "players:manage", async (actor, body) => {
    const p = await params;
    await updateSeasonPlayer(actor, param(p.id), { playerId: param(p.playerId), ...updateSeasonPlayerSchema.parse(body) });
  });
}
