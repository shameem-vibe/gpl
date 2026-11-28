import { leagueMutation } from "@/lib/api/league-route";
import { createTeam } from "@/lib/services/teams";
import { createTeamSchema } from "@/lib/validation/league";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function POST(req: Request) {
  return leagueMutation(req, "teams:manage", async (actor, body) => {
    return createTeam(actor, createTeamSchema.parse(body));
  }, 201);
}
