import { liveMutation, param } from "@/lib/api/league-route";
import { placeBid } from "@/lib/services/bidding";
import { bidSchema } from "@/lib/validation/auction";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return liveMutation(req, "auction:bid", async (actor, body) => {
    const id = param((await params).id); const b = bidSchema.parse(body);
    return placeBid(actor, id, b);
  });
}
