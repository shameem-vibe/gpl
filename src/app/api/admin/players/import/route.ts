import { leagueMutation } from "@/lib/api/league-route";
import { importPlayers } from "@/lib/services/player-import";
import { importPlayersSchema } from "@/lib/validation/league";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Bulk player import. `dryRun: true` only checks the rows (nothing is written); `false` creates the valid, non-duplicate ones. */
export function POST(req: Request) {
  return leagueMutation(req, "players:manage", async (actor, body) => {
    const b = importPlayersSchema.parse(body);
    return importPlayers(actor, b.rows, { dryRun: b.dryRun });
  });
}
