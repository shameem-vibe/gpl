import { NextResponse } from "next/server";
import { getPublicAuction } from "@/lib/repositories/auction-views";
import { clientIp, rateLimit } from "@/lib/security/rate-limit";
import { idSchema } from "@/lib/validation/league";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Public, read-only snapshot of one auction (sold and unsold players, team totals, the lot on the block). Used for the
 * initial render's refresh and as the polling fallback when a viewer cannot hold a Firestore listener. Only public auctions
 * are served; the shape is a whitelist (no bidder identity, no notes, purses only when the organisers enabled them).
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = idSchema.safeParse((await params).id);
  if (!id.success) return NextResponse.json({ error: "Not found." }, { status: 404 });
  if (!rateLimit(`auction:${clientIp(req)}`, 60, 60_000)) return NextResponse.json({ error: "Too many requests." }, { status: 429 });
  try {
    const a = await getPublicAuction(id.data);
    if (!a) return NextResponse.json({ error: "Not found." }, { status: 404 });
    return NextResponse.json(a, { headers: { "Cache-Control": "public, s-maxage=3, stale-while-revalidate=10" } });
  } catch {
    return NextResponse.json({ error: "Could not load the auction." }, { status: 503 });
  }
}
