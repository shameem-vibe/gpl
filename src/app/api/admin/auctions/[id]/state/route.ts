import { handle, ok } from "@/lib/api/respond";
import { param } from "@/lib/api/league-route";
import { HttpError, requirePermission } from "@/lib/auth/guard";
import { getAdminState, getEventSeq } from "@/lib/repositories/auction-views";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Polled by the auction room. With `?since=<eventSeq>` it first reads ONE document and answers `{ unchanged: true }` when
 * nothing happened, so an idle room costs one read per poll instead of the whole pool.
 */
export function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    await requirePermission("auction:read");
    const id = param((await params).id);
    const since = Number(new URL(req.url).searchParams.get("since"));
    if (Number.isInteger(since) && since >= 0 && new URL(req.url).searchParams.has("since")) {
      const seq = await getEventSeq(id);
      if (seq === null) throw new HttpError(404, "Auction not found.");
      if (seq === since) return ok({ unchanged: true, eventSeq: seq });
    }
    const state = await getAdminState(id);
    if (!state) throw new HttpError(404, "Auction not found.");
    return ok(state);
  });
}
