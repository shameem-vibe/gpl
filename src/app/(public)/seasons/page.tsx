import type { Metadata } from "next";
import { CalendarDays } from "lucide-react";
import { SeasonCard } from "@/components/public/league-bits";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { getPublicSeasons } from "@/lib/repositories/public-league";

export const revalidate = 60;
export const metadata: Metadata = { title: "Seasons", description: "Every Gobindapur Premier League season, current and past." };

export default async function SeasonsPage() {
  const seasons = await getPublicSeasons();
  return (
    <>
      <PageHeader title="Seasons" description="The full history of the Gobindapur Premier League. Past seasons are kept as they were played." />
      <div className="container py-12">
        {seasons.length === 0 ? <EmptyState icon={CalendarDays} title="No seasons yet" description="The first season will be announced soon." /> : (
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{seasons.map((s) => <li key={s.id}><SeasonCard season={s} /></li>)}</ul>
        )}
      </div>
    </>
  );
}
