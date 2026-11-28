import type { Metadata } from "next";
import Link from "next/link";
import { TeamGrid } from "@/components/public/teams-players";
import { PageHeader } from "@/components/shared/page-header";
import { getCurrentPublicSeason, getPublicSeason, getPublicSeasonTeams, getPublicTeams } from "@/lib/repositories/public-league";
import { idSchema } from "@/lib/validation/league";

export const metadata: Metadata = { title: "Teams", description: "Every GPL team, its squad and its record." };

export default async function TeamsPage({ searchParams }: { searchParams: Promise<{ season?: string }> }) {
  const raw = (await searchParams).season;
  const parsed = idSchema.safeParse(raw);
  const season = (parsed.success ? await getPublicSeason(parsed.data) : null) ?? (await getCurrentPublicSeason());
  const teams = season ? (await getPublicSeasonTeams(season.id)).map((t) => t.team) : await getPublicTeams();
  return (
    <>
      <PageHeader title="Teams" description={season ? `Teams competing in ${season.name}.` : "Every GPL team."} />
      <div className="container py-12">
        <TeamGrid teams={teams} />
        <p className="mt-8 text-chalk-mute">{season ? <>Showing {season.name}. </> : null}<Link className="text-gold hover:underline" href="/seasons">Browse other seasons</Link></p>
      </div>
    </>
  );
}
