"use client";
import { useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Field } from "@/components/admin/league/form-kit";
import { DISMISSAL_LABELS, DISMISSALS, type DismissalType, type ExtraType, type ScoringEvent } from "@/domain/scoring/types";

export type Names = Record<string, string>;
const nm = (n: Names, id: string | null | undefined) => (id ? n[id] ?? id : "—");

/** Big, thumb-sized choice buttons used inside the dialogs. */
function Choice<T extends string | number>({ value, current, onPick, children }: { value: T; current: T; onPick: (v: T) => void; children: React.ReactNode }) {
  return <Button type="button" variant={current === value ? "primary" : "outline"} className="h-12 min-w-12 text-lg" aria-pressed={current === value} onClick={() => onPick(value)}>{children}</Button>;
}

export function ExtraDialog({ kind, onClose, onSubmit }: { kind: ExtraType | null; onClose: () => void; onSubmit: (e: ScoringEvent) => void }) {
  const [runs, setRuns] = useState(0);
  const [from, setFrom] = useState<"bat" | "bye" | "leg_bye">("bat");
  const [boundary, setBoundary] = useState(false);
  if (!kind) return null;
  const title = { wide: "Wide", no_ball: "No-ball", bye: "Byes", leg_bye: "Leg-byes" }[kind];
  const label = { wide: "Extra runs run or hit on the wide (the wide itself is added automatically)", no_ball: "Runs scored on the no-ball (the no-ball itself is added automatically)", bye: "Byes run", leg_bye: "Leg-byes run" }[kind];
  const min = kind === "bye" || kind === "leg_bye" ? 1 : 0;
  const reset = () => { setRuns(min); setFrom("bat"); setBoundary(false); };
  const pick = (r: number) => { setRuns(r); if (r !== 4 && r !== 6) setBoundary(false); };
  const bat = kind === "no_ball" && from === "bat";
  const boundaryOk = runs === 4 || (runs === 6 && (kind === "no_ball" && bat));
  return (
    <Dialog open onOpenChange={(o) => { if (!o) { onClose(); reset(); } }}>
      <DialogContent title={title} description={label}>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Runs">
          {[0, 1, 2, 3, 4, 5, 6].filter((r) => r >= min).map((r) => <Choice key={r} value={r} current={runs} onPick={pick}>{r}</Choice>)}
        </div>
        {kind === "no_ball" ? (
          <Field id="nb-from" label="Runs came from" className="mt-4"><Select id="nb-from" value={from} onChange={(e) => setFrom(e.target.value as typeof from)}><option value="bat">Off the bat</option><option value="bye">Byes</option><option value="leg_bye">Leg-byes</option></Select></Field>
        ) : null}
        {boundaryOk ? (
          <label className="mt-4 flex items-center gap-2 text-sm"><input type="checkbox" checked={boundary} onChange={(e) => setBoundary(e.target.checked)} />The ball reached the boundary (no running)</label>
        ) : null}
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => { onClose(); reset(); }}>Cancel</Button>
          <Button onClick={() => { onSubmit({ kind: "delivery", extra: kind, runs: Math.max(runs, min), ...(boundaryOk ? { boundary } : { boundary: false }), ...(kind === "no_ball" ? { noBallRunsFrom: from } : {}) }); reset(); }}>Record {title.toLowerCase()}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function WicketDialog({ open, onClose, onSubmit, names, strikerId, nonStrikerId, fielders, incoming, freeHit }: {
  open: boolean; onClose: () => void; onSubmit: (e: ScoringEvent) => void; names: Names;
  strikerId: string; nonStrikerId: string; fielders: string[]; incoming: string[]; freeHit: boolean;
}) {
  const [type, setType] = useState<DismissalType>("bowled");
  const [on, setOn] = useState<"legal" | ExtraType>("legal");
  const [out, setOut] = useState(strikerId);
  const [fielder, setFielder] = useState("");
  const [next, setNext] = useState("");
  const [runs, setRuns] = useState(0);
  const [at, setAt] = useState<"" | "striker" | "non_striker">("");
  const [crossed, setCrossed] = useState(false);
  if (!open) return null;
  const types = DISMISSALS.filter((d) => d !== "retired_out" && d !== "timed_out" && (!freeHit || ["run_out", "obstructing_field", "hit_ball_twice"].includes(d)));
  const needsFielder = type === "caught";
  const fielderOptional = type === "stumped" || type === "run_out";
  const nonStrikerOk = type === "run_out" || type === "obstructing_field";
  const runsAllowed = !["bowled", "caught", "lbw", "stumped", "hit_wicket"].includes(type);
  const outId = nonStrikerOk ? out : strikerId;
  const submit = () => onSubmit({
    kind: "delivery", extra: on === "legal" ? null : on, runs: runsAllowed ? runs : 0,
    ...(on === "no_ball" ? { noBallRunsFrom: "bat" as const } : {}),
    wicket: { type, playerOutId: outId, fielderId: fielder || null, incomingBatterId: next || null, ...(at ? { incomingAt: at } : {}), ...(type === "caught" && crossed ? { crossed: true } : {}) },
  });
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent title="Wicket" description="Choose how the batter was out. The next batter is chosen here too." className="max-h-[92vh] overflow-y-auto">
        <div className="space-y-4">
          {freeHit ? <Alert variant="info">Free hit: only a run-out, obstructing the field or hit-the-ball-twice can dismiss the batter.</Alert> : null}
          <Field id="w-type" label="How out">
            <Select id="w-type" value={type} onChange={(e) => { setType(e.target.value as DismissalType); setOut(strikerId); setFielder(""); setCrossed(false); }}>
              {types.map((d) => <option key={d} value={d}>{DISMISSAL_LABELS[d]}</option>)}
            </Select>
          </Field>
          <Field id="w-on" label="On a" hint="Stumped and run-outs can happen on a wide; run-outs on a no-ball.">
            <Select id="w-on" value={on} onChange={(e) => setOn(e.target.value as typeof on)}>
              <option value="legal">Legal ball</option><option value="wide">Wide</option><option value="no_ball">No-ball</option><option value="bye">Bye</option><option value="leg_bye">Leg-bye</option>
            </Select>
          </Field>
          {nonStrikerOk ? (
            <Field id="w-out" label="Who is out"><Select id="w-out" value={out} onChange={(e) => setOut(e.target.value)}><option value={strikerId}>{nm(names, strikerId)} (on strike)</option><option value={nonStrikerId}>{nm(names, nonStrikerId)} (non-striker)</option></Select></Field>
          ) : <p className="text-sm text-chalk-dim">Out: <strong>{nm(names, strikerId)}</strong> (on strike)</p>}
          {needsFielder || fielderOptional ? (
            <Field id="w-f" label={needsFielder ? "Caught by" : type === "stumped" ? "Wicketkeeper (optional)" : "Fielder (optional)"}>
              <Select id="w-f" value={fielder} onChange={(e) => setFielder(e.target.value)}><option value="">{needsFielder ? "Choose a fielder" : "Not recorded"}</option>{fielders.map((f) => <option key={f} value={f}>{nm(names, f)}</option>)}</Select>
            </Field>
          ) : null}
          {runsAllowed ? (
            <div><p className="mb-1.5 text-sm font-medium text-chalk-dim">Runs completed before the wicket</p>
              <div className="flex flex-wrap gap-2">{[0, 1, 2, 3].map((r) => <Choice key={r} value={r} current={runs} onPick={setRuns}>{r}</Choice>)}</div></div>
          ) : null}
          {type === "caught" ? <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={crossed} onChange={(e) => setCrossed(e.target.checked)} />The batters had crossed before the catch</label> : null}
          <Field id="w-next" label="Next batter" hint={incoming.length ? undefined : "No batters left: this wicket ends the innings."}>
            <Select id="w-next" value={next} onChange={(e) => setNext(e.target.value)}><option value="">{incoming.length ? "Choose the next batter" : "None left"}</option>{incoming.map((p) => <option key={p} value={p}>{nm(names, p)}</option>)}</Select>
          </Field>
          {type === "run_out" ? (
            <Field id="w-at" label="Next ball faced by" hint="Default: the new batter takes the dismissed batter's end. Change it if the batters crossed.">
              <Select id="w-at" value={at} onChange={(e) => setAt(e.target.value as typeof at)}><option value="">Default</option><option value="striker">The new batter</option><option value="non_striker">The batter already in</option></Select>
            </Field>
          ) : null}
        </div>
        <div className="mt-5 flex justify-end gap-2"><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="danger" onClick={submit}>Record wicket</Button></div>
      </DialogContent>
    </Dialog>
  );
}

