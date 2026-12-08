"use client";
import { adoptServerState } from "@/domain/scoring/sync";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { RotateCcw, Undo2, WifiOff } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Field } from "@/components/admin/league/form-kit";
import { ExtraDialog, MoreDialog, WicketDialog } from "@/components/admin/scoring/scoring-dialogs";
import {
  applyEvent, availableBatters, bowlerOptions, chaseOf, computeResult, contextOf, economy, fieldingSquad, nextInningsPlan, oversText, playerNames, runRate,
  ScoringError, strikeRate, totalExtras, type ExtraType, type InningsState, type ScoreState, type ScoringEvent,
} from "@/domain/scoring";
import { ApiError, apiRequest } from "@/lib/client/api";
import type { Match } from "@/types/match";

const newKey = () => crypto.randomUUID().replace(/-/g, "");
interface Pending { key: string; event: ScoringEvent; expectedSeq: number; prev: ScoreState }

function Ball({ label }: { label: string }) {
  const tone = label.includes("W") && !label.startsWith("Wd") ? "bg-live text-white" : label === "4" || label === "6" ? "bg-gold text-pitch-950" : /^(Wd|Nb)/.test(label) ? "bg-pitch-600 text-chalk" : "bg-pitch-700 text-chalk-dim";
  return <span className={`inline-flex h-9 min-w-9 items-center justify-center rounded-full px-1.5 text-sm font-semibold tabular-nums ${tone}`}>{label}</span>;
}

