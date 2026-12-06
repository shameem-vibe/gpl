import { leagueMutation, param } from "@/lib/api/league-route";
import { removePoolPlayer, updatePoolPlayer } from "@/lib/services/auctions";
import { emptyBodySchema } from "@/lib/validation/league";
import { updatePoolPlayerSchema } from "@/lib/validation/auction";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string; playerId: string }> };

export function PATCH(req: Request, { params }: Ctx) {
  return leagueMutation(req, "auction:setup", async (actor, body) => { const p = await params; await updatePoolPlayer(actor, param(p.id), param(p.playerId), updatePoolPlayerSchema.parse(body)); });
}
export function DELETE(req: Request, { params }: Ctx) {
  return leagueMutation(req, "auction:setup", async (actor, body) => { emptyBodySchema.parse(body); const p = await params; await removePoolPlayer(actor, param(p.id), param(p.playerId)); });
}