export function MoreDialog({ open, onClose, onSubmit, names, batters, incoming }: {
  open: boolean; onClose: () => void; onSubmit: (e: ScoringEvent) => void; names: Names; batters: string[]; incoming: string[];
}) {
  const [tab, setTab] = useState<"custom" | "penalty" | "retire" | "end">("custom");
  const [runs, setRuns] = useState("");
  const [boundary, setBoundary] = useState(false);
  const [player, setPlayer] = useState(batters[0] ?? "");
  const [reason, setReason] = useState<"retired_hurt" | "retired_out" | "timed_out">("retired_hurt");
  const [next, setNext] = useState("");
  const [endReason, setEndReason] = useState<"declared" | "time" | "forced">("declared");
  if (!open) return null;
  const n = Number(runs);
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent title="More actions" description="Less common events.">
        <div className="mb-4 flex flex-wrap gap-2" role="tablist">
          {([["custom", "Custom runs"], ["penalty", "Penalty runs"], ["retire", "Retire a batter"], ["end", "End innings"]] as const).map(([k, l]) => (
            <Button key={k} role="tab" aria-selected={tab === k} size="sm" variant={tab === k ? "primary" : "outline"} onClick={() => setTab(k)}>{l}</Button>
          ))}
        </div>
        {tab === "custom" ? (
          <div className="space-y-3">
            <Field id="mo-runs" label="Runs off the bat (0 to 12)" hint="Use for overthrows or unusual totals."><Input id="mo-runs" type="number" min={0} max={12} value={runs} onChange={(e) => setRuns(e.target.value)} /></Field>
            {n === 4 || n === 6 ? <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={boundary} onChange={(e) => setBoundary(e.target.checked)} />Hit to the boundary</label> : null}
            <Button disabled={runs === "" || !Number.isInteger(n) || n < 0 || n > 12} onClick={() => onSubmit({ kind: "delivery", extra: null, runs: n, boundary: (n === 4 || n === 6) && boundary })}>Record {runs || 0} runs</Button>
          </div>
        ) : null}
        {tab === "penalty" ? (
          <div className="space-y-3">
            <Field id="mo-pen" label="Penalty runs awarded to the batting team (1 to 10)" hint="Not a ball: no over, strike or bowler figures change."><Input id="mo-pen" type="number" min={1} max={10} value={runs} onChange={(e) => setRuns(e.target.value)} /></Field>
            <Button disabled={!Number.isInteger(n) || n < 1 || n > 10} onClick={() => onSubmit({ kind: "penalty", runs: n })}>Add penalty runs</Button>
          </div>
        ) : null}
        {tab === "retire" ? (
          <div className="space-y-3">
            <Field id="mo-p" label="Batter"><Select id="mo-p" value={player} onChange={(e) => setPlayer(e.target.value)}>{batters.map((b) => <option key={b} value={b}>{nm(names, b)}</option>)}</Select></Field>
            <Field id="mo-r" label="Reason"><Select id="mo-r" value={reason} onChange={(e) => setReason(e.target.value as typeof reason)}><option value="retired_hurt">Retired hurt (not out)</option><option value="retired_out">Retired out (a wicket)</option><option value="timed_out">Timed out (a wicket)</option></Select></Field>
            <Field id="mo-n" label="Next batter"><Select id="mo-n" value={next} onChange={(e) => setNext(e.target.value)}><option value="">{incoming.length ? "Choose" : "None left"}</option>{incoming.map((p) => <option key={p} value={p}>{nm(names, p)}</option>)}</Select></Field>
            <Button variant="danger" onClick={() => onSubmit({ kind: "retire", playerId: player, reason, incomingBatterId: next || null })}>Record</Button>
          </div>
        ) : null}
        {tab === "end" ? (
          <div className="space-y-3">
            <Alert variant="info">Ends this innings now. Use for a declaration, or when time or weather stops play.</Alert>
            <Field id="mo-e" label="Reason"><Select id="mo-e" value={endReason} onChange={(e) => setEndReason(e.target.value as typeof endReason)}><option value="declared">Declared</option><option value="time">Time or weather</option><option value="forced">Other</option></Select></Field>
            <Button variant="danger" onClick={() => onSubmit({ kind: "end_innings", reason: endReason })}>End innings</Button>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
