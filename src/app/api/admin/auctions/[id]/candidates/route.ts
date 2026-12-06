import { handle, ok } from "@/lib/api/respond";
import { param } from "@/lib/api/league-route";
import { HttpError, requirePermission } from "@/lib/auth/guard";
import { getEligibleCandidates } from "@/lib/repositories/auction-views";
import { getAuction, listAuctionPlayers } from "@/lib/repositories/auctions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Loaded when the "Add players" dialog opens (not on every page view). Names, roles and villages only. */
export function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    await requirePermission("auction:setup");
    const id = param((await params).id);
    const auction = await getAuction(id);
    if (!auction) throw new HttpError(404, "Auction not found.");
    const pool = await listAuctionPlayers(id);
    return ok({ candidates: await getEligibleCandidates(auction, new Set(pool.map((p) => p.playerId))) });
  });
}
