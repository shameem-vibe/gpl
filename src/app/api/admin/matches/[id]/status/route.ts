import { leagueMutation, param } from "@/lib/api/league-route";
import { changeMatchStatus } from "@/lib/services/matches";
import { matchActionSchema } from "@/lib/validation/match";
import { HttpError } from "@/lib/auth/guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Postpone, cancel or abandon. (Starting a match has its own route because scorers may start their own match.) */
export function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return leagueMutation(req, "matches:manage", async (actor, body) => {
    const input = matchActionSchema.parse(body);
    if (input.action === "start") throw new HttpError(400, "Use the start endpoint.");
    await changeMatchStatus(actor, param((await params).id), input.action, input.reason);
  });
}
