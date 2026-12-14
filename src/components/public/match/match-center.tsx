"use client";
import { trackEvent } from "@/lib/analytics/track";
import { useState } from "react";
import { Radio } from "lucide-react";
import { CommentaryFeed } from "@/components/public/match/commentary-feed";
import { LiveBoard } from "@/components/public/match/live-board";
import { MatchCharts } from "@/components/public/match/match-charts";
import { InningsScorecard } from "@/components/public/match/scorecard";
import { useLiveMatch, type LiveData } from "@/components/public/match/use-live-match";
import { YouTubeEmbed } from "@/components/public/content/youtube-embed";
import { playerNames } from "@/domain/scoring/context";
import type { Match } from "@/types/match";

type Tab = "live" | "scorecard" | "charts" | "commentary" | "info";
const TABS: { id: Tab; label: string }[] = [{ id: "live", label: "Live" }, { id: "scorecard", label: "Scorecard" }, { id: "charts", label: "Charts" }, { id: "commentary", label: "Commentary" }, { id: "info", label: "Squads & info" }];

export function MatchCenter({ match, initial, youtubeId, teamColors = {} }: { match: Match; initial: LiveData; youtubeId: string | null; teamColors?: Record<string, string> }) {
  const { data, mode } = useLiveMatch(match.id, initial);
  const [tab, setTab] = useState<Tab>("live");
  const names = playerNames(match);
  const teamName = (id: string) => match.teamNames[id] ?? id;
  const started = data.state && data.state.innings.length > 0;
  const innings = data.state?.innings ?? [];
  const xiOf = (teamId: string) => (match.lineups[teamId]?.xi ?? []).map((p) => p.id);

  return (
    <div>
      {mode === "polling" && !data.fields.finalized ? <p className="mb-3 text-xs text-chalk-mute"><Radio className="mr-1 inline h-3 w-3" aria-hidden />Updating every few seconds.</p> : null}
      <div role="tablist" aria-label="Match sections" className="mb-5 flex gap-1 overflow-x-auto border-b border-chalk/10">
        {TABS.map((t) => (
          <button key={t.id} role="tab" id={`tab-${t.id}`} aria-selected={tab === t.id} aria-controls={`panel-${t.id}`} onClick={() => { setTab(t.id); trackEvent("match_tab", { tab: t.id, match_id: match.id }); }}
            className={`whitespace-nowrap border-b-2 px-4 py-3 text-sm font-medium ${tab === t.id ? "border-gold text-gold" : "border-transparent text-chalk-dim hover:text-chalk"}`}>{t.label}</button>
        ))}
      </div>

      <div role="tabpanel" id="panel-live" aria-labelledby="tab-live" hidden={tab !== "live"} className="space-y-5">
        {youtubeId && (data.fields.status === "live" || data.fields.status === "innings_break") ? <YouTubeEmbed id={youtubeId} title={`${teamName(match.teamAId)} v ${teamName(match.teamBId)} live stream`} /> : null}
        <LiveBoard fields={data.fields} state={data.state} names={names} teamName={teamName} teamColors={teamColors} />
        {data.feed.length ? <div><h3 className="mb-3 text-2xl">Latest</h3><CommentaryFeed items={data.feed.slice(0, 6)} /></div> : null}
      </div>
      <div role="tabpanel" id="panel-scorecard" aria-labelledby="tab-scorecard" hidden={tab !== "scorecard"} className="space-y-5">
        {started ? innings.map((i) => <InningsScorecard key={i.number} innings={i} names={names} teamName={teamName} xi={xiOf(i.battingTeamId)} teamColors={teamColors} />) : <p className="rounded-lg border border-dashed border-chalk/20 p-8 text-center text-chalk-mute">The scorecard appears once the first ball is bowled.</p>}
      </div>
      <div role="tabpanel" id="panel-charts" aria-labelledby="tab-charts" hidden={tab !== "charts"}>
        <MatchCharts innings={innings} teamName={teamName} teamColors={teamColors} />
      </div>
      <div role="tabpanel" id="panel-commentary" aria-labelledby="tab-commentary" hidden={tab !== "commentary"}><CommentaryFeed items={data.feed} /></div>
      <div role="tabpanel" id="panel-info" aria-labelledby="tab-info" hidden={tab !== "info"} className="grid gap-6 md:grid-cols-2">
        {[match.teamAId, match.teamBId].map((t) => (
          <section key={t} aria-label={`${teamName(t)} squad`} className="rounded-lg border border-chalk/10 p-4">
            <h3 className="text-xl">{teamName(t)}</h3>
            {match.lineups[t] ? (
              <>
                <ol className="mt-3 list-decimal space-y-1 pl-5">{match.lineups[t]!.xi.map((p) => <li key={p.id}>{p.name}{p.id === match.lineups[t]!.captainId ? " (c)" : ""}{p.id === match.lineups[t]!.wicketkeeperId ? " (wk)" : ""}</li>)}</ol>
                {match.lineups[t]!.reserves.length ? <p className="mt-3 text-sm text-chalk-mute">Reserves: {match.lineups[t]!.reserves.map((p) => p.name).join(", ")}</p> : null}
              </>
            ) : <p className="mt-3 text-chalk-mute">Playing XI not announced yet.</p>}
          </section>
        ))}
      </div>
    </div>
  );
}
