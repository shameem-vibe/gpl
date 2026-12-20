import type { Metadata } from "next";
import Link from "next/link";
import { CalendarX, SlidersHorizontal } from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { FilterSheet } from "@/components/public/match/filter-sheet";
import { MatchCard } from "@/components/public/match/match-card";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { hasFilter, matchesFilter, parseFixtureFilter, type FixtureFilter } from "@/domain/fixture-filters";
import { getPublicMatches } from "@/lib/repositories/public-matches";
import { getPublicTournaments } from "@/lib/repositories/public-league";

export const revalidate = 60;
export const metadata: Metadata = { title: "Fixtures", description: "Every GPL fixture, live match and result. Filter by date, team, venue or tournament." };

const TABS = [{ id: "upcoming", label: "Upcoming" }, { id: "results", label: "Results" }, { id: "all", label: "All matches" }] as const;

function queryOf(tab: string, f: FixtureFilter) {
  const p = new URLSearchParams({ tab });
  if (f.tournamentId) p.set("tournament", f.tournamentId);
  if (f.teamId) p.set("team", f.teamId);
  if (f.venue) p.set("venue", f.venue);
  if (f.from) p.set("from", f.from);
  if (f.to) p.set("to", f.to);
  return `/matches?${p.toString()}`;
}

