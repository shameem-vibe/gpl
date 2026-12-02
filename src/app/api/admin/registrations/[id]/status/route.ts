import { HttpError } from "@/lib/auth/guard";
import { leagueMutation, param } from "@/lib/api/league-route";
import { approveApplication, changeApplicationStatus } from "@/lib/services/registration-admin";
import { applicationActionSchema } from "@/lib/validation/registration";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return leagueMutation(req, "registrations:review", async (actor, body) => {
    const id = param((await params).id);
    const input = applicationActionSchema.parse(body);
    if (input.action === "approve") return approveApplication(actor, id, { linkPlayerId: input.linkPlayerId, message: input.message });
    if (input.linkPlayerId) throw new HttpError(400, "A player can only be linked when approving.");
    await changeApplicationStatus(actor, id, { action: input.action, reason: input.reason, message: input.message });
  });
}
