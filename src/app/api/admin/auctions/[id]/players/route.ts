import { leagueMutation, param } from "@/lib/api/league-route";
import { addPoolPlayers } from "@/lib/services/auctions";
import { addPlayersSchema } from "@/lib/validation/auction";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return leagueMutation(req, "auction:setup", async (actor, body) => addPoolPlayers(actor, param((await params).id), addPlayersSchema.parse(body)), 201);
}