export default async function FixturesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const q = await searchParams;
  const tab = TABS.find((t) => t.id === q.tab)?.id ?? "upcoming";
  // One cached list of every published match; the filters below run in memory, so each filter combination costs no extra Firestore reads.
  const [everything, tournaments] = await Promise.all([getPublicMatches({}), getPublicTournaments()]);

  const teamNames = new Map<string, string>();
  const venues = new Set<string>();
  for (const x of everything) {
    teamNames.set(x.match.teamAId, x.match.teamNames[x.match.teamAId] ?? x.teamA?.name ?? x.match.teamAId);
    teamNames.set(x.match.teamBId, x.match.teamNames[x.match.teamBId] ?? x.teamB?.name ?? x.match.teamBId);
    if (x.match.venue) venues.add(x.match.venue);
  }
  const teamOptions = [...teamNames].sort((a, b) => a[1].localeCompare(b[1]));
  const venueOptions = [...venues].sort((a, b) => a.localeCompare(b));
  const filter = parseFixtureFilter(q, { teamIds: new Set(teamNames.keys()), venues, tournamentIds: new Set(tournaments.map((t) => t.id)) });
  const filtered = hasFilter(filter);
  const activeFilters = [filter.tournamentId, filter.teamId, filter.venue, filter.from, filter.to].filter(Boolean).length;

  const all = everything.filter((x) => matchesFilter(x.match, filter));
  const live = all.filter((x) => x.match.status === "live" || x.match.status === "innings_break");
  const upcoming = all.filter((x) => x.match.status === "scheduled" || x.match.status === "postponed").sort((a, b) => a.match.startsAt.localeCompare(b.match.startsAt));
  const results = all.filter((x) => x.match.status === "completed" || x.match.status === "abandoned");
  const shown = tab === "upcoming" ? upcoming : tab === "results" ? results : all;
  const counts: Record<string, number> = { upcoming: upcoming.length, results: results.length, all: all.length };

  // The same form is used in the phone popup (stacked) and on the page (inline). Ids differ so they never clash.
  const filterForm = (p: string, stacked: boolean) => (
    <form method="get" action="/matches" data-track-form="fixtures_filter" aria-label="Filter fixtures">
      <input type="hidden" name="tab" value={tab} />
      {stacked ? null : <div className="mb-3 flex items-center gap-2 text-chalk-dim"><SlidersHorizontal className="h-4 w-4 text-gold" aria-hidden /><h2 className="font-sans text-sm font-semibold tracking-normal">Filter fixtures</h2></div>}
      <div className={stacked ? "grid gap-4" : "grid gap-3 sm:grid-cols-2 lg:grid-cols-6"}>
        <div><Label htmlFor={`${p}-from`}>From date</Label><Input id={`${p}-from`} type="date" name="from" defaultValue={filter.from ?? ""} /></div>
        <div><Label htmlFor={`${p}-to`}>To date</Label><Input id={`${p}-to`} type="date" name="to" defaultValue={filter.to ?? ""} /></div>
        <div><Label htmlFor={`${p}-team`}>Team</Label>
          <Select id={`${p}-team`} name="team" defaultValue={filter.teamId ?? ""}><option value="">All teams</option>{teamOptions.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</Select></div>
        <div><Label htmlFor={`${p}-venue`}>Venue</Label>
          <Select id={`${p}-venue`} name="venue" defaultValue={filter.venue ?? ""}><option value="">All venues</option>{venueOptions.map((v) => <option key={v} value={v}>{v}</option>)}</Select></div>
        <div><Label htmlFor={`${p}-tournament`}>Tournament</Label>
          <Select id={`${p}-tournament`} name="tournament" defaultValue={filter.tournamentId ?? ""}><option value="">All tournaments</option>{tournaments.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select></div>
        <div className={stacked ? "flex gap-2 pt-1" : "flex items-end gap-2"}>
          <Button type="submit" className="flex-1">Apply</Button>
          {filtered ? <Button asChild variant="outline"><Link href={`/matches?tab=${tab}`}>Clear</Link></Button> : null}
        </div>
      </div>
    </form>
  );

  return (
    <>
      <PageHeader title="Fixtures" description="Live matches, what is next and how it ended. Filter by date, team, venue or tournament." />
      <div className="container py-10">
        {/* Phones: one "Filters" button that opens the form in a popup. Larger screens: the form sits on the page. */}
        <div className="mb-6 flex items-center gap-2 md:hidden">
          <FilterSheet activeCount={activeFilters}>{filterForm("m", true)}</FilterSheet>
          {filtered ? <Button asChild variant="ghost"><Link href={`/matches?tab=${tab}`}>Clear</Link></Button> : null}
          {filtered ? <p className="text-sm text-chalk-mute" role="status">{shown.length} {shown.length === 1 ? "match" : "matches"}</p> : null}
        </div>
        <div className="mb-8 hidden rounded-lg border border-chalk/10 bg-pitch-800/40 p-4 md:block md:p-5">{filterForm("d", false)}</div>

        {live.length ? (
          <section aria-label="Live now" className="mb-10"><h2 className="mb-4 text-3xl">Live now</h2><div className="grid gap-3 md:grid-cols-2">{live.map((x) => <MatchCard key={x.match.id} item={x} />)}</div></section>
        ) : null}
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <nav aria-label="Match lists" className="flex gap-1 rounded-md border border-chalk/10 p-1">
            {TABS.map((t) => <Link key={t.id} href={queryOf(t.id, filter)} aria-current={tab === t.id ? "page" : undefined} className={`rounded px-4 py-2 text-sm font-medium ${tab === t.id ? "bg-gold text-pitch-950" : "text-chalk-dim hover:text-chalk"}`}>{t.label} <span className="tabular-nums opacity-70">({counts[t.id]})</span></Link>)}
          </nav>
          <p className="text-sm text-chalk-mute" role="status">{filtered ? `Showing ${shown.length} filtered ${shown.length === 1 ? "match" : "matches"}` : `${shown.length} ${shown.length === 1 ? "match" : "matches"}`}</p>
        </div>
        {shown.length ? <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">{shown.map((x) => <MatchCard key={x.match.id} item={x} />)}</div>
          : filtered ? <EmptyState icon={CalendarX} title="No matches fit these filters" description="Try a wider date range, another team or venue, or clear the filters." action={<Button asChild variant="outline"><Link href={`/matches?tab=${tab}`}>Clear filters</Link></Button>} />
          : <EmptyState icon={CalendarX} title={tab === "results" ? "No results yet" : "No fixtures yet"} description={tab === "results" ? "Results appear after the first match is finalized." : "The match schedule will be published soon."} />}
      </div>
    </>
  );
}
