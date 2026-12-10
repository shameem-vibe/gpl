import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PlayerAvatar, TeamLogo } from "@/components/public/teams-players";
import { PageHeader } from "@/components/shared/page-header";
import { Section } from "@/components/shared/section";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/shared/empty-state";
import { day } from "@/components/public/league-bits";
import { PLAYING_ROLE_LABELS, SEASON_STATUS_LABELS } from "@/lib/constants/league";
import { getCurrentPublicSeason, getPublicSquad, getPublicTeam, getPublicTeamSeasons } from "@/lib/repositories/public-league";
import { teamTheme } from "@/lib/utils/team-theme";
import { isSafeImageUrl } from "@/lib/validation/image-url";
import { idSchema } from "@/lib/validation/league";
import { Users } from "lucide-react";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ season?: string }> };
export const revalidate = 60;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const id = idSchema.safeParse((await params).id);
  const t = id.success ? await getPublicTeam(id.data) : null;
  if (!t) return { title: "Team not found" };
  return { title: t.name, description: t.description || `${t.name}: squad and season record.`, openGraph: { title: t.name, images: isSafeImageUrl(t.logoUrl) ? [t.logoUrl] : undefined } };
}

export default async function TeamPage({ params, searchParams }: Props) {
  const id = idSchema.safeParse((await params).id);
  if (!id.success) notFound();
  const team = await getPublicTeam(id.data);
  if (!team) notFound();
  const history = await getPublicTeamSeasons(team.id);
  const wanted = idSchema.safeParse((await searchParams).season);
  const current = await getCurrentPublicSeason();
  const shown = history.find((h) => wanted.success && h.season.id === wanted.data) ?? history.find((h) => h.season.id === current?.id) ?? history[0];
  const squad = shown ? await getPublicSquad(shown.season.id, team.id) : [];
  const theme = teamTheme(team.primaryColor);

  return (
    <>
      <PageHeader title={team.name} description={team.description || undefined} />
      <div className="container pt-8">
        <div className="flex flex-wrap items-center gap-4 rounded-lg border-2 p-5" style={theme.surface}>
          <TeamLogo team={team} size={72} ring={theme.fg} />
          <div>
            <p className="text-lg font-medium">{team.shortName}{team.ownerName ? ` · Owner: ${team.ownerName}` : ""}</p>
            {team.status === "inactive" ? <Badge variant="neutral" className="mt-1">Not competing currently</Badge> : null}
          </div>
        </div>
      </div>

      <Section title={shown ? `Squad, ${shown.season.name}` : "Squad"}>
        {squad.length === 0 ? <EmptyState icon={Users} title="No squad announced" description="The squad will appear here once players are added for the season." /> : (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {squad.map((m) => (
              <li key={m.player.id}>
                <Link href={`/players/${m.player.id}`} className="flex items-center gap-4 rounded-lg border border-chalk/10 bg-pitch-800/50 p-3 hover:border-gold/50">
                  <PlayerAvatar player={m.player} />
                  <span className="min-w-0 flex-1"><span className="block truncate text-lg font-medium">{m.player.fullName}</span><span className="text-sm text-chalk-mute">{PLAYING_ROLE_LABELS[m.player.playingRole]}{m.jerseyNumber !== null ? ` · #${m.jerseyNumber}` : ""}</span></span>
                  {m.isCaptain ? <Badge variant="gold">C</Badge> : m.isViceCaptain ? <Badge variant="neutral">VC</Badge> : null}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="Seasons" className="pt-0">
        {history.length === 0 ? <p className="text-chalk-mute">This team has not played in a season yet.</p> : (
          <ul className="divide-y divide-chalk/10 rounded-lg border border-chalk/10">
            {history.map((h) => (
              <li key={h.season.id}>
                <Link href={`/teams/${team.id}?season=${h.season.id}`} className="flex flex-wrap items-center justify-between gap-2 p-4 hover:bg-pitch-800/60">
                  <span><span className="text-lg font-medium">{h.season.name}</span><span className="block text-sm text-chalk-mute">{day(h.season.startDate)} · {SEASON_STATUS_LABELS[h.season.status]}</span></span>
                  <span className="text-sm text-chalk-dim">{h.captainName ? `Captain ${h.captainName} · ` : ""}{h.squadSize} players</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </>
  );
}
