import type { Metadata } from "next";
import Link from "next/link";
import { Trophy } from "lucide-react";
import { PointsTable } from "@/components/public/match/points-table";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { getCurrentPublicSeason, getPublicSeasons, getPublicTournaments } from "@/lib/repositories/public-league";
import { getPublicStandings } from "@/lib/repositories/public-matches";
import { cn } from "@/lib/utils/cn";

export const revalidate = 60;
export const metadata: Metadata = { title: "Points table", description: "GPL tournament standings, based on finalized league results." };

const chip = (active: boolean) => cn("whitespace-nowrap rounded-md border px-4 py-2 text-sm font-medium", active ? "border-gold bg-gold text-pitch-950" : "border-chalk/15 text-chalk-dim hover:border-gold/60 hover:text-chalk");
const tournamentPriority = { ongoing: 0, upcoming: 1, completed: 2, cancelled: 3, draft: 4 } as const;

/** Tournament standings are kept separate because each tournament can have different points rules. */
export default async function PointsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const q = await searchParams;
  const [seasonsRaw, current] = await Promise.all([getPublicSeasons(), getCurrentPublicSeason()]);
  const seasons = [...seasonsRaw].sort((a, b) => b.startDate.localeCompare(a.startDate));

  if (seasons.length === 0) {
    return (
      <>
        <PageHeader title="Points table" description="Tournament standings based on finalized league results." />
        <div className="container py-10"><EmptyState icon={Trophy} title="No seasons yet" description="Points tables appear once a season and its tournaments are published." /></div>
      </>
    );
  }

  const season = seasons.find((s) => s.id === q.season) ?? seasons.find((s) => s.id === current?.id) ?? seasons[0]!;
  const tournaments = (await getPublicTournaments(season.id)).sort((a, b) =>
    tournamentPriority[a.status] - tournamentPriority[b.status] || a.name.localeCompare(b.name),
  );
  const tournament = tournaments.find((t) => t.id === q.tournament)
    ?? tournaments.find((t) => t.status === "ongoing")
    ?? tournaments.find((t) => t.status === "upcoming")
    ?? tournaments[0]
    ?? null;
  const standings = tournament ? await getPublicStandings(tournament.id) : null;
  const href = (seasonId: string, tournamentId?: string) =>
    `/points?season=${encodeURIComponent(seasonId)}${tournamentId ? `&tournament=${encodeURIComponent(tournamentId)}` : ""}`;

  return (
    <>
      <PageHeader title="Points table" description="Tournament standings based on finalized league results." />
      <div className="container space-y-4 pt-8">
        <nav aria-label="Season" className="flex gap-2 overflow-x-auto pb-1">
          <span className="self-center pr-1 text-sm text-chalk-mute">Season</span>
          {seasons.map((s) => <Link key={s.id} href={href(s.id)} aria-current={s.id === season.id ? "page" : undefined} className={chip(s.id === season.id)}>{s.name}</Link>)}
        </nav>
        {tournaments.length > 1 ? (
          <nav aria-label="Tournament" className="flex gap-2 overflow-x-auto pb-1">
            <span className="self-center pr-1 text-sm text-chalk-mute">Tournament</span>
            {tournaments.map((t) => <Link key={t.id} href={href(season.id, t.id)} aria-current={tournament?.id === t.id ? "page" : undefined} className={chip(tournament?.id === t.id)}>{t.name}</Link>)}
          </nav>
        ) : null}
        {tournament ? <p className="text-sm text-chalk-mute" role="status">{season.name} · {tournament.name} · based on {standings?.played ?? 0} finalized league match{standings?.played === 1 ? "" : "es"}</p> : null}
      </div>
      {!tournament
        ? <div className="container py-10"><EmptyState icon={Trophy} title="No tournaments yet" description={`Points tables appear when a tournament is published for ${season.name}.`} /></div>
        : !standings || standings.rows.length === 0
          ? <div className="container py-10"><EmptyState icon={Trophy} title="Points table unavailable" description="The standings are not available right now. Please try again later." /></div>
          : <section className="container py-10"><PointsTable rows={standings.rows} played={standings.played} /></section>}
    </>
  );
}
