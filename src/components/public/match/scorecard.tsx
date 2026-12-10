import { chaseOf, dismissalText, economy, oversText, runRate, strikeRate, totalExtras, type InningsState } from "@/domain/scoring";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { BALLS_PER_OVER } from "@/domain/scoring/types";
import { teamTheme } from "@/lib/utils/team-theme";

type Names = Record<string, string>;
const pn = (n: Names) => (id: string | null | undefined) => (id ? n[id] ?? id : "—");
const num = "text-right tabular-nums";

/** Ball bubble used for "this over" and over summaries. */
export function BallBubble({ label }: { label: string }) {
  const wicket = label.includes("W") && !label.startsWith("Wd") && !label.startsWith("Nb");
  const tone = wicket || label.endsWith("+W") ? "bg-live text-white" : label === "4" || label === "6" ? "bg-gold text-pitch-950" : /^(Wd|Nb)/.test(label) ? "bg-pitch-600 text-chalk" : "bg-pitch-700 text-chalk-dim";
  return <span className={`inline-flex h-8 min-w-8 items-center justify-center rounded-full px-1.5 text-sm font-semibold tabular-nums ${tone}`}>{label === "0" ? "•" : label}</span>;
}

export function InningsScorecard({ innings, names, teamName, xi, teamColors = {} }: { innings: InningsState; names: Names; teamName: (id: string) => string; xi: string[]; teamColors?: Record<string, string> }) {
  const n = pn(names);
  const batted = innings.battingOrder.map((id) => innings.batters[id]!).filter(Boolean);
  const yetToBat = xi.filter((id) => !innings.batters[id]);
  const chase = chaseOf(innings);
  return (
    <section aria-label={`${teamName(innings.battingTeamId)} innings`} className="rounded-lg border border-chalk/10 bg-pitch-800/40">
      <header className="flex flex-wrap items-baseline justify-between gap-2 rounded-t-lg p-4" style={teamTheme(teamColors[innings.battingTeamId]).surface}>
        <h3 className="text-2xl">{teamName(innings.battingTeamId)}{innings.isSuperOver ? " (super over)" : ""}</h3>
        <p className="font-display text-3xl tabular-nums">{innings.runs}/{innings.wickets} <span className="text-lg opacity-80">({oversText(innings.legalBalls)} ov)</span></p>
      </header>
      <div className="p-2 sm:p-4">
        <Table>
          <THead><tr><TH>Batter</TH><TH className={num}>R</TH><TH className={num}>B</TH><TH className={`${num} hidden sm:table-cell`}>4s</TH><TH className={`${num} hidden sm:table-cell`}>6s</TH><TH className={num}>SR</TH></tr></THead>
          <TBody>
            {batted.map((b) => (
              <TR key={b.playerId}>
                <TD><span className="font-medium">{n(b.playerId)}</span><span className="block text-xs text-chalk-mute">{dismissalText(b.out, n, b.retiredHurt)}</span></TD>
                <TD className={`${num} font-semibold`}>{b.runs}</TD><TD className={num}>{b.balls}</TD>
                <TD className={`${num} hidden sm:table-cell`}>{b.fours}</TD><TD className={`${num} hidden sm:table-cell`}>{b.sixes}</TD><TD className={num}>{strikeRate(b).toFixed(1)}</TD>
              </TR>
            ))}
          </TBody>
        </Table>
        <p className="mt-3 flex justify-between gap-3 border-t border-chalk/10 px-3 pt-3 text-sm">
          <span>Extras <span className="text-chalk-mute">(b {innings.extras.byes}, lb {innings.extras.legByes}, w {innings.extras.wides}, nb {innings.extras.noBalls}, p {innings.extras.penalty})</span></span><strong className="tabular-nums">{totalExtras(innings)}</strong>
        </p>
        <p className="mt-1 flex justify-between gap-3 px-3 text-sm"><span>Total</span><strong className="tabular-nums">{innings.runs}/{innings.wickets} ({oversText(innings.legalBalls)} ov, RR {runRate(innings).toFixed(2)})</strong></p>
        {chase ? <p className="mt-1 px-3 text-xs text-chalk-mute">Target {chase.target}</p> : null}
        {yetToBat.length && innings.status === "in_progress" ? <p className="mt-3 px-3 text-sm text-chalk-mute">Yet to bat: {yetToBat.map(n).join(", ")}</p> : null}

        <h4 className="mt-6 px-3 text-lg">Bowling</h4>
        <Table>
          <THead><tr><TH>Bowler</TH><TH className={num}>O</TH><TH className={num}>M</TH><TH className={num}>R</TH><TH className={num}>W</TH><TH className={num}>Econ</TH><TH className={`${num} hidden sm:table-cell`}>Wd</TH><TH className={`${num} hidden sm:table-cell`}>Nb</TH></tr></THead>
          <TBody>
            {innings.bowlerOrder.map((id) => innings.bowlers[id]!).filter(Boolean).map((b) => (
              <TR key={b.playerId}><TD className="font-medium">{n(b.playerId)}</TD><TD className={num}>{oversText(b.legalBalls)}</TD><TD className={num}>{b.maidens}</TD><TD className={num}>{b.runs}</TD><TD className={`${num} font-semibold`}>{b.wickets}</TD><TD className={num}>{economy(b).toFixed(2)}</TD><TD className={`${num} hidden sm:table-cell`}>{b.wides}</TD><TD className={`${num} hidden sm:table-cell`}>{b.noBalls}</TD></TR>
            ))}
          </TBody>
        </Table>

        {innings.fow.length ? (
          <>
            <h4 className="mt-6 px-3 text-lg">Fall of wickets</h4>
            <p className="px-3 text-sm text-chalk-dim">{innings.fow.map((f) => `${f.runs}-${f.wicket} (${n(f.playerId)}, ${f.overLabel} ov)`).join(", ")}</p>
          </>
        ) : null}
        {innings.partnerships.length || innings.currentPartnership ? (
          <>
            <h4 className="mt-6 px-3 text-lg">Partnerships</h4>
            <Table>
              <THead><tr><TH>Wkt</TH><TH>Pair</TH><TH className={num}>Runs</TH><TH className={num}>Balls</TH></tr></THead>
              <TBody>
                {[...innings.partnerships, ...(innings.currentPartnership ? [{ ...innings.currentPartnership, ended: false }] : [])].map((p) => (
                  <TR key={p.number}>
                    <TD>{p.number}</TD>
                    <TD>{n(p.batterAId)} <span className="text-chalk-mute">{p.aRuns}</span> &amp; {n(p.batterBId)} <span className="text-chalk-mute">{p.bRuns}</span>{!p.ended ? <span className="ml-1 text-xs text-gold">not out</span> : null}</TD>
                    <TD className={`${num} font-semibold`}>{p.runs}</TD><TD className={num}>{p.balls}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </>
        ) : null}
        {innings.overs.length ? (
          <>
            <h4 className="mt-6 px-3 text-lg">Over by over</h4>
            <ul className="space-y-2 px-3 pb-2 text-sm">
              {innings.overs.map((o) => (
                <li key={o.over} className="flex flex-wrap items-center gap-2"><span className="w-20 shrink-0 text-chalk-mute">Over {o.over + 1}</span><span className="flex flex-wrap gap-1">{o.labels.map((l, k) => <BallBubble key={k} label={l} />)}</span><span className="tabular-nums text-chalk-dim">{o.runs} runs{o.maiden ? " · maiden" : ""}</span></li>
              ))}
            </ul>
          </>
        ) : null}
        <p className="sr-only">{innings.maxBalls / BALLS_PER_OVER} overs per innings</p>
      </div>
    </section>
  );
}
