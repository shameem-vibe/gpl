import { leagueMutation } from "@/lib/api/league-route";
import { createAuction } from "@/lib/services/auctions";
import { createAuctionSchema } from "@/lib/validation/auction";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function POST(req: Request) {
  return leagueMutation(req, "auction:setup", (actor, body) => createAuction(actor, createAuctionSchema.parse(body)), 201);
}
