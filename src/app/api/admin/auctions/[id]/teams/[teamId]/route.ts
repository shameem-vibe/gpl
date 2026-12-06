import { leagueMutation, param } from "@/lib/api/league-route";
import { removeAuctionTeam, setTeamPurse } from "@/lib/services/auctions";
import { emptyBodySchema } from "@/lib/validation/league";
import { updateTeamSchema } from "@/lib/validation/auction";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string; teamId: string }> };

export function PATCH(req: Request, { params }: Ctx) {
  return leagueMutation(req, "auction:setup", async (actor, body) => { const p = await params; await setTeamPurse(actor, param(p.id), param(p.teamId), updateTeamSchema.parse(body).initialPurse); });
}
export function DELETE(req: Request, { params }: Ctx) {
  return leagueMutation(req, "auction:setup", async (actor, body) => { emptyBodySchema.parse(body); const p = await params; await removeAuctionTeam(actor, param(p.id), param(p.teamId)); });
}
