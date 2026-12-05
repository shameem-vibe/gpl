import { leagueMutation, param } from "@/lib/api/league-route";
import { startMatch } from "@/lib/services/matches";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** scoring:write gets you in; the service then requires matches:manage OR being the assigned scorer. */
export function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return leagueMutation(req, "scoring:write", async (actor) => { await startMatch(actor, param((await params).id)); });
}
