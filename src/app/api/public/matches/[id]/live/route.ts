import { NextResponse } from "next/server";
import { liveFields } from "@/domain/scoring/public-view";
import { getMatch } from "@/lib/repositories/matches";
import { readLiveSnapshot } from "@/lib/repositories/public-matches";
import { clientIp, rateLimit } from "@/lib/security/rate-limit";
import { idSchema } from "@/lib/validation/league";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Polling fallback for viewers whose browser cannot hold a Firestore listener (or when the client SDK is not configured).
 * Read-only, published matches only, rate limited per IP and cacheable by the CDN for 5 s so a crowd costs a handful of reads.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = idSchema.safeParse((await params).id);
  if (!id.success) return NextResponse.json({ error: "Not found." }, { status: 404 });
  if (!rateLimit(`live:${clientIp(req)}`, 60, 60_000)) return NextResponse.json({ error: "Too many requests." }, { status: 429 });
  try {
    const match = await getMatch(id.data);
    if (!match || !match.published) return NextResponse.json({ error: "Not found." }, { status: 404 });
    const snap = await readLiveSnapshot(match.id);
    return NextResponse.json({ match: liveFields(match), state: snap.state, feed: snap.feed }, { headers: { "Cache-Control": "public, s-maxage=5, stale-while-revalidate=10" } });
  } catch {
    return NextResponse.json({ error: "Could not load the match." }, { status: 503 });
  }
}
