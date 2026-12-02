import { handle, ok, readJson } from "@/lib/api/respond";
import { guardPublic } from "@/lib/api/public-route";
import { REGISTRATION_LIMITS } from "@/lib/constants/registration";
import { respondToRequest } from "@/lib/services/registration";
import { respondSchema } from "@/lib/validation/registration";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function POST(req: Request) {
  return handle(async () => {
    await guardPublic(req, "respond", REGISTRATION_LIMITS.respondPerIpPerHour);
    await respondToRequest(respondSchema.parse(await readJson(req)));
    return ok();
  });
}
