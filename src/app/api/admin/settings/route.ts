import { revalidateTag } from "next/cache";
import { handle, ok, readJson } from "@/lib/api/respond";
import { assertSameOrigin, requirePermission } from "@/lib/auth/guard";
import { CONTENT_TAG } from "@/lib/constants/cache";
import { updateSiteSettings } from "@/lib/services/settings";
import { updateSettingsSchema } from "@/lib/validation/settings";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Site settings. Same fixed order as every mutation: origin, permission, body, service, cache. */
export function PATCH(req: Request) {
  return handle(async () => {
    assertSameOrigin(req);
    const actor = await requirePermission("settings:manage");
    await updateSiteSettings(actor, updateSettingsSchema.parse(await readJson(req)));
    revalidateTag(CONTENT_TAG);
    return ok({ ok: true });
  });
}
