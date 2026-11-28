import { leagueMutation, param } from "@/lib/api/league-route";
import { setCaptains } from "@/lib/services/teams";
import { captainsSchema } from "@/lib/validation/league";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function PUT(req: Request, { params }: { params: Promise<{ id: string; teamId: string }> }) {
  return leagueMutation(req, "teams:manage", async (actor, body) => {
    const p = await params;
    await setCaptains(actor, param(p.id), param(p.teamId), captainsSchema.parse(body));
  });
}
