import { leagueMutation, param } from "@/lib/api/league-route";
import { enrollPlayerInSeason } from "@/lib/services/players";
import { enrollPlayerSchema } from "@/lib/validation/league";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return leagueMutation(req, "players:manage", async (actor, body) => {
    const { id } = await params;
    await enrollPlayerInSeason(actor, param(id), enrollPlayerSchema.parse(body));
  }, 201);
}
