import type { LiveScore, Match, MatchResult, Toss } from "@/types/match";

/** The few match fields the live views react to. Built the same way from a server Match and from a raw Firestore document. */
export interface LiveFields {
  status: Match["status"];
  live: LiveScore | null;
  result: MatchResult | null;
  finalized: boolean;
  toss: Toss | null;
  battingFirstTeamId: string | null;
}

export const liveFields = (m: Pick<Match, "status" | "live" | "result" | "finalized" | "toss" | "battingFirstTeamId">): LiveFields => ({
  status: m.status, live: m.live, result: m.result, finalized: m.finalized, toss: m.toss, battingFirstTeamId: m.battingFirstTeamId,
});

/** Raw document data (from the browser SDK) -> LiveFields. Unknown or missing values degrade to safe defaults. */
export function liveFieldsFromDoc(x: Record<string, unknown> | undefined): LiveFields | null {
  if (!x) return null;
  const result = x.result as (MatchResult & { finalizedAt?: unknown }) | null | undefined;
  return {
    status: (x.status as Match["status"]) ?? "scheduled",
    live: (x.live as LiveScore | null) ?? null,
    result: result ? { ...result, finalizedAt: typeof result.finalizedAt === "string" ? result.finalizedAt : null } : null,
    finalized: x.finalized === true,
    toss: (x.toss as Toss | null) ?? null,
    battingFirstTeamId: typeof x.battingFirstTeamId === "string" ? x.battingFirstTeamId : null,
  };
}
