import { liveMutation, param } from "@/lib/api/league-route";
import { undoLastBall } from "@/lib/services/scoring";
import { undoSchema } from "@/lib/validation/match";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return liveMutation(req, "scoring:write", async (actor, body) => undoLastBall(actor, param((await params).id), undoSchema.parse(body)));
}
