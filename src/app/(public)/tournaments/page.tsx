import type { Metadata } from "next";
import Link from "next/link";
import { Trophy } from "lucide-react";
import { TournamentCard } from "@/components/public/league-bits";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { getCurrentPublicSeason, getPublicSeasons, getPublicTournaments } from "@/lib/repositories/public-league";

export const revalidate = 60;
export const metadata: Metadata = { title: "Tournaments", description: "GPL tournaments: formats, rules and participating teams." };

export default async function TournamentsPage() {
  const [current, seasons] = await Promise.all([getCurrentPublicSeason(), getPublicSeasons()]);
  const tournaments = await getPublicTournaments(current?.id);
  return (
    <>
      <PageHeader title="Tournaments" description={current ? `Competitions in ${current.name}.` : "Formats, rules and participating teams."} />
      <div className="container py-12">
        {tournaments.length === 0 ? <EmptyState icon={Trophy} title="No tournaments announced" description="Tournaments appear here once the organisers publish them." /> : (
          <ul className="grid gap-4 md:grid-cols-2">{tournaments.map((t) => <li key={t.id}><TournamentCard t={t} /></li>)}</ul>
        )}
        {seasons.length > 1 ? <p className="mt-8 text-chalk-mute">Looking for an earlier competition? <Link className="text-gold hover:underline" href="/seasons">Browse past seasons</Link>.</p> : null}
      </div>
    </>
  );
}
