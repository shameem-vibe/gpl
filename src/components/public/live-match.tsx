import Link from "next/link";
import { Radio } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LiveBadge } from "@/components/ui/badge";
import { EmptyState } from "@/components/shared/empty-state";
import { oversText } from "@/domain/scoring/stats";
import type { MatchWithTeams } from "@/lib/repositories/public-matches";
import { teamTheme } from "@/lib/utils/team-theme";

/** Home page "Live now" block. Real matches only; the full live experience is on the match page. */
export function LiveMatch({ match: item }: { match: MatchWithTeams | null }) {
  if (!item) {
    return (
      <EmptyState icon={Radio} title="No match is live right now" description="When a match starts, the live score and video stream will appear here."
        action={<Button asChild variant="outline"><Link href="/matches">See upcoming matches</Link></Button>} />
    );
  }
  const m = item.match;
  const inn = m.live?.innings[m.live.innings.length - 1];
  return (
    <div className="overflow-hidden rounded-lg border border-live/40 bg-pitch-800/60 p-6">
      <LiveBadge />
      <h3 className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 text-3xl">
        <span className="rounded px-3 py-0.5" style={teamTheme(item.teamA?.primaryColor).surface}>{m.teamNames[m.teamAId]}</span>
        <span className="text-chalk-mute">v</span>
        <span className="rounded px-3 py-0.5" style={teamTheme(item.teamB?.primaryColor).surface}>{m.teamNames[m.teamBId]}</span>
      </h3>
      <p className="mt-1 text-chalk-mute">{m.title}{m.stage ? ` · ${m.stage}` : ""} · {m.venue}</p>
      {inn ? <p className="mt-5 font-display text-6xl tabular-nums text-gold">{inn.runs}/{inn.wickets} <span className="text-2xl text-chalk-dim">({oversText(inn.legalBalls)} ov)</span></p> : <p className="mt-5 text-chalk-dim">Play is about to begin.</p>}
      {m.live?.provisionalResult ? <p className="mt-2 text-gold">{m.live.provisionalResult}</p> : null}
      <Button asChild className="mt-6"><Link href={`/matches/${m.id}`}>Open full scorecard</Link></Button>
    </div>
  );
}
