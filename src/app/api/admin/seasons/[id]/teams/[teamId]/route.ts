import { HttpError } from "@/lib/auth/guard";
import { leagueMutation, param } from "@/lib/api/league-route";
import { updateSeasonTeamOwner, withdrawTeamFromSeason } from "@/lib/services/teams";
import { updateSeasonTeamSchema } from "@/lib/validation/league";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** PATCH { ownerName } edits this season's owner; PATCH { status: "withdrawn" } withdraws the team from the season. */
export function PATCH(req: Request, { params }: { params: Promise<{ id: string; teamId: string }> }) {
  return leagueMutation(req, "teams:manage", async (actor, body) => {
    const p = await params;
    const seasonId = param(p.id);
    const teamId = param(p.teamId);
    const input = updateSeasonTeamSchema.parse(body);
    if (input.status === "withdrawn") {
      if (input.ownerName !== undefined) throw new HttpError(400, "Withdraw the team in a separate request.");
      return withdrawTeamFromSeason(actor, seasonId, teamId);
    }
    return updateSeasonTeamOwner(actor, seasonId, teamId, input.ownerName ?? "");
  });
}
