import { liveMutation, param } from "@/lib/api/league-route";
import { submitScore } from "@/lib/services/scoring";
import { scoreSubmitSchema } from "@/lib/validation/match";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return liveMutation(req, "scoring:write", async (actor, body) => submitScore(actor, param((await params).id), scoreSubmitSchema.parse(body)));
}
