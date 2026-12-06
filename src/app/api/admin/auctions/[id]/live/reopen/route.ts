import { liveMutation, param } from "@/lib/api/league-route";
import { reopenUnsold } from "@/lib/services/bidding";
import { reopenSchema } from "@/lib/validation/auction";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return liveMutation(req, "auction:manage", async (actor, body) => {
    const id = param((await params).id); const b = reopenSchema.parse(body);
    return reopenUnsold(actor, id, b.playerId);
  });
}
