import { Badge } from "@/components/ui/badge";
import { MATCH_STATUS_LABELS } from "@/domain/match-rules";
import type { Match, MatchStatus } from "@/types/match";

export const MatchStatusBadge = ({ status }: { status: MatchStatus }) => (
  <Badge variant={status === "live" ? "live" : status === "completed" ? "win" : status === "scheduled" ? "gold" : "neutral"}>{MATCH_STATUS_LABELS[status]}</Badge>
);

export const teamName = (m: Pick<Match, "teamNames">, id: string) => m.teamNames[id] ?? id;
export const versus = (m: Pick<Match, "teamNames" | "teamAId" | "teamBId">) => `${teamName(m, m.teamAId)} v ${teamName(m, m.teamBId)}`;
