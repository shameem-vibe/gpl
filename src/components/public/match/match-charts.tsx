import { BarChart3 } from "lucide-react";
import { niceAxis, overSeries, type OverPoint } from "@/domain/scoring/charts";
import type { InningsState } from "@/domain/scoring/types";
import { safeTeamColor } from "@/lib/utils/team-theme";

/**
 * Match statistics charts, drawn as plain SVG (no chart library). Both charts are built from the same per-over series the
 * scorecard uses, so they can never disagree with it. Each chart has a text alternative (a hidden table) for screen readers.
 */
const W = 640, H = 270, M = { l: 38, r: 14, t: 26, b: 30 };
const PW = W - M.l - M.r, PH = H - M.t - M.b;

interface Series { key: string; label: string; color: string; points: OverPoint[]; target: number | null; second: boolean }

function buildSeries(innings: InningsState[], teamName: (id: string) => string, teamColors: Record<string, string>): Series[] {
  const list = innings.filter((i) => !i.isSuperOver);
  return list.map((i, k) => ({
    key: `i${i.number}`, label: `${teamName(i.battingTeamId)}${list.length > 1 ? ` (innings ${i.number})` : ""}`, color: safeTeamColor(teamColors[i.battingTeamId]),
    points: overSeries(i), target: i.target, second: k > 0,
  }));
}

function Legend({ series }: { series: Series[] }) {
  return (
    <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-chalk-dim" aria-label="Legend">
      {series.map((s) => <li key={s.key} className="flex items-center gap-2"><span aria-hidden className="h-3 w-3 rounded-sm ring-1 ring-chalk/40" style={{ background: s.color }} />{s.label}</li>)}
      <li className="flex items-center gap-2"><span aria-hidden className="h-3 w-3 rounded-full bg-live ring-1 ring-chalk/60" />Wicket</li>
    </ul>
  );
}

function Frame({ title, subtitle, series, children, table }: { title: string; subtitle: string; series: Series[]; children: React.ReactNode; table: React.ReactNode }) {
  return (
    <figure className="rounded-lg border border-chalk/10 bg-pitch-800/40 p-4 md:p-5">
      <figcaption className="mb-3"><h3 className="text-2xl">{title}</h3><p className="text-sm text-chalk-mute">{subtitle}</p></figcaption>
      <Legend series={series} />
      <div className="mt-3">{children}</div>
      <div className="sr-only">{table}</div>
    </figure>
  );
}

function Axes({ ticks, max, overs, xLabelEvery }: { ticks: number[]; max: number; overs: number; xLabelEvery: number }) {
  const y = (v: number) => M.t + PH - (v / max) * PH;
  return (
    <g aria-hidden>
      {ticks.map((t) => (
        <g key={t}><line x1={M.l} x2={W - M.r} y1={y(t)} y2={y(t)} className="stroke-chalk/10" /><text x={M.l - 6} y={y(t) + 4} textAnchor="end" className="fill-chalk-mute text-[11px] tabular-nums">{t}</text></g>
      ))}
      {Array.from({ length: overs }, (_, i) => i + 1).filter((o) => o % xLabelEvery === 0 || o === 1).map((o) => (
        <text key={o} x={M.l + ((o - 0.5) / overs) * PW} y={H - 10} textAnchor="middle" className="fill-chalk-mute text-[11px] tabular-nums">{o}</text>
      ))}
      <text x={W - M.r} y={H - 1} textAnchor="end" className="fill-chalk-mute text-[10px]">over</text>
    </g>
  );
}

const dataTable = (series: Series[], overs: number) => (
  <table>
    <thead><tr><th>Over</th>{series.map((s) => <th key={s.key}>{s.label}: runs, wickets, total</th>)}</tr></thead>
    <tbody>{Array.from({ length: overs }, (_, i) => i + 1).map((o) => (
      <tr key={o}><td>{o}</td>{series.map((s) => { const p = s.points.find((x) => x.over === o); return <td key={s.key}>{p ? `${p.runs} runs, ${p.wickets} wickets, total ${p.total}` : "no data"}</td>; })}</tr>
    ))}</tbody>
  </table>
);

