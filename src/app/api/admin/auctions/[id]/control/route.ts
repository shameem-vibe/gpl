import { liveMutation, param } from "@/lib/api/league-route";
import { controlAuction } from "@/lib/services/bidding";
import { controlSchema } from "@/lib/validation/auction";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return liveMutation(req, "auction:manage", async (actor, body) => { await controlAuction(actor, param((await params).id), controlSchema.parse(body).action); });
}
