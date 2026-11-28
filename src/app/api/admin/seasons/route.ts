import { leagueMutation } from "@/lib/api/league-route";
import { createSeason } from "@/lib/services/seasons";
import { createSeasonSchema } from "@/lib/validation/league";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function POST(req: Request) {
  return leagueMutation(req, "seasons:manage", async (actor, body) => {
    return createSeason(actor, createSeasonSchema.parse(body));
  }, 201);
}
