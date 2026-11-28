import { leagueMutation, param } from "@/lib/api/league-route";
import { changeSeasonStatus } from "@/lib/services/seasons";
import { seasonActionSchema } from "@/lib/validation/league";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return leagueMutation(req, "seasons:manage", async (actor, body) => {
    const { id } = await params;
    await changeSeasonStatus(actor, param(id), seasonActionSchema.parse(body).action);
  });
}
