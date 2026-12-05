import { contentMutation } from "@/lib/api/content-route";
import { param } from "@/lib/api/league-route";
import { updateContent } from "@/lib/services/content";
import { contentSchemas } from "@/lib/validation/content";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function PATCH(req: Request, { params }: { params: Promise<{ kind: string; id: string }> }) {
  return params.then(({ kind, id }) => contentMutation(req, kind, async (actor, k, body) => {
    await updateContent(actor, k, param(id), contentSchemas[k].update.parse(body) as Record<string, unknown>);
  }));
}
