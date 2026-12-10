import { chaseOf, oversText, runRate, strikeRate, economy, type ScoreState } from "@/domain/scoring";
import { LiveBadge } from "@/components/ui/badge";
import { BallBubble } from "@/components/public/match/scorecard";
import type { LiveFields } from "@/domain/scoring/public-view";
import { teamTheme } from "@/lib/utils/team-theme";

/** The hero of the match page: the score is the largest thing on the screen. */
export function LiveBoard({ fields, state, names, teamName, teamColors = {} }: { fields: LiveFields; state: ScoreState | null; names: Record<string, string>; teamName: (id: string) => string; teamColors?: Record<string, string> }) {
  const inn = state?.innings[state.innings.length - 1];
  const pn = (id: string | null) => (id ? names[id] ?? id : "—");
  const inPlay = fields.status === "live" || fields.status === "innings_break";
  if (!inn) {
    return (
      <div className="rounded-lg border border-gold/30 bg-pitch-950 p-6 text-center">
        {inPlay ? <><LiveBadge /><p className="mt-3 text-xl">Play is about to begin</p></> : <p className="text-chalk-mute">The scoreboard appears when the match starts.</p>}
      </div>
    );
  }
  const chase = chaseOf(inn);
  const striker = inn.strikerId ? inn.batters[inn.strikerId] : undefined;
  const non = inn.nonStrikerId ? inn.batters[inn.nonStrikerId] : undefined;
  const bowler = inn.bowlerId ? inn.bowlers[inn.bowlerId] : undefined;
  return (
    <div className="rounded-lg border border-gold/30 bg-pitch-950 p-5 shadow-[0_0_0_6px_rgb(212_169_60/0.06)] md:p-7" role="group" aria-label="Live scoreboard">
      <div className="flex items-center justify-between gap-3">
        {fields.status === "live" && state?.phase === "in_play" ? <LiveBadge /> : <span className="rounded bg-pitch-700 px-2 py-0.5 text-xs font-medium text-chalk-dim">{fields.status === "innings_break" ? "Innings break" : fields.finalized ? "Final" : state?.phase === "ended" ? "Result pending" : "Match"}</span>}
        <span className="text-sm text-chalk-mute">{inn.isSuperOver ? "Super over" : `Innings ${inn.number}`}</span>
      </div>
      <p className="mt-3 inline-block rounded px-3 py-1 text-lg font-medium" style={teamTheme(teamColors[inn.battingTeamId]).surface}>{teamName(inn.battingTeamId)}{inn.status === "in_progress" ? " batting" : ""}</p>
      <div className="flex flex-wrap items-end justify-between gap-x-6">
        <p className="font-display text-7xl leading-none tabular-nums text-gold sm:text-8xl" aria-label={`${inn.runs} for ${inn.wickets}`}>{inn.runs}<span className="text-chalk-dim">/{inn.wickets}</span></p>
        <p className="pb-1 font-display text-3xl tabular-nums sm:text-4xl">{oversText(inn.legalBalls)}<span className="ml-1 text-base text-chalk-mute">/ {inn.maxBalls / 6} ov</span></p>
      </div>
      <p className="mt-3 text-sm text-chalk-dim">
        CRR <strong className="tabular-nums text-chalk">{runRate(inn).toFixed(2)}</strong>
        {chase && inn.status === "in_progress" ? <> · Target <strong className="text-chalk">{chase.target}</strong> · Need <strong className="text-chalk">{chase.runsNeeded}</strong> from <strong className="text-chalk">{chase.ballsLeft}</strong> balls{chase.requiredRate !== null ? <> · RRR <strong className="tabular-nums text-chalk">{chase.requiredRate.toFixed(2)}</strong></> : null}</> : null}
        {inn.freeHit && inn.status === "in_progress" ? <span className="ml-2 rounded bg-gold px-1.5 py-0.5 text-xs font-bold text-pitch-950">FREE HIT</span> : null}
      </p>
      {state && state.innings.length > 1 && state.innings[0] ? <p className="mt-1 text-sm text-chalk-mute">{teamName(state.innings[0].battingTeamId)}: {state.innings[0].runs}/{state.innings[0].wickets} ({oversText(state.innings[0].legalBalls)})</p> : null}
      {fields.live?.provisionalResult || fields.result ? <p className="mt-4 rounded bg-gold/10 p-3 text-gold">{fields.result?.text ?? fields.live?.provisionalResult}{fields.finalized ? "" : " (provisional)"}</p> : null}
      {inn.status === "in_progress" ? (
        <div className="mt-5 grid gap-4 border-t border-chalk/10 pt-4 text-sm md:grid-cols-2">
          <div className="space-y-1.5">
            {([[inn.strikerId, striker, true], [inn.nonStrikerId, non, false]] as const).map(([id, line, onStrike], k) => id && line ? (
              <p key={k} className="flex items-baseline justify-between gap-2"><span className="truncate">{pn(id)}{onStrike ? " *" : ""}</span><span className="tabular-nums text-chalk-dim"><strong className="text-chalk">{line.runs}</strong> ({line.balls}) · SR {strikeRate(line).toFixed(0)}</span></p>
            ) : null)}
          </div>
          <div>{bowler ? <p className="flex items-baseline justify-between gap-2"><span className="truncate">{pn(inn.bowlerId)}</span><span className="tabular-nums text-chalk-dim">{oversText(bowler.legalBalls)}-{bowler.maidens}-<strong className="text-chalk">{bowler.runs}</strong>-<strong className="text-chalk">{bowler.wickets}</strong> · {economy(bowler).toFixed(1)}</span></p> : <p className="text-chalk-mute">New bowler coming on</p>}</div>
          <div className="flex flex-wrap items-center gap-1.5 md:col-span-2"><span className="mr-1 text-xs text-chalk-mute">This over</span>{inn.currentOver.labels.length ? inn.currentOver.labels.map((l, k) => <BallBubble key={k} label={l} />) : <span className="text-chalk-mute">—</span>}</div>
        </div>
      ) : null}
    </div>
  );
}
