import { liveMutation, param } from "@/lib/api/league-route";
import { markUnsold } from "@/lib/services/bidding";
import { lotRefSchema } from "@/lib/validation/auction";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return liveMutation(req, "auction:manage", async (actor, body) => {
    const id = param((await params).id); const b = lotRefSchema.parse(body);
    return markUnsold(actor, id, b.playerId, b.round);
  });
}
