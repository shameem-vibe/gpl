import { leagueMutation, param } from "@/lib/api/league-route";
import { setTournamentTeams } from "@/lib/services/tournaments";
import { tournamentTeamsSchema } from "@/lib/validation/league";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return leagueMutation(req, "tournaments:manage", async (actor, body) => {
    const { id } = await params;
    await setTournamentTeams(actor, param(id), tournamentTeamsSchema.parse(body).teamIds);
  });
}
