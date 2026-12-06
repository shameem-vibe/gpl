import { liveMutation, param } from "@/lib/api/league-route";
import { cancelRound } from "@/lib/services/bidding";
import { cancelRoundSchema } from "@/lib/validation/auction";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return liveMutation(req, "auction:manage", async (actor, body) => {
    const id = param((await params).id); const b = cancelRoundSchema.parse(body);
    return cancelRound(actor, id, b.playerId, b.round, b.reason);
  });
}
