import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SeasonBadges, TournamentCard, day, isRegistrationOpen, registrationLine } from "@/components/public/league-bits";
import { TeamLogo } from "@/components/public/teams-players";
import { teamTheme } from "@/lib/utils/team-theme";
import { PageHeader } from "@/components/shared/page-header";
import { Section } from "@/components/shared/section";
import { RemoteImage } from "@/components/shared/remote-image";
import { EmptyState } from "@/components/shared/empty-state";
import { getPublicSeason, getPublicSeasonTeams, getPublicTournaments } from "@/lib/repositories/public-league";
import { isSafeImageUrl } from "@/lib/validation/image-url";
import { idSchema } from "@/lib/validation/league";
import { Users } from "lucide-react";

export const revalidate = 60;

type Props = { params: Promise<{ id: string }> };
async function load(raw: string) {
  const id = idSchema.safeParse(raw);
  return id.success ? getPublicSeason(id.data) : null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const s = await load((await params).id);
  if (!s) return { title: "Season not found" };
  return { title: s.name, description: s.description || `${s.name}: teams, tournaments and dates.`, openGraph: { title: s.name, images: isSafeImageUrl(s.bannerUrl) ? [s.bannerUrl] : undefined } };
}

export default async function SeasonPage({ params }: Props) {
  const s = await load((await params).id);
  if (!s) notFound();
  const [teams, tournaments] = await Promise.all([getPublicSeasonTeams(s.id), getPublicTournaments(s.id)]);
  return (
    <>
      <PageHeader title={s.name} description={s.description || undefined} />
      <div className="container pt-8">
        <div className="flex flex-wrap items-center gap-4">
          <RemoteImage src={s.logoUrl} alt={`${s.name} logo`} width={64} height={64} className="h-16 w-16 rounded-md object-cover" />
          <SeasonBadges season={s} />
          <p className="text-chalk-dim">{day(s.startDate)} to {day(s.endDate)}</p>
          <p className="text-chalk-mute">{registrationLine(s)}</p>
          {isRegistrationOpen(s) ? <Link href="/register-player" className="rounded-md bg-gold px-3 py-1.5 text-sm font-medium text-pitch-950 hover:bg-gold-light">Register as a player</Link> : null}
        </div>
        <RemoteImage src={s.bannerUrl} alt="" width={1280} height={320} className="mt-6 h-48 w-full rounded-lg object-cover md:h-72" priority />
      </div>
      <Section title="Tournaments" href="/tournaments" linkLabel="All tournaments">
        {tournaments.length === 0 ? <p className="text-chalk-mute">No tournaments have been announced for this season yet.</p> : <ul className="grid gap-4 md:grid-cols-2">{tournaments.map((t) => <li key={t.id}><TournamentCard t={t} /></li>)}</ul>}
      </Section>
      <Section title="Teams" className="pt-0">
        {teams.length === 0 ? <EmptyState icon={Users} title="No teams yet" description="Teams appear here once they are registered for this season." /> : (
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {teams.map(({ team, squadSize, captainName }) => (
              <li key={team.id}>
                <Link href={`/teams/${team.id}?season=${s.id}`} style={teamTheme(team.primaryColor).surface} className="flex items-center gap-4 rounded-lg border-2 p-4 transition hover:brightness-110">
                  <TeamLogo team={team} ring={teamTheme(team.primaryColor).fg} /><span><span className="block text-xl font-medium">{team.name}</span><span className="text-sm opacity-80">{squadSize} players{captainName ? ` · Captain ${captainName}` : ""}</span></span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </>
  );
}
