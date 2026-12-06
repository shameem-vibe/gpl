import { liveMutation, param } from "@/lib/api/league-route";
import { selectLot } from "@/lib/services/bidding";
import { selectLotSchema } from "@/lib/validation/auction";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return liveMutation(req, "auction:manage", async (actor, body) => {
    const id = param((await params).id); const b = selectLotSchema.parse(body);
    return selectLot(actor, id, b.playerId);
  });
}
