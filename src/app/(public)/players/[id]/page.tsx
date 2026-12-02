import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PlayerAvatar } from "@/components/public/teams-players";
import { day } from "@/components/public/league-bits";
import { PageHeader } from "@/components/shared/page-header";
import { Section } from "@/components/shared/section";
import { Badge } from "@/components/ui/badge";
import { BATTING_STYLE_LABELS, BOWLING_STYLE_LABELS, PLAYING_ROLE_LABELS } from "@/lib/constants/league";
import { getPublicPlayer } from "@/lib/repositories/public-league";
import { isSafeImageUrl } from "@/lib/validation/image-url";
import { idSchema } from "@/lib/validation/league";

export const revalidate = 60;
type Props = { params: Promise<{ id: string }> };
async function load(raw: string) {
  const id = idSchema.safeParse(raw);
  return id.success ? getPublicPlayer(id.data) : null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const d = await load((await params).id);
  if (!d) return { title: "Player not found" };
  const p = d.player;
  return { title: p.fullName, description: `${p.fullName}, ${PLAYING_ROLE_LABELS[p.playingRole]} from ${p.village}.`, openGraph: { title: p.fullName, images: isSafeImageUrl(p.profileImageUrl) ? [p.profileImageUrl] : undefined } };
}

export default async function PlayerPage({ params }: Props) {
  const d = await load((await params).id);
  if (!d) notFound();
  const { player: p, seasons } = d;
  const facts: [string, string][] = [["Role", PLAYING_ROLE_LABELS[p.playingRole]], ["Batting", BATTING_STYLE_LABELS[p.battingStyle]], ["Bowling", BOWLING_STYLE_LABELS[p.bowlingStyle]], ["Village", p.village]];
  return (
    <>
      <PageHeader title={p.fullName} />
      <div className="container flex flex-wrap items-center gap-5 pt-8">
        <PlayerAvatar player={p} size={96} />
        <div className="flex flex-wrap items-center gap-2">{p.status === "retired" ? <Badge variant="neutral">Retired</Badge> : null}{p.jerseyNumber !== null ? <Badge variant="gold">#{p.jerseyNumber}</Badge> : null}</div>
      </div>
      <Section title="Profile">
        <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{facts.map(([k, v]) => <div key={k} className="rounded-lg border border-chalk/10 p-4"><dt className="text-sm text-chalk-mute">{k}</dt><dd className="mt-1 text-lg">{v}</dd></div>)}</dl>
        {p.biography ? <p className="mt-6 max-w-3xl whitespace-pre-line text-chalk-dim">{p.biography}</p> : null}
        {p.previousExperience ? <div className="mt-6 max-w-3xl"><h3 className="text-2xl">Previous experience</h3><p className="mt-2 whitespace-pre-line text-chalk-dim">{p.previousExperience}</p></div> : null}
      </Section>
      <Section title="GPL seasons" className="pt-0">
        {seasons.length === 0 ? <p className="text-chalk-mute">No season record yet.</p> : (
          <ul className="divide-y divide-chalk/10 rounded-lg border border-chalk/10">
            {seasons.map((s) => (
              <li key={s.season.id} className="flex flex-wrap items-center justify-between gap-2 p-4">
                <Link href={`/seasons/${s.season.id}`} className="text-lg font-medium hover:text-gold">{s.season.name}<span className="block text-sm font-normal text-chalk-mute">{day(s.season.startDate)}</span></Link>
                <span className="text-chalk-dim">{s.team ? <Link className="hover:text-gold" href={`/teams/${s.team.id}?season=${s.season.id}`}>{s.team.name}</Link> : "Not yet in a team"}{s.jerseyNumber !== null ? ` · #${s.jerseyNumber}` : ""}</span>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-4 text-sm text-chalk-mute">Career statistics will be added after matches are scored.</p>
      </Section>
    </>
  );
}
