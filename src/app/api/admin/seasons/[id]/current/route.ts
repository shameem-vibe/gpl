import { leagueMutation, param } from "@/lib/api/league-route";
import { setCurrentSeason } from "@/lib/services/seasons";
import { emptyBodySchema } from "@/lib/validation/league";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return leagueMutation(req, "seasons:manage", async (actor, body) => {
    emptyBodySchema.parse(body);
    const { id } = await params;
    await setCurrentSeason(actor, param(id));
  });
}
