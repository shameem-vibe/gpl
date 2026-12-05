import "server-only";
import { revalidateTag } from "next/cache";
import type { Permission } from "@/domain/permissions";
import { handle, ok, readJson } from "@/lib/api/respond";
import { assertSameOrigin, requirePermission } from "@/lib/auth/guard";
import type { AdminUser } from "@/lib/auth/session";
import { LEAGUE_TAG } from "@/lib/constants/cache";
import { idSchema } from "@/lib/validation/league";


/**
 * Standard shape of every league mutation, in a fixed order: same-origin (CSRF) -> authenticated and permitted
 * (server-side RBAC) -> body parsed by the handler's Zod schema -> service -> public caches invalidated.
 * Path params are validated with `param()` BEFORE any work so a malformed id never reaches Firestore.
 */
export function leagueMutation(
  req: Request, permission: Permission,
  run: (actor: AdminUser, body: unknown) => Promise<unknown>,
  status: 200 | 201 = 200,
): Promise<Response> {
  return handle(async () => {
    assertSameOrigin(req);
    const actor = await requirePermission(permission);
    const result = await run(actor, await readJson(req));
    revalidateTag(LEAGUE_TAG);
    return ok(result ?? { ok: true }, { status });
  });
}

export const param = (v: string) => idSchema.parse(v);

/**
 * Same checks as leagueMutation but WITHOUT cache invalidation. Used for per-ball scoring, undo and commentary: live data
 * reaches viewers through listeners and short polling, so invalidating cached pages on every ball would only cost reads.
 */
export function liveMutation(
  req: Request, permission: Permission,
  run: (actor: AdminUser, body: unknown) => Promise<unknown>,
  status: 200 | 201 = 200,
): Promise<Response> {
  return handle(async () => {
    assertSameOrigin(req);
    const actor = await requirePermission(permission);
    const result = await run(actor, await readJson(req));
    return ok(result ?? { ok: true }, { status });
  });
}
