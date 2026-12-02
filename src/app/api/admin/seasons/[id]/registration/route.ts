import { leagueMutation, param } from "@/lib/api/league-route";
import { setRegistrationEnabled } from "@/lib/services/seasons";
import { registrationToggleSchema } from "@/lib/validation/registration";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Switch public player registration on or off for a season (dates still apply). */
export function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return leagueMutation(req, "seasons:manage", async (actor, body) => {
    await setRegistrationEnabled(actor, param((await params).id), registrationToggleSchema.parse(body).enabled);
  });
}
