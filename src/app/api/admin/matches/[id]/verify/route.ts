import { z } from "zod";
import { liveMutation, param } from "@/lib/api/league-route";
import { verifyScorecard } from "@/lib/services/scoring";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Rebuilds the scorecard from the stored events and optionally repairs it. For administrators. */
export function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return liveMutation(req, "scoring:correct", async (actor, body) => verifyScorecard(actor, param((await params).id), z.object({ repair: z.boolean().default(false) }).strict().parse(body).repair));
}
