import { z } from "zod";
import { handle, ok } from "@/lib/api/respond";
import { param } from "@/lib/api/league-route";
import { HttpError, requirePermission } from "@/lib/auth/guard";
import { getAuctionExport } from "@/lib/repositories/auction-views";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const kindSchema = z.enum(["results", "teams", "unsold", "bids", "activity"]);

/**
 * Report download. `auction:read` only; internal notes are never included. Default is CSV (formula-looking cells are neutralised);
 * `?format=json` returns the same table for the browser to turn into a PDF.
 */
export function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    await requirePermission("auction:read");
    const id = param((await params).id);
    const kind = kindSchema.parse(new URL(req.url).searchParams.get("report") ?? "results");
    const out = await getAuctionExport(id, kind);
    if (!out) throw new HttpError(404, "Auction not found.");
    if (new URL(req.url).searchParams.get("format") === "json") return ok({ data: { title: out.title, auctionName: out.auctionName, filename: out.filename, table: out.table } });
    return new Response(out.csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${out.filename}"`, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
  });
}