export function ScoringConsole({ match, initial }: { match: Match; initial: ScoreState }) {
  const router = useRouter();
  const ctx = useMemo(() => contextOf(match), [match]);
  const names = useMemo(() => playerNames(match), [match]);
  const teamName = (id: string) => match.teamNames[id] ?? id;
  const pn = (id: string | null | undefined) => (id ? names[id] ?? id : "—");

  const [state, setState] = useState<ScoreState>(initial);
  const [pending, setPending] = useState<Pending | null>(null);
  const [offline, setOffline] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [extra, setExtra] = useState<ExtraType | null>(null);
  const [wicket, setWicket] = useState(false);
  const [more, setMore] = useState(false);
  const [undoOpen, setUndoOpen] = useState(false);
  const [undoReason, setUndoReason] = useState("");
  const [busy, setBusy] = useState(false);

  // When the server sends fresh state (after a refresh) and nothing is waiting, show it. NEVER go backwards: `initial` is the state at
  // page load, so adopting it the moment a save finishes would snap the screen back to the old score until the page was reloaded by hand.
  // Event numbers only ever increase (an undo is also an event), so an older `initial` is simply ignored.
  useEffect(() => { if (!pending) setState((s) => adoptServerState(s, initial)); }, [initial, pending]);

  const inn: InningsState | null = state.innings[state.innings.length - 1] ?? null;
  const locked = busy || pending !== null;

  const send = useCallback(async (p: Pending) => {
    setBusy(true); setError(null);
    try {
      await apiRequest("POST", `/api/admin/matches/${match.id}/score`, { idempotencyKey: p.key, expectedSeq: p.expectedSeq, event: p.event });
      setPending(null); setOffline(false);
      // The ball is saved. Re-read the server's copy in the background (scorecard, commentary, next-step panels) so what is on screen is
      // always what was stored, with no manual reload. The local state keeps showing the new score in the meantime.
      router.refresh();
    } catch (e) {
      if (e instanceof ApiError) {
        // The server refused: the ball was NOT recorded. Go back to the last confirmed state and reload the truth.
        setState(p.prev); setPending(null); setOffline(false); setError(e.message); router.refresh();
      } else {
        // No answer (connection lost). The ball may or may not be saved. Retrying with the SAME key is always safe.
        setOffline(true);
      }
    } finally { setBusy(false); }
  }, [match.id, router]);

  const submit = useCallback((event: ScoringEvent) => {
    if (locked) return;
    setError(null);
    let next: ScoreState;
    try { next = applyEvent(state, event, ctx).state; } catch (e) { setError(e instanceof ScoringError ? e.message : "That entry is not valid."); return; }
    next.lastSeq = state.lastSeq + 1;
    const p: Pending = { key: newKey(), event, expectedSeq: state.lastSeq, prev: state };
    setState(next); setPending(p); void send(p);
  }, [locked, state, ctx, send]);

  async function undo() {
    setBusy(true); setError(null);
    try {
      await apiRequest("POST", `/api/admin/matches/${match.id}/undo`, { idempotencyKey: newKey(), expectedSeq: state.lastSeq, reason: undoReason.trim() });
      setUndoOpen(false); setUndoReason(""); router.refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "Could not undo."); setUndoOpen(false); }
    finally { setBusy(false); }
  }

  const runBtn = (r: number) => (
    <Button key={r} disabled={locked} onClick={() => submit({ kind: "delivery", extra: null, runs: r })}
      className={`h-16 text-2xl font-bold ${r === 4 || r === 6 ? "" : ""}`} variant={r === 4 || r === 6 ? "primary" : "secondary"} aria-label={r === 0 ? "Dot ball" : `${r} run${r === 1 ? "" : "s"}`}>{r === 0 ? "•" : r}</Button>
  );

  // ---------- derived view ----------
  const chase = inn ? chaseOf(inn) : null;
  const striker = inn?.strikerId ? inn.batters[inn.strikerId] : undefined;
  const nonStriker = inn?.nonStrikerId ? inn.batters[inn.nonStrikerId] : undefined;
  const bowler = inn?.bowlerId ? inn.bowlers[inn.bowlerId] : undefined;
  const inPlay = inn?.status === "in_progress" && state.phase === "in_play";
  const needsBowler = inPlay && inn!.bowlerId === null;
  const canStart = state.phase === "awaiting_start" || state.phase === "innings_break" || state.phase === "awaiting_super_over";
  const provisional = computeResult(state, ctx, match.teamNames);

  return (
    <div className="mx-auto max-w-3xl space-y-4 pb-24">
      {/* ---- status strip ---- */}
      <div className="flex flex-wrap items-center gap-2" aria-live="polite">
        <Badge variant="live"><span aria-hidden className="h-2 w-2 animate-pulseDot rounded-full bg-live" />Scoring</Badge>
        {pending && !offline ? <Badge variant="gold">Saving…</Badge> : null}
        {!pending ? <Badge variant="win">All saved</Badge> : null}
        <span className="text-sm text-chalk-mute">Event #{state.lastSeq}</span>
      </div>
      {offline && pending ? (
        <Alert variant="error">
          <span className="flex flex-wrap items-center gap-3"><WifiOff className="h-5 w-5" aria-hidden /><span>Connection lost. The last ball is <strong>not confirmed</strong>. Retrying is safe: it cannot be counted twice.</span>
            <Button size="sm" onClick={() => void send(pending)} disabled={busy}>Retry</Button>
            <Button size="sm" variant="outline" onClick={() => { setState(pending.prev); setPending(null); setOffline(false); router.refresh(); }}>Discard and reload</Button></span>
        </Alert>
      ) : null}
      {error ? <Alert variant="error">{error}</Alert> : null}

      {/* ---- scoreboard ---- */}
      <Card>
        <CardContent className="p-5">
          {!inn ? <p className="text-chalk-mute">No innings has started yet.</p> : (
            <>
              <div className="flex items-start justify-between gap-3">
                <div><p className="text-sm text-chalk-mute">{inn.isSuperOver ? "Super over" : `Innings ${inn.number}`} · {teamName(inn.battingTeamId)} batting</p>
                  <p className="font-display text-7xl leading-none tabular-nums text-gold">{inn.runs}<span className="text-chalk-dim">/{inn.wickets}</span></p></div>
                <div className="text-right"><p className="font-display text-3xl tabular-nums">{oversText(inn.legalBalls)}</p><p className="text-sm text-chalk-mute">of {inn.maxBalls / 6} overs</p></div>
              </div>
              <p className="mt-3 text-sm text-chalk-dim">Run rate <strong className="tabular-nums">{runRate(inn).toFixed(2)}</strong>
                {chase ? <> · Target <strong>{chase.target}</strong> · Need <strong>{chase.runsNeeded}</strong> from <strong>{chase.ballsLeft}</strong> balls{chase.requiredRate !== null ? <> · Required <strong className="tabular-nums">{chase.requiredRate.toFixed(2)}</strong></> : null}</> : null}
                {inn.freeHit ? <span className="ml-2 rounded bg-gold px-1.5 py-0.5 text-xs font-bold text-pitch-950">FREE HIT</span> : null}</p>
              <p className="mt-1 text-xs text-chalk-mute">Extras {totalExtras(inn)} (wd {inn.extras.wides}, nb {inn.extras.noBalls}, b {inn.extras.byes}, lb {inn.extras.legByes}, pen {inn.extras.penalty})</p>
              {inn.status === "in_progress" ? (
                <div className="mt-4 space-y-2 border-t border-chalk/10 pt-3 text-sm">
                  {([{ mark: "★", id: inn.strikerId, line: striker }, { mark: "", id: inn.nonStrikerId, line: nonStriker }] as const).map(({ mark, id, line }, k) => id && line ? (
                    <p key={k} className="flex items-baseline justify-between gap-2"><span className="truncate">{mark} {pn(id)}</span>
                      <span className="tabular-nums text-chalk-dim"><strong className="text-chalk">{line.runs}</strong> ({line.balls}) · 4s {line.fours} · 6s {line.sixes} · SR {strikeRate(line).toFixed(0)}</span></p>
                  ) : null)}
                  {bowler ? <p className="flex items-baseline justify-between gap-2 border-t border-chalk/10 pt-2"><span className="truncate">{pn(bowler.playerId)} (bowling)</span>
                    <span className="tabular-nums text-chalk-dim">{oversText(bowler.legalBalls)}-{bowler.maidens}-<strong className="text-chalk">{bowler.runs}</strong>-<strong className="text-chalk">{bowler.wickets}</strong> · Econ {economy(bowler).toFixed(1)}</span></p> : null}
                </div>
              ) : null}
              <div className="mt-4 flex flex-wrap items-center gap-1.5" aria-label="This over">
                <span className="mr-1 text-xs text-chalk-mute">This over</span>
                {inn.currentOver.labels.length ? inn.currentOver.labels.map((l, k) => <Ball key={k} label={l} />) : <span className="text-sm text-chalk-mute">{inn.status === "in_progress" ? "New over" : "—"}</span>}
              </div>
              {inn.overs.length ? <p className="mt-2 text-xs text-chalk-mute">Last overs: {inn.overs.slice(-3).reverse().map((o) => `${o.over + 1}: ${o.runs}${o.wickets ? `/${o.wickets}` : ""}${o.maiden ? " M" : ""}`).join("  ·  ")}</p> : null}
            </>
          )}
        </CardContent>
      </Card>

      {/* ---- what to do next ---- */}
      {canStart ? <StartInningsPanel state={state} ctx={ctx} names={names} teamName={teamName} disabled={locked} onStart={submit} /> : null}
      {needsBowler && inn ? (
        <Card><CardHeader><CardTitle>Over complete: choose the next bowler</CardTitle></CardHeader>
          <CardContent><ul className="grid gap-2 sm:grid-cols-2">
            {bowlerOptions(inn, ctx).map((b) => (
              <li key={b.id}><Button variant="outline" className="h-auto w-full justify-between py-3 text-left" disabled={locked || !b.allowed} onClick={() => submit({ kind: "select_bowler", bowlerId: b.id })}>
                <span>{pn(b.id)}</span><span className="text-xs text-chalk-mute">{b.reason ?? `${b.oversBowled} ov`}</span></Button></li>
            ))}</ul></CardContent></Card>
      ) : null}

      {inPlay && !needsBowler ? (
        <Card><CardContent className="space-y-3 p-4">
          <div className="grid grid-cols-4 gap-2">{[0, 1, 2, 3, 4, 5, 6].map(runBtn)}
            <Button className="h-16" variant="outline" disabled={locked} onClick={() => setMore(true)}>More</Button></div>
          <div className="grid grid-cols-4 gap-2">
            <Button className="h-14" variant="outline" disabled={locked} onClick={() => setExtra("wide")}>Wide</Button>
            <Button className="h-14" variant="outline" disabled={locked} onClick={() => setExtra("no_ball")}>No-ball</Button>
            <Button className="h-14" variant="outline" disabled={locked} onClick={() => setExtra("bye")}>Bye</Button>
            <Button className="h-14" variant="outline" disabled={locked} onClick={() => setExtra("leg_bye")}>Leg-bye</Button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Button className="h-14" variant="danger" disabled={locked} onClick={() => setWicket(true)}>Wicket</Button>
            <Button className="h-14" variant="ghost" disabled={locked || state.lastSeq === 0} onClick={() => setUndoOpen(true)}><Undo2 className="h-5 w-5" aria-hidden />Undo last ball</Button>
          </div>
        </CardContent></Card>
      ) : null}

      {!inPlay && state.lastSeq > 0 && !canStart ? (
        <Card><CardContent className="space-y-3 p-5">
          <p className="text-lg">{state.phase === "ended" ? "The match is over." : "This innings is over."}</p>
          {provisional ? <p>Result on the scorecard: <strong>{provisional.text}</strong>. An administrator finalizes it from the match page.</p> : null}
          <Button variant="ghost" onClick={() => setUndoOpen(true)} disabled={locked}><RotateCcw className="h-4 w-4" aria-hidden />Undo the last ball</Button>
        </CardContent></Card>
      ) : null}
      {canStart && state.lastSeq > 0 ? <div><Button variant="ghost" onClick={() => setUndoOpen(true)} disabled={locked}><RotateCcw className="h-4 w-4" aria-hidden />Undo the last event</Button></div> : null}

      <CommentaryBox matchId={match.id} />

      {/* ---- dialogs ---- */}
      <ExtraDialog kind={extra} onClose={() => setExtra(null)} onSubmit={(e) => { setExtra(null); submit(e); }} />
      {inPlay && inn?.strikerId && inn.nonStrikerId ? (
        <WicketDialog key={`${state.lastSeq}`} open={wicket} onClose={() => setWicket(false)} onSubmit={(e) => { setWicket(false); submit(e); }} names={names}
          strikerId={inn.strikerId} nonStrikerId={inn.nonStrikerId} fielders={fieldingSquad(inn, ctx)} incoming={availableBatters(inn, ctx)} freeHit={inn.freeHit} />
      ) : null}
      {inPlay && inn?.strikerId && inn.nonStrikerId ? (
        <MoreDialog key={`m${state.lastSeq}`} open={more} onClose={() => setMore(false)} onSubmit={(e) => { setMore(false); submit(e); }} names={names}
          batters={[inn.strikerId, inn.nonStrikerId]} incoming={availableBatters(inn, ctx)} />
      ) : null}
      <Dialog open={undoOpen} onOpenChange={(o) => { if (!busy) setUndoOpen(o); }}>
        <DialogContent title="Undo the last ball?" description="The ball is cancelled, not deleted. Your name and the reason are recorded in the audit log.">
          <Field id="undo-reason" label="Reason"><Input id="undo-reason" value={undoReason} onChange={(e) => setUndoReason(e.target.value)} maxLength={200} placeholder="e.g. entered 4 instead of 6" /></Field>
          <div className="mt-4 flex justify-end gap-2"><Button variant="ghost" onClick={() => setUndoOpen(false)} disabled={busy}>Keep it</Button>
            <Button variant="danger" disabled={busy || undoReason.trim().length < 3} onClick={() => void undo()}>{busy ? "Undoing…" : "Undo ball"}</Button></div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function StartInningsPanel({ state, ctx, names, teamName, disabled, onStart }: {
  state: ScoreState; ctx: ReturnType<typeof contextOf>; names: Record<string, string>; teamName: (id: string) => string; disabled: boolean; onStart: (e: ScoringEvent) => void;
}) {
  let plan: ReturnType<typeof nextInningsPlan> | null = null;
  try { plan = nextInningsPlan(state, ctx); } catch { plan = null; }
  const batting = plan ? ctx.squads[plan.battingTeamId]?.xi ?? [] : [];
  const bowling = plan ? ctx.squads[plan.battingTeamId === ctx.teamAId ? ctx.teamBId : ctx.teamAId]?.xi ?? [] : [];
  const [s, setS] = useState(""); const [n, setN] = useState(""); const [b, setB] = useState("");
  if (!plan) return null;
  const label = plan.isSuperOver ? `Start super over (${plan.number === 3 ? "first" : "second"} innings)` : `Start innings ${plan.number}`;
  const bad = !s || !n || !b || s === n;
  return (
    <Card><CardHeader><CardTitle>{label}</CardTitle></CardHeader>
      <CardContent className="space-y-3">
        <p className="text-chalk-dim">{teamName(plan.battingTeamId)} bat{state.innings[plan.number - 2] && (plan.number === 2 || plan.number === 4) ? <> · target {state.innings[plan.number - 2]!.runs + 1}</> : null}</p>
        <Field id="si-s" label="Opening batter (on strike)"><Select id="si-s" value={s} onChange={(e) => setS(e.target.value)}><option value="">Choose</option>{batting.map((p) => <option key={p} value={p}>{names[p] ?? p}</option>)}</Select></Field>
        <Field id="si-n" label="Opening batter (non-striker)"><Select id="si-n" value={n} onChange={(e) => setN(e.target.value)}><option value="">Choose</option>{batting.filter((p) => p !== s).map((p) => <option key={p} value={p}>{names[p] ?? p}</option>)}</Select></Field>
        <Field id="si-b" label="Opening bowler"><Select id="si-b" value={b} onChange={(e) => setB(e.target.value)}><option value="">Choose</option>{bowling.map((p) => <option key={p} value={p}>{names[p] ?? p}</option>)}</Select></Field>
        <Button disabled={disabled || bad} onClick={() => onStart({ kind: "start_innings", battingTeamId: plan!.battingTeamId, strikerId: s, nonStrikerId: n, bowlerId: b })}>{label}</Button>
      </CardContent></Card>
  );
}

function CommentaryBox({ matchId }: { matchId: string }) {
  const [text, setText] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <Card><CardHeader><CardTitle>Add commentary</CardTitle></CardHeader>
      <CardContent>
        <form className="flex gap-2" onSubmit={async (e) => {
          e.preventDefault(); setBusy(true); setMsg(null);
          try { await apiRequest("POST", `/api/admin/matches/${matchId}/commentary`, { text: text.trim() }); setText(""); setMsg("Posted."); } catch (err) { setMsg(err instanceof Error ? err.message : "Could not post."); }
          finally { setBusy(false); }
        }}>
          <Input aria-label="Commentary" value={text} onChange={(e) => setText(e.target.value)} maxLength={300} placeholder="A note for followers (optional)" disabled={busy} />
          <Button type="submit" disabled={busy || text.trim().length < 2}>Post</Button>
        </form>
        {msg ? <p role="status" className="mt-2 text-sm text-chalk-mute">{msg}</p> : null}
        <p className="mt-2 text-xs text-chalk-mute">Ball-by-ball commentary is written automatically for every delivery.</p>
      </CardContent></Card>
  );
}
