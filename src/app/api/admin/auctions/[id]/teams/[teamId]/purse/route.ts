import { leagueMutation, param } from "@/lib/api/league-route";
import { adjustPurse } from "@/lib/services/auctions";
import { purseAdjustSchema } from "@/lib/validation/auction";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function POST(req: Request, { params }: { params: Promise<{ id: string; teamId: string }> }) {
  return leagueMutation(req, "auction:setup", async (actor, body) => {
    const p = await params; const b = purseAdjustSchema.parse(body);
    await adjustPurse(actor, param(p.id), param(p.teamId), b.delta, b.reason);
  });
}