/** Runs scored in each over (bars) with wickets marked above the bar. */
export function RunsPerOverChart({ series }: { series: Series[] }) {
  const overs = Math.max(1, ...series.map((s) => s.points.length));
  const top = Math.max(...series.flatMap((s) => s.points.map((p) => p.runs)), 1);
  const { max, ticks } = niceAxis(top);
  const group = PW / overs, inner = group * 0.82, bar = Math.max(2, inner / series.length);
  const y = (v: number) => M.t + PH - (v / max) * PH;
  const every = overs > 30 ? 5 : overs > 15 ? 2 : 1;
  const sameColour = series.length > 1 && series[0]!.color === series[1]!.color;
  return (
    <Frame title="Runs and wickets per over" subtitle="Bars are runs in each over. Red markers show wickets that fell in that over." series={series} table={dataTable(series, overs)}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Bar chart of runs scored and wickets taken in every over" className="h-auto w-full">
        <Axes ticks={ticks} max={max} overs={overs} xLabelEvery={every} />
        {series.map((s, k) => s.points.map((p) => {
          const x = M.l + (p.over - 1) * group + (group - inner) / 2 + k * bar;
          const h = (p.runs / max) * PH;
          const cx = x + bar / 2;
          return (
            <g key={`${s.key}-${p.over}`}>
              <rect x={x} y={y(p.runs)} width={Math.max(1, bar - 1)} height={Math.max(h, p.runs ? 1 : 0)} rx={1.5} fill={s.color} fillOpacity={sameColour && s.second ? 0.55 : p.partial ? 0.7 : 1} stroke="#F4F5EF" strokeOpacity={0.45} strokeWidth={0.8}>
                <title>{`${s.label}, over ${p.over}: ${p.runs} run${p.runs === 1 ? "" : "s"}${p.wickets ? `, ${p.wickets} wicket${p.wickets === 1 ? "" : "s"}` : ""}${p.partial ? " (in progress)" : ""}`}</title>
              </rect>
              {p.wickets > 0 ? (
                <g><circle cx={cx} cy={Math.max(M.t - 8, y(p.runs) - 9)} r={7} className="fill-live" stroke="#F4F5EF" strokeWidth={1} /><text x={cx} y={Math.max(M.t - 8, y(p.runs) - 9) + 3.5} textAnchor="middle" className="fill-white text-[10px] font-bold">{p.wickets}</text></g>
              ) : null}
            </g>
          );
        }))}
      </svg>
    </Frame>
  );
}

/** Cumulative score after each over (the "worm"), with wickets on the line and the target as a dashed guide. */
export function RunProgressionChart({ series }: { series: Series[] }) {
  const overs = Math.max(1, ...series.map((s) => s.points.length));
  const top = Math.max(...series.flatMap((s) => [s.points.at(-1)?.total ?? 0, s.target ?? 0]), 1);
  const { max, ticks } = niceAxis(top);
  const px = (over: number) => M.l + (over === 0 ? 0 : ((over - 0.5) / overs) * PW);
  const y = (v: number) => M.t + PH - (v / max) * PH;
  const every = overs > 30 ? 5 : overs > 15 ? 2 : 1;
  const sameColour = series.length > 1 && series[0]!.color === series[1]!.color;
  return (
    <Frame title="Run progression" subtitle="Total runs after each over. The dashed line is the target to chase." series={series} table={dataTable(series, overs)}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Line chart of total runs after each over" className="h-auto w-full">
        <Axes ticks={ticks} max={max} overs={overs} xLabelEvery={every} />
        {series.filter((s) => s.target !== null && s.target > 0).slice(0, 1).map((s) => (
          <g key={`t-${s.key}`} aria-hidden><line x1={M.l} x2={W - M.r} y1={y(s.target!)} y2={y(s.target!)} className="stroke-gold" strokeDasharray="5 4" /><text x={W - M.r} y={y(s.target!) - 5} textAnchor="end" className="fill-gold text-[11px] font-semibold">Target {s.target}</text></g>
        ))}
        {series.map((s) => {
          const pts = [{ over: 0, total: 0 }, ...s.points.map((p) => ({ over: p.over, total: p.total }))];
          const d = pts.map((p, i) => `${i ? "L" : "M"}${px(p.over).toFixed(1)} ${y(p.total).toFixed(1)}`).join(" ");
          const dash = sameColour && s.second ? "7 5" : undefined;
          const end = pts.at(-1)!;
          return (
            <g key={s.key}>
              <path d={d} fill="none" stroke="#F4F5EF" strokeOpacity={0.5} strokeWidth={6} strokeLinecap="round" strokeLinejoin="round" />
              <path d={d} fill="none" stroke={s.color} strokeWidth={3.5} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={dash} />
              {s.points.filter((p) => p.wickets > 0).map((p) => (
                <circle key={p.over} cx={px(p.over)} cy={y(p.total)} r={5.5} className="fill-live" stroke="#F4F5EF" strokeWidth={1.2}><title>{`${s.label}: ${p.wickets} wicket${p.wickets === 1 ? "" : "s"} in over ${p.over}, ${p.total} runs`}</title></circle>
              ))}
              {s.points.length ? <text x={Math.min(px(end.over) + 6, W - M.r - 18)} y={y(end.total) - 8} textAnchor={px(end.over) > W - 60 ? "end" : "start"} className="fill-chalk text-[12px] font-semibold tabular-nums">{end.total}</text> : null}
            </g>
          );
        })}
      </svg>
    </Frame>
  );
}

export function MatchCharts({ innings, teamName, teamColors = {} }: { innings: InningsState[]; teamName: (id: string) => string; teamColors?: Record<string, string> }) {
  const series = buildSeries(innings, teamName, teamColors).filter((s) => s.points.length > 0);
  if (series.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-chalk/20 p-8 text-center text-chalk-mute">
        <BarChart3 className="mx-auto mb-2 h-7 w-7 text-gold" aria-hidden />Charts appear once the first over is bowled.
      </div>
    );
  }
  return <div className="grid gap-5 lg:grid-cols-2"><RunsPerOverChart series={series} /><RunProgressionChart series={series} /></div>;
}
