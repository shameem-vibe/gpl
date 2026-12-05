import { liveMutation, param } from "@/lib/api/league-route";
import { addCommentary } from "@/lib/services/scoring";
import { commentarySchema } from "@/lib/validation/match";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return liveMutation(req, "commentary:write", async (actor, body) => addCommentary(actor, param((await params).id), commentarySchema.parse(body).text), 201);
}
