import { leagueMutation, param } from "@/lib/api/league-route";
import { setToss } from "@/lib/services/matches";
import { tossSchema } from "@/lib/validation/match";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return leagueMutation(req, "matches:manage", async (actor, body) => { await setToss(actor, param((await params).id), tossSchema.parse(body)); });
}
