import "server-only";
import { revalidateTag } from "next/cache";
import { CONTENT_CONFIG, isContentKind } from "@/domain/content-rules";
import { handle, ok, readJson } from "@/lib/api/respond";
import { assertSameOrigin, HttpError, requirePermission } from "@/lib/auth/guard";
import type { AdminUser } from "@/lib/auth/session";
import { CONTENT_TAG } from "@/lib/constants/cache";
import type { ContentKind } from "@/types/content";

/**
 * Same fixed order as every league mutation (origin -> permission -> body -> service -> cache), except that the
 * permission depends on the content kind: news and videos need content:manage, sponsors sponsors:manage, streams streams:manage.
 * An unknown kind is a 404 BEFORE anything else, so the permission lookup can never be skipped.
 */
export function contentMutation(
  req: Request, rawKind: string,
  run: (actor: AdminUser, kind: ContentKind, body: unknown) => Promise<unknown>, status: 200 | 201 = 200,
): Promise<Response> {
  return handle(async () => {
    assertSameOrigin(req);
    if (!isContentKind(rawKind)) throw new HttpError(404, "Not found.");
    const actor = await requirePermission(CONTENT_CONFIG[rawKind].permission);
    const result = await run(actor, rawKind, await readJson(req));
    revalidateTag(CONTENT_TAG);
    return ok(result ?? { ok: true }, { status });
  });
}
