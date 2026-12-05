import { leagueMutation } from "@/lib/api/league-route";
import { createMatch } from "@/lib/services/matches";
import { createMatchSchema } from "@/lib/validation/match";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function POST(req: Request) {
  return leagueMutation(req, "matches:manage", (actor, body) => createMatch(actor, createMatchSchema.parse(body)), 201);
}
