import { leagueMutation, param } from "@/lib/api/league-route";
import { finalizeMatch } from "@/lib/services/scoring";
import { finalizeSchema } from "@/lib/validation/match";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return leagueMutation(req, "matches:manage", async (actor, body) => finalizeMatch(actor, param((await params).id), finalizeSchema.parse(body)));
}
