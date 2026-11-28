import { leagueMutation, param } from "@/lib/api/league-route";
import { applySquadChange } from "@/lib/services/squads";
import { squadChangeSchema } from "@/lib/validation/league";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return leagueMutation(req, "teams:manage", async (actor, body) => {
    const { id } = await params;
    await applySquadChange(actor, param(id), squadChangeSchema.parse(body));
  });
}
