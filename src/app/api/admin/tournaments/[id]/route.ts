import { leagueMutation, param } from "@/lib/api/league-route";
import { updateTournament } from "@/lib/services/tournaments";
import { updateTournamentSchema } from "@/lib/validation/league";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return leagueMutation(req, "tournaments:manage", async (actor, body) => {
    const { id } = await params;
    await updateTournament(actor, param(id), updateTournamentSchema.parse(body));
  });
}
