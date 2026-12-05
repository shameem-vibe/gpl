import { leagueMutation, param } from "@/lib/api/league-route";
import { reopenMatch } from "@/lib/services/scoring";
import { reopenSchema } from "@/lib/validation/match";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return leagueMutation(req, "scoring:correct", async (actor, body) => { await reopenMatch(actor, param((await params).id), reopenSchema.parse(body)); });
}
