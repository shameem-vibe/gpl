import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { TeamLogo } from "@/components/public/teams-players";
import { teamTheme } from "@/lib/utils/team-theme";
import { PageHeader } from "@/components/shared/page-header";
import { Section } from "@/components/shared/section";
import { MatchCard } from "@/components/public/match/match-card";
import { PointsTable } from "@/components/public/match/points-table";
import { Badge } from "@/components/ui/badge";
import { TOURNAMENT_FORMAT_LABELS, TOURNAMENT_STATUS_LABELS } from "@/lib/constants/league";
import { getPublicTournament } from "@/lib/repositories/public-league";
import { getPublicMatches, getPublicStandings } from "@/lib/repositories/public-matches";
import { idSchema } from "@/lib/validation/league";

export const revalidate = 60;
type Props = { params: Promise<{ id: string }> };
async function load(raw: string) {
  const id = idSchema.safeParse(raw);
  return id.success ? getPublicTournament(id.data) : null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const d = await load((await params).id);
  if (!d) return { title: "Tournament not found" };
  return { title: d.tournament.name, description: d.tournament.description || `${d.tournament.name}: format, rules and teams.` };
}

export default async function TournamentPage({ params }: Props) {
  const d = await load((await params).id);
  if (!d) notFound();
  const { tournament: t, season, teams } = d;
  const [standings, matches] = await Promise.all([getPublicStandings(t.id), getPublicMatches({ tournamentId: t.id })]);
  const fc = t.formatConfig;
  const facts: [string, string][] = [
    ["Format", [TOURNAMENT_FORMAT_LABELS[t.format], t.format === "round_robin" ? (fc.legs === 2 ? "home and away" : "single round") : "", t.format === "group_knockout" ? `${fc.groups} groups, top ${fc.advancePerGroup} advance` : "", fc.thirdPlacePlayoff ? "third-place playoff" : ""].filter(Boolean).join(", ")],
    ["Teams", String(t.numberOfTeams)], ["Overs per innings", String(t.oversPerInnings)], ["Players per side", String(t.playersPerSide)],
    ["Points", `Win ${t.pointsForWin}, tie ${t.pointsForTie}, no result ${t.pointsForNoResult}, loss ${t.pointsForLoss}`],
    ["Scoring rules", `Wide ${t.scoringRules.wideRuns}, no-ball ${t.scoringRules.noBallRuns}${t.scoringRules.freeHitOnNoBall ? ", free hit after a no-ball" : ""}${t.scoringRules.superOver ? ", super over if tied" : ""}${t.scoringRules.minOversForResult ? `, minimum ${t.scoringRules.minOversForResult} overs for a result` : ""}`],
    ...(t.maxOversPerBowler ? [["Max overs per bowler", String(t.maxOversPerBowler)] as [string, string]] : []),
  ];
  return (
    <>
      <PageHeader title={t.name} description={t.description || undefined} />
      <div className="container pt-8 flex flex-wrap items-center gap-3">
        <Badge variant={t.status === "ongoing" ? "live" : "gold"}>{TOURNAMENT_STATUS_LABELS[t.status]}</Badge>
        {season ? <Link href={`/seasons/${season.id}`} className="text-gold hover:underline">{season.name}</Link> : null}
      </div>
      <div className="container pt-4"><Link href={`/tournaments/${t.id}/stats`} className="inline-flex items-center gap-2 rounded-md border border-gold/40 px-4 py-2 font-medium text-gold hover:bg-gold/10">Statistics: most runs, most wickets and more</Link></div>
      {standings && teams.length ? <Section title="Points table"><PointsTable rows={standings.rows} played={standings.played} /></Section> : null}
      {matches.length ? <Section title="Fixtures and results" href={`/matches?tournament=${t.id}`} linkLabel="All matches" className="pt-0"><div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">{matches.slice(0, 6).map((x) => <MatchCard key={x.match.id} item={x} />)}</div></Section> : null}
      <Section title="Format and rules" className={standings && teams.length ? "pt-0" : undefined}>
        <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{facts.map(([k, v]) => <div key={k} className="rounded-lg border border-chalk/10 p-4"><dt className="text-sm text-chalk-mute">{k}</dt><dd className="mt-1 text-lg">{v}</dd></div>)}</dl>
        {fc.customNotes ? <p className="mt-6 whitespace-pre-line text-chalk-dim">{fc.customNotes}</p> : null}
        {t.venues.length ? <div className="mt-6"><h3 className="text-2xl">Venues</h3><ul className="mt-2 text-chalk-dim">{t.venues.map((v) => <li key={v.name}>{v.name}{v.address ? `, ${v.address}` : ""}</li>)}</ul></div> : null}
        {t.rules ? <div className="mt-6"><h3 className="text-2xl">Rules</h3><p className="mt-2 max-w-3xl whitespace-pre-line text-chalk-dim">{t.rules}</p></div> : null}
      </Section>
      <Section title="Participating teams" className="pt-0">
        {teams.length === 0 ? <p className="text-chalk-mute">Teams have not been confirmed yet.</p> : (
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{teams.map((tm) => <li key={tm.id}><Link href={`/teams/${tm.id}`} style={teamTheme(tm.primaryColor).surface} className="flex items-center gap-4 rounded-lg border-2 p-4 transition hover:brightness-110"><TeamLogo team={tm} ring={teamTheme(tm.primaryColor).fg} /><span className="text-xl font-medium">{tm.name}</span></Link></li>)}</ul>
        )}
      </Section>
    </>
  );
}
