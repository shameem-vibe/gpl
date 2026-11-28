import { leagueMutation, param } from "@/lib/api/league-route";
import { registerTeamInSeason } from "@/lib/services/teams";
import { registerTeamSchema } from "@/lib/validation/league";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return leagueMutation(req, "teams:manage", async (actor, body) => {
    const { id } = await params;
    await registerTeamInSeason(actor, param(id), registerTeamSchema.parse(body));
  }, 201);
}
