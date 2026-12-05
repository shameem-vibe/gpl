import Link from "next/link";
import { LiveBadge, Badge } from "@/components/ui/badge";
import { MATCH_STATUS_LABELS } from "@/domain/match-rules";
import { oversText } from "@/domain/scoring/stats";
import type { MatchWithTeams } from "@/lib/repositories/public-matches";
import { formatDate, formatTime } from "@/lib/utils/format";

/** One fixture / live match / result. The live score is the most prominent element when a match is in play. */
export function MatchCard({ item }: { item: MatchWithTeams }) {
  const { match: m, teamA, teamB } = item;
  const live = m.status === "live" || m.status === "innings_break";
  const scoreOf = (teamId: string) => {
    const rows = (m.live?.innings ?? []).filter((i) => i.teamId === teamId && !i.isSuperOver);
    const last = rows[rows.length - 1];
    return last ? { text: `${last.runs}/${last.wickets}`, overs: oversText(last.legalBalls) } : null;
  };
  return (
    <Link href={`/matches/${m.id}`} className={`group block rounded-lg border bg-pitch-800/50 p-4 transition-colors hover:border-gold/50 ${live ? "border-live/40" : "border-chalk/10"}`}>
      <div className="flex items-center justify-between gap-2 text-sm text-chalk-mute">
        <span className="truncate">{m.title}{m.stage ? ` · ${m.stage}` : ""}</span>
        {live ? <LiveBadge /> : <span>{m.status === "scheduled" ? `${formatDate(m.startsAt)}, ${formatTime(m.startsAt)}` : m.status === "completed" ? formatDate(m.startsAt) : MATCH_STATUS_LABELS[m.status]}</span>}
      </div>
      <div className="mt-3 space-y-2">
        {[{ id: m.teamAId, t: teamA }, { id: m.teamBId, t: teamB }].map(({ id, t }) => {
          const s = m.status === "scheduled" || m.status === "postponed" || m.status === "cancelled" ? null : scoreOf(id);
          return (
            <div key={id} className="flex items-center justify-between gap-3">
              <span className="flex min-w-0 items-center gap-2.5 text-lg font-medium"><span aria-hidden className="h-4 w-1.5 shrink-0 rounded-sm" style={{ background: t?.primaryColor ?? "#D4A93C" }} /><span className="truncate">{m.teamNames[id] ?? t?.name ?? id}</span></span>
              {s ? <span className={`font-display tabular-nums ${live ? "text-3xl text-gold" : "text-xl text-chalk-dim"}`}>{s.text} <span className="text-sm text-chalk-mute">({s.overs})</span></span> : null}
            </div>
          );
        })}
      </div>
      <div className="mt-3 text-sm">
        {m.result ? <Badge variant="win">{m.result.text}</Badge> : live ? <span className="text-chalk-dim">{m.live?.provisionalResult ?? (m.status === "innings_break" ? "Innings break" : m.venue)}</span>
          : m.status === "postponed" || m.status === "cancelled" || m.status === "abandoned" ? <Badge variant="neutral">{MATCH_STATUS_LABELS[m.status]}{m.statusReason ? `: ${m.statusReason}` : ""}</Badge> : <span className="text-chalk-mute">{m.venue} · {m.formatLabel}</span>}
      </div>
    </Link>
  );
}
