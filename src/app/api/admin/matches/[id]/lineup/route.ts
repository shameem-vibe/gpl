import { leagueMutation, param } from "@/lib/api/league-route";
import { setLineup } from "@/lib/services/matches";
import { lineupSchema } from "@/lib/validation/match";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return leagueMutation(req, "matches:manage", async (actor, body) => { await setLineup(actor, param((await params).id), lineupSchema.parse(body)); });
}
