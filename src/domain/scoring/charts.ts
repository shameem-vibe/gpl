import type { InningsState } from "@/domain/scoring/types";

/** One over of an innings, ready to chart. `over` is 1-based. */
export interface OverPoint { over: number; runs: number; wickets: number; total: number; totalWickets: number; partial: boolean }

/**
 * Per-over runs and wickets with running totals, built only from the innings state the server already keeps.
 * Completed overs come from `overs`; the over in progress is appended (marked `partial`) when it has balls and has not been
 * stored yet. When an innings ends mid-over the engine stores that last partial over itself, so it is never counted twice.
 */
export function overSeries(innings: Pick<InningsState, "overs" | "currentOver" | "status">): OverPoint[] {
  const rows = innings.overs.map((o) => ({ over: o.over, runs: o.runs, wickets: o.wickets, partial: false }));
  const last = rows[rows.length - 1];
  const cur = innings.currentOver;
  if (innings.status === "in_progress" && cur.labels.length > 0 && (!last || cur.over > last.over)) rows.push({ over: cur.over, runs: cur.runs, wickets: cur.wickets, partial: true });
  let total = 0, totalWickets = 0;
  return rows.map((r) => {
    total += r.runs; totalWickets += r.wickets;
    return { over: r.over + 1, runs: r.runs, wickets: r.wickets, total, totalWickets, partial: r.partial };
  });
}

/** Rounds a maximum up to a tidy axis ceiling and returns evenly spaced tick values from 0. */
export function niceAxis(max: number, steps = 4): { max: number; ticks: number[] } {
  const raw = Math.max(max, 1);
  const rough = raw / steps;
  const mag = 10 ** Math.floor(Math.log10(rough));
  const unit = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((u) => u >= rough) ?? 10 * mag;
  const top = Math.ceil(raw / unit) * unit;
  const ticks: number[] = [];
  for (let v = 0; v <= top + 1e-9; v += unit) ticks.push(Math.round(v * 100) / 100);
  return { max: top, ticks };
}
