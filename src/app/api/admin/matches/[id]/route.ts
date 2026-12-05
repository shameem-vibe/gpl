import { leagueMutation, param } from "@/lib/api/league-route";
import { updateMatch } from "@/lib/services/matches";
import { updateMatchSchema } from "@/lib/validation/match";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return leagueMutation(req, "matches:manage", async (actor, body) => {
    await updateMatch(actor, param((await params).id), updateMatchSchema.parse(body));
  });
}
