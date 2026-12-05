import { contentMutation } from "@/lib/api/content-route";
import { createContent } from "@/lib/services/content";
import { contentSchemas } from "@/lib/validation/content";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function POST(req: Request, { params }: { params: Promise<{ kind: string }> }) {
  return params.then(({ kind }) => contentMutation(req, kind, (actor, k, body) => createContent(actor, k, contentSchemas[k].create.parse(body) as Record<string, unknown>), 201));
}
