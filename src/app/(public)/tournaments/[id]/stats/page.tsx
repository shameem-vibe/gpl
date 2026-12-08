import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BarChart3 } from "lucide-react";
import { Leaderboard } from "@/components/public/match/leaderboard";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { Section } from "@/components/shared/section";
import { POINTS } from "@/domain/scoring/performance";
import { oversText } from "@/domain/scoring/stats";
import { QUALIFY, type BattingRow, type BowlingRow } from "@/domain/scoring/tournament-stats";
import { getPublicTournamentStats } from "@/lib/repositories/public-matches";
import { idSchema } from "@/lib/validation/league";

export const revalidate = 60;
type Props = { params: Promise<{ id: string }> };
async function load(raw: string) { const id = idSchema.safeParse(raw); return id.success ? getPublicTournamentStats(id.data) : null; }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const d = await load((await params).id);
  return d ? { title: `${d.tournamentName} statistics`, description: `Most runs, most wickets and more for ${d.tournamentName}.` } : { title: "Statistics not found" };
}

const avg = (v: number | null) => (v === null ? "–" : v.toFixed(2));
const hs = (r: BattingRow) => `${r.highest < 0 ? 0 : r.highest}${r.highestNotOut ? "*" : ""}`;
const best = (r: BowlingRow) => (r.best ? `${r.best.wickets}/${r.best.runs}` : "–");

