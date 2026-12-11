import { contentMutation } from "@/lib/api/content-route";
import { param } from "@/lib/api/league-route";
import { postMatchNews } from "@/lib/services/match-news";
import { matchNewsSchema } from "@/lib/validation/match-news";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Posts (or updates) the Bengali post-match news with its image. Same permission as the rest of the news (content:manage). */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return contentMutation(req, "news", async (actor, _kind, body) => postMatchNews(actor, param(id), matchNewsSchema.parse(body)), 201);
}
