import { leagueMutation } from "@/lib/api/league-route";
import { createPlayer } from "@/lib/services/players";
import { createPlayerSchema } from "@/lib/validation/league";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function POST(req: Request) {
  return leagueMutation(req, "players:manage", async (actor, body) => {
    return createPlayer(actor, createPlayerSchema.parse(body));
  }, 201);
}
