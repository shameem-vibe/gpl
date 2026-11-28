import { leagueMutation, param } from "@/lib/api/league-route";
import { updatePlayer } from "@/lib/services/players";
import { updatePlayerSchema } from "@/lib/validation/league";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return leagueMutation(req, "players:manage", async (actor, body) => {
    const { id } = await params;
    await updatePlayer(actor, param(id), updatePlayerSchema.parse(body));
  });
}