export default async function TournamentStatsPage({ params }: Props) {
  const d = await load((await params).id);
  if (!d) notFound();
  const { leaders: l, teamNames: t } = d;
  const batCols = [
    { label: "Mat", cell: (r: BattingRow) => r.matches, hideOnMobile: true }, { label: "Inn", cell: (r: BattingRow) => r.innings, hideOnMobile: true },
    { label: "Runs", cell: (r: BattingRow) => r.runs, strong: true }, { label: "HS", cell: hs }, { label: "Avg", cell: (r: BattingRow) => avg(r.average), hideOnMobile: true },
    { label: "SR", cell: (r: BattingRow) => r.strikeRate.toFixed(1) }, { label: "4s", cell: (r: BattingRow) => r.fours, hideOnMobile: true }, { label: "6s", cell: (r: BattingRow) => r.sixes, hideOnMobile: true },
  ];
  const bowlCols = [
    { label: "Mat", cell: (r: BowlingRow) => r.matches, hideOnMobile: true }, { label: "Ov", cell: (r: BowlingRow) => oversText(r.legalBalls) }, { label: "Runs", cell: (r: BowlingRow) => r.runs, hideOnMobile: true },
    { label: "Wkts", cell: (r: BowlingRow) => r.wickets, strong: true }, { label: "Best", cell: best }, { label: "Avg", cell: (r: BowlingRow) => avg(r.average), hideOnMobile: true }, { label: "Econ", cell: (r: BowlingRow) => r.economy.toFixed(2) },
  ];
  return (
    <>
      <PageHeader title="Statistics" description={`${d.tournamentName}: the leaders so far.`} />
      <div className="container pt-6 text-sm text-chalk-mute"><Link href={`/tournaments/${d.tournamentId}`} className="text-gold hover:underline">← {d.tournamentName}</Link> · based on {d.matches} finished match{d.matches === 1 ? "" : "es"}</div>
      {d.matches === 0 ? <div className="container py-10"><EmptyState icon={BarChart3} title="No statistics yet" description="Leaderboards appear as soon as the first match of this tournament is finalized." /></div> : (
        <>
          <Section title="Batting" className="pb-2">
            <div className="grid gap-5 lg:grid-cols-2">
              <Leaderboard title="Most runs" rows={l.mostRuns} cols={batCols} teamNames={t} />
              <Leaderboard title="Highest scores" rows={l.highestScores} teamNames={t} cols={[{ label: "HS", cell: hs, strong: true }, { label: "Balls", cell: (r) => r.balls, hideOnMobile: true }, { label: "Runs", cell: (r) => r.runs }]} note="* not out. The innings counted is each player's highest in the tournament." />
              <Leaderboard title="Best batting average" rows={l.bestAverage} teamNames={t} cols={[{ label: "Avg", cell: (r) => avg(r.average), strong: true }, { label: "Runs", cell: (r) => r.runs }, { label: "Inn", cell: (r) => r.innings }, { label: "NO", cell: (r) => r.notOuts, hideOnMobile: true }]} note="Only players who have been dismissed at least once." />
              <Leaderboard title="Best strike rate" rows={l.bestStrikeRate} teamNames={t} cols={[{ label: "SR", cell: (r) => r.strikeRate.toFixed(1), strong: true }, { label: "Runs", cell: (r) => r.runs }, { label: "Balls", cell: (r) => r.balls }]} note={`Minimum ${QUALIFY.strikeRateBalls} balls faced.`} />
              <Leaderboard title="Most sixes" rows={l.mostSixes} teamNames={t} cols={[{ label: "6s", cell: (r) => r.sixes, strong: true }, { label: "Runs", cell: (r) => r.runs }, { label: "Inn", cell: (r) => r.innings, hideOnMobile: true }]} />
              <Leaderboard title="Most fours" rows={l.mostFours} teamNames={t} cols={[{ label: "4s", cell: (r) => r.fours, strong: true }, { label: "Runs", cell: (r) => r.runs }, { label: "Inn", cell: (r) => r.innings, hideOnMobile: true }]} />
              <Leaderboard title="Most fifties and hundreds" rows={l.mostFifties} teamNames={t} cols={[{ label: "50+", cell: (r) => r.fifties + r.hundreds, strong: true }, { label: "100s", cell: (r) => r.hundreds }, { label: "Runs", cell: (r) => r.runs }]} />
            </div>
          </Section>
          <Section title="Bowling" className="pt-6 pb-2">
            <div className="grid gap-5 lg:grid-cols-2">
              <Leaderboard title="Most wickets" rows={l.mostWickets} cols={bowlCols} teamNames={t} />
              <Leaderboard title="Best bowling in an innings" rows={l.bestBowling} teamNames={t} cols={[{ label: "Best", cell: best, strong: true }, { label: "Ov", cell: (r) => oversText(r.legalBalls) }, { label: "Wkts", cell: (r) => r.wickets }]} />
              <Leaderboard title="Best economy" rows={l.bestEconomy} teamNames={t} cols={[{ label: "Econ", cell: (r) => r.economy.toFixed(2), strong: true }, { label: "Ov", cell: (r) => oversText(r.legalBalls) }, { label: "Wkts", cell: (r) => r.wickets }]} note={`Minimum ${QUALIFY.economyBalls / 6} overs bowled.`} />
              <Leaderboard title="Best bowling average" rows={l.bestBowlingAverage} teamNames={t} cols={[{ label: "Avg", cell: (r) => avg(r.average), strong: true }, { label: "Wkts", cell: (r) => r.wickets }, { label: "SR", cell: (r) => (r.strikeRate === null ? "–" : r.strikeRate.toFixed(1)), hideOnMobile: true }]} note="Only bowlers with at least one wicket." />
              <Leaderboard title="Most maidens" rows={l.mostMaidens} teamNames={t} cols={[{ label: "Mdns", cell: (r) => r.maidens, strong: true }, { label: "Ov", cell: (r) => oversText(r.legalBalls) }, { label: "Wkts", cell: (r) => r.wickets }]} />
            </div>
          </Section>
          <Section title="Fielding" className="pt-6 pb-2">
            <div className="grid gap-5 lg:grid-cols-2">
              <Leaderboard title="Most catches" rows={l.mostCatches} teamNames={t} cols={[{ label: "Ct", cell: (r) => r.catches, strong: true }, { label: "Mat", cell: (r) => r.matches, hideOnMobile: true }]} />
              <Leaderboard title="Most dismissals" rows={l.mostDismissals} teamNames={t} cols={[{ label: "Total", cell: (r) => r.total, strong: true }, { label: "Ct", cell: (r) => r.catches }, { label: "St", cell: (r) => r.stumpings }, { label: "RO", cell: (r) => r.runOuts }]} />
            </div>
          </Section>
          <Section title="Awards and performance" className="pt-6">
            <div className="grid gap-5 lg:grid-cols-2">
              <Leaderboard title="Most Man of the Match awards" rows={l.mostManOfTheMatch} teamNames={t} cols={[{ label: "Awards", cell: (r) => r.manOfTheMatch, strong: true }, { label: "Mat", cell: (r) => r.matches, hideOnMobile: true }]} />
              <Leaderboard title="Most MVP awards" rows={l.mostMvp} teamNames={t} cols={[{ label: "Awards", cell: (r) => r.mvp, strong: true }, { label: "Mat", cell: (r) => r.matches, hideOnMobile: true }]} />
              <Leaderboard title="Top performers" rows={l.topPerformers} teamNames={t} cols={[{ label: "Points", cell: (r) => r.points, strong: true }, { label: "Mat", cell: (r) => r.matches }]}
                note={`Performance points: ${POINTS.run} per run (+${POINTS.four} per four, +${POINTS.six} per six, +${POINTS.fifty} for 50, +${POINTS.hundred} for 100, ${POINTS.duck} for a duck); ${POINTS.wicket} per wicket (+${POINTS.maiden} per maiden, +${POINTS.threeWickets} for 3 wickets, +${POINTS.fiveWickets} for 5); ${POINTS.catch} per catch, stumping or run-out.`} />
            </div>
          </Section>
        </>
      )}
    </>
  );
}
