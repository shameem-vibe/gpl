import { leagueMutation, param } from "@/lib/api/league-route";
import { setMatchAwards } from "@/lib/services/match-awards";
import { awardsSchema } from "@/lib/validation/match";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return leagueMutation(req, "matches:manage", async (actor, body) => setMatchAwards(actor, param((await params).id), awardsSchema.parse(body)));
}
