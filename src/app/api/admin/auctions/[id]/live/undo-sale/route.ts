import { liveMutation, param } from "@/lib/api/league-route";
import { undoSale } from "@/lib/services/bidding";
import { undoSaleSchema } from "@/lib/validation/auction";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return liveMutation(req, "auction:manage", async (actor, body) => { await undoSale(actor, param((await params).id), undoSaleSchema.parse(body)); });
}
