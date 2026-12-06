import { leagueMutation, param } from "@/lib/api/league-route";
import { addAuctionTeam } from "@/lib/services/auctions";
import { addTeamSchema } from "@/lib/validation/auction";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return leagueMutation(req, "auction:setup", async (actor, body) => { await addAuctionTeam(actor, param((await params).id), addTeamSchema.parse(body)); }, 201);
}
