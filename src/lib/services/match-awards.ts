import "server-only";
import { rosterOf } from "@/domain/scoring/performance";
import { HttpError } from "@/lib/auth/guard";
import type { AdminUser } from "@/lib/auth/session";
import { adminDb, serverTimestamp } from "@/lib/firebase/admin";
import { matchRef, toMatch } from "@/lib/repositories/matches";
import { actorOf, auditIn, notFound } from "@/lib/services/shared";
import type { AwardsInput } from "@/lib/validation/match";
import type { AwardedPlayer, MatchAwards } from "@/types/match";

/**
 * Sets (or changes, or clears) the Man of the Match and the MVP of a FINISHED match. Allowed only once the result is official
 * and was a real result; the chosen players must be named in one of the two lineups, so an id from anywhere else is refused.
 * Allowed to be changed later: it does not touch the result, the points or the table. Every change is audited.
 */
export async function setMatchAwards(actor: AdminUser, matchId: string, input: AwardsInput): Promise<MatchAwards> {
  return adminDb().runTransaction(async (tx) => {
    const m = toMatch(await tx.get(matchRef(matchId)));
    if (!m) throw notFound("Match");
    if (!m.finalized || m.status !== "completed" || !m.result) throw new HttpError(409, "Awards can be chosen once the match result has been finalized.");
    if (m.result.type === "no_result" || m.result.type === "abandoned") throw new HttpError(409, "There are no awards for a match with no result.");
    const roster = rosterOf(m);
    const pick = (id: string | null): AwardedPlayer | null => {
      if (id === null) return null;
      const p = roster[id];
      if (!p) throw new HttpError(400, "That player did not take part in this match.");
      return { playerId: id, name: p.name, teamId: p.teamId };
    };
    const awards = { manOfTheMatch: pick(input.manOfTheMatchId), mvp: pick(input.mvpId), note: input.note, updatedAt: new Date().toISOString() };
    tx.update(matchRef(matchId), { awards, updatedAt: serverTimestamp(), updatedBy: actor.uid });
    auditIn(tx, {
      actor: actorOf(actor), action: "match.awards", targetType: "match", targetId: matchId,
      summary: `Awards for match ${m.matchNumber}: Man of the Match ${awards.manOfTheMatch?.name ?? "none"}, MVP ${awards.mvp?.name ?? "none"}`,
      changes: { manOfTheMatch: { from: m.awards?.manOfTheMatch?.name ?? null, to: awards.manOfTheMatch?.name ?? null }, mvp: { from: m.awards?.mvp?.name ?? null, to: awards.mvp?.name ?? null } },
    });
    return awards;
  });
}
