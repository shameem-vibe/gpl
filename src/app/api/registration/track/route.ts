import { handle, ok, readJson } from "@/lib/api/respond";
import { guardPublic } from "@/lib/api/public-route";
import { REGISTRATION_LIMITS } from "@/lib/constants/registration";
import { trackApplication } from "@/lib/services/registration";
import { trackSchema } from "@/lib/validation/registration";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST (not GET) so the mobile number never appears in a URL, server log or browser history. */
export function POST(req: Request) {
  return handle(async () => {
    await guardPublic(req, "track", REGISTRATION_LIMITS.trackPerIpPerHour);
    return ok(await trackApplication(trackSchema.parse(await readJson(req))));
  });
}
