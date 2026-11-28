import { leagueMutation } from "@/lib/api/league-route";
import { createTournament } from "@/lib/services/tournaments";
import { createTournamentSchema } from "@/lib/validation/league";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function POST(req: Request) {
  return leagueMutation(req, "tournaments:manage", async (actor, body) => {
    return createTournament(actor, createTournamentSchema.parse(body));
  }, 201);
}
