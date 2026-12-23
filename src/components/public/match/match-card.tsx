import Link from "next/link";
import { ChevronRight, MapPin, Trophy } from "lucide-react";
import { Badge, LiveBadge } from "@/components/ui/badge";
import { TeamBadge } from "@/components/public/match/team-badge";
import { MATCH_STATUS_LABELS } from "@/domain/match-rules";
import { oversText } from "@/domain/scoring/stats";
import type { MatchWithTeams } from "@/lib/repositories/public-matches";
import { formatDate, formatTime } from "@/lib/utils/format";
import { teamTheme } from "@/lib/utils/team-theme";

/** Slanted edges (14px) so the two team panels meet along a diagonal "versus" line. */
const CLIP_LEFT = "polygon(0 0, 100% 0, calc(100% - 14px) 100%, 0 100%)";
const CLIP_RIGHT = "polygon(14px 0, 100% 0, 100% 100%, 0 100%)";

/**
 * One fixture, live match or result: two team panels in the teams' own colours with their logos, the score in the middle of
 * the action when there is one, and the result or venue underneath. The whole card is one link to the match page.
 */
export function MatchCard({ item }: { item: MatchWithTeams }) {
  const { match: m, teamA, teamB } = item;
  const live = m.status === "live" || m.status === "innings_break";
  const upcoming = m.status === "scheduled" || m.status === "postponed" || m.status === "cancelled";
  const scoreOf = (teamId: string) => {
    const rows = (m.live?.innings ?? []).filter((i) => i.teamId === teamId && !i.isSuperOver);
    const last = rows[rows.length - 1];
    return last ? { text: `${last.runs}/${last.wickets}`, overs: oversText(last.legalBalls) } : null;
  };
  const when = m.status === "scheduled" ? `${formatDate(m.startsAt)}, ${formatTime(m.startsAt)}` : formatDate(m.startsAt);
  // Extra padding on the inner edge keeps long team names clear of the VS badge.
  const sides = [{ id: m.teamAId, t: teamA, clip: CLIP_LEFT, pad: "pl-3 pr-7" }, { id: m.teamBId, t: teamB, clip: CLIP_RIGHT, pad: "pl-7 pr-3" }];

  return (
    <Link href={`/matches/${m.id}`} className={`group flex h-full flex-col overflow-hidden rounded-xl border bg-pitch-900 shadow-lg shadow-black/30 transition duration-200 hover:-translate-y-0.5 hover:shadow-xl hover:shadow-black/40 ${live ? "border-live/50 ring-1 ring-live/30" : "border-chalk/10 hover:border-gold/50"}`}>
      <div className="flex items-center justify-between gap-3 border-b border-chalk/10 bg-pitch-950/70 px-4 py-2 text-xs">
        <span className="flex min-w-0 items-center gap-2">
          {live ? <LiveBadge /> : m.status === "completed" ? <Badge variant="win">Result</Badge> : m.status === "scheduled" ? <Badge variant="gold">Upcoming</Badge> : <Badge variant="neutral">{MATCH_STATUS_LABELS[m.status]}</Badge>}
          <span className="truncate text-chalk-mute">{m.title}{m.stage ? ` · ${m.stage}` : ""}</span>
        </span>
        <span className="shrink-0 text-chalk-dim">{live ? "Today" : when}</span>
      </div>

      <div className="relative grid flex-1 grid-cols-2">
        {sides.map(({ id, t, clip, pad }) => {
          const th = teamTheme(t?.primaryColor);
          const name = m.teamNames[id] ?? t?.name ?? id;
          const s = upcoming ? null : scoreOf(id);
          const won = m.result?.winnerTeamId === id;
          return (
            <div key={id} style={{ background: th.gradient, color: th.fg, clipPath: clip }} className={`flex min-w-0 flex-col items-center justify-center gap-2 pb-5 pt-5 text-center ${pad}`}>
              <TeamBadge name={name} shortName={t?.shortName} logoUrl={t?.logoUrl} color={t?.primaryColor} size={60} highlight={won} />
              <span className="flex max-w-full items-center justify-center gap-1.5 text-base font-semibold leading-tight sm:text-lg">
                <span className="line-clamp-2 break-words">{name}</span>
                {won ? <><Trophy className="h-4 w-4 shrink-0 text-gold" aria-hidden /><span className="sr-only">(winner)</span></> : null}
              </span>
              {s ? <span className="mt-0.5 leading-none"><span className={`font-display tabular-nums ${live ? "text-4xl" : "text-3xl"}`}>{s.text}</span><span className="mt-1 block text-xs opacity-80">{s.overs} ov</span></span> : <span className="mt-0.5 text-xs opacity-80">{upcoming ? "\u00a0" : "Yet to bat"}</span>}
            </div>
          );
        })}
        <span aria-hidden className="absolute left-1/2 top-1/2 z-10 flex h-10 w-10 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-gold bg-pitch-950 font-display text-sm text-gold shadow-lg">VS</span>
      </div>

      <div className="flex items-center justify-between gap-3 border-t border-chalk/10 bg-pitch-950/40 px-4 py-2.5 text-sm">
        <div className="min-w-0">
          {m.result ? <Badge variant="win" className="max-w-full whitespace-normal">{m.result.text}</Badge>
            : live ? <span className="text-chalk-dim">{m.live?.provisionalResult ?? (m.status === "innings_break" ? "Innings break" : m.venue)}</span>
            : m.status === "postponed" || m.status === "cancelled" || m.status === "abandoned" ? <Badge variant="neutral" className="max-w-full whitespace-normal">{MATCH_STATUS_LABELS[m.status]}{m.statusReason ? `: ${m.statusReason}` : ""}</Badge>
            : <span className="flex items-center gap-1.5 text-chalk-mute"><MapPin className="h-3.5 w-3.5 shrink-0 text-gold" aria-hidden /><span className="truncate">{m.venue} · {m.formatLabel}</span></span>}
        </div>
        <ChevronRight className="h-4 w-4 shrink-0 text-chalk-mute transition group-hover:translate-x-0.5 group-hover:text-gold" aria-hidden />
      </div>
    </Link>
  );
}
