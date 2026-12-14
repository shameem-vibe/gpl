import type { Metadata } from "next";
import Link from "next/link";
import { BarChart3 } from "lucide-react";
import { StatsBoards } from "@/components/public/match/stats-boards";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { getCurrentPublicSeason, getPublicSeasons, getPublicTournaments } from "@/lib/repositories/public-league";
import { getPublicStatsView } from "@/lib/repositories/public-matches";
import { cn } from "@/lib/utils/cn";

export const revalidate = 60;
export const metadata: Metadata = { title: "Statistics", description: "Most runs, most wickets, best bowling and more for every GPL season." };

const chip = (active: boolean) => cn("whitespace-nowrap rounded-md border px-4 py-2 text-sm font-medium", active ? "border-gold bg-gold text-pitch-950" : "border-chalk/15 text-chalk-dim hover:border-gold/60 hover:text-chalk");

/** Season-by-season statistics. `?season=` picks the season (default: the current one), `?tournament=` narrows it to one tournament. Both are validated against real data. */
export default async function StatsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const q = await searchParams;
  const [seasonsRaw, current] = await Promise.all([getPublicSeasons(), getCurrentPublicSeason()]);
  const seasons = [...seasonsRaw].sort((a, b) => b.startDate.localeCompare(a.startDate));
  if (seasons.length === 0) {
    return (
      <>
        <PageHeader title="Statistics" description="Leaderboards for every GPL season." />
        <div className="container py-10"><EmptyState icon={BarChart3} title="No seasons yet" description="Statistics appear once a season has finished matches." /></div>
      </>
    );
  }
  const season = seasons.find((s) => s.id === q.season) ?? seasons.find((s) => s.id === current?.id) ?? seasons[0]!;
  const tournaments = await getPublicTournaments(season.id);
  const tournament = tournaments.find((t) => t.id === q.tournament) ?? null;
  const view = await getPublicStatsView(season.id, tournament?.id ?? null);
  const href = (s: string, t?: string) => `/stats?season=${encodeURIComponent(s)}${t ? `&tournament=${encodeURIComponent(t)}` : ""}`;

  return (
    <>
      <PageHeader title="Statistics" description="Leaders for every season. Pick a season, or narrow it to one tournament." />
      <div className="container space-y-4 pt-8">
        <nav aria-label="Season" className="flex gap-2 overflow-x-auto pb-1">
          <span className="self-center pr-1 text-sm text-chalk-mute">Season</span>
          {seasons.map((s) => <Link key={s.id} href={href(s.id)} data-track="stats_filter" data-track-label={`season: ${s.name}`} aria-current={s.id === season.id ? "page" : undefined} className={chip(s.id === season.id)}>{s.name}</Link>)}
        </nav>
        {tournaments.length > 1 ? (
          <nav aria-label="Tournament" className="flex gap-2 overflow-x-auto pb-1">
            <span className="self-center pr-1 text-sm text-chalk-mute">Tournament</span>
            <Link href={href(season.id)} data-track="stats_filter" data-track-label="all tournaments" aria-current={!tournament ? "page" : undefined} className={chip(!tournament)}>All tournaments</Link>
            {tournaments.map((t) => <Link key={t.id} href={href(season.id, t.id)} data-track="stats_filter" data-track-label={`tournament: ${t.name}`} aria-current={tournament?.id === t.id ? "page" : undefined} className={chip(tournament?.id === t.id)}>{t.name}</Link>)}
          </nav>
        ) : null}
        <p className="text-sm text-chalk-mute" role="status">{season.name}{tournament ? ` · ${tournament.name}` : ""} · based on {view?.matches ?? 0} finished match{view?.matches === 1 ? "" : "es"}</p>
      </div>
      {!view || view.matches === 0
        ? <div className="container py-10"><EmptyState icon={BarChart3} title="No statistics yet" description={`Leaderboards for ${tournament?.name ?? season.name} appear as soon as its first match is finalized.`} /></div>
        : <StatsBoards leaders={view.leaders} teamNames={view.teamNames} />}
    </>
  );
}
