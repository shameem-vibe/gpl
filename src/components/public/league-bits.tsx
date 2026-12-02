import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { RemoteImage } from "@/components/shared/remote-image";
import { registrationAvailability } from "@/domain/registration-rules";
import { todayInDhaka } from "@/domain/season-rules";
import { SEASON_STATUS_LABELS, TOURNAMENT_FORMAT_LABELS, TOURNAMENT_STATUS_LABELS } from "@/lib/constants/league";
import { formatDate } from "@/lib/utils/format";
import type { PublicSeason, PublicTournament } from "@/types/league";

export const day = (d: string) => (d ? formatDate(`${d}T00:00:00+06:00`) : "");

export function SeasonBadges({ season }: { season: Pick<PublicSeason, "status" | "isCurrent"> }) {
  return (
    <span className="flex flex-wrap gap-1.5">
      <Badge variant={season.status === "active" ? "win" : season.status === "upcoming" ? "gold" : "neutral"}>{SEASON_STATUS_LABELS[season.status]}</Badge>
      {season.isCurrent ? <Badge variant="gold">Current</Badge> : null}
    </span>
  );
}

/** Same rule the registration API enforces, so the page can never promise what the server will refuse. */
export const isRegistrationOpen = (s: PublicSeason) => registrationAvailability(s, todayInDhaka()) === "open";
export const registrationLine = (s: PublicSeason) => {
  const state = registrationAvailability(s, todayInDhaka());
  return state === "open" ? `Registration is open until ${day(s.registrationEndDate)}`
    : state === "not_started" ? `Registration opens on ${day(s.registrationStartDate)}`
    : state === "disabled" ? "Registration is not open yet" : "Registration closed";
};

export function SeasonCard({ season }: { season: PublicSeason }) {
  return (
    <Link href={`/seasons/${season.id}`} className="group flex h-full flex-col overflow-hidden rounded-lg border border-chalk/10 bg-pitch-800/50 hover:border-gold/50">
      <div className="stripes flex h-28 items-center justify-center bg-pitch-900">
        <RemoteImage src={season.bannerUrl} alt="" width={640} height={112} className="h-full w-full object-cover" fallback={<span aria-hidden className="font-display text-6xl text-chalk/15">{season.year}</span>} />
      </div>
      <div className="flex flex-1 flex-col gap-2 p-5">
        <div className="flex items-center justify-between gap-2"><h3 className="text-2xl group-hover:text-gold">{season.name}</h3></div>
        <SeasonBadges season={season} />
        <p className="mt-auto pt-2 text-sm text-chalk-mute">{day(season.startDate)} to {day(season.endDate)}</p>
      </div>
    </Link>
  );
}

export function TournamentCard({ t }: { t: PublicTournament }) {
  return (
    <Link href={`/tournaments/${t.id}`} className="block rounded-lg border border-chalk/10 bg-pitch-800/50 p-5 hover:border-gold/50">
      <div className="flex items-start justify-between gap-3"><h3 className="text-2xl">{t.name}</h3><Badge variant={t.status === "ongoing" ? "live" : t.status === "completed" ? "win" : "gold"}>{TOURNAMENT_STATUS_LABELS[t.status]}</Badge></div>
      <p className="mt-1 text-chalk-dim">{TOURNAMENT_FORMAT_LABELS[t.format]} · {t.oversPerInnings} overs · {t.participatingTeamIds.length || t.numberOfTeams} teams</p>
      {t.description ? <p className="mt-2 line-clamp-2 text-chalk-mute">{t.description}</p> : null}
    </Link>
  );
}
