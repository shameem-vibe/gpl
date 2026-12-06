import { leagueMutation, param } from "@/lib/api/league-route";
import { changeAuctionStatus } from "@/lib/services/auctions";
import { statusChangeSchema } from "@/lib/validation/auction";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return leagueMutation(req, "auction:setup", async (actor, body) => { await changeAuctionStatus(actor, param((await params).id), statusChangeSchema.parse(body).to); });
}
