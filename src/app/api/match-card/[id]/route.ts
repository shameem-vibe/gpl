import { isAdminConfigured } from "@/lib/firebase/admin";
import { getMatchCard } from "@/lib/repositories/match-cards";
import { getMatch } from "@/lib/repositories/matches";
import { idSchema } from "@/lib/validation/league";

export const runtime = "nodejs";

/**
 * The post-match image, served publicly. It is only served for a published, finalized match, so an image can never leak
 * before the result is public. The URL carries a version (?v=), so browsers and the CDN can cache it for a year.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = idSchema.safeParse((await params).id);
  if (!id.success || !isAdminConfigured()) return new Response("Not found", { status: 404 });
  const [match, card] = await Promise.all([getMatch(id.data), getMatchCard(id.data)]);
  if (!match || !match.published || !match.finalized || !card) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(card.bytes), {
    headers: { "Content-Type": card.contentType, "Cache-Control": "public, max-age=31536000, s-maxage=31536000, immutable", "X-Content-Type-Options": "nosniff", "Content-Disposition": "inline" },
  });
}
