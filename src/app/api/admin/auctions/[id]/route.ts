import { leagueMutation, param } from "@/lib/api/league-route";
import { updateAuction } from "@/lib/services/auctions";
import { updateAuctionSchema } from "@/lib/validation/auction";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return leagueMutation(req, "auction:setup", async (actor, body) => { await updateAuction(actor, param((await params).id), updateAuctionSchema.parse(body)); });
}
