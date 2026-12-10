import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MatchCenter } from "@/components/public/match/match-center";
import { MATCH_STATUS_LABELS } from "@/domain/match-rules";
import { liveFields } from "@/domain/scoring/public-view";
import { getPublicStreamForMatch } from "@/lib/repositories/public-content";
import { getPublicMatch, readLiveSnapshot } from "@/lib/repositories/public-matches";
import { formatDate, formatTime } from "@/lib/utils/format";
import { safeTeamColor, teamTheme } from "@/lib/utils/team-theme";
import { idSchema } from "@/lib/validation/league";

export const revalidate = 30;
type Props = { params: Promise<{ id: string }> };
async function load(raw: string) { const id = idSchema.safeParse(raw); return id.success ? getPublicMatch(id.data) : null; }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const x = await load((await params).id);
  if (!x) return { title: "Match not found", robots: { index: false } };
  const { match: m } = x;
  const title = `${m.teamNames[m.teamAId]} v ${m.teamNames[m.teamBId]}`;
  const description = m.result?.text ?? `${m.title} · ${formatDate(m.startsAt)} · ${m.venue}`;
  return { title, description, openGraph: { title, description, type: "website" } };
}

export default async function MatchPage({ params }: Props) {
  const x = await load((await params).id);
  if (!x) notFound();
  const { match: m, teamA, teamB } = x;
  const [snap, stream] = await Promise.all([readLiveSnapshot(m.id), getPublicStreamForMatch(m.id)]);
  const teamColors: Record<string, string> = { [m.teamAId]: safeTeamColor(teamA?.primaryColor), [m.teamBId]: safeTeamColor(teamB?.primaryColor) };
  return (
    <>
      <div className="stripes border-b border-chalk/10 bg-pitch-800/40">
        <div className="container py-8 md:py-12">
          <p className="text-sm text-chalk-mute"><Link href="/matches" className="text-gold hover:underline">Fixtures</Link> · {m.title}{m.stage ? ` · ${m.stage}` : ""} · {MATCH_STATUS_LABELS[m.status]}</p>
          <h1 className="mt-2 flex flex-wrap items-center gap-x-4 text-5xl md:text-7xl">
            <span className="rounded-md px-4 py-1" style={teamTheme(teamA?.primaryColor).surface}>{m.teamNames[m.teamAId]}</span><span className="text-chalk-mute">v</span><span className="rounded-md px-4 py-1" style={teamTheme(teamB?.primaryColor).surface}>{m.teamNames[m.teamBId]}</span>
          </h1>
          <p className="mt-3 text-chalk-dim">{formatDate(m.startsAt)}, {formatTime(m.startsAt)} · {m.venue}{m.ground ? ` (${m.ground})` : ""} · {m.formatLabel}</p>
          {m.toss ? <p className="mt-1 text-chalk-dim">{m.teamNames[m.toss.winnerTeamId]} won the toss and chose to {m.toss.decision === "bat" ? "bat" : "bowl"}{m.toss.note ? `. ${m.toss.note}` : ""}</p> : null}
          {m.officials.umpire1 || m.officials.umpire2 ? <p className="mt-1 text-sm text-chalk-mute">Umpires: {[m.officials.umpire1, m.officials.umpire2].filter(Boolean).join(" and ")}{m.officials.referee ? ` · Referee: ${m.officials.referee}` : ""}</p> : null}
          {m.finalized && m.awards && (m.awards.manOfTheMatch || m.awards.mvp) ? (
            <div className="mt-4 flex flex-wrap gap-3" aria-label="Match awards">
              {m.awards.manOfTheMatch ? <p className="rounded-lg border border-gold/40 bg-pitch-950 px-4 py-2"><span className="block text-xs uppercase tracking-wide text-gold">Man of the Match</span><Link href={`/players/${m.awards.manOfTheMatch.playerId}`} className="text-xl font-semibold hover:text-gold">{m.awards.manOfTheMatch.name}</Link><span className="ml-2 text-sm text-chalk-mute">{m.teamNames[m.awards.manOfTheMatch.teamId]}</span></p> : null}
              {m.awards.mvp ? <p className="rounded-lg border border-gold/40 bg-pitch-950 px-4 py-2"><span className="block text-xs uppercase tracking-wide text-gold">Most Valuable Player</span><Link href={`/players/${m.awards.mvp.playerId}`} className="text-xl font-semibold hover:text-gold">{m.awards.mvp.name}</Link><span className="ml-2 text-sm text-chalk-mute">{m.teamNames[m.awards.mvp.teamId]}</span></p> : null}
              {m.awards.note ? <p className="basis-full text-sm text-chalk-dim">{m.awards.note}</p> : null}
            </div>
          ) : null}
          {m.status === "postponed" || m.status === "cancelled" || m.status === "abandoned" ? <p className="mt-3 rounded bg-gold/10 p-3 text-gold">{MATCH_STATUS_LABELS[m.status]}{m.statusReason ? `: ${m.statusReason}` : ""}</p> : null}
        </div>
      </div>
      <div className="container py-8">
        <MatchCenter match={m} initial={{ fields: liveFields(m), state: snap.state, feed: snap.feed }} youtubeId={stream?.youtubeId ?? null} teamColors={teamColors} />
      </div>
    </>
  );
}
