import { leagueMutation, param } from "@/lib/api/league-route";
import { updateTeam } from "@/lib/services/teams";
import { updateTeamSchema } from "@/lib/validation/league";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return leagueMutation(req, "teams:manage", async (actor, body) => {
    const { id } = await params;
    await updateTeam(actor, param(id), updateTeamSchema.parse(body));
  });
}
