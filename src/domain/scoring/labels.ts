import type { Match } from "@/types/match";

/** "Alpha v Beta" from the names stored on the match. */
export const versusLabel = (m: Pick<Match, "teamNames" | "teamAId" | "teamBId">) => `${m.teamNames[m.teamAId] ?? m.teamAId} v ${m.teamNames[m.teamBId] ?? m.teamBId}`;
