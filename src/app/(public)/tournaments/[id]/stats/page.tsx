import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BarChart3 } from "lucide-react";
import { StatsBoards } from "@/components/public/match/stats-boards";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { getPublicTournamentStats } from "@/lib/repositories/public-matches";
import { idSchema } from "@/lib/validation/league";

export const revalidate = 60;
type Props = { params: Promise<{ id: string }> };
async function load(raw: string) { const id = idSchema.safeParse(raw); return id.success ? getPublicTournamentStats(id.data) : null; }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const d = await load((await params).id);
  return d ? { title: `${d.tournamentName} statistics`, description: `Most runs, most wickets and more for ${d.tournamentName}.` } : { title: "Statistics not found" };
}

export default async function TournamentStatsPage({ params }: Props) {
  const d = await load((await params).id);
  if (!d) notFound();
  return (
    <>
      <PageHeader title="Statistics" description={`${d.tournamentName}: the leaders so far.`} />
      <div className="container pt-6 text-sm text-chalk-mute"><Link href={`/tournaments/${d.tournamentId}`} className="text-gold hover:underline">← {d.tournamentName}</Link> · based on {d.matches} finished match{d.matches === 1 ? "" : "es"}</div>
      {d.matches === 0 ? <div className="container py-10"><EmptyState icon={BarChart3} title="No statistics yet" description="Leaderboards appear as soon as the first match of this tournament is finalized." /></div> : <StatsBoards leaders={d.leaders} teamNames={d.teamNames} />}
    </>
  );
}
