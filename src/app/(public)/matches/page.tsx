import type { Metadata } from "next";
import Link from "next/link";
import { CalendarX } from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { MatchCard } from "@/components/public/match/match-card";
import { getPublicMatches } from "@/lib/repositories/public-matches";
import { getPublicTournaments } from "@/lib/repositories/public-league";
import { idSchema } from "@/lib/validation/league";

export const revalidate = 60;
export const metadata: Metadata = { title: "Fixtures and results", description: "Every GPL fixture, live match and result." };

const TABS = [{ id: "upcoming", label: "Upcoming" }, { id: "results", label: "Results" }, { id: "all", label: "All matches" }] as const;

export default async function MatchesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const q = await searchParams;
  const tab = TABS.find((t) => t.id === q.tab)?.id ?? "upcoming";
  const tid = idSchema.safeParse(q.tournament);
  const [all, tournaments] = await Promise.all([getPublicMatches({ tournamentId: tid.success ? tid.data : undefined }), getPublicTournaments()]);
  const live = all.filter((x) => x.match.status === "live" || x.match.status === "innings_break");
  const upcoming = all.filter((x) => x.match.status === "scheduled" || x.match.status === "postponed").sort((a, b) => a.match.startsAt.localeCompare(b.match.startsAt));
  const results = all.filter((x) => x.match.status === "completed" || x.match.status === "abandoned");
  const shown = tab === "upcoming" ? upcoming : tab === "results" ? results : all;
  const href = (t: string) => `/matches?tab=${t}${tid.success ? `&tournament=${tid.data}` : ""}`;
  return (
    <>
      <PageHeader title="Fixtures and results" description="Live matches, what is next and how it ended." />
      <div className="container py-10">
        {live.length ? (
          <section aria-label="Live now" className="mb-10"><h2 className="mb-4 text-3xl">Live now</h2><div className="grid gap-3 md:grid-cols-2">{live.map((x) => <MatchCard key={x.match.id} item={x} />)}</div></section>
        ) : null}
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <nav aria-label="Match lists" className="flex gap-1 rounded-md border border-chalk/10 p-1">
            {TABS.map((t) => <Link key={t.id} href={href(t.id)} aria-current={tab === t.id ? "page" : undefined} className={`rounded px-4 py-2 text-sm font-medium ${tab === t.id ? "bg-gold text-pitch-950" : "text-chalk-dim hover:text-chalk"}`}>{t.label}</Link>)}
          </nav>
          {tournaments.length > 1 ? (
            <nav aria-label="Tournament" className="flex flex-wrap gap-2 text-sm">
              <Link href={`/matches?tab=${tab}`} className={!tid.success ? "text-gold" : "text-chalk-dim hover:text-chalk"}>All tournaments</Link>
              {tournaments.map((t) => <Link key={t.id} href={`/matches?tab=${tab}&tournament=${t.id}`} className={tid.success && tid.data === t.id ? "text-gold" : "text-chalk-dim hover:text-chalk"}>{t.name}</Link>)}
            </nav>
          ) : null}
        </div>
        {shown.length ? <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">{shown.map((x) => <MatchCard key={x.match.id} item={x} />)}</div>
          : <EmptyState icon={CalendarX} title={tab === "results" ? "No results yet" : "No fixtures yet"} description={tab === "results" ? "Results appear after the first match is finalized." : "The match schedule will be published soon."} />}
      </div>
    </>
  );
}
